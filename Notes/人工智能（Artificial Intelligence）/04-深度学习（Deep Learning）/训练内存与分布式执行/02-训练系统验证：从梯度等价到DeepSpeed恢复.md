---
title: 训练系统验证：从梯度等价到DeepSpeed恢复
status: approved_new_library
tags:
  - learning-tree/knowledge
  - deep-learning/training
created: 2026-10-16
---
# 训练系统验证：从梯度等价到DeepSpeed恢复

## 0. 先证明算对，再花GPU时间

我们想把训练做得更省内存，但如果把loss的分母写错，即使程序没有报错，学习目标也已经变了。本篇先用一个只有一个参数的模型检查梯度，再逐步引入混合精度、分布式与DeepSpeed。每一步都回答“验证了什么”和“还没验证什么”，不把启动成功当成效果或性能成功。

机制回顾见[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/01-训练内存：从混合精度到分布式状态分片|训练内存与状态分片]]。你需要知道：`backward()`把梯度累加到`.grad`，`step()`才更新参数；一个累积窗口内参数不变。

## 1. 五个样本分成三份，学习目标不能变

输入x为1、2、3、4、5，目标为2x。模型只有一个权重w，预测为wx，初始w=0.5。我们用平方误差的平均值训练，不引入Dropout或批归一化，避免额外因素干扰这次实验。

为什么预期梯度是-33？单样本的平方误差为$(wx-2x)^2$，对w求导得到$2(w-2)x^2$。代入w=0.5，五个平方之和为55，平均梯度为$-3\times55/5=-33$。学习率0.1时，更新后的w为$0.5-0.1\times(-33)=3.8$。一步越过目标2并不表示代码错误，这里用较大的学习率是为了让变化容易看见，不是推荐训练设置。

下面是完整CPU实验，保存为`check_accumulation.py`可运行；不下载数据、不使用GPU、不写模型文件。

```python
import torch
from torch import nn

x = torch.tensor([[1.0], [2.0], [3.0], [4.0], [5.0]])
y = 2 * x

def make_model():
    model = nn.Linear(1, 1, bias=False)
    with torch.no_grad():
        model.weight.fill_(0.5)  # 两条路径从同一点出发，不能用不同随机初值。
    return model

full = make_model()
full_opt = torch.optim.SGD(full.parameters(), lr=0.1)
full_opt.zero_grad(set_to_none=True)
nn.MSELoss()(full(x), y).backward()
full_gradient = full.weight.grad.item()
full_opt.step()

micro = make_model()
micro_opt = torch.optim.SGD(micro.parameters(), lr=0.1)
micro_opt.zero_grad(set_to_none=True)
batches = [(x[:2], y[:2]), (x[2:4], y[2:4]), (x[4:], y[4:])]
for bx, by in batches:
    loss_sum = nn.MSELoss(reduction="sum")(micro(bx), by)
    (loss_sum / len(x)).backward()  # 每份都除总样本数5，不除当前微批次长度。
micro_gradient = micro.weight.grad.item()
micro_opt.step()  # 三次反向，只更新一次。

print([len(bx) for bx, _ in batches])  # 输出: [2, 2, 1]
print(full_gradient, micro_gradient)   # 输出: -33.0 -33.0
print(round(full.weight.item(), 4), round(micro.weight.item(), 4))
# 输出: 3.8 3.8
print(torch.allclose(full.weight, micro.weight))  # 输出: True
assert abs(full_gradient - micro_gradient) < 1e-5
assert torch.allclose(full.weight, micro.weight)
```

这里每样本只有一个预测标量，因此MSE的元素平均就是样本平均。若每样本有多个输出，`reduction="mean"`会平均所有元素；若长度不等且使用掩码，则必须重新确定有效元素数。这个断言证明当前目标的梯度等价，不证明所有模型、随机层和浮点精度下都逐位相同。

### 只剩一个不满窗口时怎么办

下面保留常用的“等大小微批次，最后窗口可能少几份”的实现。它要求`loader`有长度，且各微批次同样大小、`criterion`返回同一口径的平均损失；不符合这些条件时使用上一段按实际计数归一化的方法。

```python
def train_equal_micro_batches(model, loader, optimizer, criterion, accum_steps):
    if type(accum_steps) is not int or accum_steps < 1:
        raise ValueError("accum_steps must be a positive integer")
    model.train()
    optimizer.zero_grad(set_to_none=True)
    pending = 0
    updates = 0
    for index, (features, targets) in enumerate(loader):
        (criterion(model(features), targets) / accum_steps).backward()
        pending += 1
        if pending == accum_steps or index + 1 == len(loader):
            # 尾窗少于计划份数时，修正之前按计划分母缩小的梯度。
            if pending != accum_steps:
                for parameter in model.parameters():
                    if parameter.grad is not None:
                        parameter.grad.mul_(accum_steps / pending)
            optimizer.step()
            optimizer.zero_grad(set_to_none=True)
            updates += 1
            pending = 0
    return updates
# 结果: 定义等长微批次训练函数；本块不调用，不打印、不写文件。
# 状态变化（调用后）: 参数更新ceil(len(loader)/accum_steps)次；空loader返回0。
```

这个函数故意不隐藏设备搬运：输入与模型需已在同一设备，也没有加入AMP、DDP或裁剪。`drop_last=True`可以保证某些加载器不产生短批，但会丢弃样本，不能当作无代价修复。

> [!question] 理解检查
> 若把完整实验中的`micro_opt.step()`移进循环，只保留相同的loss分母，为什么结果仍会不同？

> [!answer]- 展开答案
> 后面的微批次会在已经变化的w上计算梯度，而完整批次的所有梯度都对应初始w=0.5。归一化相同并不能抵消更新时机的变化。

## 2. 加入AMP，检查的是顺序而不只是能否运行

自动混合精度（Automatic Mixed Precision, AMP）的最小GPU示例如下。输入是8×16浮点特征，输出是8×4分类分数，标签为8个整数类别。需要已安装支持CUDA的PyTorch与可用NVIDIA GPU；本地静态检查不代表这段GPU路径已经实测。

```python
import torch
from torch import nn

if not torch.cuda.is_available():
    raise RuntimeError("本示例需要可用CUDA，不自动改成另一种实验")
device = torch.device("cuda")
model = nn.Linear(16, 4).to(device)
optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3)
scaler = torch.amp.GradScaler("cuda")
x = torch.randn(8, 16, device=device)
labels = torch.randint(0, 4, (8,), device=device)
optimizer.zero_grad(set_to_none=True)
with torch.amp.autocast("cuda", dtype=torch.float16):
    logits = model(x)
    loss = nn.CrossEntropyLoss()(logits, labels)
scaler.scale(loss).backward()
scaler.unscale_(optimizer)  # 原单位恢复后，阈值1.0才是想要的约束。
nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
scaler.step(optimizer)      # 有非有限梯度时可跳过，不要再手动step一次。
scaler.update()
print(logits.shape)         # 输出: torch.Size([8, 4])
# 状态变化: 生成梯度并尝试一次安全更新；随机loss不承诺固定数值或下降。
```

扩展成累积窗口时，把`scale(loss).backward()`留在每个微批次；`unscale_ → clip → step → update → zero_grad`整组移到窗口末尾。不要每一微批次都`update()`改变scale。先按真实样本或Token数确定loss分母，再考虑缩放，这两个比例的用途不同。

BF16路径通常只需合适的autocast而无需GradScaler，但应检查硬件和算子支持。按更新步调度学习率时，要识别是否真的完成更新；不能把scaler因溢出跳过的step当作参数已经变化。

## 3. 两个进程各取数据，再同步更新

现在先不叠加AMP和累积，用一个完整DDP入口检查数据分工。保存为`train_ddp.py`。`torchrun`为各进程提供`LOCAL_RANK`等环境变量；脚本按本机编号选卡，创建通信组，再包装模型。这里的数据由固定随机种子生成，不需要下载。

```python
import os
import torch
import torch.distributed as dist
from torch import nn
from torch.nn.parallel import DistributedDataParallel as DDP
from torch.utils.data import DataLoader, TensorDataset, DistributedSampler

def main():
    local_rank = int(os.environ["LOCAL_RANK"])
    torch.cuda.set_device(local_rank)
    device = torch.device("cuda", local_rank)
    dist.init_process_group(backend="nccl")
    try:
        # 每个进程构造相同数据集，再由sampler分配不同索引。
        generator = torch.Generator().manual_seed(7)
        features = torch.randn(256, 16, generator=generator)
        labels = (features[:, 0] > 0).long()
        dataset = TensorDataset(features, labels)
        sampler = DistributedSampler(dataset, shuffle=True, seed=7)
        loader = DataLoader(dataset, batch_size=32, sampler=sampler)
        model = DDP(nn.Linear(16, 2).to(device), device_ids=[local_rank])
        optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3)
        model.train()
        for epoch in range(3):
            sampler.set_epoch(epoch)  # 本轮打乱改变，但各rank仍遵守同一索引划分。
            steps = 0
            for x, y in loader:
                x, y = x.to(device), y.to(device)
                optimizer.zero_grad(set_to_none=True)
                logits = model(x)
                loss = nn.functional.cross_entropy(logits, y)
                loss.backward()  # DDP在反向中同步，不要只让rank0执行。
                optimizer.step()
                steps += 1
            print(f"rank={dist.get_rank()} epoch={epoch} steps={steps}")
    finally:
        dist.destroy_process_group()

if __name__ == "__main__":
    main()
# 输出模式: 两GPU启动时每rank每epoch为4个step，共3轮；日志行顺序不固定。
# 状态变化: 各rank用自己的样本更新同步副本；不保存模型，不证明性能提升。
```

```bash
torchrun --standalone --nproc_per_node=2 train_ddp.py
# 预期: 启动两个本机进程，各占一张GPU；需两张可用CUDA设备和NCCL。
# 不应直接用python train_ddp.py替代，因为本例依赖启动器提供分布式环境。
```

每次更新的全局样本数为32×2=64。改成4个进程时，应重新核对每rank数据量和有效批量，而不是保持“每步”二字就假定训练条件没变。把真实数据接进来时，要保留同样的`dataset → sampler → loader → 本机设备 → DDP`链。

若再加入梯度累积，中间微批次的前向和反向同时放入`model.no_sync()`，最后一份正常同步；所有rank仍必须走兼容的窗口边界。不要对一个rank提前退出的训练循环盲目加`barrier()`，那只会增加等待点。

## 4. 换成DeepSpeed，由引擎接管更新职责

DeepSpeed引擎（Engine）是包住模型和训练状态的执行对象，不是另一个模型架构。初始化接收模型、参数和JSON配置，返回Engine、优化器以及可选的数据加载器、调度器。下面把输入、损失、反向和更新串起来，先验收控制流，再考虑真实任务。

### 先分层检查环境

以下命令用于目标Linux NVIDIA GPU环境，不要求在macOS上安装CUDA。安装会修改环境，先在独立环境核对版本和项目要求再执行。

```bash
nvidia-smi
# 输出模式: GPU、驱动版本、显存与进程；失败先查设备/驱动/容器GPU暴露。
python -c 'import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())'
# 输出模式: PyTorch版本、CUDA构建版本、True/False；不是系统Toolkit版本查询。
python -m pip install deepspeed
# 副作用: 安装依赖，可能编译扩展；不是本笔记已经执行的操作。
ds_report
# 输出模式: 加速器、可选算子与兼容性报告；未用到的扩展不可用不一定阻止实验。
```

设备可见但PyTorch不可用，先修运行时；PyTorch正常但扩展编译失败，再查DeepSpeed、编译器和CUDA Toolkit。不要跨过首个失败边界反复重装上层库。

### 完整最小入口

保存为`train_deepspeed.py`。随机32×128特征产生32×10分类分数，标签仍为整数。随机标签只是测试链路，不能期待loss持续下降。

```python
import argparse
import deepspeed
import torch
from torch import nn

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--local_rank", type=int, default=-1)
    args = deepspeed.add_config_arguments(parser).parse_args()
    model = nn.Sequential(nn.Linear(128, 256), nn.ReLU(), nn.Linear(256, 10))
    engine, optimizer, _, _ = deepspeed.initialize(
        args=args, model=model, model_parameters=model.parameters()
    )
    engine.train()
    for micro_step in range(100):
        features = torch.randn(
            32, 128, device=engine.device,
            dtype=next(engine.module.parameters()).dtype,
        )
        labels = torch.randint(0, 10, (32,), device=engine.device)
        logits = engine(features)
        loss = nn.functional.cross_entropy(logits, labels)
        engine.backward(loss)
        engine.step()  # 每微步调用；引擎在配置的累积边界才实际更新。
        if micro_step % 10 == 0 and engine.global_rank == 0:
            print(f"micro_step={micro_step} loss={loss.item():.4f}")
    if engine.global_rank == 0:
        print(f"logits_shape={tuple(logits.shape)}")

if __name__ == "__main__":
    main()
# 输出结构: micro_step=0/10/.../90 loss=<数值>；最后logits_shape=(32, 10)。
# 状态变化: 进行100个微步，托管累积；不再额外optimizer.step或手动loss除累积步数。
```

保存配置为`ds_config.json`：

```json
{
  "train_micro_batch_size_per_gpu": 32,
  "gradient_accumulation_steps": 2,
  "optimizer": {"type": "AdamW", "params": {"lr": 0.001}},
  "fp16": {"enabled": true},
  "zero_optimization": {"stage": 2, "contiguous_gradients": true}
}
```

每卡微批量32控制单次前向工作量；累积2表示每两微步构成更新边界；AdamW配置让Engine管理优化器；FP16启用相应精度路径；Stage2分片优化器状态与梯度。`contiguous_gradients`让梯度使用连续缓冲布局，帮助管理分片与碎片，不改变目标函数。

这里有效批量为32×2×数据并行进程数。DeepSpeed可由批量相关字段推导缺省值，但显式填写的字段必须一致。混合并行时乘的是数据并行组大小，不是全部GPU数量。

```bash
deepspeed --num_gpus=1 train_deepspeed.py --deepspeed_config ds_config.json
# 预期: 单GPU先验收Engine初始化、有限loss、微步推进与(32,10)输出形状。
# 副作用: 占用GPU并更新内存中的模型；单卡不能证明跨卡分片收益。
```

`--deepspeed_config`是此脚本添加的配置路径参数，不能机械换成其他训练框架的`--deepspeed ds.json`写法。若使用BF16，应核对硬件并关闭FP16；标签不能跟随浮点特征一起转半精度。

> [!question] 理解检查
> 配置里累积2次，为什么循环中仍然每次调用`engine.step()`，却不再每两次手动调用`optimizer.step()`？

> [!answer]- 展开答案
> 默认托管模式由Engine维护微步和更新边界，`step()`不是每次都立即更新。再加外部优化器更新会破坏它管理的累积、缩放与分片状态；同一职责只能有一个明确的管理者。

## 5. 启动前先找出配置之间的矛盾

比如每卡8个样本、积累4次、4个数据并行进程，一次更新应处理128个样本。如果又写`train_batch_size=64`，错误不是GPU不够快，而是配置表达了两个不同实验。下面的纯Python审核器先发现这类矛盾，再说明选择的Stage会分片什么。

```python
def audit_deepspeed_config(config, world_size):
    micro = config["train_micro_batch_size_per_gpu"]
    accumulation = config["gradient_accumulation_steps"]
    zero = config.get("zero_optimization", {})
    stage = zero.get("stage", 0)
    if any(type(v) is not int or v < 1 for v in (world_size, micro, accumulation)):
        raise ValueError("batch and world size must be positive integers")
    if type(stage) is not int or stage not in {0, 1, 2, 3}:
        raise ValueError("ZeRO stage must be 0, 1, 2, or 3")
    if "offload_param" in zero and stage != 3:
        raise ValueError("parameter offload requires ZeRO stage 3")
    effective = micro * accumulation * world_size
    declared = config.get("train_batch_size", effective)
    if type(declared) is not int or declared != effective:
        raise ValueError("train_batch_size conflicts with effective batch")
    fp16 = config.get("fp16", {}).get("enabled", False)
    bf16 = config.get("bf16", {}).get("enabled", False)
    if type(fp16) is not bool or type(bf16) is not bool or (fp16 and bf16):
        raise ValueError("precision flags must be booleans and cannot both be true")
    states = {0: [], 1: ["optimizer"], 2: ["optimizer", "gradients"],
              3: ["optimizer", "gradients", "parameters"]}[stage]
    return {"effective_batch": effective, "sharded_states": states, "fp16": fp16}

config = {
    "train_micro_batch_size_per_gpu": 8,
    "gradient_accumulation_steps": 4,
    "fp16": {"enabled": True},
    "zero_optimization": {"stage": 2},
}
print(audit_deepspeed_config(config, 4))
# 输出: {'effective_batch': 128, 'sharded_states': ['optimizer', 'gradients'], 'fp16': True}
invalid = {**config, "zero_optimization": {
    "stage": 2, "offload_param": {"device": "cpu"}
}}
try:
    audit_deepspeed_config(invalid, 4)
except ValueError as exc:
    print(type(exc).__name__, str(exc))
    # 输出: ValueError parameter offload requires ZeRO stage 3
```

它只接受显式整数与布尔值，要求微批量和累积步数已给出；不支持集成框架的`auto`、全部字段推导和所有Offload组合，不代替官方解析器。`world_size`在此是数据并行组大小。审核通过只能证明这些字段不矛盾，不能证明CUDA、NCCL、显存或训练目标正确。

若确实需要把参数与优化器状态卸载到CPU，配置结构可写成下面这样，合并到完整配置的`zero_optimization`字段，而不是把这份片段当作独立完整实验：

```json
{
  "zero_optimization": {
    "stage": 3,
    "offload_optimizer": {"device": "cpu"},
    "offload_param": {"device": "cpu"}
  }
}
```

先从可运行的原生训练或Stage0建立基线；优化器状态大才试Stage1，梯度也大再试Stage2，参数副本仍放不下再评估Stage3，最后按需求考虑Offload。Stage3初始化本身也可能瞬时放不下完整模型，需要对应的分片初始化方法。不能仅凭这个JSON保证任意模型都能初始化。

## 6. 保存权重和恢复训练不是同一件事

模型权重能让你重新做预测，但优化器已经积累了什么历史、下一次学习率是多少、数据读到哪里，并不会仅靠权重自动恢复。分片训练还增加一个问题：每个rank可能只持有训练状态的一部分，因此不能只让rank0保存自己的文件后就宣布检查点完整。

下面是嵌入训练程序的接口片段，不是可单独运行的脚本。应在一致的更新边界，让所有rank共同调用；`step`与`epoch`必须取真实计数，`run_dir`应为本次实验的新目录，避免覆盖别的实验。

```python
# 前提: engine已初始化，所有rank的step/epoch/tag一致，且在安全更新边界。
tag = f"global_step{step}"
engine.save_checkpoint(
    save_dir=run_dir,
    tag=tag,
    client_state={"epoch": epoch, "global_step": step},
)
# 状态变化: 各rank保存自己的检查点状态；不得把调用包在rank==0条件里。

# 恢复阶段: resume_engine由相同模型与兼容配置重新初始化。
# ZeRO-3不能直接在刚保存的已分片engine上原地立刻load。
load_path, client_state = resume_engine.load_checkpoint(
    load_dir=run_dir, tag=tag,
)
if load_path is None:
    raise RuntimeError("检查点未成功加载，停止而不是假装续训")
# 结果: load_path指向加载路径；client_state含业务保存的进度。
# 应用还需据此恢复数据读取位置；保存epoch不等于自动恢复DataLoader。
```

完整恢复方案还需核对模型结构、配置、并行组和分片策略的兼容性，以及优化器、调度器、精度状态、随机状态和采样进度。上面的`client_state`只演示两个字段，不声称已实现精确断点续训。随机状态和数据进度可能是rank相关的，必须明确由框架还是应用保存与恢复；不能把rank0的一份随机状态机械复制给所有rank。

验收时先检查加载返回值，再用固定输入核对保存前后的输出，并比较恢复后的下一次更新与不中断基线。允许合理浮点容差；只有输出相同不能证明优化器和数据位置恢复正确。

部署时需要完整可加载权重，不一定需要训练分片目录。ZeRO-3下普通`state_dict`可能含分片占位信息，应按官方流程聚合16位权重，或用检查点提供的`zero_to_fp32.py`等导出工具恢复完整权重。聚合需要足够CPU/GPU内存，多个检查点文件本身不是损坏迹象；跨world size恢复也不能默认任意兼容。

> [!question] 理解检查
> 恢复后固定输入预测相同，但后续loss轨迹立刻分叉，应该只怀疑权重保存错了吗？

> [!answer]- 展开答案
> 不应只查权重。还要检查优化器历史、学习率、缩放器、随机状态及数据位置；它们可能不影响当前预测，却会改变下一次训练更新。预测复现与训练续接是两层验收。

## 7. 到底更快，还是只是终于放得下

先做四组：FP32、AMP、AMP加累积、两GPU DDP。固定模型、初始参数、数据、训练目标和有效批量，再单独改变系统策略。之后比较DDP、DeepSpeed Stage0、Stage2；只有容量需要时加Stage3及一种有理由的Offload。不是每个项目都必须开最高Stage。

公平对照要控制处理样本或有效Token数量、实际更新次数、学习率、精度、硬件、数据加载、激活重算和编译选项。若无法同时固定，就明确说明哪个变量不同，不把混合变化全部归功于DeepSpeed。单独记录初始化、首次编译、缓存预热；稳态计时边界要等待CUDA任务完成。

|记录|计算口径|避免的误判|
|---|---|---|
|样本吞吐|实际处理样本数/稳态秒数|把不同大小的“步”直接比较|
|Token吞吐|非填充有效Token数/稳态秒数|长padding被当成有效工作|
|更新延迟|稳态秒数/实际更新次数|micro step当optimizer step|
|峰值已分配显存|`max_memory_allocated`|忽略活跃张量峰值|
|峰值保留显存|`max_memory_reserved`|把缓存保留量直接等同活跃使用|
|验证指标曲线|按已处理样本及时间分别画|速度提升实际来自少做训练|

多卡吞吐用全局实际计数，并覆盖最慢rank完成的时间；不要把rank0局部样本数当成全局数，也不要把同样的全局计数在各rank重复相加。`nvidia-smi`的一次截图不是精确峰值测量。

```python
def samples_per_second(samples, elapsed_seconds):
    if elapsed_seconds <= 0:
        raise ValueError("elapsed_seconds must be positive")
    return samples / elapsed_seconds

print(samples_per_second(12_800, 100.0))  # 输出: 128.0
# 结果: 只是单位换算；计数和计时是否公平仍需实验设计保证。
```

如果小模型单GPU用了DeepSpeed反而慢，这是有效结果：系统开销可能超过收益。如果Offload降低了吞吐，却让原先完全无法训练的任务能运行，它提供的是容量收益，不要改写成加速收益。

## 8. 最后沿失败顺序检查一次

1. GPU不可见：硬件/驱动/容器 → PyTorch CUDA → DeepSpeed扩展，先找第一层失败。
2. 扩展编译失败：保存PyTorch、CUDA构建、Toolkit、编译器和DeepSpeed版本，不用连续重装覆盖证据。
3. OOM：记录初始化、前向、反向或更新阶段，一次只改微批量、输入长度、激活重算、精度或分片中的一项。
4. NCCL超时：查最早退出/异常的rank、各rank步数和通信分支，再查网络接口与端口。
5. Loss异常：检查数据、标签、掩码、分母、学习率与精度；随机标签示例不下降并不等于Engine失败。
6. 费用失控：保存必要检查点、配置、日志后停止或释放实例，检查控制台与计费状态；断开SSH不会自动停机。

最终实验记录应能回答：分片了哪些状态，显存减少多少，通信或I/O付出多少，是否改善容量、吞吐及真实任务效果。只留下“跑通了”和一张显存截图，还不能支持这些结论。

## 参考依据与验证边界

- [PyTorch AMP](https://docs.pytorch.org/docs/2.14/notes/amp_examples.html)
- [PyTorch DDP](https://docs.pytorch.org/docs/2.14/generated/torch.nn.parallel.DistributedDataParallel.html)
- [DeepSpeed入门与配置入口](https://www.deepspeed.ai/getting-started/)
- [DeepSpeed检查点说明](https://deepspeed.readthedocs.io/en/latest/model-checkpointing.html)

本篇CPU梯度等价实验已在本机执行；GPU、DDP、DeepSpeed训练和检查点恢复未实际运行。接口静态核对不替代目标环境验证，数值与吞吐不能提前伪造。

混合并行分工、64卡批量与MFU单位进一步见[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/00-并行策略与训练效率知识笔记|00-并行策略与训练效率知识笔记]]和[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/03-64张卡怎样分工：从并行组到有效吞吐|03-64张卡怎样分工：从并行组到有效吞吐]]。
