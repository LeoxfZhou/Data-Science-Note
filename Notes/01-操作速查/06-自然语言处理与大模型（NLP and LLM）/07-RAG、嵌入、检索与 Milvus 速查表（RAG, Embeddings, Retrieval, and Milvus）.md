---
title: "RAG、嵌入、检索与 Milvus 速查表（RAG, Embeddings, Retrieval, and Milvus Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - rag/retrieval
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11+；PyTorch/Hugging Face 配套稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-27
verified_at: 2026-09-27
---
# RAG、嵌入、检索与 Milvus 速查表（RAG, Embeddings, Retrieval, and Milvus Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
文本流水线必须保存分词器、词表、特殊 token、最大长度、标签映射和评估脚本；训练与推理完全复用。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级依赖后应重新运行示例与测试。
## 2. 包级安装与导入索引（Package Installation and Import Index）
### 2.1 LlamaIndex（LlamaIndex）
- **安装包（Distribution）**：整合包 `llama-index`；按连接器最小安装时使用对应的 `llama-index-core`、`llama-index-readers-*`、`llama-index-llms-*`、`llama-index-embeddings-*`。
- **导入模块（Import Module）**：统一从 `llama_index` 命名空间导入，例如 `llama_index.core`。
- **安装命令（Installation）**：`python -m pip install -U llama-index`；生产环境按实际组件改用最小拆分包并固定版本。
- **用途（Purpose）**：文档读取、节点切分、索引、检索、查询和存储持久化。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|RAG 原理、文档切分、嵌入与检索]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|文档对象|`Document(text=..., metadata=...)`|返回文档|
|目录读取|`SimpleDirectoryReader(path).load_data()`|读取文件并返回文档列表|
|构建索引|`VectorStoreIndex.from_documents(documents)`|嵌入并返回索引；可能联网与持久化|
|检索器|`index.as_retriever(similarity_top_k=k)`|返回检索器|
|查询引擎|`index.as_query_engine(...)`|返回检索生成接口|
|持久化|`index.storage_context.persist(persist_dir=path)`|写入索引状态|
|重新加载|`load_index_from_storage(StorageContext.from_defaults(persist_dir=path))`|读取并恢复索引|

```python
from llama_index.core import Document

document = Document(text="RAG combines retrieval and generation.", metadata={"source": "demo"})
print(document.metadata["source"], len(document.text))  # 输出: demo 38
```
- **边界（Boundary）**：构建向量索引通常需要嵌入模型，默认配置可能联网；生产环境必须显式固定嵌入模型、向量维度、持久化目录和索引版本。
### 2.2 FlagEmbedding（FlagEmbedding）
- **安装包（Distribution）**：`FlagEmbedding`。
- **导入模块（Import Module）**：`FlagEmbedding`。
- **安装命令（Installation）**：`python -m pip install -U FlagEmbedding`。
- **用途（Purpose）**：BGE 系列稠密嵌入、重排序和检索模型。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|RAG 原理、文档切分、嵌入与检索]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|加载嵌入模型|`FlagModel(model_name_or_path, use_fp16=True)`|加载权重并返回编码器|
|编码查询|`model.encode_queries(texts)`|返回二维向量数组|
|编码语料|`model.encode_corpus(texts)`|返回二维向量数组|
|加载重排器|`FlagReranker(model_name_or_path, use_fp16=True)`|加载交叉编码重排器|
|计算分数|`reranker.compute_score(pairs)`|返回相关性分数|

```python
from FlagEmbedding import FlagModel

# model = FlagModel("BAAI/bge-small-zh-v1.5", use_fp16=False)
# vectors = model.encode_queries(["什么是向量检索？"])
# 首次执行可能下载模型并占用大量内存；向量值依赖模型版本，不提供固定输出。
```
### 2.3 PyMilvus（Milvus Python SDK）
- **安装包（Distribution）**：`pymilvus`。
- **导入模块（Import Module）**：`pymilvus`。
- **安装命令（Installation）**：`python -m pip install -U pymilvus`。
- **用途（Purpose）**：连接 Milvus、管理集合、写入向量并执行近似最近邻检索。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/04-向量存储：Milvus 与 pgvector|Milvus 向量存储与检索]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建客户端|`MilvusClient(uri=..., token=...)`|返回客户端；连接可能延迟到首次操作|
|创建集合|`client.create_collection(collection_name=..., dimension=...)`|创建持久化集合|
|插入|`client.insert(collection_name=..., data=rows)`|写数据并返回主键/计数信息|
|检索|`client.search(collection_name=..., data=vectors, limit=k, output_fields=[...])`|返回分批命中列表|
|标量查询|`client.query(collection_name=..., filter=..., output_fields=[...])`|返回实体字典列表|
|删除|`client.delete(collection_name=..., ids=...)`|持久化删除并返回结果|

```python
from pymilvus import DataType

print(DataType.FLOAT_VECTOR.name)  # 输出: FLOAT_VECTOR
# MilvusClient 的建表、插入、检索和删除依赖外部服务；真实 URI 与令牌必须来自环境变量。
```
- **形状边界（Shape Boundary）**：写入向量维度必须和集合 schema 完全一致；索引度量（如 COSINE/IP/L2）必须与嵌入归一化策略一致。
### 2.4 Unstructured 与 Python-Markdown（Document Parsing Packages）
- **安装包（Distribution）**：`unstructured`（按格式选择 `unstructured[md]`、`unstructured[docx]` 等 extra）、`Markdown`。
- **导入模块（Import Module）**：`unstructured`、`markdown`。
- **安装命令（Installation）**：`python -m pip install -U 'unstructured[md,docx]' Markdown`；部分格式还需系统级解析器。
- **用途（Purpose）**：Unstructured 把多种文档拆为语义元素；Python-Markdown 把 Markdown 转为 HTML，供加载器或预处理流程使用。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|RAG 原理、文档切分、嵌入与检索]]。

```python
import markdown
from unstructured.partition.text import partition_text

html = markdown.markdown("# Title")
elements = partition_text(text="Title\n\nBody")
print(html, len(elements))  # 输出: <h1>Title</h1> 2
```
- **边界（Boundary）**：PDF、Office、OCR 等格式可能需要额外系统依赖且解析结果受版式影响；必须抽样核对标题、表格、页码和阅读顺序。
## 文档解析、切块与嵌入（Ingestion, Chunking, and Embeddings）
切块应保持语义单元和来源元数据；大白话：把长文切成能独立回答问题的小段，再转成可比较的向量。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|加载文档|`loader.load()`|返回 Document 列表|
|递归切块|`RecursiveCharacterTextSplitter(chunk_size,chunk_overlap)`|返回文档块|
|Token 切块|`按 tokenizer 长度切分`|返回不超过上下文预算的块|
|元数据|`{'source':path,'section':title,'version':...}`|随块保存来源|
|嵌入|`embedding_model.embed_documents(texts)`|返回向量列表|
|查询嵌入|`embedding_model.embed_query(query)`|返回单向量|
|归一化|`vector/np.linalg.norm(vector)`|返回单位向量|
|批处理|`按 API 上限与 token 数分批`|返回全部嵌入|
|指纹|`sha256(normalized_content)`|返回去重与增量索引键|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。
### 切块后的来源合同（Chunk Provenance）

PDF 提取到文字只得到待审核候选；空页须区分空白、扫描或解析失败。页码与来源身份在切块前保留，OCR 后仍检查数字、单位与阅读顺序。代码入口：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#3.3 从 PDF 页面到可审核文本（Page Extraction）|PDF 逐页提取与 OCR 分流]]。

授权范围由服务端身份确定，再在范围内取 Top-K；先取全库 Top-K 再过滤可能漏掉合法证据。对照代码：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#6.3 先限定可见范围，再取 Top-K（Authorization before Ranking）|授权与排序顺序]]。

每个块保留正文、source_id、version、页码/标题路径、可信权限域、位置和切分配置。字符偏移应指向实际保存的解析文本；清洗后不能假称它仍是原 PDF 字节偏移。内容哈希辅助判断文本变化，不代替文档 ID、租户或授权。

空解析先查空白页、OCR 或解析失败，不写入空块；跨页条件和表格需保留结构。独立代码与输出：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#4.3 让每个块都能回到来源（Provenance-preserving Chunks）|带元数据的切块]]。

## 检索、重排与上下文（Retrieval and Reranking）
召回先广泛找候选，重排再精确排序；生成只接收预算内证据。

[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#6.1.1 BM25 为什么不只是数关键词（Lexical Scoring）|BM25 因子的数值示例]]；[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#6.2.1 RRF 如何把两路候选合成一列（Fusion Walkthrough）|RRF 教学函数定义与合并过程]]。先保证每路授权和稳定 ID 一致；RRF 只用名次，不校准真假概率。每路候选深度、融合后条数、重排输入和最终证据数分别记录。

引用校验使用**实际入选上下文**的 ID，而不是所有候选 ID。预算不足不能截掉关键例外条件；空证据与服务故障分别处理。独立示例：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#7.1 组装后才知道模型真正看到了什么（Evidence Assembly）|上下文组装与引用边界]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|稠密检索|`vector_store.similarity_search(query,k=10)`|返回相似文档|
|带分数|`similarity_search_with_score(query,k)`|返回文档分数对|
|元数据过滤|`filter={'tenant_id':...}`|限制搜索范围|
|MMR|`max_marginal_relevance_search(query,k,fetch_k)`|返回兼顾相关性与多样性的文档|
|混合检索|`rrf(rankings, rank_constant=60, limit=5)`（详细笔记的教学函数）|返回最多 5 个 ID/融合分数；60 是平滑常数，不是召回条数|
|交叉编码重排|`model.predict([(query, text), ...], batch_size=16)`（Sentence Transformers CrossEncoder）|每个配对的分数；单分数模型按输入顺序对应，须连同来源排序|
|查询改写|`原问题 + 必要上下文 → 独立查询`（流程示意）|保留实体、时间和否定；不明确则澄清|
|Multi-Query / HyDE|`多个查询分别召回 / 假设文本嵌入后召回`（流程示意）|真实文档候选；生成的假设文本不是事实证据|
|阈值拒答|`top_score<threshold`|返回证据不足状态|
|上下文预算|`按重排分数累积至 token 上限`|返回最终证据块|
|引用|`为每块分配稳定 source id`|返回可追踪答案|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。
重排示例与改写边界：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#6.2.2 重排器看到的是问题与片段对（Reranker Input and Output）|真实接口与离线排序测试]]；[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答#6.4 改写、多个查询与假设文档（Query Transformation）|查询变换]]。模型的配对长度限制与推理 batch_size 不等于最终证据条数；分数不是事实概率，改写不增加权限。

## Milvus 索引与评估（Milvus and Evaluation）
向量维度、距离类型和索引参数必须与嵌入模型一致。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|连接|`MilvusClient(uri=...,token=...)`|返回客户端|
|创建集合|`client.create_collection(name,dimension,metric_type='COSINE')`|创建集合|
|插入|`client.insert(collection_name,data)`|写向量并返回结果|
|搜索|`client.search(collection_name,data=[query],limit=k,filter=...)`|返回命中列表|
|标量查询|`client.query(collection_name,filter,output_fields=...)`|返回实体列表|
|删除|`client.delete(collection_name,ids=...)`|删除实体，有外部副作用|
|索引|`client.create_index(collection_name,index_params)`|创建 ANN 索引|
|加载集合|`client.load_collection(name)`|载入查询资源|
|Recall@k|`前 k 个唯一结果中命中的相关项数 / 已标注相关项总数`|返回覆盖比例；不是只看有没有命中的 Hit@k|
|MRR@k|`逐题 RR@k 求平均`|首条相关结果越靠前越好；只检查前 k 条|
|nDCG@k|`实际 DCG@k / 全部合格标签的理想 DCG@k`|分级相关性排序质量；固定收益与折损公式，不适用样本单列|

统计边界：空标准证据需区分资料外与标签缺失；固定分母 Precision@k 在返回不足 k 条时仍除以 k。RR@k 只看前 k，先逐题计算再平均；不能把系统超时样本静默删掉。实现与数值示例：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#3. 证据有没有找到、排得怎样：先手算再命名|检索指标的输入与统计合同]]。

标签必须绑定语料快照、权限和标注版本；换切分器时检查标准证据映射，不能继续硬比旧 Chunk ID。[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#2.1 标签要绑定什么版本和权限（Label Provenance and Scope）|标签版本与范围]]；[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#3.1 用 nDCG 比较相关程度和顺序（Graded Ranking Example）|nDCG 计算示例]]：等级 A=3、B=1、C=0，按指数收益计算，B/A/C 得 0.7098，A/B/C 得 1。

生成评估另看声明是否受最终上下文支持、引用是否真支持对应声明、是否漏答与误拒答。模型裁判先固定量表，再做结构检查和人工校准；合法 JSON 不代表判断正确。[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#4.1 先拆声明，再计算支持与引用（Claim-level Evaluation）|声明与引用计分]]；[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#4.2 让模型辅助判分，而不是宣布真相（LLM Judge and Human Review）|模型裁判与人工复核]]。

### 参数与边界（Parameters and Boundaries）
- 先固定按文档还是 Chunk 计分、k、标签集合及收益公式，再比较方案。
- 未标注不等于不相关；越权证据不能因相关而被奖励，系统失败不能静默剔除。
- 排名指标不证明生成答案正确，需另外检查忠实度、引用和拒答。
实验报告先按固定 question_id 配对，检查改善和退步，再汇总分类指标；漏跑、超时不能从分母中悄悄消失。[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#5.1 从同一批问题做逐题对照（Paired Regression Comparison）|对照代码与报告口径]]；[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#8.1 一条坏例怎样追到丢失证据的位置（Bad-case Trace）|证据丢失的排错示例]]。

## Dify、Coze 与 Ollama（Application Platforms and Local Models）
Dify 和 Coze 用于编排模型、知识库、工具与工作流；Ollama 负责在本机启动和提供模型推理接口。平台不是模型本身，模型服务也不会自动完成 RAG 的切块、索引和引用管理。

|功能（Operation）|实际写法（Usage）|返回值与状态变化|
|---|---|---|
|本地模型列表|`ollama list`|输出本机已安装模型|
|启动模型服务|`ollama serve`|启动本地 HTTP 服务并持续占用进程|
|拉取模型|`ollama pull <model>`|下载模型文件，有网络与磁盘副作用|
|Dify 知识库|`上传文档 → 切块 → 嵌入 → 建索引`|创建可检索的数据集与索引|
|Dify 工作流|`开始节点 → 检索 → LLM → 结束节点`|按节点传递变量并返回结果|
|Coze 工作流|`模型、插件、知识库与节点编排`|形成托管应用工作流|
|文件转记录|`上传 → 解析 → 字段校验 → record_id`|返回可迭代的标准记录列表|
|逐条迭代|`records → 子流程(record) → result`|每条结果保留稳定 ID 与状态|
|分批处理|`records → chunks(batch_size)`|限制上下文、并发、速率和单批成本|
|结果聚合|`results + errors → coverage + report`|返回成功结果、失败列表与覆盖率|
|外部副作用|`人工确认 → 邮件/群消息/发布`|改变外部状态；必须记录回执与幂等键|
|容器访问宿主机|`http://host.docker.internal:<port>`|让 Docker Desktop 容器访问宿主机服务|
|容器访问 Compose 服务|`http://<service-name>:<port>`|通过 Compose 网络的服务名解析目标容器|

### 批量工作流边界（Batch Workflow Boundaries）
- **稳定映射**：每条记录携带 `record_id` 和来源索引；并发返回顺序不能代替来源顺序。
- **部分失败**：最终输出同时保留 `results`、`errors`、总数、成功数与失败数，不能把部分成功写成全部成功。
- **有限重试**：只重试暂时性错误和失败记录；发送消息、写数据库等副作用先查询状态或使用幂等键。
- **产物血缘**：报告章节、PPT 页面、分镜、图片和视频均使用稳定 ID 与版本，人工替换时新增版本而非静默覆盖。

### 地址选择（Address Selection）
- **浏览器访问宿主机服务**：通常使用 `localhost:<host_port>`。
- **容器访问宿主机 Ollama**：Docker Desktop 通常使用 `host.docker.internal:11434`；Linux 原生 Docker 可能需要显式添加 host gateway。
- **容器互访**：使用 Compose 服务名和容器端口，不使用宿主机映射端口。
- **排错顺序**：先确认 Ollama 进程和模型，再从宿主机测试 HTTP，然后进入 Dify 容器测试相同地址，最后检查平台中的模型名称、凭据与超时。
### Ollama HTTP 最小调用（Minimal Ollama HTTP Call）
```bash
curl http://127.0.0.1:11434/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"qwen3:8b","prompt":"只回复 OK","stream":false}'
# 需要 ollama serve 与已下载模型；响应文本、耗时和资源占用依赖本地模型。
# 预期响应结构：{"model":"qwen3:8b","response":"OK","done":true,...}
```
### Dify API 最小调用（Minimal Dify API Call）
```bash
curl -X POST "$DIFY_BASE_URL/v1/chat-messages" \
  -H "Authorization: Bearer $DIFY_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"inputs":{},"query":"只回复 OK","response_mode":"blocking","user":"local-user"}'
# 会调用外部或本地 Dify 应用；API Key 必须来自环境变量，输出取决于应用工作流。
# 预期响应至少包含 answer、conversation_id 和 message_id 等字段。
```
### Coze API 最小调用（Minimal Coze API Call）
```bash
curl -X POST "$COZE_BASE_URL/v3/chat" \
  -H "Authorization: Bearer $COZE_API_TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"bot_id\":\"$COZE_BOT_ID\",\"user_id\":\"local-user\",\"stream\":false,\"additional_messages\":[{\"role\":\"user\",\"content\":\"只回复 OK\",\"content_type\":\"text\"}]}"
# 会访问 Coze 服务；端点与字段必须按所用地区和当前官方 API 版本复核。
```
## LlamaIndex 本地 RAG（LlamaIndex Local RAG）
LlamaIndex 把数据连接器、节点切分、索引、检索器和查询引擎串起来。生成模型（LLM）负责组织答案，嵌入模型（Embedding Model）负责把文本转换为向量，二者不能互换。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|读取目录|`SimpleDirectoryReader('data').load_data()`|返回 `Document` 列表；读取本地文件|
|构建向量索引|`VectorStoreIndex.from_documents(documents)`|切分、嵌入并返回索引，可能调用模型服务|
|创建检索器|`index.as_retriever(similarity_top_k=4)`|返回只召回节点的检索器|
|执行检索|`retriever.retrieve(query)`|返回带分数的 `NodeWithScore` 列表|
|创建查询引擎|`index.as_query_engine(similarity_top_k=4)`|返回“检索 + 生成”的查询入口|
|执行问答|`query_engine.query(question)`|返回响应对象，可能产生网络或本地推理副作用|
|持久化索引|`index.storage_context.persist(persist_dir='storage')`|写入索引、文档与元数据文件|
|加载存储|`StorageContext.from_defaults(persist_dir='storage')`|读取持久化状态并返回存储上下文|
|恢复索引|`load_index_from_storage(storage_context)`|返回已恢复索引，避免重新嵌入|

### 最小本地索引模板（Minimal Local Index Template）
```python
from llama_index.core import SimpleDirectoryReader, VectorStoreIndex

documents = SimpleDirectoryReader("data").load_data()
index = VectorStoreIndex.from_documents(documents)
retriever = index.as_retriever(similarity_top_k=2)
nodes = retriever.retrieve("项目使用什么数据库？")
print(len(nodes) <= 2)  # True
# 构建和检索可能调用嵌入服务；召回内容取决于本地文档。
```
### 持久化与故障排查（Persistence and Troubleshooting）
- **模型未配置**：显式设置 LLM 和 Embedding Model；只想检索时仍然需要嵌入模型，但可以不调用生成模型。
- **索引重复构建**：启动时优先检测持久化目录并恢复；文档变化时按内容指纹增量更新或明确重建。
- **恢复后结果不同**：核对嵌入模型名称、向量维度、切块参数、元数据 schema 和库版本。
- **召回为空**：检查输入文件是否被加载、切块是否为空、查询与文档语言是否匹配以及 `similarity_top_k` 和过滤条件。
- **容器连接失败**：从发起请求的运行环境判断 `localhost` 指向谁，再选择服务名、`host.docker.internal` 或真实网络地址。
## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，确认数据、损失和指标链路正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：冻结随机行为、关闭梯度、统一预处理并验证输出 schema。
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
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/01-从循环状态到门控记忆与字符生成|01-循环神经网络、词嵌入与文本生成（RNN, Word Embedding, and Text Generation）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|RAG 原理、文档切分、嵌入与检索]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/04-向量存储：Milvus 与 pgvector|Milvus 向量存储与检索]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/03-Ollama 本地服务与调用实践|Ollama 本地模型服务与客户端调用]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/01-从模型到应用：固定工作流与 LangChain|AI 应用平台中的知识库、Agent 与工作流]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/01-从模型到应用：固定工作流与 LangChain|Dify、Coze 与 Coze Studio 平台实践]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/AI工作流（AI Workflows）/01-批量业务分析与多模态内容生产工作流（Batch Business Analysis and Multimodal Content Production Workflows）|批量业务分析与多模态内容生产工作流]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/03-LlamaIndex 与 Chatchat 的可观察实践|RAG 框架实践：LangChain-Chatchat 与 LlamaIndex]]
## 官方参考（Official References）
- [LlamaIndex 文档](https://docs.llamaindex.ai/)
- [Milvus PyMilvus 安装文档](https://milvus.io/docs/install-pymilvus.md)
- [Milvus 向量检索文档](https://milvus.io/docs/single-vector-search.md)
- [FlagEmbedding 官方仓库](https://github.com/FlagOpen/FlagEmbedding)
- [Milvus 文档](https://milvus.io/docs)
- [LangChain Retrieval](https://docs.langchain.com/oss/python/langchain/retrieval)
