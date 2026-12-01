---
title: "PyTorch、训练与实验复现（PyTorch, Training, and Reproducibility）"
tags:
  - data-science/terminology
status: published
c_teacher_version: "1.0"
detail_level: recall-guide
created: 2026-09-29
updated: 2026-09-29
---
# PyTorch、训练与实验复现（PyTorch, Training, and Reproducibility）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

适合已经接触过相关技术、需要恢复功能与操作思路的读者。前置是基本 Python 阅读能力；先读每节的场景与机制，再推演最小示例，完整实现沿小节末尾的详细笔记链接继续学习。

完整概念与逐步讲义见[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/张量形状与数据批次/00-张量形状与数据批次知识笔记|张量形状与数据批次]]及[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/00-神经网络学习与训练验证知识笔记|神经网络学习与训练验证]]。

## PyTorch 设备、驱动与 CUDA（PyTorch Device, Driver, and CUDA）

- `torch.device` 描述张量（Tensor）和模型要使用的计算设备；创建数据或显式迁移时才实际选择设备。参与同一次运算的张量通常必须位于兼容设备。
- NVIDIA 驱动（NVIDIA Driver）负责操作系统与 GPU 通信；CUDA 运行时（CUDA Runtime）提供 GPU 计算库；PyTorch 安装包需要与驱动能力和平台兼容。系统安装了 CUDA Toolkit，不代表当前 PyTorch 构建一定支持 CUDA。

排查顺序是“当前 PyTorch 能否访问设备 → 模型在哪 → 输入在哪 → 运算是否受支持”。设备对象只是位置描述，不会搬运已经存在的模型。

```python
# 简化真实代码：已 import torch，model 为已创建的模型。
device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
model = model.to(device)
x = torch.ones(2, 3, device=device)
# 结果：model 和 x 位于同一设备；x.shape == (2, 3)
# 此选择未启用 Apple MPS；CUDA 不可用时回退 CPU。
```

张量`x.to(device)`需接住返回值；`Module.to()`会迁移参数与已注册缓冲区并返回模块本身，不会自动移动外部标签、数据集或所有普通属性。MPS、CUDA 和 CPU 的可用算子及精度支持也可能不同。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/01-张量形状、运算与存储|PyTorch 张量基础（PyTorch Tensor Fundamentals）]]、[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/00-可复现工程与验证知识笔记|Git、Linux 与 GPU 工程环境（Git, Linux, and GPU Environments）]]。

## 性能计时与基准测试（Timing and Benchmarking）

- 短代码计时优先使用单调时钟（Monotonic Clock），例如 `time.perf_counter()`，避免系统时间校准造成倒退。
- 首次运行可能包含导入、内核编译、缓存填充和内存分配，因此需要预热（Warm-up）；GPU 操作通常异步提交，计时前后需要同步，否则测到的主要是任务提交时间。
- 单次测量受调度、缓存和后台任务影响，应重复多次报告中位数或分位数。

计时的对象应包括你真正关心的阶段。端到端延迟包含排队和数据传输；单个算子的耗时不能代替用户看到的总耗时。

```python
# 简化真实代码：已 import torch, time；model/x 位于同一 CUDA 设备，已预热。
torch.cuda.synchronize(device=x.device)
start = time.perf_counter()
with torch.no_grad():
    result = model(x)
torch.cuda.synchronize(device=x.device)  # 等待实际计算设备上的 GPU 工作完成
elapsed = time.perf_counter() - start
# 结果：elapsed 是本次前向墙钟秒数，随硬件和输入变化。
```

不要为 CPU 或 MPS 直接照搬 CUDA 同步调用。重复测量时固定输入规模、模型模式和设备，并说明是否包含传输。

详细学习：[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/03-TensorRT：从模型图到硬件执行计划|TensorRT Engine、INT8 校准与基准测试（TensorRT Engines, INT8 Calibration, and Benchmarking）]]。

## 张量、形状、数据类型与设备（Tensor, Shape, Dtype, and Device）

- 张量（Tensor）是带形状（Shape）、数据类型（Dtype）和设备（Device）的多维数组。形状记录各轴大小，轴的语义由数据约定决定；数据类型影响精度、内存和可用运算，设备决定执行位置。
- 模型输入的批次维、序列维和特征维必须与层的接口契约一致；形状能广播（Broadcasting）不代表语义一定正确。

shape 相同也可能对应不同轴含义。图像常用 NCHW，文本隐藏表示常用批次、序列、特征；改变形状前先说清每个轴。

```python
# 简化真实代码：已 import torch；本例约定第0轴是两个样本，第1轴是三个特征。
x = torch.arange(6, dtype=torch.float32).reshape(2, 3)
mean = x.mean(dim=1)
print(mean.tolist())  # 期望输出: [1.0, 4.0]
# 状态：沿特征轴聚合，shape 从 (2, 3) 变为 (2,)。
```

`reshape` 改变元素组织，`transpose` 交换轴；两者不能只看最终尺寸就互相替代。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/01-张量形状、运算与存储|PyTorch 张量基础（PyTorch Tensor Fundamentals）]]。

## Dataset、DataLoader 与 Batch（Dataset, DataLoader, and Batch）

- 映射式Dataset定义如何按索引/键取样本；IterableDataset定义如何迭代产生样本，适合流式来源。DataLoader按配置组织采样、批次、工作进程和collate_fn；不规则样本不会仅因为交给它就自动得到正确填充。
- 对可交换的独立训练样本通常打乱；时间序列、状态连续或流式训练按任务保留必要顺序。验证通常保持稳定顺序以便对应预测与标签。可变长度文本必须填充、截断或通过自定义组批逻辑处理。

映射式Dataset像“按编号取样本”的柜台，DataLoader像“每次取若干样本并组装”的搬运者；这个类比不覆盖流式Dataset。多进程读取IterableDataset时，各Worker需正确分片以避免重复；其drop_last可作用于每个Worker的尾批，不能直接套用单流尾批数量。[PyTorch数据加载说明](https://docs.pytorch.org/docs/2.15/data.html#dataset-types)打乱不会改变样本内容，collate 才负责怎样把多个样本组合起来。

```python
# 简化真实代码：已 import torch，并导入 TensorDataset、DataLoader。
dataset = TensorDataset(torch.arange(5))
loader = DataLoader(dataset, batch_size=2, shuffle=False)
sizes = [batch[0].shape[0] for batch in loader]
print(sizes)  # 期望输出: [2, 2, 1]
# 结果：默认不丢掉末尾不足 2 个样本的批次。
```

若默认组批遇到不同长度张量而失败，首先检查样本形状与 collate_fn，不应通过随意删除样本来解决。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/04-训练、验证与工程入口|PyTorch 训练与评估循环（PyTorch Training and Evaluation Loops）]]。

## 训练、验证与测试流程（Training, Validation, and Testing Flow）

- 训练集更新参数；验证集用于选择超参数、阈值和最佳检查点；测试集用于方案固定后的独立评估，不能反复据此调参；代表性、泄漏、样本依赖与分布变化仍影响估计，名为“测试集”不自动保证无偏。
- 标准训练步骤是前向传播（Forward Pass）→ 计算损失（Loss）→ 清空旧梯度 → 反向传播（Backward Pass）→ 优化器更新（Optimizer Step）。

普通训练中，backward把梯度累加到参与图且需要梯度的叶子参数的`.grad`；未参与计算的参数不一定得到梯度，中间非叶子张量也不默认保留`.grad`。优化器才根据相应梯度和自身规则更新参数。所以清梯度、反向、更新分别承担不同职责。

```python
# 简化真实代码：model、optimizer、loss_fn 与同设备 x/y 已准备好。
model.train()
optimizer.zero_grad()  # 普通单批更新前清旧梯度；梯度累积时另行控制
prediction = model(x)
loss = loss_fn(prediction, y)
loss.backward()
optimizer.step()
# 状态变化：backward 写入梯度；step 改变参数及优化器状态。
# 结果：loss 为本批损失张量，数值取决于数据与当前权重。
```

这里清梯度放在前向之前，和“计算损失后、反向之前清空”在普通训练中都可行；关键是不能在梯度累积尚未完成时清掉需要保留的梯度。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/04-训练、验证与工程入口|PyTorch 训练与评估循环（PyTorch Training and Evaluation Loops）]]。

## train()、eval() 与梯度控制（Training Mode, Evaluation Mode, and Gradient Control）

- `model.train()` 和 `model.eval()` 切换模块行为，主要影响 Dropout、BatchNorm 等层；它们不会自动开启或关闭梯度。
- `torch.no_grad()`与`torch.inference_mode()`都可关闭反向图记录，后者还有更严格的张量使用限制，不能把两者当无条件可互换；验证通常同时使用`eval()`与适合的无梯度上下文。

Dropout 的随机屏蔽和 BatchNorm 的统计量行为由模块模式控制；计算图记录由梯度上下文控制。验证需要同时考虑两者。

```python
# 简化真实代码：已 import torch，model/x 已准备好。
model.eval()
with torch.no_grad():
    prediction = model(x)
# 结果：模块处于评估模式，本次前向不记录反向图；没有更新模型参数。
# 恢复训练前还要 model.train()。
```

`eval()` 不会自动加载最佳检查点；那是另一个显式加载步骤。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/04-训练、验证与工程入口|PyTorch 训练与评估循环（PyTorch Training and Evaluation Loops）]]。

## 可复现性、泛化与数据问题（Reproducibility, Generalization, and Data Problems）

- 随机种子（Random Seed）控制部分随机源，但不同硬件、并行执行和非确定性算子仍可能造成差异，因此“设种子”不等于字节级完全复现。
- 欠拟合（Underfitting）表现为训练与验证都差；过拟合（Overfitting）表现为训练持续改善而验证恶化；数据泄漏（Data Leakage）让模型在训练时接触本不该看到的验证或测试信息。
- 类别不平衡需要结合 Precision、Recall、F1、分层划分、加权损失或重采样处理，不能只看 Accuracy。

先比较训练与验证曲线，再判断是否该换模型：两边都差先查数据、目标和优化；训练好而验证差先查划分、容量、正则化和分布差异。只设随机种子不足以排除这些问题。记录数据版本、划分、依赖、设备、种子和指标实现，才有可比较的实验。

```python
# 示例结果来自人为构造，用于识别模式，不是实际训练报告。
train_loss = [0.8, 0.4, 0.1]
valid_loss = [0.9, 0.6, 0.8]
best_epoch = min(range(len(valid_loss)), key=valid_loss.__getitem__) + 1
print(best_epoch)  # 输出: 2；最后一轮训练更好但验证反而恶化。
```

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/06-泛化诊断与正则化|模型欠拟合、过拟合与泛化（Model Underfitting, Overfitting, and Generalization）]]、[[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/机器学习任务与实验设计/02-实验分数怎样才可信：时间、状态与对照|实验流程与数据泄漏（Experimental Workflow and Data Leakage）]]。

## 典型项目模型追问（Common Project-model Questions）
### BP 网络与 MNIST（BP Network and MNIST）
- **原理**：全连接层产生 logits，损失函数衡量预测与标签差异，反向传播依据链式法则计算梯度。
- **思考：为什么保存验证集最佳模型，而不是最后一轮模型？**
- **判断依据：**最后一轮可能已经过拟合；按预先定义的验证指标保存最佳检查点，能把模型选择与测试集隔离。
- **相关笔记**：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/03-用NumPy验证神经网络学习|03-基于 NumPy 的三层 BP 神经网络（Three-layer BP Neural Network with NumPy）]]。

### AlexNet、ResNet 与迁移学习（AlexNet, ResNet, and Transfer Learning）
- **原理**：卷积提取局部共享特征，池化或步幅压缩空间；残差连接让网络学习残差映射并提供更直接的梯度路径；迁移学习复用预训练表征。
- **思考：冻结主干和微调主干如何选择？**
- **判断依据：**数据少、领域相近或算力有限时先冻结主干，只训练分类头；数据更多、领域差异较大时逐步解冻并使用较小学习率，同时监控过拟合和灾难性遗忘。
- **相关笔记**：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN骨干结构与取舍/01-从早期分类网络到深层与多尺度特征#2. 图片变复杂以后：AlexNet|02-AlexNet 与大规模 GPU 视觉训练（AlexNet and Large-scale GPU Vision Training）]]、[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN骨干结构与取舍/02-深层网络怎样保留与复用信息|05-ResNet 残差学习与快捷连接（ResNet Residual Learning and Shortcut Connections）]]。

### 语言建模与生成策略（Language Modeling and Decoding）
- **原理**：因果语言模型根据此前 Token 预测下一个 Token。Greedy 每步选最高概率；Temperature 调整分布尖锐度；Top-k 和 Top-p 限制候选集合。
- **思考：为什么生成会重复？**
- **判断依据：**模型可能进入高概率循环，过低 Temperature 或过窄候选集合会加剧确定性重复；训练数据、上下文和停止条件也有影响。可调整采样、重复惩罚、停止序列，并检查提示与模型能力。
- **相关笔记**：[[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/05-Transformer 语言模型（Transformer Language Model）|05-Transformer 语言模型（Transformer Language Model）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|02-Hugging Face Transformers（Hugging Face Transformers）]]。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]。

## Hugging Face Trainer（Hugging Face Trainer）

- `Trainer` 封装批处理、前向、损失、反向、优化、评估、保存和分布式训练。它减少样板代码，但用户仍需理解数据整理、模型输出契约、指标、检查点和训练参数。

Trainer 是训练循环的组织者：接收模型、训练参数、数据集、组批函数和指标回调，输出训练状态、评测结果与保存制品。它不会替你决定标签是否正确或数据是否泄漏。

```python
# 简化真实代码：已导入 Trainer；model、args、train_set、valid_set 已准备好。
trainer = Trainer(model=model, args=args,
                  train_dataset=train_set, eval_dataset=valid_set)
# 定义结果：得到训练管理对象；尚未训练，未更新模型权重。
# 执行 trainer.train() 才会训练并可能写检查点，耗时与资源由任务决定。
```

`args` 是 TrainingArguments 实例，控制批次、学习率、保存与评估策略；不同任务还要提供数据整理和指标逻辑。详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|02-Hugging Face Transformers（Hugging Face Transformers）]]。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|Hugging Face Transformers（Hugging Face Transformers）]]。

## 论文阅读与实验复现（Paper Reading and Experiment Reproduction）

- 先明确研究问题、基线、核心方法、假设和主要结论，再读公式与实现细节。
- 区分论文报告配置与代码仓库默认配置；记录数据版本、随机种子、硬件、依赖、指标计算和偏差。
- 复现失败也要报告与论文的差异和排查证据，不能只挑选成功结果。

详细学习：[[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/机器学习任务与实验设计/02-实验分数怎样才可信：时间、状态与对照|实验流程与数据泄漏（Experimental Workflow and Data Leakage）]]。

深入资料：[Hugging Face Trainer](https://huggingface.co/docs/transformers/trainer)。

## 复习与推演（Recall and Walkthrough）

> [!question] 1. 安装 CUDA Toolkit 就能保证 PyTorch 使用 GPU 吗？

> [!answer]- 参考答案
> 不能。还需兼容硬件、驱动和支持 CUDA 的 PyTorch 构建。

> [!question] 2. 为什么 GPU 计时需要同步？

> [!answer]- 参考答案
> GPU 工作可能异步提交；不等待完成可能只测到提交耗时。

> [!question] 3. Dataset 与 DataLoader 如何分工？

> [!answer]- 参考答案
> 前者定义取单个样本，后者组织批次、采样顺序和组批。

> [!question] 4. backward 和 step 分别改变什么？

> [!answer]- 参考答案
> backward 计算损失对参数的导数并累加到 `.grad`，此时参数本身还没更新；step 才使用梯度改变参数。比如普通 SGD 下参数为 2、梯度为 3、学习率为 0.1，step 后参数为 1.7；带动量等优化器还会更新自己的状态。

> [!question] 5. eval 是否关闭自动微分？

> [!answer]- 参考答案
> 不关闭。`eval()` 改变 Dropout、BatchNorm 等层的行为；`no_grad()` / `inference_mode()` 才控制这次运算是否记录反向图。因此只写 `eval()` 仍可能占用计算图内存，只写 `no_grad()` 却可能仍在随机丢弃神经元。

> [!question] 6. 最后一轮训练损失最低，为什么不一定保存它？

> [!answer]- 参考答案
> 验证可能已恶化；模型选择应依据事先定义的验证标准。

> [!question] 7. Trainer 能否替代对训练流程的理解？

> [!answer]- 参考答案
> 不能。它封装执行流程，但数据契约、指标、划分和超参数仍由使用者负责。

> [!question] 8. 设随机种子能保证跨硬件结果完全相同吗？

> [!answer]- 参考答案
> 不能；还要考虑算子、并行顺序、依赖和硬件差异，记录复现条件。

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|图谱导航]]

核对依据（2026-09-29）：[PyTorch 训练流程](https://docs.pytorch.org/tutorials/beginner/basics/optimization_tutorial.html)、[Transformers Trainer](https://huggingface.co/docs/transformers/main_classes/trainer)。用于核对本篇相关职责与简化调用，不表示覆盖所有版本和部署环境。
