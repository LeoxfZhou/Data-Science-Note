---
title: "BERT、GPT、ELMo 与预训练速查表（BERT, GPT, ELMo, and Pretraining Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - nlp/pretraining
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11+；PyTorch/Hugging Face 配套稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-10-02
verified_at: 2026-09-26
---
# BERT、GPT、ELMo 与预训练速查表（BERT, GPT, ELMo, and Pretraining Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
文本流水线必须保存分词器、词表、特殊 token、最大长度、标签映射和评估脚本；训练与推理完全复用。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行；本页示例为预期结果而非本机实测记录。
## 预训练目标与架构（Objectives and Architectures）
预训练从大规模无标注文本学习表示，再通过微调、提示或检索适配任务。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|ELMo|`双向语言模型上下文层加权`|返回上下文词表示|
|BERT|`掩码语言建模编码器`|返回双向上下文表示|
|GPT|`因果语言建模解码器`|返回下一个 token logits|
|MLM|`随机遮盖 token 并预测原 token`|只对选中位置计损失|
|Causal LM|`预测每个位置的下一个 token`|标签相对输入移一位|
|NSP/SOP|`判断句间关系/顺序`|返回句级分类损失|
|SentencePiece|`从原始文本学习子词模型`|返回子词ID；解码受规范化与未知字符处理约束|
|BPE|`反复合并高频符号对`|得到子词词表|
|特殊 token|`CLS/SEP/MASK/BOS/EOS/PAD`|参与任务格式与掩码|

### 参数与边界（Parameters and Boundaries）
- 表中目标/算法描述是机制示意，不是Python调用。原始BERT包含MLM与NSP，SOP是ALBERT的句序目标，不能把两者当所有模型共有步骤；MLM选中位置也不一定全部替换成MASK。
- ELMo左右方向分别做合法方向的语言建模，再组合表示；不等于预测时可以偷看目标。GPT因果可见性由位置与掩码决定，不能仅凭模型名称推断数据无泄漏。
- SentencePiece先按配置规范化再分词，解码不保证逐字节恢复原始输入；兼容字符、空白归一化和UNK可能丢失区别。BPE是算法族，字节、初始符号及预分词规则会改变词表。
## 下游任务与头（Downstream Tasks and Heads）
任务头只读取所需表示；token 任务需把子词预测映射回原词。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|序列分类|`AutoModelForSequenceClassification.from_pretrained(name,num_labels=n)`|返回分类模型|
|Token 分类|`AutoModelForTokenClassification...`|返回每 token logits|
|抽取问答|`AutoModelForQuestionAnswering...`|返回 start/end logits|
|掩码预测|`AutoModelForMaskedLM...`|返回词表 logits|
|文本生成|`AutoModelForCausalLM...`|返回因果 LM|
|句向量|`池化 token 表示并归一化`|返回 `(N,D)` 嵌入|
|冻结骨干|`for p in model.base_model.parameters(): p.requires_grad=False`|停止累积骨干新梯度；还须清旧梯度、核对优化器及前向模式|
|分层学习率|`骨干小 lr、头部大 lr`|返回优化器参数组|

### 参数与边界（Parameters and Boundaries）
- AutoModelFor*先加载对应任务模型，前向才返回logits；省略号是接口族示意，不是完整调用。类别数改变可能要求重建任务头并训练，检查加载警告和标签映射，不能把新头当已学会分类。
- 序列分类常为(N,C)，Token分类为(N,L,C)，抽取问答常为两组(N,L)起止分数；问答跨度还须满足顺序、上下文区间及无答案约定，不能任意组合两个最大值。
- 子词标注需明确首子词/全部子词监督及忽略特殊位置；平均池化要排除padding且有效数非零。例中两有效位置相加为[1,1]、除2为[0.5,0.5]，本例尚未做L2归一化；归一化还需处理零向量，池化本身不保证检索语义质量。

### 组合示例（Combined Example）
```python
import torch
hidden=torch.tensor([[[1.,0.],[0.,1.],[1.,1.]]])
mask=torch.tensor([[1,1,0]]).unsqueeze(-1)
pooled=(hidden*mask).sum(1)/mask.sum(1)
print(pooled.tolist())
# 期望输出:
# [[0.5, 0.5]]
```
### 固定特征提取器的三个检查（Frozen Feature Extractor Checks）

- **参数**：先冻结、清除旧 `.grad`，再让优化器只管理任务头；解冻参数时同步参数组。
- **模式**：每次 `model.train()` 后重新固定骨干 `eval()`，否则 Dropout 和默认 BN 训练行为会回来。若刻意保留训练行为，应作为独立实验策略记录。
- **状态与梯度**：对比主干 `state_dict()` 中的参数和缓冲区；任务头仍须有梯度。可训练前置层或骨干内有 Adapter 时，不可用整体 `no_grad()` 切断梯度。

有输出的对照实验：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型#3. 参数、模式与梯度图分别控制什么|权重、缓冲区和头部更新分别检查]]。

## 微调、参数高效与生成（Fine-tuning, PEFT, and Generation）

- SFT 的问题 Token 可以不计损失，但仍作为回答上下文；标签忽略值不是输入 Token。因果模型通常内部完成下一 Token 对齐，不再手动移位一次。按有效目标数归约，拒绝截断后没有回答标签的样本。见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/01-SFT：从示范回答到可验证的学习#3. 问题要读，但不一定要为复述问题评分|标签对齐与损失算例]]。
- Adapter 权重恢复模型增量，不自动恢复优化器、调度器、随机状态或数据进度；重新建优化器继续学习与完整断点续训是两种操作。
全量微调通常允许全部模型参数学习，实际是否改变仍取决于梯度与优化器；PEFT只训练选定的小量参数，可能包括适配器、偏置或任务头。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|全量微调|`torch.optim.AdamW(model.parameters(), lr=...)`|构造优化器；反向后step才尝试更新持有参数|
|LoRA|`低秩矩阵注入注意力/线性层`|训练适配器参数|
|Prefix/Prompt Tuning|`训练连续虚拟 token`|保持骨干冻结|
|量化 LoRA|`4-bit 基座 + LoRA`|降低微调显存|
|贪心生成|`model.generate(**inputs,max_new_tokens=n,do_sample=False,num_beams=1)`|返回 token ID|
|采样|`do_sample=True,temperature=.7,top_p=.9`|返回随机生成序列|
|束搜索|`num_beams=4,do_sample=False`|返回高累计分候选|
|重复控制|`repetition_penalty / no_repeat_ngram_size`|改变 logits|
|终止|`eos_token_id / stopping_criteria`|控制生成结束|
|保存适配器|`peft_model.save_pretrained(path)`|写文件|

### 参数与边界（Parameters and Boundaries）
- 贪心应明确do_sample=False、num_beams=1，避免沿用checkpoint的采样配置；temperature/top_p用于相应采样策略，束搜索有长度与终止评分约定，不保证事实正确。
- generate默认常返回序列ID；return_dict_in_generate=True可返回含sequences等字段的对象。Decoder-only结果通常包含输入提示，截取新增部分需核对实际输入宽度；max_new_tokens限制新增长度，不是总上下文长度。
- PEFT减少可训练参数，不表示基座权重、激活、KV与优化器状态都按同一比例减少；4-bit存储不等于所有计算都用4-bit。适配器依赖匹配基座，不能替代完整续训检查点。
- eos_token_id、PAD与聊天模板按模型配置核对；损失忽略值−100不是可送入嵌入的Token ID。重复惩罚和ngram限制可能伤害正常复述，需按任务评估。
### 提示微调与 LoRA 的定位（Where Adaptation Happens）

|方法/机制|输入与操作|产物及关键边界|
|---|---|---|
|部分层微调|对核实的模块设置 `requires_grad`，据此创建优化器|更新选定原始参数；冻结不等于关闭 Dropout 或整个计算图|
|Prompt Tuning|在输入嵌入前加入可训练向量|提示参数；增加输入序列长度|
|P-Tuning v1|提示编码器产生输入层软提示|提示向量/编码器参数；不是修改自然语言字符串|
|Prefix-Tuning / P-Tuning v2|向多层引入可学习前缀/深层提示|基座匹配的前缀状态；具体插入层依实现|
|LoRA 初始化|常见 A 随机、B 为零|初始 BA=0；不能普通地把两者都置零|
|NF4 / 双重量化 / 分页优化器|分别压缩权重、缩放常数、迁移优化器状态|降低不同部分的显存；不保证无损或永不 OOM|
|词表扩充|新增 Token 后调整嵌入，再训练新增参数|匹配的 Tokenizer 与权重；必须一起保存和加载|

```python
# 简化示例：已有匹配的 tokenizer 和 model，仅展示扩词表接口。
added = tokenizer.add_tokens(["领域专有词"])
if added:
    model.resize_token_embeddings(len(tokenizer))
# 状态变化：词表与嵌入行数对齐；新参数仍须训练、保存和评测，不能立即当作已学会。
```

详细机制、参数与检查：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/监督微调与参数高效适配/01-SFT：从示范回答到可验证的学习|监督微调、指令数据、LoRA 与 Adapter]]。


## 偏好优化与推理蒸馏（Preference Optimization and Distillation）

- **示范 → SFT**：输入提示和目标回答，更新策略以模仿目标行为。
- **同提示优劣回答对 → DPO**：比较策略与冻结参考策略的序列对数概率差，直接更新策略，不先训练显式奖励模型。
- **采样回答与奖励 → PPO / GRPO**：PPO 典型实现借助价值网络估计优势；GRPO 用同问题的一组奖励作相对基线，不需要独立 Critic，但仍需要可靠奖励。
- **教师生成并筛选的回答 → 学生 SFT 蒸馏**：更新学生，不是复制教师参数；先验证答案与评测隔离，再看质量、延迟和成本。

```python
# 四个回答奖励的组均值、总体标准差均为 0.5。
# 仅恢复 GRPO 相对比较思路，不是完整训练目标。
rewards = [1.0, 0.0, 1.0, 0.0]
advantages = [(r - 0.5) / 0.5 for r in rewards]
print(advantages)  # 输出：[1.0, -1.0, 1.0, -1.0]
# 奖励全部相同则中心化后无优劣信号；归一化不能创造信息。
```

先检查数据合同，再比较独立正确率、偏好胜率、安全和通用能力回归，不能只看训练奖励。完整公式、参数与边界：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/偏好优化与推理蒸馏/00-后训练目标与方法选择知识笔记|偏好优化、强化学习与推理蒸馏（Preference Optimization, Reinforcement Learning, and Reasoning Distillation）]]。


## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，排查数据、损失和指标链路；小样本过拟合不证明全流程正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：按任务设置eval及梯度模式，统一预处理与输出schema；显式核对生成策略，eval不禁止采样。
- **性能（Performance）**：先测量数据加载、计算、通信与后处理，再针对瓶颈优化。
- **上线（Production）**：增加输入校验、超时、批处理、监控、回滚和隐私保护。
## 常见错误与排查（Common Errors and Troubleshooting）
- **维度错误**：记录每个关键张量的 `shape/dtype/device`，按模块契约逐层核对。
- **训练不稳定**：检查输入归一化、标签范围、损失配对、学习率、梯度范数和 NaN/Inf。
- **指标虚高**：排查数据泄漏、重复样本、错误划分、阈值选择和只看单一平均指标。
- **推理漂移**：确保训练与服务使用同一 tokenizer、类别表、归一化统计和模型版本。
- **资源泄漏**：及时关闭文件、图像、客户端与进程；长任务持续观察 CPU/GPU/内存。
- **版本漂移**：固定主要依赖并以官方迁移说明处理弃用，不静默忽略警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/00-序列状态与Transformer知识笔记|序列架构与预训练知识入口]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Transformer实现与训练生成/01-把注意力接成可组合的编码器|Transformer PyTorch 核心组件实现]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Transformer实现与训练生成/02-把编码器和解码器接成训练与生成|Transformer PyTorch 模型组装与执行流]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/04-从评论特征到fastText分类结果|FastText 文本分类与词向量]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型|04-NLP 迁移学习（NLP Transfer Learning）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/01-从固定词向量到上下文表示：ELMo与BERT|05-BERT 原理与模型族（BERT Principles and Family）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/01-从固定词向量到上下文表示：ELMo与BERT|06-ELMo 上下文词表示（ELMo Contextual Embeddings）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/02-从下一词预测到上下文学习：GPT与空白填充|07-GPT 模型演进（GPT Model Evolution）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型|08-BERT、GPT 与 ELMo 对比（BERT, GPT, and ELMo Comparison）]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/06-预训练模型迁移学习实践（Pretrained Model Transfer Learning Practice）|06-预训练模型迁移学习实践（Pretrained Model Transfer Learning Practice）]]
## 官方参考（Official References）
- [Hugging Face Tokenizer 文档](https://huggingface.co/docs/transformers/main_classes/tokenizer)

- [生成策略与参数](https://huggingface.co/docs/transformers/main/main_classes/text_generation)
- [SentencePiece规范化边界](https://github.com/google/sentencepiece/blob/master/doc/normalization.md)
