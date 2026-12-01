---
title: RAG、知识库、向量检索与重排序术语（RAG, Knowledge Bases, Vector Retrieval, and Reranking）
aliases:
  - RAG 与向量检索术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - rag/terminology
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-09-29
---
# RAG、知识库、向量检索与重排序术语（RAG, Knowledge Bases, Vector Retrieval, and Reranking）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与两条主链（Learning Goal and Two Pipelines）

RAG 在生成时检索外部资料作为依据，不是“把文档丢给大模型”。下面是一种常见的向量检索实现，分为资料准备与每次查询两阶段：

```text
索引链：资料 → 解析 → Chunk → Embedding → Index / Vector Store
查询链：问题 → 检索 → 可选重排序 → Context → LLM → 带证据回答或说明缺证据
```

Embedding、向量库和重排不是RAG定义中的必需组件；也可用关键词、结构化查询或实时搜索取回资料。采用哪条路径，都需要保留来源并检查证据是否足够。完整原理见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/00-RAG检索证据与评估知识笔记|RAG检索证据与评估知识笔记]]。

第一次必须掌握 RAG、知识库、Chunk、Embedding Model、Vector Store、Retriever、Reranker 和 Context Assembly。

## 1. RAG（检索增强生成）

**重要度：核心高频。**

### 1.1 为什么需要

LLM 权重中的知识可能过时、缺少企业私有资料，也无法天然指出回答来自哪份文件。检索增强生成（Retrieval-augmented Generation, RAG）在回答前先从外部资料中找证据，再把证据随问题交给生成模型。

```text
用户问题
→ Retriever 找证据
→ 证据拼入 Prompt / Context
→ LLM 基于问题与证据生成
→ 返回答案与引用
```

RAG 负责“按请求提供外部证据”，不自动保证检索正确、证据可信或模型一定忠实引用。它也不是微调：通常不更新模型权重。

**外部记忆（External Memory）**是模型权重之外、可在运行时读写或检索的信息存储总称。RAG 知识库、会话数据库和工具结果都可能充当外部记忆，但存储数据不等于模型已经永久学会它。

### RAG 数据流与职责边界（RAG Data Flow and Boundaries）

在上述向量实现中，索引链先把资料准备成可搜索对象：采集 → 解析 → 清洗 → 切块 → Embedding → 建索引。查询链随后按每个请求执行：查询处理 → 检索 → 可选重排 → 上下文组装 → 生成 → 引用与校验。普通 RAG 推理不会把本次证据写进权重；若另外训练检索器或生成器，那是独立的训练步骤。

因此，“换资料”和“换模型参数”是两件事。质量下降时要沿链路定位，而不是只改最后的 Prompt。

> [!tip] 大白话理解（Plain-language Intuition）
> RAG 像开卷考试：检索系统负责找资料，生成模型负责依据资料组织答案。找错页是检索问题，看到了正确页却答错是生成问题。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 2. 知识库、关系型数据库与向量数据库

**重要度：核心高频。**

- **知识库（Knowledge Base）**：围绕业务组织的知识资产、权限、版本和元数据集合，是业务概念。
- **关系型数据库（Relational Database）**：按表、字段、键和事务保存结构化数据，擅长精确条件与关联查询。
- **向量数据库（Vector Database）**：保存向量及元数据，并提供相似度索引和检索能力。

知识库可以同时使用对象存储保存原文件、关系库保存权限和版本、向量库保存可检索表示。向量数据库只是实现组件，不等于整个知识库。

## 3. 数据摄取、解析与 Chunk（Ingestion, Parsing, and Chunking）

**重要度：核心高频。**

- **数据摄取（Ingestion）**：把资料从文件、网页、数据库或消息流引入索引流程。
- **加载器（Loader）**：读取来源并产生文档对象。
- **解析器（Parser）**：从 PDF、HTML、Office 文档等提取正文、标题、表格和结构。
- **文档（Document）**：带正文与元数据的上层内容对象。
- **节点（Node）**：某些框架对可索引内容单元的对象表示，可由 Document 切分产生，并携带关系与元数据。
- **Chunk**：为检索和上下文预算切出的较小内容单元。
- **元数据（Metadata）**：来源、页码、时间、权限、标题或业务字段，用于过滤、引用和追踪。

```text
PDF
→ Parser 提取章节与页码
→ 按标题/长度/重叠切 Chunk
→ 每个 Chunk 保留 source、page、acl
```

解析结果决定后续能检索什么：先检查正文和来源是否完整，再选择下面的切分策略。

### 文档解析、Metadata 与 OCR（Document Parsing, Metadata, and OCR）

- 为每个解析结果补全稳定来源 ID、文件名、页码、标题路径、时间、权限域和内容哈希；后续切块必须继承这些字段，不能只留下文本。
- 页眉页脚、乱码、重复文本和空内容会污染检索。没有可用文本层的扫描PDF需要光学字符识别（Optical Character Recognition, OCR）；已有OCR文本层时也要检查其质量；不能把解析得到的空字符串当成“没有内容”。
- 解析失败应记录状态与原因，不应向索引写入空 Chunk。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### Chunking 策略（Chunking Strategies）

- 固定长度切分实现简单但可能截断语义；递归切分按段落、句子等分隔符逐级拆分；标题切分保留文档结构；语义切分依据嵌入或模型判断主题边界，成本更高。
- Chunk Size 太小会丢失上下文并增加索引数量，太大会混入无关内容并占用上下文窗口；Overlap 减少边界信息损失，但会造成重复召回和存储增长。
- Chunk 必须保留与原文位置的稳定关联，并记录切分配置，以便重新索引和实验复现。

固定窗口便于快速建立基线；标题分块优先保留语义层级；递归切分先尝试较大的自然分隔，再继续拆分过长部分。实际库的长度单位可能是字符或 Token，不能把同一个 size 数字当作等量信息。

```python
# 简化真实代码：已导入 RecursiveCharacterTextSplitter。
splitter = RecursiveCharacterTextSplitter(chunk_size=400, chunk_overlap=50)
chunks = splitter.split_text(document_text)
# 前置：document_text 是解析后的字符串；此处默认长度按字符计。
# 结果：chunks 为字符串列表；分隔符影响边界，重叠不保证每次恰为 50。
```

若要页码、权限和版本随块走，应使用带元数据的 Document 流程，而不只保存字符串列表。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 4. Embedding Pipeline、Index 与 Vector Store

**重要度：核心高频。**

- **嵌入流水线（Embedding Pipeline）**：把 Chunk 批量编码为向量，并记录模型版本、维度和规范化方式。
- **索引（Index）**：帮助系统更快定位候选的辅助结构，不等于原始文档。
- **向量存储（Vector Store）**：保存向量、ID 和元数据并支持相似度查询的抽象。
- **向量数据库（Vector Database）**：具备持久化、索引、过滤、扩展和运维能力的具体系统，例如 Milvus。
- **Milvus**：面向大规模向量存储、ANN 索引、标量过滤和检索的向量数据库；它不负责生成 Embedding 或最终答案。

```text
Chunk 文本
→ Embedding Model
→ 向量 + Chunk ID + Metadata
→ Vector Store / ANN Index
```

更换 Embedding Model、维度或归一化策略通常需要重建相应向量；新旧向量即使维度相同也不应默认混用。

## 5. Retriever（检索器）

**重要度：核心高频。**

Retriever 接收查询，返回候选文档或 Chunk 及分数。它负责高召回地找到“可能相关”内容，不负责生成最终答案。

- **稀疏检索（Sparse Retrieval）**依赖词项匹配，例如 BM25，擅长精确关键词、编号和专有名词。
- **稠密检索（Dense Retrieval）**比较 Embedding，擅长语义近似表达。
- **混合检索（Hybrid Retrieval）**融合稀疏和稠密结果。
- **近似最近邻（ANN）**通过近似搜索减少计算，通常在速度、内存和相对精确近邻的召回之间权衡；损失大小取决于数据、索引与参数，不能保证总是很小。
- **Top-k**表示先返回多少候选，不代表这些候选都正确。

权限过滤应在返回敏感内容前执行，不能只依赖 Prompt 告诉模型“不要泄漏”。

### 查询、Top-K 与 Metadata Filter（Querying, Top-K, and Metadata Filtering）

- 查询与文档必须使用配套且语义空间兼容的编码方案、版本和预处理；非对称检索模型可分别使用查询与文档编码入口。维度相同不代表兼容。Top-K 是候选数量上限：太小可能漏证据，太大会增加噪声与重排成本。
- Metadata Filter 应在检索阶段强制执行租户、权限、文档版本和时间条件，不能先跨用户召回再依赖模型忽略越权内容。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### BM25、向量检索与混合检索（BM25, Dense Retrieval, and Hybrid Search）

- BM25 是稀疏关键词检索（Sparse Retrieval），依据词频、逆文档频率和长度归一化评分，擅长精确术语、编号和专有名词。
- 向量检索（Dense Retrieval）依据语义表示匹配改写和近义表达，但可能忽略精确数字或罕见 Token。
- 混合检索（Hybrid Search）结合两类候选。分数尺度不一致时，可使用倒数排名融合（Reciprocal Rank Fusion, RRF）按名次融合，再交给重排器（Reranker）。

> [!tip] 大白话理解（Plain-language Intuition）
> BM25 像按原词查目录，向量检索像按意思找近义内容。一个擅长“字面完全命中”，一个擅长“换了说法也能找到”，混合检索同时保留两条线索。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 6. Reranker（重排序器）

**重要度：核心高频。**

常见两阶段方案先由Retriever快速取候选，再由Reranker重新比较查询与候选并排序。交叉编码器重排通常更耗计算，目标是提高排序质量，但不能保证每次更准确，也不代表排在前面的片段已经构成充分证据。

```text
Retriever：100 万条中快速取回 50 条
→ Reranker：精细比较这 50 条
→ 选前 5 条进入上下文
```

Reranker 不负责从全库高效搜索，也不负责生成答案。若 Retriever 根本没召回正确证据，Reranker 无法凭空恢复。

### 6.1 双编码器与交叉编码器

- **双编码器（Bi-encoder）**分别编码查询与文档，可预先保存文档向量，适合大规模召回。
- **交叉编码器（Cross-encoder）**把查询和候选一起输入模型，交互更充分但计算更贵，常用于 Reranker。

### Metadata Filter、Reranker 与 Query Rewrite（Metadata Filtering, Reranking, and Query Rewriting）

三者改变不同对象：**Filter** 决定哪些记录有资格返回，**Rewrite** 改变发给检索器的查询表达，**Reranker** 改变已召回候选的顺序。不能靠重排分数代替权限判断，也不能靠改写凭空补足缺失资料。查询改写要保留原问题，便于检查实体、时间或意图是否被改错。

数据库内部可采用先过滤或先取候选再过滤的执行计划，影响召回与延迟；无论采用哪种计划，越权内容都不能离开可信检索边界进入模型或未获授权的重排服务。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### 一次召回与重排分别改变什么

下面是**不可直接运行的伪代码**。`retriever.search` 和 `reranker.rank` 是为说明职责起的名字，不是某个库的固定 API。输入 `query` 是问题字符串；`user_scope` 是服务端根据已验证身份得到的允许访问范围，不能由模型自行声明。

约定检索器返回带 `document_id`、`chunk_id`、`source`、`text` 的记录列表；重排器返回同一批记录按新相关性分数排序后的列表，而不是一串裸分数。

```text
# 最多取 30 条有权访问的候选；相关记录不足时可以少于 30 条。
candidates = retriever.search(query, top_k=30, allowed_scope=user_scope)
# 只重排这些候选，保留正文和来源；不会从全库再找新记录。
ranked = reranker.rank(query, candidates)
evidence = ranked[:5]  # 取排序后的前 5 条；不足 5 条则全部保留。
# 示例：ranked 的 ID 为 ["c3", "c1"] 时，evidence 仍是这两条记录。
# candidates 为空时，约定 ranked 和 evidence 都为 []，转入无证据处理。
# 分数表示模型判断的相关程度，不是“内容为真的概率”。
```

重排不能找回候选集中不存在的正确文档；先检查是否召回，再检查是否排错。权限必须在可信应用/存储边界执行；仅写一个 `allowed_scope` 参数不会自动实现授权。进入上下文前还要检查证据质量与 Token 预算，不能保证前五条就足以回答。

## 7. Query Rewrite、Decomposition 与 Context Assembly

**重要度：工作常用。**

- **查询改写（Query Rewriting）**：把口语、指代或不完整问题改成更适合检索的查询。
- **查询分解（Query Decomposition）**：把多跳问题拆成多个子问题。
- **上下文组装（Context Assembly）**：在 Token 预算内选择、排序、去重并标注证据。
- **Grounding**：让生成内容受到外部证据约束。
- **Citation**：把答案片段关联到来源，支持核查。
- **溯源（Provenance）**：记录内容来自哪个文件、版本、页码和处理链，支持审计和更新。
- **响应合成器（Response Synthesizer）**：把多个证据片段组织成最终答案的组件；它不负责从全库召回候选。

上下文越多不一定越好。无关或互相冲突的片段会挤占预算并干扰模型。

### 上下文组装、引用与拒答（Context Assembly, Citations, and Abstention）

- 上下文组装应去除重复片段、保留来源边界、控制 Token 预算，并明确区分指令与不可信文档内容。
- 引用必须指向真正支持结论的原文，不能只列“检索到的文档”。资料不足时应返回缺少的证据和可继续查询的方向，而不是编造答案。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 8. RAG 评估与故障分层（Evaluation and Failure Layers）

**重要度：核心高频。**

RAG 至少要分开评估：

1. **摄取质量**：内容是否正确解析、切分、去重并带有来源。
2. **检索质量**：正确证据是否进入候选和最终 Context。
3. **生成质量**：答案是否忠实证据、回答问题并给出正确引用。
4. **系统质量**：延迟、成本、权限、更新和失败恢复是否可接受。

```text
答案错误
→ 先看 Context 有没有正确证据
  ├─ 没有：先查候选是否曾包含证据
  │   ├─ 包含：查重排截取、去重、组装与预算截断
  │   └─ 不包含：查资料、解析、Chunk、表示、检索与过滤
  └─ 有：查 Prompt、上下文冲突、生成与引用
```

完整诊断见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### 评测集、标注与数据隔离（Evaluation Sets, Labels, and Data Separation）

- 每个评测问题应记录参考答案或关键要点、支持答案的文档与 Chunk、问题类型和是否应拒答。
- 题型至少覆盖直接事实、跨段综合、歧义、时效冲突和无答案问题。开发集（Development Set）用于调参数，测试集（Test Set）只在方案固定后使用。
- 评测用参考答案和相关性标签不能作为被测系统的额外提示；测试问题当然要作为查询输入，正常语料中的正确证据也应可以被检索。泄漏是把题库答案作为额外知识喂入，或绕过检索直接把标注的标准 Chunk 塞给生成器，却仍宣称测量了端到端检索效果。若故意提供标准证据，应明确这是只评生成的对照实验。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### Recall@K、MRR 与 NDCG（Retrieval Metrics）

- Recall@K 衡量前 K 个结果覆盖了多少相关文档，适合关注“证据是否被找回”。
- 平均倒数排名（Mean Reciprocal Rank, MRR）关注第一个相关结果的位置，单题倒数排名为 $1/rank$。
- 归一化折损累计增益（Normalized Discounted Cumulative Gain, NDCG）支持多级相关性，并对高排名结果赋予更大权重。

先记住三种问题：前 K 条有没有找齐、第一条正确结果出现多早、多个不同相关等级是否排得合理。不要把所有指标都理解成“准确率”。

```python
relevant = {"a", "c"}
retrieved = ["b", "a", "d"]
recall_at_3 = len(relevant.intersection(retrieved)) / len(relevant)
reciprocal_rank = 1 / 2  # 第一条相关文档 a 排在第二位。
print(recall_at_3, reciprocal_rank)  # 输出: 0.5 0.5
# 结果：RR 是单题值；MRR 还需对多题 RR 求均值。
```

没有相关文档的拒答样本不能直接套用分母为零的 Recall；应单列拒答指标和明确评测约定。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### 生成正确性、忠实度、引用与拒答（Correctness, Faithfulness, Citations, and Abstention）

- 正确性（Correctness）比较答案与可信事实；忠实度（Faithfulness）检查答案陈述是否得到提供上下文支持；引用准确性检查引用片段是否真正支撑相邻结论。
- 无答案评测检查证据不足时是否拒答。模型可能正确地引用了材料，却回答了错误问题；也可能答案事实正确，但不受本次上下文支持，因此指标必须分开。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### LLM-as-a-Judge 与人工抽查（LLM-as-a-Judge and Human Review）

- LLM-as-a-Judge 使用模型按量表评价答案，适合大规模初筛复杂语言质量，但会受提示、模型偏好、答案长度、位置和自我偏好影响。
- 量表必须定义评分标准和示例；评审模型、版本和 Prompt 应固定并记录；关键样本和分歧样本需要人工抽查。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### Bad Case 分类与受控实验（Bad-case Taxonomy and Controlled Experiments）

- 失败应区分解析、切块、查询、召回、过滤、排序、上下文、生成、引用和权限问题。分类后才能选择对应改动。
- 每次实验只改变少量变量，记录数据版本、模型、Chunk 配置、Top-K、重排、Prompt、随机参数、指标、延迟和成本。
- 回归测试（Regression Test）检查已覆盖案例是否因改动退化；通过这些案例不保证所有未覆盖请求都正确。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 9. 框架位置（Framework Placement）

LlamaIndex 偏向连接数据、Document/Node、索引、Retriever 和 Query Engine；LangChain 可组合模型、Retriever、Tool 和工作流。框架简化对象连接，但不会替你决定 Chunk 策略、权限模型和评估标准。实践见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/03-LlamaIndex 与 Chatchat 的可观察实践|06-RAG 框架实践：LangChain-Chatchat 与 LlamaIndex（RAG Framework Practice with LangChain-Chatchat and LlamaIndex）]] 与 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/04-向量存储：Milvus 与 pgvector|01-Milvus 向量存储与检索（Milvus Vector Storage and Retrieval）]]。

**知识库平台（Knowledge-base Platform）**在检索组件上增加资料上传、解析配置、权限、版本、评估和应用发布界面；它是产品层，不等于某个 Vector Store。

### 无框架实现与 RAG 框架（Framework-free and Framework-based RAG）

- 无大型框架版本用于理解并测试每个接口：解析器、切块器、Embedder、Retriever、Reranker 和 Generator。
- LangChain 或 LlamaIndex 可提供连接器、索引封装、工作流和追踪集成，但抽象层可能随版本变化。业务代码应依赖自己的稳定接口，并保留替换核心组件的能力。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

深入资料：[pgvector 混合检索与重排说明](https://github.com/pgvector/pgvector#hybrid-search)。

## 10. 复习题（Review Questions）

> [!question] 1. RAG 与微调的核心差别是什么？

> [!answer]- 参考答案
> RAG 在推理时检索并提供外部证据，通常不改权重；微调通过训练改变模型参数或适配参数。

> [!question] 2. 知识库为什么不等于向量数据库？

> [!answer]- 参考答案
> 知识库是包含内容、权限、版本和流程的业务知识体系；向量数据库只是其中可选的检索存储组件。

> [!question] 3. Chunk 太大和太小分别有什么风险？

> [!answer]- 参考答案
> 太大会混入多个主题并浪费上下文；太小会切断语义和上下文，导致召回片段难以独立理解。

> [!question] 4. 为什么更换 Embedding Model 后通常要重建向量？

> [!answer]- 参考答案
> 不同模型产生的坐标空间语义不同，旧文档向量与新查询向量不能默认比较。

> [!question] 5. 稀疏检索和稠密检索各自擅长什么？

> [!answer]- 参考答案
> 稀疏检索擅长精确词项、编号和专名；稠密检索擅长语义近似表达。混合检索可结合两者。

> [!question] 6. Retriever 与 Reranker 为什么常串联？

> [!answer]- 参考答案
> Retriever 从大库快速高召回地取候选；Reranker 只对少量候选精细排序，兼顾速度和精度。

> [!question] 7. Reranker 能否修复 Retriever 完全漏召正确证据？

> [!answer]- 参考答案
> 不能。Reranker 只能重排已有候选，正确证据不在候选中就无法恢复。

> [!question] 8. 为什么上下文不是越多越好？

> [!answer]- 参考答案
> 无关和冲突内容会占用 Token 预算、稀释关键信息并增加模型误用证据的机会。

> [!question] 9. RAG 回答错误时为什么先检查 Context？

> [!answer]- 参考答案
> Context 是模型实际收到的证据。若正确片段缺失，继续查它在初次召回、重排截取或组装截断的哪一步丢掉；不能一律怪检索器。若正确证据已在输入中，再查冲突版本、模型利用和引用绑定；最后答案本身不能告诉你故障在哪层。

> [!question] 10. 权限控制为什么不能只写在 Prompt 里？

> [!answer]- 参考答案
> Prompt 只是模型输入，不能构成可靠访问控制。敏感内容应在检索和服务层按主体权限过滤，避免数据先泄露给模型。


## 11. 官方资料（Official References）

- [LlamaIndex High-level Concepts](https://developers.llamaindex.ai/python/framework/getting_started/concepts/)
- [Milvus Documentation](https://milvus.io/docs)

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]

核对依据（2026-09-29）：[递归切分器](https://docs.langchain.com/oss/python/integrations/splitters/recursive_text_splitter)。用于核对本篇相关职责与简化调用，不表示覆盖所有版本和部署环境。

- [LangSmith RAG 评测教程](https://docs.langchain.com/langsmith/evaluate-rag-tutorial)：区分问题输入、检索上下文、参考答案与评分器；核验日期 2026-09-29。
