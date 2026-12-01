---
title: 文本表示、分词与嵌入术语（Text Representation, Tokenization, and Embeddings）
aliases:
  - Tokenizer 与 Embedding 术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - nlp/tokenization
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-09-29
---
# 文本表示、分词与嵌入术语（Text Representation, Tokenization, and Embeddings）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与主链路（Learning Goal and Main Flow）

模型不能直接读取人类看到的字符串。它需要先把文本切成稳定单位，再把单位映射成编号或向量。

```text
原始文本
→ Tokenizer 切分与规范化
→ Token
→ Vocabulary 查找
→ Token ID + Attention Mask
→ Embedding 向量
→ 模型
```

第一次必须掌握 Token、Tokenizer、Vocabulary、Token ID、Attention Mask 和 Embedding。详细传统表示见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/03-从上下文预测学到词向量|04-文本向量表示与 Word2Vec（Text Vectorization and Word2Vec）]]。

完整概念与中间计算见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/00-文本表示与分词知识笔记|文本表示知识笔记]]；检索证据与近邻召回的区别见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/00-RAG检索证据与评估知识笔记|RAG知识笔记]]。

## 1. 字符、词、子词与 Token（Character, Word, Subword, and Token）

**重要度：核心高频。**

### 1.1 问题场景与直觉

模型词表不可能收录所有人名、新词和拼写变化。如果只按完整词切分，没见过的词会无法表示；如果只按字符切分，序列又可能很长。子词在词表大小和序列长度之间折中。

- **字符（Character）**：书写系统中的字符单位。
- **词（Word）**：语言学或分词器判断的词语单位。
- **子词（Subword）**：可复用的词片段，例如词根、词缀或统计片段。
- **Token**：具体 Tokenizer 最终产生的处理单位，可以是字符、子词、完整词、标点、空格或字节片段。

Token 是实现结果，不保证对应完整词或最小语义单位。同一句话使用不同 Tokenizer，Token 数和边界可能不同。

## 2. Tokenizer（分词器）

**重要度：核心高频。**

### 2.1 它解决什么问题

Tokenizer 把字符串和模型可接受的离散序列连接起来。它通常负责规范化、预切分、子词算法、特殊 Token、ID 映射、截断和填充。

```text
"Cats are running"
→ 规范化与预切分
→ ["Cat", "s", "are", "run", "ning"]
→ [Token ID]
→ 加入 [CLS] / [SEP] / [PAD]
→ 按当前批次及长度策略组成张量
```

这是人工切分示意，不是某个真实Tokenizer的输出；[CLS]/[SEP]等特殊符号只适用于采用它们的模型，不能给所有模型统一添加。

**输入**是文本或文本对；**输出**常包含 `input_ids`、`attention_mask`，有些模型还使用 `token_type_ids`。Tokenizer 不负责理解整句话，也不直接生成语义向量；语义表示通常由模型的 Embedding 层和后续网络产生。

### 2.2 Vocabulary、Token ID 与特殊 Token

- **词表（Vocabulary）**：Token 到整数 ID 的固定映射。
- **Token ID**：词表中的离散索引，不是语义向量。
- **特殊 Token（Special Token）**：表达序列开始、结束、分隔、遮盖或填充等控制意义。
- **未知 Token（Unknown Token, UNK）**：词表不能表示输入时的退化标记；字节或更细子词方法可减少 UNK。
- **未登录词（Out-of-vocabulary Word, OOV）**：不在词表中的输入项；系统可能把它映射为 UNK，或继续拆成子词/字节表示。

模型权重与词表必须匹配。拿另一个模型的 Tokenizer 生成 ID，即使张量形状合法，ID 也会指向错误的词表位置。

### 2.3 Padding、Truncation 与 Attention Mask

- **填充（Padding）**：把不同长度序列补到共同长度，便于组成 Batch。
- **截断（Truncation）**：移除超过长度上限的 Token。
- **注意力掩码（Attention Mask）**：控制注意力可以读取哪些位置；本处指区分有效输入与Padding的掩码，因果掩码则限制读取未来位置。布尔值或加性数值的约定须服从具体接口。

```text
明确本例截断上限为8个Token（包含所需特殊Token）：
样本 A：5 → 保留5，再填充3
样本 B：8 → 保留8，不填充
样本 C：20 → 截断为8，丢弃12
结果：3条序列组成(3,8)的ID张量；若选择分块，样本数与来源映射会另行变化。
```

截断会真正丢失内容；注意力阶段排除填充位置，不能找回被截掉的文本，也不保证后续池化或损失自动排除PAD。没有8这一上限、只按本批最长样本填充时，上例长度应为20而不是8。

### Token、词表、Padding 与 Attention Mask（Tokens, Vocabulary, Padding, and Attention Mask）

把上面的组件连起来：Tokenizer 先按配套词表产生 ID，再按长度限制截断和组批填充，同时生成标记有效位置的 Mask。ID 是查表地址而不是大小有意义的特征；Mask 也不是词的情感标签。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]。

### Tokenizer 的返回值怎样送进模型

```python
# 简化真实代码：tokenizer 已从与模型匹配的检查点加载，并已设置 pad_token。
batch = tokenizer(["short text", "a slightly longer text"],
                  padding=True, truncation=True, max_length=16,
                  return_tensors="pt")
# 结果: BatchEncoding；input_ids 和 attention_mask 通常为 (2, L)，L <= 16。
# padding=True 对齐本批最长序列，并不强制填到 16。
# ID 值由词表决定；mask 的 0 通常表示填充位置，不是“负面词”。
```

`max_length` 以 Token 数计，不是中文字数；截断可能丢掉答案或指令。传给生成式聊天模型前，还应按该模型的聊天模板组织角色与特殊 Token，不能把普通字符串模板视为所有模型都通用。详细过程见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|03-Hugging Face Tokenizer 与 Datasets 数据管线（Hugging Face Tokenizer and Datasets Pipeline）]]。

## 3. 子词算法（Subword Algorithms）

**重要度：工作常用。**

- **字节对编码（Byte Pair Encoding, BPE）**：反复合并高频相邻单位，得到可复用片段。
- **WordPiece**：建立子词词表，并常用最长匹配把词编码成子词；常与 BERT 系列关联。具体训练评分要核对实现，不把某个教学合并公式当作所有实现的唯一规则。
- **Unigram**：从较大候选词表出发，按概率模型删除贡献较小的片段。
- **SentencePiece**：直接在原始字符串上训练和应用子词模型的工具体系，可实现 BPE 或 Unigram，并显式处理空格。

这些方法都在解决开放词汇问题，但训练目标和切分策略不同。它们不是模型架构，也不会单独产生上下文语义。

## 4. 稀疏文本表示（Sparse Text Representations）

**重要度：工作常用。**

- **独热编码（One-hot Encoding）**：一个位置为 1，其余为 0；不表达词间相似性。
- **词袋模型（Bag of Words, BoW）**：记录文档中词项出现次数，通常忽略顺序。
- **N-Gram**：由连续 $N$ 个字符、词或 Token 组成的局部片段，可给词袋加入有限顺序信息，但维度会快速增长。
- **TF-IDF**：在词频基础上降低跨文档都常见词的权重，突出对当前文档更有区分度的词。

```text
文档集合
→ 建立词项空间
→ 每篇文档变成高维稀疏向量
→ 传统分类器或相似度检索
```

稀疏表示可解释、训练成本低，仍适合小数据基线和关键词明显的任务；它们不天然理解语序和深层语义。

## 5. Embedding（嵌入）

**重要度：核心高频。**

### 5.1 大白话直觉与定义

如果 Token ID 像词典页码，Embedding 就像把每个页码换成一组可计算的特征坐标。语义或使用方式相近的对象，训练后往往在向量空间中更接近。

**嵌入（Embedding）**把对象映射到数值向量空间。输入可以是Token、句子、文档、图片或用户；在同一模型与输出配置下，通常使用固定特征宽度。不同长度文本的逐Token表示可有不同位置数，不能把位置数变化混称为特征维度变化；支持可选输出维度的模型也需显式约定并保持查询与文档一致。

```text
Token ID 314
→ Embedding 矩阵第 314 行
→ [0.12, -0.44, ...]
→ 后续神经网络
```

Embedding 不是“可读含义列表”，单个维度通常没有固定人类解释；其价值体现在整体空间关系和下游任务中。

### 5.2 静态与上下文嵌入

- **Word2Vec**：学习静态词向量，同一个词在不同句子中通常使用同一向量。
- **CBOW**：根据上下文预测中心词。
- **Skip-gram**：根据中心词预测上下文。
- **GloVe**：利用全局词共现统计学习静态词向量。
- **fastText**：利用字符 N-Gram 组成词表示，对未登录词和形态变化更友好。
- **上下文嵌入（Contextual Embedding）**：向量取决于当前上下文，同一个词在不同句子中可得到不同表示。

### 5.3 Token Embedding、位置编码与隐藏状态

- **Token Embedding**把 Token ID 映射成初始稠密向量。
- **位置编码（Positional Encoding）**向模型提供序列位置信息，使相同 Token 在不同位置可被区分。
- **隐藏状态（Hidden State）**是模型中间层根据当前上下文计算出的表示，不等于初始 Token Embedding。

## 6. Embedding Model（嵌入模型）

**重要度：核心高频。**

嵌入模型把句子、段落或文档编码为适合相似度比较的向量。它常用于语义检索、聚类、去重和 RAG，不负责生成长答案。

```text
查询文本 ─→ Embedding Model ─→ 查询向量 ─┐
文档片段 ─→ 同一兼容模型 ─→ 文档向量 ─┼→ 相似度 / ANN 检索
```

查询向量与文档向量必须来自兼容的模型和归一化策略；维度相同并不自动代表语义空间兼容。

## 7. 相似度与近似最近邻（Similarity and ANN）

**重要度：工作常用。**

- **余弦相似度（Cosine Similarity）**比较向量方向。
- **点积（Dot Product）**同时受方向和长度影响，是否适合取决于训练方式。
- **欧氏距离（Euclidean Distance）**比较空间直线距离。
- **近似最近邻（Approximate Nearest Neighbor, ANN）**用近似搜索或表示降低大规模检索成本，可能遗漏精确近邻；召回损失与速度收益取决于数据、索引和预算，不能预先保证损失很少。

相似度分数不是概率，也不是事实正确性。向量“接近”只表示编码模型认为它们在训练目标下相关。

### Embedding、余弦相似度与向量索引（Embeddings, Cosine Similarity, and Vector Indexes）

- 余弦相似度对非零向量比较方向：$\cos(\theta)=\frac{x\cdot y}{\|x\|\|y\|}$。归一化后，点积与余弦排序可等价，但必须确认索引和模型使用的度量契约。
- 精确近邻检索在指定向量、度量和合法候选范围内返回准确Top-K，可作ANN近邻召回的基线；并不保证业务相关资料或答案所需证据全部在Top-K内。近似索引还可能增加搜索遗漏或表示误差。无论使用FAISS、Chroma还是pgvector，结果ID都需关联原文与来源元数据；相似度不负责证明证据足够。

> [!tip] 大白话理解（Plain-language Intuition）
> Embedding 像把句子的含义放到一张多维地图上，检索是在地图中找近邻。地图坐标不能还原完整原文，所以原文和来源仍要单独保存。

先用几个固定向量复习“分数怎样得到”，再换真实嵌入模型。

```python
# 简化真实代码：已 import numpy as np。
query = np.array([1.0, 0.0])
docs = np.array([[1.0, 0.0], [0.0, 1.0]])
scores = docs @ query  # 此处每个向量都是单位向量，点积等于余弦相似度。
print(scores.tolist())  # 期望输出: [1.0, 0.0]
print(int(scores.argmax()))  # 期望输出: 0
```

真实检索还要用分数对应的 ID 取回原文；分数不是“答案正确的概率”。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 8. 复习题（Review Questions）

> [!question] 1. Token 为什么不一定等于词？

> [!answer]- 参考答案
> Token 是具体 Tokenizer 的输出单位，可能是词、子词、字符、标点、空格或字节片段；它由词表和算法决定。

> [!question] 2. Token ID 和 Embedding 的本质区别是什么？

> [!answer]- 参考答案
> Token ID 是词表地址，Embedding 是这个地址查到的特征向量。例如猫的 ID=2、狗的 ID=100，编号差 98 没有语义；查到的向量才参与后续比较和运算。换编号时必须同步词表与模型的行，不能只改一端。

> [!question] 3. 为什么模型和 Tokenizer 必须匹配？

> [!answer]- 参考答案
> 模型的 Embedding 行与该词表 ID 一一对应。换错 Tokenizer 后，同一个 ID 会代表错误的 Token。

> [!question] 4. Attention Mask 能否恢复被截断的文本？

> [!answer]- 参考答案
> 不能。Mask 通常标记有效位和填充位；截断已经删除 Token，只能通过更长上下文或分块策略避免丢失。

> [!question] 5. BPE、WordPiece 和 Unigram 是模型架构吗？

> [!answer]- 参考答案
> 不是。它们是建立和应用子词词表的方法，负责文本离散化，不承担完整语言模型计算。

> [!question] 6. TF-IDF 为什么仍可能是好基线？

> [!answer]- 参考答案
> 它训练快、可解释，对小数据和关键词明显的任务很有效，可先验证数据与任务是否有可学习信号。

> [!question] 7. Word2Vec 与上下文嵌入的核心区别是什么？

> [!answer]- 参考答案
> Word2Vec 通常给一个词固定向量；上下文嵌入会根据当前句子为同一词产生不同表示。

> [!question] 8. Embedding Model 与 LLM 的输出职责有什么不同？

> [!answer]- 参考答案
> Embedding Model 主要输出用于比较和检索的向量；LLM 主要根据上下文预测并生成 Token。

> [!question] 9. 为什么两个相同维度的向量不一定能混用？

> [!answer]- 参考答案
> 维度只说明有几个数，不说明坐标怎样被训练定义。像两张各有两条轴但坐标系不同的地图，长度相同也不能直接比较；换嵌入模型通常应重新编码文档和查询，或使用明确配套、经验证兼容的编码器。

> [!question] 10. 相似度为 0.9 是否等于答案有 90% 概率正确？

> [!answer]- 参考答案
> 不等于。相似度衡量向量关系，不是经过校准的事实正确概率，也不能替代答案验证。

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
