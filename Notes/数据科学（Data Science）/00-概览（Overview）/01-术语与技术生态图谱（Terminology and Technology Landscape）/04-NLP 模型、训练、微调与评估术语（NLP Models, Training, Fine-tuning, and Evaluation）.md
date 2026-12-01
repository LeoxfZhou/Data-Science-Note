---
title: NLP 模型、训练、微调与评估术语（NLP Models, Training, Fine-tuning, and Evaluation）
aliases:
  - NLP 模型训练术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - nlp/training
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-10-02
---
# NLP 模型、训练、微调与评估术语（NLP Models, Training, Fine-tuning, and Evaluation）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与主链路（Learning Goal and Main Flow）

这篇解释文本表示进入模型后，模型怎样学习、怎样适配任务以及怎样被验收。

```text
Token 表示
→ 模型前向传播
→ 预测与目标计算 Loss
→ 反向传播与参数更新
→ Checkpoint
→ 任务评估与误差分析
```

第一次必须掌握 Transformer、预训练、微调、SFT、PEFT/LoRA、Loss 与评估指标的职责区别。

需要完整原理时，可进入[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/00-SFT数据与训练目标知识笔记|SFT数据与目标]]及[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/00-LoRA知识笔记|LoRA知识笔记]]；本页保留术语定位，不替代训练讲义。

## 1. 从统计模型到神经序列模型（Model Families）

**重要度：工作常用。**

- **N-Gram**：用固定长度的局部历史估计下一个单位或序列概率，简单但长距离依赖弱。
- **隐马尔可夫模型（Hidden Markov Model, HMM）**：用隐藏状态和概率转移描述序列，常见于传统标注任务。
- **条件随机场（Conditional Random Field, CRF）**：直接建模标签序列的条件概率，可约束相邻标签关系。
- **循环神经网络（Recurrent Neural Network, RNN）**：按时间步复用网络并传递隐藏状态。
- **长短期记忆网络（Long Short-Term Memory, LSTM）**和**门控循环单元（Gated Recurrent Unit, GRU）**：用门控缓解普通 RNN 的长期依赖和梯度问题。
- **序列到序列（Sequence-to-Sequence, Seq2Seq）**：编码输入序列，再逐步解码输出序列。

这些模型没有“失效”；它们在小模型、低延迟、可控部署或特定序列结构中仍有价值。

### 1.1 模型架构与模型权重

- **模型架构（Model Architecture）**规定层、连接和计算过程，例如 Transformer Decoder。
- **模型权重（Model Weights）**是训练后学到的具体数值。同一具体结构可以有多套来自不同数据与训练过程的权重；同一架构家族还可通过层数、隐藏宽度等配置形成不同规模，不能把不同参数形状当成同一结构直接互换。

## 2. 注意力与 Transformer（Attention and Transformer）

**重要度：核心高频。**

### 2.1 问题场景与直觉

RNN 需要按顺序传递状态，较早信息要经过很多步才能影响后面。注意力让当前位置直接根据相关度读取序列中的其他位置；Transformer 把这种机制组织成可并行训练的网络。

```text
Token 表示
→ 生成 Query、Key、Value
→ Query 与 Key 计算相关度
→ 对 Value 加权汇总
→ 前馈网络与残差/归一化
→ 更有上下文的表示
```

- **查询（Query）**表示当前位置想找什么。
- **键（Key）**表示各位置可被匹配的特征。
- **值（Value）**表示匹配后真正取回的内容。
- **自注意力（Self-attention）**让同一序列内部位置互相读取。
- **多头注意力（Multi-head Attention）**让不同子空间学习不同关系。

Transformer 是架构，不等于 Hugging Face `transformers` 库，也不等于 scikit-learn 的 Transformer 接口。

### 2.2 Encoder、Decoder 与 Encoder-Decoder

- **编码器（Encoder）**适合得到双向上下文表示，常用于分类、标注和检索编码。
- **解码器（Decoder）**按已有前缀生成后续 Token，常用于生成式 LLM。
- **编码器-解码器（Encoder-Decoder）**先表示输入，再条件生成输出，常用于翻译和摘要。

架构选择由输入输出任务决定，不是模型大小排名。

### RNN 与 Transformer（RNN and Transformer）

- 循环神经网络（Recurrent Neural Network, RNN）按时间步递归更新隐藏状态，天然表达顺序，但长路径反向传播容易梯度消失或爆炸，且时间步依赖限制训练并行。
- Transformer 使用自注意力（Self-Attention）在掩码允许的位置之间建立直接依赖，并通过位置编码补充顺序信息；训练并行性更好，但标准全注意力的时间和注意力矩阵空间复杂度随序列长度近似为 $O(n^2)$。

> [!tip] 大白话理解（Plain-language Intuition）
> RNN 像按顺序传话，每一步都依赖上一人；Transformer 像让所有词同时查看相关词。后者更容易并行和捕捉远距离关系，但长文本中“所有人互相查看”会变得昂贵。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]。

### 用一次 Attention 恢复 Q、K、V 的职责

把 Query 当作“当前位置想找什么”的表示，Key 当作“各位置供匹配的特征”，Value 当作“最后要汇总的信息”。这是直觉说明，不表示向量中有人工指定的语义字段。Self-Attention 中三者来自同一输入，但投影矩阵通常不同，数值不必相等。

```python
# 简化真实代码：已 import torch；q、k、v 已完成线性投影。
# q/k: (B, L, D)，v: (B, L, Dv)；这里只展示单头、无 mask 的注意力。
scores = q @ k.transpose(-2, -1) / (q.shape[-1] ** 0.5)
weights = torch.softmax(scores, dim=-1)  # 结果: (B, L, L)，每行和约为 1。
context = weights @ v  # 结果: (B, L, Dv)，每个位置得到加权汇总。
```

生成模型还要在 softmax 前遮住未来位置；变长批次需要处理 padding。这里省略的是多头拆分、输出投影和 mask 实现，不是说真实模型可以忽略它们。详见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]。

### 稀疏专家与单 Token 计算

混合专家（MoE）在部分层放置多组前馈网络（FFN），路由器根据每个 Token 的隐藏向量选择少量专家，再加权合并成同宽输出。它增加总参数容量，但单 Token 只使用部分专家；不是把一句话交给多个完整聊天机器人。

要区分总参数、激活参数、专家总数和 Top-K。部署仍要存储或访问所有可能用到的专家；跨卡通信、负载失衡和小批次利用率可能抵消计算收益。路由数值例与容量诊断：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/长上下文与稀疏计算/03-参数很多却不全算：混合专家与路由|混合专家模型与稀疏路由（Mixture of Experts and Sparse Routing）]]。


## 3. 预训练与微调（Pretraining and Fine-tuning）

**重要度：核心高频。**

### 3.1 预训练（Pretraining）

预训练用大规模数据和自监督目标学习通用语言模式，输出基础模型权重。它成本高、范围广，不针对某个公司的具体标签或输出格式。

### 3.2 微调（Fine-tuning）

微调从已有权重出发，用目标任务数据继续训练，使模型适配领域、行为或格式。输入是基础模型和任务数据，输出是修改后的权重或附加适配参数。

```text
基础模型
    + 领域/指令数据
    ↓ 继续训练
适配后的模型或 Adapter
```

微调会改变模型参数；RAG 通常不改变模型权重，而是在推理时提供外部证据。

## 4. SFT、指令微调与对齐（SFT, Instruction Tuning, and Alignment）

**重要度：核心高频。**

- **监督微调（Supervised Fine-tuning, SFT）**：用输入—目标输出对训练模型模仿期望回答。
- **指令微调（Instruction Tuning）**：SFT 的常见形式，数据覆盖多种自然语言指令与回答。
- **对齐（Alignment）**：让模型行为更符合人类偏好、安全和任务约束的总目标。
- **基于人类反馈的强化学习（Reinforcement Learning from Human Feedback, RLHF）**：通过偏好数据、奖励模型与强化学习调整行为。
- **直接偏好优化（Direct Preference Optimization, DPO）**：直接从偏好对优化模型，省去显式奖励模型和在线强化学习环节。

对齐不能保证事实正确，也不能代替权限控制和输入安全。

### PPO、DPO、GRPO 与蒸馏：学习信号在哪里

近端策略优化（PPO）先采样回答、获得奖励，再用相对基线的优势更新策略；典型实现还训练预测回报的价值网络（Critic）。奖励模型评价好坏，Critic 预测回报，二者职责不同。

DPO 输入同提示的优选/劣选回答对和冻结参考策略，直接优化相对序列概率。GRPO 对同一问题生成一组回答，用组内奖励差构造优势，省掉独立 Critic，但没有省掉奖励或采样。蒸馏把教师输出或分布变成学生学习信号，不是复制教师内部思考。

先判断有可靠示范、偏好对还是可验证奖励，再选方法；奖励升高不保证事实正确率升高。公式、确定输出与边界：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/偏好优化与推理蒸馏/00-后训练目标与方法选择知识笔记|偏好优化、强化学习与推理蒸馏（Preference Optimization, Reinforcement Learning, and Reasoning Distillation）]]。


### SFT 数据、微调评测与 DeepSpeed（SFT Data, Fine-tuning Evaluation, and DeepSpeed）

- 监督微调（Supervised Fine-tuning, SFT）数据应包含清晰任务、输入和理想回答，去重、脱敏并控制模板一致性。训练/验证/测试按来源隔离，避免近重复泄漏。
- 微调前后必须在独立任务集比较质量、安全、格式遵循、遗忘、延迟和成本；训练 Loss 下降不等于实际应用提升。
- DeepSpeed 的 ZeRO 按阶段分片：Stage 1分片优化器状态，Stage 2再分片梯度，Stage 3进一步分片参数；不能把任一ZeRO配置都说成参数已分片。它降低相应状态的单卡内存负担，但不消除激活与通信缓冲，并增加通信、配置和恢复复杂度。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/02-训练系统验证：从梯度等价到DeepSpeed恢复|06-DeepSpeed 分布式训练、ZeRO 与性能评测（DeepSpeed Distributed Training, ZeRO, and Performance Evaluation）]]、[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/02-模型量化：从表示误差到容量与质量验收|02-模型量化、数值精度与内存权衡（Model Quantization, Numerical Precision, and Memory Trade-offs）]]。

## 5. PEFT、Adapter 与 LoRA

**重要度：核心高频。**

### 5.1 为什么需要参数高效微调

全量微调会为每个任务更新并保存大量参数。参数高效微调（Parameter-efficient Fine-tuning, PEFT）冻结大部分基础权重，只训练较小的附加参数或选定的原有参数。

- **Adapter**：插入网络中的小型可训练模块，是一种结构性适配方法。
- **低秩适配（Low-rank Adaptation, LoRA）**：用低秩矩阵表示权重更新，训练和保存的参数远少于全量权重。

```text
冻结的基础权重
      +
可训练 LoRA 低秩更新
      ↓
任务适配输出
```

LoRA 解决训练与存储成本，不自动减少基础模型推理显存；是否合并权重、使用何种精度和运行时会影响最终部署。

### LoRA 与 QLoRA（LoRA and QLoRA）

LoRA 在目标线性层用两个低秩矩阵表达上面的权重更新；QLoRA 进一步改变基础权重的存储精度：
- QLoRA 通常把基础模型以低位权重加载并在其上训练 LoRA 适配器，进一步降低显存；量化基础权重通常保持冻结，计算精度与量化格式仍需配置。

> [!tip] 大白话理解（Plain-language Intuition）
> 全量微调像重写整本书，LoRA 像在关键章节增加一组可训练批注；QLoRA 还把原书压缩保存，从而减少显存，但批注是否有效仍要通过任务评测验证。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/01-SFT：从示范回答到可验证的学习|监督微调、指令数据、LoRA 与 Adapter（Supervised Fine-Tuning, Instruction Data, LoRA, and Adapters）]]。

### 软提示、Prefix-Tuning 与 P-Tuning（Soft Prompt Methods）

硬提示是可读文字；软提示是从任务数据学习的连续向量，不要求对应实际词语。输入层 Prompt Tuning 把这些向量和文本嵌入拼接；P-Tuning v1 用提示编码器产生输入层提示；Prefix-Tuning 影响多层前缀激活，常体现为额外 K/V；P-Tuning v2 用深层提示适配 NLU。它们改的是提示或前缀状态，LoRA 改的是权重增量。

```text
# 伪代码：输入层 Prompt Tuning 的最小数据流，不是 Prefix-Tuning 完整实现。
inputs = concat(trainable_prompt, token_embeddings, axis="sequence")
prediction = frozen_model(inputs)
update(trainable_prompt, task_loss(prediction, target))
# 状态变化：更新提示向量，基座权重保持不变；仍需经基座反传梯度。
```

选择时比较质量、提示长度、可训练参数和部署支持；不能把某论文上的接近全量微调效果推广为所有任务都无损。LoRA 常用一边随机、一边为零的初始化，使增量起点为零但梯度能启动；QLoRA 的 NF4 压缩权重、双重量化压缩缩放常数、分页优化器缓解状态峰值，三者并不是同一个“4-bit 开关”。

> [!question] 理解检查
> 软提示和 LoRA 都只训练少量参数，为什么部署时仍要区分它们？

> [!answer]- 参考答案
> 软提示提供额外向量/前缀状态，LoRA 提供目标层的权重增量。前者在输入或中间层接入提示状态，后者挂载适配分支或在支持条件下合并权重；两者都需要匹配基座，不能把任一产物当中文提示词直接发给任意 API。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/01-SFT：从示范回答到可验证的学习|监督微调、指令数据、LoRA 与 Adapter]]。


### 自适应参数预算与训练状态（Adaptive Budget and Training State）

**AdaLoRA**仍属于参数高效微调，但会根据低秩方向的重要性重新分配预算，不是固定所有层使用相同的秩。**Compacter**则用共享的小矩阵结构压缩瓶颈 Adapter 的映射；两者都是训练适配机制，不是下载后自动增强模型的插件。输入是任务样本，输出是需要匹配基座的适配参数，训练时还要管理对应的预算或共享结构。

**RMSNorm**按均方根缩放单个表示、不减均值，常出现在模型块内部；**SwiGLU**是门控 FFN，把一个激活分支与另一分支逐元素相乘后投影。它们改变模型内部运算，不是 LoRA 的替代训练流程。**DeepNorm**涉及残差缩放和初始化，不能仅理解成另一种统计归一化公式。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/02-参数高效适配：从冻结基座到LoRA与软提示#6. 固定预算怎样分配：AdaLoRA与Compacter|AdaLoRA 与 Compacter]]、[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/05-归一化层与运行状态|04-批归一化与常见归一化方法（Batch Normalization and Common Normalization Methods）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力#逐位置前馈网络：材料拿到了，还要加工|FFN 与 SwiGLU]]。

## 6. 训练状态术语（Training State Terms）

**重要度：工作常用。**

- **Epoch**：训练数据被完整遍历一次。
- **Batch**：一次共同前向和反向的一组样本。
- **Step**：一次优化器更新；使用梯度累积时不等于每个微批次。
- **梯度累积（Gradient Accumulation）**：累计多个微批次梯度后再更新参数，用时间换显存。
- **学习率（Learning Rate）**：控制每次参数更新幅度。
- **Checkpoint**：保存权重及可选优化器、调度器、随机状态和进度，用于恢复训练或部署。

例如每次放 2 个样本，连续反向 4 次、再更新 1 次，就形成 8 个样本的有效批量；各小批次要正确缩放损失，不能每次反向前都清梯度。这里 Step 按优化器更新计，有些日志按微批次计，须核对口径。

有效批量大小常由“单设备微批次 × 梯度累积步数 × 数据并行设备数”共同决定；有效 Token 数不同或尾批不足时，要按目标损失权重处理。

### 6.1 参数与超参数

- **参数（Parameter）**是训练过程学习的模型数值，例如权重和偏置。
- **超参数（Hyperparameter）**由训练者或搜索流程设置，例如学习率、Batch Size 和层数；它们影响训练，但通常不由一次反向传播直接学习。

## 7. Loss 与评估指标（Loss and Metrics）

**重要度：核心高频。**

- **损失函数（Loss Function）**：训练中提供可优化信号。
- **困惑度（Perplexity, PPL）**：有效词元平均负对数似然的指数；使用自然对数时为exp(平均NLL)。比较需固定语料、分词、上下文与计分位置，不能跨任意Tokenizer直接比较。它不直接衡量回答有用性或事实正确性。
- **准确率（Accuracy）**：预测正确比例，类别不平衡时可能误导。
- **精确率（Precision）**：预测为正的样本中有多少是真的正。
- **召回率（Recall）**：真实正样本中有多少被找到。
- **F1**：Precision 与 Recall 的调和平均。
- **BLEU**：常用于翻译，基于 N-Gram 重合度。
- **ROUGE**：常用于摘要，关注与参考答案的重合或召回。

指标必须与业务错误成本匹配。生成任务的自动指标也不能完全替代人工质量、事实性和安全评估。

### 7.1 离线评估、在线评估与 A/B 测试

- **离线评估（Offline Evaluation）**在固定数据集上可重复比较模型。
- **在线评估（Online Evaluation）**观察真实流量中的业务和系统表现。
- **A/B 测试**把不同版本分配给可比较用户群，测量真实效果差异。
- **人工评估（Human Evaluation）**由评审按明确标准判断相关性、事实性、可读性和安全性。

离线领先不保证在线收益；A/B 测试也必须控制流量分配、统计功效和风险。

### NLP 任务与分类指标（NLP Tasks and Classification Metrics）

- 文本分类（Text Classification）为输入分配标签；语言建模（Language Modeling）预测 Token 概率；文本生成（Text Generation）按条件逐步采样后续 Token。
- 用混淆矩阵查看每类真实标签与预测标签的组合，再按误报与漏报的代价选择上面的 Precision、Recall 或 F1；多数类占 99% 时，全猜多数类就有 99% Accuracy，却找不到少数类。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]。

深入资料：[Hugging Face PEFT](https://huggingface.co/docs/peft/en/index)。

深入资料：[Hugging Face PEFT 量化指南](https://huggingface.co/docs/peft/developer_guides/quantization)。

## 8. 复习题（Review Questions）

> [!question] 1. Transformer 为什么比普通 RNN 更容易并行训练？

> [!answer]- 参考答案
> 自注意力可以同时计算一层中各位置的关系，不必像 RNN 那样严格按时间步传递隐藏状态。

> [!question] 2. Query、Key 和 Value 的大白话职责是什么？

> [!answer]- 参考答案
> Query 表示“我想找什么”，Key 表示“我可以怎样被匹配”，Value 是匹配后真正汇总的内容。

> [!question] 3. Transformer 架构与 `transformers` 库有什么区别？

> [!answer]- 参考答案
> Transformer 是神经网络架构；`transformers` 是实现和分发多种预训练模型、Tokenizer 与工具的软件库。

> [!question] 4. 预训练和微调分别产生什么？

> [!answer]- 参考答案
> 预训练产生具有通用能力的基础权重；微调用任务或领域数据产生修改后的权重或适配参数。

> [!question] 5. 微调和 RAG 的核心差别是什么？

> [!answer]- 参考答案
> 微调通过训练改变参数；RAG 在推理时检索外部证据并放入上下文，通常不改基础模型权重。

> [!question] 6. LoRA 主要解决什么问题，不保证解决什么？

> [!answer]- 参考答案
> 它减少微调时需要训练和保存的参数；不保证事实更新、任务效果提升，也不自动让基础模型推理显存大幅下降。

> [!question] 7. 使用梯度累积时，微批次数为什么不等于优化器更新次数？

> [!answer]- 参考答案
> 多个微批次的梯度先累积，达到设定步数后才执行一次优化器更新。

> [!question] 8. 为什么准确率不适合所有分类任务？

> [!answer]- 参考答案
> 类别严重不平衡时，只预测多数类也可能得到高准确率，却完全漏掉重要少数类。

> [!question] 9. 困惑度降低是否保证聊天回答更真实？

> [!answer]- 参考答案
> 不保证。困惑度衡量对特定语料 Token 的预测能力，不直接衡量事实性、遵循指令或安全性。

> [!question] 10. 为什么 Checkpoint 可能比单独权重文件更大？

> [!answer]- 参考答案
> 为恢复训练，Checkpoint 还可能保存优化器、调度器、随机状态和训练进度；部署通常只需要其中一部分。

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
