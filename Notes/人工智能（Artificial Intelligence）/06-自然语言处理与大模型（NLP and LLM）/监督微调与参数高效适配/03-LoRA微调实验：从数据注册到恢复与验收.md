---
title: LoRA微调实验：从数据注册到恢复与验收
status: approved_new_library
created: 2026-10-16
tags:
  - nlp/sft-practice
  - learning-tree/knowledge
---
# LoRA微调实验：从数据注册到恢复与验收

## 0. 训练结束之后，怎样证明拿到的是可用产物

仍用“纸箱挡住通道”的教学场景：输入已核实的检查事实，模型输出简短整改建议，不编造法规、责任人或处罚金额。前两篇分别解决“学什么”和“改哪些参数”，本篇把它们接成一次可追溯实验。

先看全程：准备任务合同和独立案例 → 保存未微调基线 → 注册训练数据 → 短训练检查链路 → 正式小实验 → 重载适配器 → 同条件评测 → 必要时合并导出。最后一个箭头不是自动上线，验收失败就保留记录并诊断。

**LLaMA-Factory**是组织模型加载、数据转换、训练和导出的工具。它替你连接许多框架接口，不替你判断示范答案是否正确。命令行入口叫 `llamafactory-cli`，训练配置决定它读什么、改什么、保存在哪里。

学习位置：先理解 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/01-SFT：从示范回答到可验证的学习|示范数据与回答损失]] 和 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/02-参数高效适配：从冻结基座到LoRA与软提示|LoRA的增量与冻结]]。本篇只解释实验必需的批量和精度概念，不要求先掌握多机训练。

> [!warning] 实验范围
> 以下外部安装、模型加载、GPU训练与导出没有在本机执行。命令用于受控的Linux + NVIDIA GPU实验环境；先审核模型许可、数据授权和费用预算。macOS可以准备数据，但本配置不是MPS训练配置。教学案例不是实际消防执法意见，也不是用户实习成果。

## 1. 先固定实验身份，再开始花GPU时间

假设今天训练有改善，明天却复现不了。可能不是算法神秘，而是模型文件、Tokenizer、模板或训练工具版本已经变了。**实验身份**就是把这些输入固定下来，让以后知道到底比较了什么。

在独立虚拟环境和新的工作目录中准备工具；下面是需要你主动执行的安装步骤，不会因为阅读笔记而执行：

```bash
nvidia-smi
# 输出模式：GPU型号、驱动、显存占用；失败先检查驱动/设备可见性。

git clone https://github.com/hiyouga/LlamaFactory.git
cd LlamaFactory
git rev-parse HEAD
# 结果：克隆工具仓库并打印实际提交ID；把ID记入实验记录。

python -m pip install -e '.[torch,metrics]'
llamafactory-cli version
# 副作用：安装依赖；输出工具版本。依赖和CUDA兼容性需按固定提交要求检查。
```

克隆默认分支只是取得代码，**记录提交ID并保留该版本**才让后续有依据。另存Python、PyTorch、CUDA与依赖锁定信息，不只写“最新版”。模型也尽量使用已审核的本地完整快照，并记录来源revision和文件哈希；不要把可变的远端名称当作精确版本。

本文沿用小规模 `Qwen/Qwen2.5-0.5B-Instruct` 的教学思路，示例把已准备的本地快照放在 `models/qwen2.5-0.5b-instruct/`。这个路径是实验目录约定，需自行替换或准备。它不是效果推荐，也不保证任意机器能运行。

2026-10-16核对时，官方示例已以Qwen3为主，旧qwen2示例路径不再可用。下文是自包含的教学配置；执行前检查固定提交仍支持相应模型、`qwen`模板及各字段。不要把Qwen3的模板直接套到Qwen2.5。参考：[官方示例入口](https://github.com/hiyouga/LlamaFactory/blob/main/examples/README.md)。

建议在仓库工作目录中保留以下实验文件：

```text
experiment_data/
  dataset_info.json      # 注册名 → 数据文件与字段映射
  fire_sft.json          # 审核后的训练示范
  fire_eval.json         # 独立验证案例，不与训练按行随机混切
train_fire_smoke.yaml
train_fire_run001.yaml
merge_fire_run001.yaml
models/qwen2.5-0.5b-instruct/
outputs/                # 每次实验使用新的子目录
```

实验记录另存：任务合同、数据版本/案例分组、工具提交、模型哈希、模板、配置、生成参数、逐题基线与评分规则。涉及敏感事实时，使用受控存储和脱敏ID，不能把原始材料写进公开仓库或外部日志平台。

### 1.1 将示例迁到Qwen2.5-3B时改什么

假设任务仍是根据检查事实写整改建议，只把小模型换成3B。首先写明选择`Qwen/Qwen2.5-3B-Instruct`，而不是含糊写“Qwen2.5-3B”：Base与Instruct的行为和输入约定不能混用。2026-11-05官方注册中该Instruct模型属于`qwen`模板组。[官方模型注册](https://github.com/hiyouga/LlamaFactory/blob/main/src/llamafactory/extras/constants.py)

不是只改一行模型名就结束。下列变化对应同一实验链上的不同对象：

|原示例对象|迁到3B时要做的事|为什么|
|---|---|---|
|0.5B本地模型快照|换成已准备且版本固定的3B-Instruct快照|Tokenizer、配置与权重必须配套|
|`template: qwen`|按固定工具版本核对，并抽查模板化样本|不套用Qwen3的模板，也不重复拼接角色标记|
|微批次、长度、精度|在可用设备上重新定界，保留有效标签|0.5B能运行不证明3B在相同资源下能运行|
|LoRA模块、r、学习率|检查命中模块和可训练参数，按预算比较|参数名称与保存对象决定实际学了什么|
|输出及推理配置|使用新的实验目录，推理指向3B基座与本次Adapter|旧0.5B的Adapter不能因为同系列就复用|

若已经准备好模型和数据，实际训练仍使用`llamafactory-cli train 配置文件.yaml`这一入口；官方允许命令后追加字段覆盖，因此必须保存最终生效配置，而不仅保存最初YAML。[官方训练入口](https://llamafactory.readthedocs.io/en/latest/getting_started/sft.html)。这里是迁移说明，没有另造已运行的3B实验，也没有下载或训练模型。

方法对比时保持任务、数据切分与评分一致，分别记录全参或LoRA的任务指标、旧能力、训练时间与峰值内存。不要把“全参更新自由度更大”改写成“全参一定更好”，也不要把LoRA适配器较小改写成整个训练只占很少内存。随后沿本篇的数据注册、冒烟、正式实验、重载与可选导出顺序执行；完成一个阶段，只能证明那个阶段的事实。

## 2. 数据是示范，注册表告诉工具怎样读它

工具不能凭文件名猜出哪一列是问题、哪一列是答案。`fire_sft.json`中的单条样本如下；这里只展示格式，不用这一条样本宣称训练有效：

```json
[
  {
    "instruction": "根据提供的事实给出简短整改建议；不补充未提供的法规或处罚。",
    "input": "已核实：通道内堆放纸箱，影响人员通行。",
    "output": "清理通道内纸箱，恢复通行，并复查通道是否保持畅通。"
  }
]
```

`instruction`说明任务，`input`提供本次事实，`output`是希望模型学习的回答。这里采用**Alpaca格式**：它是字段组织约定，不是另一个模型。多轮对话可用框架支持的ShareGPT格式，但角色映射、历史回答是否计入损失也要检查，不能只换文件后缀。

在独立的 `experiment_data/dataset_info.json` 中登记，避免覆盖仓库原有注册表：

```json
{
  "fire_sft": {
    "file_name": "fire_sft.json",
    "formatting": "alpaca",
    "columns": {
      "prompt": "instruction",
      "query": "input",
      "response": "output"
    }
  },
  "fire_eval": {
    "file_name": "fire_eval.json",
    "formatting": "alpaca",
    "columns": {
      "prompt": "instruction",
      "query": "input",
      "response": "output"
    }
  }
}
```

训练配置写 `dataset: fire_sft`，工具先查注册表，再打开相对于数据目录的文件，最后把三列转成模型需要的对话序列。注册名不是磁盘文件名，`prompt/query/response`是框架职责名，右侧才是实际字段。这个区别能解释很多“文件明明在却找不到数据”的错误。[官方数据格式](https://github.com/hiyouga/LlamaFactory/blob/main/data/README.md)规定了对应关系。

先检查语法：

```bash
python -m json.tool experiment_data/dataset_info.json >/dev/null
python -m json.tool experiment_data/fire_sft.json >/dev/null
python -m json.tool experiment_data/fire_eval.json >/dev/null
# 输出：成功无正文、退出码0；失败显示位置。这只检查JSON，不证明字段/答案正确。
```

再检查：回答非空且有依据，训练与验证不共享案例，模板没有重复拼接角色标记；抽查模板化后的Token与labels，确认回答没有全部被截断或标成忽略。不要把字符串长度当作Token长度。

> [!question] 理解检查
> JSON语法正确，训练也能开始，但所有回答位置都被截掉了。注册成功能否证明模型在学整改建议？

> [!answer]- 参考答案
> 不能。注册解决“读哪个文件、哪列承担什么职责”；模板、分词、截断和标签掩码决定实际学习目标。应查看转换后的样本及有效监督Token数量。

## 3. 先用短实验验证训练链路

**冒烟测试（Smoke Test）**是小规模地检查整条链路能否走通。它回答“数据、模型、反向、保存能不能接起来”，不是“模型能否可靠处理新案例”。

将以下配置保存为 `train_fire_smoke.yaml`，并使用尚不存在的输出目录：

```yaml
model_name_or_path: models/qwen2.5-0.5b-instruct
stage: sft
do_train: true
finetuning_type: lora
lora_rank: 8
lora_target: all

dataset_dir: experiment_data
dataset: fire_sft
template: qwen
cutoff_len: 512
max_samples: 32

output_dir: outputs/fire-smoke-001
overwrite_output_dir: false
save_only_model: false
report_to: none
per_device_train_batch_size: 1
gradient_accumulation_steps: 8
learning_rate: 5.0e-5
max_steps: 20
logging_steps: 5
save_steps: 20
fp16: true
```

先跟着数据走一遍，而不是背参数表：

1. `model_name_or_path`加载已固定的基座；`stage: sft`选监督目标，`finetuning_type: lora`决定更新方式。`lora_target: all`让工具匹配其支持的线性层范围，必须查看实际命中与可训练参数，不能想当然等于每个参数。
2. 注册名找出数据，`template`组织对话，`cutoff_len`限制模板化后的Token长度。若建议落在末尾被截掉，调小长度虽然省内存，却可能破坏任务。
3. 每卡一次送入1条样本，累积8次微批次的梯度后再更新。**微批次（Micro Batch）**是一次前后向处理的量；**梯度累积（Gradient Accumulation）**是暂存多次梯度再更新参数。普通单卡、不考虑尾批与打包差异时，每次更新约涉及8条样本。
4. `max_steps: 20`是优化器更新20次，不是只看20条样本；少量样本可能被重复遍历。`max_samples`限制读取上限，不会自动补足32条，也不防止过拟合。
5. `fp16`启用相应混合精度路径，不是把所有状态都强制半精度。需要匹配硬件与实现；若改用BF16，先核对支持并关闭FP16，不能无依据同时开两个。损失缩放等完整原理留给训练系统专题。
6. 每5步记录、20步保存；`save_only_model: false`要求保留用于恢复的训练状态，仍需查实际文件。`report_to: none`避免默认向外部追踪服务汇报，不代表所有日志天然无敏感信息。

```bash
# 在新实验启动前人工确认输出目录不存在；不要用覆盖选项绕过冲突。
CUDA_VISIBLE_DEVICES=0 llamafactory-cli train train_fire_smoke.yaml
# 副作用：占用所选GPU，读取数据与模型，生成日志、训练检查点和适配产物。
# 输出模式：更新步推进、有限数loss及保存记录；没有预设“应下降到0.1”。
```

从日志和文件分别验收：数据条数合理、目标层匹配、有效监督Token存在、步数推进、loss不是NaN/Inf、适配参数确实可训练且发生更新，保存后能重载。**看到loss下降不等于上述每一项都自动成立。**

有效样本批量的简单估算是“每卡微批次 × 累积步数 × 数据并行副本数”；序列打包、尾批和可变回答长度还会改变每次更新实际看到的Token数。不要仅用一个batch数字比较训练强度。

> [!question] 理解检查
> 将微批次从2降为1、累积从4升为8，为什么可能省显存，却不保证训练行为完全一样？

> [!answer]- 参考答案
> 单次前后向激活减少，累计样本数可近似保持；但尾批、随机性、按Token归一化、批相关运算与数值误差可能不同。累积也不会把一条本身过长的样本变短。

## 4. 从能跑到有效：只改变可解释的变量

冒烟通过后，复制为新实验配置，去掉32条上限，换成审核后的真实训练集合；显式指定 `eval_dataset: fire_eval` 并按固定版本设置验证策略。验证案例在训练前就按案例分组划出，不能为追求高分不断改测试集。

正式实验按数据规模选择轮数或最大步数；若保留 `max_steps`，不要以为只改轮数就改变训练时长。每次新实验使用新的输出路径，记录完整配置和变更理由。一次先改一个主要变量，比如学习率，而不是同时换模型、模板、数据和r。

评测也要保持相同：未微调基座和适配后模型读同一独立输入，使用同一模板、系统提示、生成参数与评分规则。记录每例输出，至少分别统计：

- 格式：输出能否解析、必填字段是否齐全。
- 事实：是否添加输入里没有的责任人、法规编号或处罚。
- 任务：建议是否回应真正的问题，而不只是更流畅。
- 泛化：换说法、缺少关键事实、超出任务范围时怎样回应。
- 安全和回归：拒答边界及原有通用能力是否出现不可接受退化。

下面只演示把逐例审核结果汇总；它不是能自动理解全部消防事实的评分器：

```python
results = [
    {"format_ok": True, "fact_ok": True},
    {"format_ok": True, "fact_ok": False},
    {"format_ok": False, "fact_ok": True},
]
total = len(results)
joint_pass = sum(r["format_ok"] and r["fact_ok"] for r in results)
print(f"joint_pass={joint_pass}/{total}")  # 输出: joint_pass=1/3
# 结果：格式与事实同时通过的只有1例，不能用2/3格式通过率冒充任务总成功率。
```

训练loss衡量拟合目标Token，验证loss也不能完全替代生成任务评分。回归时先核对模板和数据，再比较步数、学习率或通用数据回放，不把“增大r”当防遗忘开关。

## 5. 保存的是增量，还是能从断点继续的状态

训练保存了小文件，我们先问用途。**适配器权重**用于恢复“基座加了怎样的调整”；**训练检查点（Training Checkpoint）**还要描述优化进度。两者可能同在一个目录，但不能只看目录叫checkpoint就认定完整。

|用途|需要的材料|缺失时会怎样|
|---|---|---|
|适配后推理|匹配基座、适配权重/配置、Tokenizer与模板|换同系列基座也可能形状不符或行为错误|
|从中断继续训练|以上材料加优化器、调度器、步数、随机状态及可恢复的数据进度|重新建优化器是新一段优化，不是原轨迹续跑|
|独立部署合并模型|完整合并权重、配置、Tokenizer和模板|仅有Adapter不能独立加载完整模型|

先用保存的检查点做一次受控恢复，核对起始步数、学习率、数据位置和后续保存，不能只看命令未报错。下面是已有可恢复检查点的示意路径，不保证你每次都生成这个步号：

```bash
CUDA_VISIBLE_DEVICES=0 llamafactory-cli train train_fire_run001.yaml     resume_from_checkpoint=outputs/fire-run001/checkpoint-100
# 副作用：继续同一实验，可能在该输出目录写入后续状态。
# 验收：读取checkpoint-100的训练状态，日志不无故从0步重启。
# 事先核对模型、配置和数据未变，并保留原检查点；不要开启覆盖来“修复”恢复。
```

即使状态齐全，不同硬件、非确定性算子或数据加载方式仍可能妨碍逐位复现。这里要求可解释、可核对的恢复，不承诺任何环境完全一致。若只有Adapter，就明确记录“从适配权重新建优化器继续训练”。

## 6. 重载之后再决定要不要合并

训练进程中能生成，不代表别人拿到产物就能用。先结束对“内存里已经存在模型”的依赖，在独立加载流程中指定相同基座和Adapter，再使用训练时一致的Tokenizer与模板推理。

例如将下列内容保存为 `infer_fire_run001.yaml`：

```yaml
model_name_or_path: models/qwen2.5-0.5b-instruct
adapter_name_or_path: outputs/fire-run001
template: qwen
finetuning_type: lora
```

```bash
llamafactory-cli chat infer_fire_run001.yaml
# 输出模式：交互式加载并生成回答；仅用于重载探针，不代替固定测试集评测。
# 验收：加载的是目标Adapter而非仅基座；逐题比较仍固定生成配置。
```

LoRA合并把可合并的增量加进完整权重，方便不支持外挂Adapter的部署路径。这不是再次训练，也不能把软提示的参数包随意按LoRA公式合并。

将以下保存为 `merge_fire_run001.yaml`：

```yaml
model_name_or_path: models/qwen2.5-0.5b-instruct
adapter_name_or_path: outputs/fire-run001
template: qwen
finetuning_type: lora
export_dir: outputs/fire-merged-001
export_size: 2
export_device: cpu
export_legacy_format: false
```

`export_dir`是新的完整产物位置；`export_size`控制权重分片大小，不是新模型参数量；`export_device: cpu`需要足够主机内存，不能因为不用GPU就认为没有资源成本。

```bash
llamafactory-cli export merge_fire_run001.yaml
# 副作用：读取基座与适配权重，写完整合并模型；可能显著占用RAM和磁盘。
# 预期产物：完整权重分片及配置等；逐项检查Tokenizer/特殊Token是否完整。
```

本例使用未量化基座。官方合并路径明确警告不要把量化模型或`quantization_bit`直接用于该流程。QLoRA产物的导出应按其支持路径加载匹配基座与Adapter，不是把4-bit存储码直接加上浮点BA。[官方合并示例](https://github.com/hiyouga/LlamaFactory/blob/main/examples/merge_lora/qwen3_lora_sft.yaml)用于核对字段职责，不把其中Qwen3模型名混入本实验。

合并后用普通完整模型加载方式，**不再传Adapter路径**。比较同一输入上的logits或受控生成结果，按精度和实现设置误差容忍度，再检查任务评分。若连Adapter路径还必须提供，不能宣称已得到独立完整模型。原Adapter、基座标识与实验配置继续保留；部署转换不能替代训练证据。

> [!question] 理解检查
> 合并前后偶尔生成不同措辞，是否一定说明合并错了？

> [!answer]- 参考答案
> 不一定。先固定采样设置、模板与输入，并检查数值误差和logits；近似计算可改变接近的候选排序。但若基座版本、Tokenizer或参数加载错误，也会改变行为，不能用“数值误差”掩盖未核对的差异。

## 7. 失败时找第一个断点，不同时乱改五个参数

|症状|先看哪一层|下一步|
|---|---|---|
|数据集找不到|dataset_dir → 文件 → 注册名 → 格式/字段|按顺序核对，不能改模型来修路径|
|Adapter无法加载|基座版本、目标层/形状、库版本|再查Tokenizer和模板；不要随意换同系列模型|
|预处理进程被杀|主机RAM、一次性读取及worker数量|考虑分批/流式，不先认定GPU显存不够|
|加载模型时CUDA OOM|权重和加载临时副本|核对设备、精度、并行加载方式|
|前向/反向时CUDA OOM|微批次、长度、激活与工作区|先减微批次或长度；累积恢复近似有效批量|
|优化器更新时OOM|梯度、优化器状态与更新峰值|再考虑合适精度、QLoRA或状态分片|
|loss为NaN或没有有效学习|空答案、截断、掩码、乱码|再查学习率、dtype、损失缩放和梯度范数|
|生成格式不稳定|示范一致性、训练/推理模板、停止Token|核对生成设置，不能只加轮数|
|训练loss低、测试变差|案例泄漏、过拟合、分布与模板差异|固定评测，回看数据和单变量实验|

**梯度检查点（Gradient Checkpointing）**通过少存部分前向激活、反向时重新计算来换取内存；这是计算与内存的交换，不是免费提速。微批次/长度之后可按需尝试它、混合精度，再评估QLoRA、ZeRO或更大设备；每次只改可解释的变量。ZeRO是分片训练状态的策略，不会自动解决一条超长序列的全部激活问题。

数据总行数变多，不必然让每步GPU显存增加：若每步样本数和长度分布不变，主要变化可能是训练时间。全部读成Python对象却会增加RAM；先识别是哪种内存、在哪个阶段失败。

## 8. 带走一份能说明因果的实验记录

独立实践不要求把示例变成生产消防系统。选低风险、可人工判定的任务，交付八件事：

1. 输入、输出、信息不足时的处理与评分合同。
2. 至少正常、缺信息、超范围三类案例，以及按案例分组的训练/验证/测试版本。
3. 未微调基线的逐题输出和评分。
4. 冒烟的配置、日志和保存重载结果。
5. 正式实验的可训练参数、有效批量/Token、显存峰值、训练时间。
6. Adapter在相同测试条件下的逐题对比。
7. 如选择合并，提供不依赖Adapter的独立加载与一致性检查。
8. 一项改善、一项退化或尚未证明的能力，以及下次只改的一个变量。

> [!question] 综合迁移
> 新模型输出更像示范、loss更低，但它给缺信息案例补出了法规编号。是否通过验收？

> [!answer]- 参考答案
> 没有。它可能学会了风格，却违反事实边界。回查示范是否鼓励补全、拒答/缺信息样本是否充分，比较固定测试集上的事实和任务指标；不能用流畅或低loss替代安全与事实检查。

> [!question] 综合迁移
> 训练20步结束后只有Adapter权重，你能做什么，不能证明什么？

> [!answer]- 参考答案
> 可尝试与匹配基座重载推理，并进行独立评测；不能保证恢复原优化器轨迹，也不能据此证明泛化或上线效果。先补产物与训练状态检查，不虚构已经完成的验收。

## 参考资料

- [LLaMA-Factory官方仓库](https://github.com/hiyouga/LlamaFactory)
- [当前SFT示例：运行前核对固定提交](https://github.com/hiyouga/LlamaFactory/blob/main/examples/train_lora/qwen3_lora_sft.yaml)
- [PEFT检查点格式](https://huggingface.co/docs/peft/developer_guides/checkpoint)

