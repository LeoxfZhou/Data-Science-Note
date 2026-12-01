---
title: 03-LlamaIndex 与 Chatchat 的可观察实践
tags:
  - learning-tree/approved
  - nlp/rag
status: approved
c_teacher_version: "1.0"
created: 2026-10-13
---

# 03-LlamaIndex 与 Chatchat 的可观察实践

按概念查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/00-RAG检索证据与评估知识笔记|00-RAG检索证据与评估知识笔记]]。第一次学习先读[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/05-RAG基础教学：从退款政策到有依据的回答|退款政策基础讲义]]，再进入本篇的深入机制。


## 学习位置：把链路落成看得见状态的程序

先读[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|RAG证据链]]，需要本地模型时参考[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/03-Ollama 本地服务与调用实践|Ollama服务]]。不用先把所有指标背完，但应知道检索输出和最终答案不是同一件事。

本篇按“认识职责→连接模型→构建→持久化→重启加载→只检索→再生成”走一次；最后看Chatchat怎样把同一链路包成知识库应用。它们不是两个互斥的RAG原理。[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|评估篇]]提供验收标准，[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/04-向量存储：Milvus 与 pgvector|存储篇]]解释替换后端时不能丢掉的身份与过滤合同。

## 1. 已经知道要做什么，再看框架替你接住哪一步

我们要把退款政策交给程序，重启后还要能找到它。手工实现时会分别保存文字、片段、向量和来源；框架只是把这些步骤包装成可组合的对象。先把每个对象对应回刚才的数据流，后面看到API就知道它创建或读取了什么状态。

先分清两个容易混淆的对象：检索器（Retriever）负责从资料中找片段；查询引擎（Query Engine）负责把“找片段”和“让模型根据片段回答”接起来。前者的输出是证据，后者的输出才是答案。不同框架命名略有差异，但最小职责相近：

|对象|接收什么|产生或保存什么|Purpose|
|---|---|---|---|
|Document|文件解析后的正文与元数据|文档对象|保留来源级内容与身份|
|Node / Chunk|Document 与切分规则|可独立检索的小片段|定义证据粒度|
|Embedding Model|文本列表|固定维度向量|把文本映射到可比较空间|
|Index / Vector Store|向量、文本、ID、元数据|持久可检索状态|组织与查找候选证据|
|Retriever|查询、索引、`top_k`、过滤条件|带分数的候选 Node|只负责找证据|
|Query Engine|问题、Retriever、提示模板、LLM|答案与来源节点|把检索与生成串起来|

索引（Index）不是原文件，也不是模型。它是从原文件派生出来的检索状态。Retriever 返回片段，不负责保证最终答案；Query Engine 才会把片段交给生成模型。

```text
准备阶段：文件 → Document → Node → Embedding → Index
查询阶段：问题 → 查询嵌入 → Retriever读取Index → 候选Node
生成阶段：Query Engine组装问题和候选 → LLM → 答案与来源
```


## 2. 生成模型与嵌入模型不是一回事（LLM vs. Embedding Model）

生成模型输入提示词，输出后续 Token；嵌入模型输入文本，输出固定维度数值向量。两者可能由同一厂商提供，但接口、输出和用途不同。

|模型|输入示例|输出示例|主要作用|
|---|---|---|---|
|LLM|`请根据证据回答……`|自然语言或 JSON|生成答案|
|Embedding|`退款必须在七天内申请`|`[0.12, -0.08, ...]`|计算语义相似度|

构建索引和查询索引应使用兼容的嵌入模型。若重建时换了模型，旧向量与新查询向量即使维度相同，也未必处在同一个语义空间，通常需要重建整个索引。


## 3. LlamaIndex 的安装与服务边界（Installation and Service Boundary）

LlamaIndex 是用于组织数据、索引、检索和查询的 Python 框架；它本身不等于本地模型服务。使用 Ollama 时，职责分为：

```text
Ollama 服务：加载并运行本地生成/嵌入模型
LlamaIndex：调用模型、构建索引、检索并组装查询
Python 应用：指定资料、问题、持久化位置和产品规则
```

模块化安装示例：

```bash
python -m pip install llama-index-core llama-index-readers-file \
  llama-index-embeddings-ollama llama-index-llms-ollama
# 预期结果：安装核心框架、文件读取器，以及 Ollama 的嵌入和 LLM 适配器。
# 外部影响：需要访问软件包源，会修改当前 Python 环境；建议在虚拟环境中执行。
```

模型下载应由 Ollama 显式完成，例如分别准备一个聊天模型和一个嵌入模型。模型名称取决于本机可用模型，不能把示例名视为永久默认值。


### 3.1 从导入成功到证据正确：最小链路分层检查

第一次运行RAG时，不要把“屏幕打印了回答”当成所有环节都正确。沿用后面的图书馆例子，先确定程序读到的是那份虚构政策，再检查返回片段是否写着“蓝卡最多7本”，最后看回答有没有依据。这样能把环境、检索和生成的问题分开。

|检查层|观察什么|通过后仍不能证明什么|
|---|---|---|
|解释器与依赖|实际Python路径、包版本、完整异常；必要适配器可导入|模型已下载、服务可用、依赖组合业务兼容|
|输入与切分|实际文件路径、文档内容、块全文和来源；关键条件是否同在|块数等于教程预览、检索一定命中|
|嵌入与索引|实际维度、有限数值、条数、同一配置下的查询嵌入|相似就代表能回答，或索引已持久化|
|只检索|返回片段、来源与分数；目标证据是否真的出现|生成模型一定会正确使用证据|
|生成与核验|实际发出的上下文、答案陈述、支持片段、缺证据时的行为|一次演示足以证明整体质量、吞吐或上线效果|

安装列表要与实际导入对应。`langchain_huggingface`、`langchain_text_splitters`分别由对应集成包提供；LlamaIndex使用本地HuggingFace嵌入时需要相应的`llama-index-embeddings-huggingface`集成，不能因为装了另一个框架的HuggingFace集成就认为齐全。`>=`只给版本下界，不是锁文件，也不证明任意未来组合兼容。先选实际需要的依赖，再锁定并检查干净环境；不必为了一个FAISS例子装齐所有数据库和评测工具。

`import`失败也不必然表示最外层包未安装：内部依赖缺失、二进制库或版本不兼容都可能失败。保留异常类型和完整调用栈，先确认失败的模块与解释器，再处理。模型下载失败要查模型标识、缓存、网络和权限；解析器报缺NLTK资源时按实际异常和版本定位资源，不固定反复下载两个旧资源名。下载镜像改变制品来源，应确认信任、版本与完整性，不能把更换镜像当作所有网络错误的修复。

环境已就绪后，再检查模型适配器。`base_url/api_base`、密钥、模型ID决定请求交给谁；聊天/补全模式、上下文预算和工具调用能力还要分别匹配。LlamaIndex的`OpenAILike`在本次核对的实现中默认`is_chat_model=False`，其`chat()`会走消息转提示再补全的分支。连接只提供聊天端点的服务时，应按实际服务设置`is_chat_model=True`；上下文窗口与输出预算也应来自所用模型合同，不能把构造器默认值当成供应商规格。API兼容并不保证所有扩展功能一致。[适配器定义与分支](https://developers.llamaindex.ai/python/framework-api-reference/llms/openai_like/)（2026-10-26核对，未发起模型请求）。

教程把整条链放在一个脚本里时，重启往往会再次加载、切分和建内存索引；这不是在线查询必须重复建库。后续第4—5节分别展示构建、持久化和恢复。`knowledge.txt`这类相对路径依赖工作目录；“不存在才创建”仍意味着已有同名文件会被直接读取，运行前应确认它属于当前实验。程序调用远程LLM时会把拼好的检索文本发送出去；本地嵌入不等于整个RAG都在本地。

最后加两个对照问题：一个能由虚构政策回答，一个政策完全没有涉及。观察前者是否命中原文、后者是否说明缺口，而非只提问模型早已知道的Python常识。固定`k=3`不保证有三个合格证据，重叠长度不保证每对块恰好重叠指定字符，降低温度也不保证事实正确。示例答案、模型下载大小、Token用量与耗时应记录实际值或输出模式，不承诺每台机器得到相同预览。

> [!question] 理解检查
> 程序导入成功，也回答对了“Python用于什么”，为什么还不能证明RAG检索有效？

> [!answer]- 参考答案
> 导入只覆盖依赖加载；模型可能凭常识回答。需要检查实际输入、命中片段和生成上下文，再用资料特有事实及无答案问题验证证据使用。

### 3.2 断网部署：把完整依赖与更新合同带到设备上

假设目标设备不能联网，维护窗口才能导入新资料。先问清“设备内部”是可运行通用服务的主机、受限嵌入式设备，还是可访问内网服务器的终端。CPU架构、内存/显存、磁盘、系统与驱动、功耗和可接受延迟决定可用方案；不能直接指定Docker、某推理服务和向量数据库就宣称能部署。容器可打包运行环境，但不会创造硬件能力或自动补齐宿主机驱动。

把同一条RAG链拆开检查依赖：解析是否要联网OCR，嵌入模型是否齐全，查询是否偷偷调用云端重排，生成模型是否仍指向远程端点，日志或监控是否外发。小规模资料可能用本地索引和简单服务即可；数据库与推理框架按实际容量、并发、过滤和恢复需求选，不因离线就必须上多服务集群。若设备资源不足，可比较更小模型、经任务验证的量化或获准内网服务；内网可用与完全隔离不是同一条件。

一个**教学用发布包**可包含以下对象，不是本篇已经生成的真实安装包：

|对象|必须明确的合同|遗漏时可能发生什么|
|---|---|---|
|运行环境与依赖|目标架构、系统/驱动要求、锁定版本、许可证及可信来源|开发机能启动，设备上缺二进制库|
|生成与嵌入资源|权重、配置、Tokenizer及配套处理文件，固定修订|冷启动仍下载文件或加载失败|
|资料与检索产物|获准原文、位置映射、索引、嵌入与切分版本|向量能读但无法引用，或查询空间不兼容|
|应用配置|本地端点、容量限制、身份授权、日志策略|静默转云端或暴露敏感记录|
|发布清单与恢复材料|版本、完整性校验、受信任签名/校验渠道、回滚点|无法确认来源或撤回失败升级|

例如应用和生成权重已在本地，但嵌入模型只在开发者缓存中：导入安装包后，查询第一步就可能尝试下载嵌入模型。应在接近目标设备的干净环境中禁用外网，从冷启动开始检查解析、索引加载、查询、生成、引用和失败路径，而不是在缓存齐全的开发机上断网点一次页面。这里说明未来部署应做的验证，本轮没有运行设备或下载模型。

Transformers的官方离线说明要求预先具备模型文件，可通过`local_files_only=True`限定本地加载，或用`HF_HUB_OFFLINE=1`阻止相关Hub请求；这些设置不限制应用其他组件的联网行为。Docker的`image load`用于导入已有镜像归档，不证明外部模型卷、知识库和宿主依赖已经包含在内。[Transformers离线说明](https://huggingface.co/docs/transformers/installation#offline-mode)、[Docker镜像导入](https://docs.docker.com/reference/cli/docker/image/load/)（2026-10-31文档核对，未执行）。

更新时，维护端准备带版本的新包，设备端验证来源、完整性与兼容性，在隔离位置检查后切换完整一代；断电或导入失败应保持可恢复状态，不能边覆盖唯一旧资料边更新。模型、索引和原文映射必须相互兼容；切换后的合法记录不能被回滚盲目覆盖。不能频繁更新意味着需明确资料有效期、最近更新日期与超过时效后的降级，不代表旧资料永远适用。鉴权、日志脱敏和本地数据保护仍需落实，断网本身不是安全证明。

医疗设备这一题应先限定用途：检索维护手册与输出诊断或控制指令的风险和验收要求不同。本节只解释通用离线知识问答设计，不证明临床有效性、设备安全或合规通过；未经相应验收的生成结果不能因本地部署就获得诊断或控制权限。

## 4. 先建一次小索引，观察资料怎样变成持久状态

先不要拿整本企业资料试错。下面暂时换成两条虚构的图书馆规则，做一个能够单独运行的小实验：资料少，找错片段时容易检查。我们故意编一个借书数量，让答案不能只靠一般常识推出来。不过，答对数字仍可能是猜中；还要查看返回的来源片段，才能判断检索是否提供了依据。

准备目录：

```text
rag_demo/
├── data/
│   └── policy.txt
└── build_index.py
```

`policy.txt` 使用虚构事实，避免模型凭常识碰巧答对：

```text
星河图书馆每周三闭馆。蓝卡读者每次最多借 7 本书。
```

`build_index.py`：

```python
from pathlib import Path

from llama_index.core import Settings, SimpleDirectoryReader, VectorStoreIndex
from llama_index.embeddings.ollama import OllamaEmbedding
from llama_index.llms.ollama import Ollama

DATA_DIR = Path("data")
STORAGE_DIR = Path("storage")
if STORAGE_DIR.exists():
    raise FileExistsError("使用新的索引目录，不覆盖旧实验")
if not DATA_DIR.is_dir():
    raise FileNotFoundError("先在 rag_demo/data 放入虚构测试资料")

# Embedding 的输入是文本，输出是向量；它负责索引和相似度检索。
Settings.embed_model = OllamaEmbedding(
    model_name="nomic-embed-text",          # 必须与本机 Ollama 中的名称一致
    base_url="http://localhost:11434",      # Ollama 服务地址，不是模型文件路径
)

# LLM 的输入是“问题 + 检索证据”，输出是自然语言答案。
Settings.llm = Ollama(
    model="qwen2.5:7b",                     # 示例聊天模型，按本机资源替换
    base_url="http://localhost:11434",
    request_timeout=120.0,
)

# 输入：data 目录中的文件；输出：Document 列表。
documents = SimpleDirectoryReader(input_dir=str(DATA_DIR)).load_data()
print(f"documents={len(documents)}")
# 使用示例目录时的预期输出：documents=1

# 高层方法会切分 Document、计算嵌入并建立内存索引。
index = VectorStoreIndex.from_documents(documents)

# persist() 把索引状态写入 storage；它不会复制原始资料作为事实来源。
index.storage_context.persist(persist_dir=str(STORAGE_DIR))
print(f"persisted={STORAGE_DIR}")
# 预期输出：persisted=storage
```

此示例会调用本地服务并写文件，因此结果取决于模型、版本和环境。验收不应要求固定文件字节，而应检查：成功读取 1 个 Document、`storage/` 产生持久化文件、日志无连接或维度错误。请从 `rag_demo/` 运行；首次实验使用不存在的独立 `storage/` 目录，避免覆盖已有索引。持久化内容可能包含文档文本，同样需要权限与隐私保护。本例使用默认本地存储；外部数据库的持久化由其后端负责，不能假设一次 `persist()` 会备份所有外部状态。

> [!question] 理解检查
> `persist()` 完成后，为什么仍不能删除唯一的原始资料而不留备份？

> [!answer]- 参考答案
> 索引是可重建的派生状态，不适合作为唯一事实来源；解析器、切分器或嵌入模型升级时仍需要原始资料重建。


## 5. 重启以后先找证据，再让模型回答

上一段把状态存到了磁盘。现在想象结束程序再运行这一段：它应该读磁盘，而不是偷偷扫描原始资料重新建库。恢复后先打印片段，最后才生成答案；这样失败时能看到哪一步断了。

加载只恢复已有状态；检索返回候选证据；查询在检索后调用 LLM 生成答案。把三者分开测试，才能判断失败层级。本例持久目录只有一个索引；同一存储上下文保存多个索引时，加载还应指定正确的`index_id`，不能只凭目录存在判断对象。加载存储不会替你恢复所有外部模型服务或应用全局配置，仍要显式提供兼容依赖。

```python
from pathlib import Path

from llama_index.core import Settings, StorageContext, load_index_from_storage
from llama_index.embeddings.ollama import OllamaEmbedding
from llama_index.llms.ollama import Ollama

STORAGE_DIR = Path("storage")

# 加载时必须恢复与建库兼容的模型配置。
Settings.embed_model = OllamaEmbedding(
    model_name="nomic-embed-text",
    base_url="http://localhost:11434",
)
Settings.llm = Ollama(
    model="qwen2.5:7b",
    base_url="http://localhost:11434",
    request_timeout=120.0,
)

# 输入：持久化目录；输出：可查询的 Index 对象，不会重新读取 data/。
storage_context = StorageContext.from_defaults(persist_dir=str(STORAGE_DIR))
index = load_index_from_storage(storage_context)

# 第一层测试：只检索，不生成，直接观察证据文本与得分。
retriever = index.as_retriever(similarity_top_k=2)
nodes = retriever.retrieve("蓝卡读者最多借几本书？")
for node in nodes:
    # None 表示没有提供分数，不能伪装成确实算得 0 分。
    score = None if node.score is None else round(node.score, 4)
    print(score, node.text)
# 输出结构示例：0.xxxx 星河图书馆每周三闭馆。蓝卡读者每次最多借 7 本书。
# 分数依赖模型和后端度量，不保证落在 0～1；None 表示缺失。

# 第二层测试：检索后调用 LLM；response 同时保留答案和来源节点。
query_engine = index.as_query_engine(similarity_top_k=2)
response = query_engine.query("蓝卡读者最多借几本书？只根据资料回答。")
print(str(response))
# 语义验收：答案应为 7 本，并能在 response.source_nodes 中找到支持片段。
```

这里有两次独立检索：`retriever.retrieve(...)`用于观察候选；随后`query_engine.query(...)`会再次调用自己的检索器，并不会读取前面局部变量`nodes`。示例第二次还给问题加了“只根据资料回答”，检索输入也发生了变化，因此不能把第一次打印的候选当成第二次生成的实际证据。要比较两个层级，先固定相同查询文本、索引版本和过滤配置，再按本次响应与追踪记录核对。需要固定候选研究生成行为时，可显式把已取得的节点交给响应合成器；这是另一种实验合同，不是完整检索链路的复测。

`response.source_nodes`提供来源节点入口，不自动建立每句答案与片段的有效引用关系，也不等同完整模型请求日志。仍需查看实际组装内容、声明和支持片段；分数缺失与得分为0分开，分数也不是正确概率。[查询引擎的检索与合成实现](https://developers.llamaindex.ai/python/framework-api-reference/query_engine/retriever/)。

资料外测试可以问：“红卡读者最多借几本书？”资料没有红卡规则，系统应说明资料不足，而不是推测一个数量。默认 Query Engine 是否稳定拒答取决于模型和提示词，生产系统应显式加入拒答规则并测试。

> [!question] 理解检查
> 为什么排错时应先调用 Retriever，再调用 Query Engine？

> [!answer]- 参考答案
> Retriever 让证据层可见；若它已经漏掉正确片段，就无需先怀疑 LLM。若证据正确但答案错误，才继续检查生成层。


## 6. LlamaIndex 中的参数与边界（Parameters and Boundaries）

|参数|输入含义|常用选择|输出影响|风险|
|---|---|---|---|---|
|`input_dir`|待解析目录|独立资料目录|决定 Document 来源|混入无关或敏感文件|
|`similarity_top_k`|返回候选数量|从 2～5 建基线|候选 Node 数量|过小漏证据，过大增噪声|
|`persist_dir`|索引状态目录|版本化目录|写入/读取持久状态|误加载旧索引|
|`model_name`|嵌入模型服务名|建库与查询保持一致|决定向量空间和维度|更换后未重建|
|`request_timeout`|单次模型等待秒数|按模型速度与请求规模设置|超时前允许等待时间|过大掩盖卡死，过小误杀慢请求|

`Settings`是进程内全局默认资源：组件未显式接收配置时可从它取默认值，局部配置可覆盖相应默认。它不是每个请求独立的配置副本，也不能假定修改它会自动重建既有对象或索引。[官方配置说明](https://developers.llamaindex.ai/python/framework/module_guides/supporting_modules/settings/)。

代码示例为了展示主链路使用全局 `Settings`。在大型应用中，应注意全局设置会影响同一进程内后续组件；多租户或多模型场景更适合显式传入依赖或隔离进程。


## 7. LangChain-Chatchat 是带管理层的 RAG 应用（Platform Boundary）

LangChain-Chatchat 不是另一种向量相似度数学，而是把模型接入、知识库管理、API、界面和 Agent 等能力组合成应用。典型层次如下：

```text
Web / API 客户端
  ↓
Chatchat 应用服务：会话、知识库、模型路由、配置
  ↓
RAG 链路：加载、切分、嵌入、检索、提示组装
  ↓
模型服务与向量存储
```

开始配置前，先确认四类输入：

1. **生成模型端点**：地址、鉴权、模型名称与上下文能力；
2. **嵌入模型**：名称、维度、服务位置与批处理能力；
3. **向量存储**：本地或服务端、集合位置、距离度量与持久化；
4. **知识源**：文件类型、权限、编码、更新频率和来源标识。

历史0.3.x与更早版本存在明显配置差异；0.3.1开发指南属于YAML配置的一版历史接口。这里不把历史版本认作当前最新版。不要把旧教程里的配置文件名、初始化命令或 UI 按钮位置当成当前稳定接口。正确做法是先锁定安装版本，再阅读该版本标签下的 README 和开发文档。

> [!question] 理解检查
> Chatchat 界面能打开，是否足以证明知识库已经可用？

> [!answer]- 参考答案
> 不足。界面层可用不代表嵌入模型、向量库、索引或生成模型正常；仍需进行资料内检索、资料外拒答和来源引用测试。


## 8. Chatchat 的最小验收流程（Minimal Acceptance Flow）

不论版本的按钮和命令如何变化，知识链路可用以下测试验收：

1. 新建隔离的测试知识库；
2. 上传仅含两条虚构事实的 UTF-8 文本；
3. 等待解析、切分、嵌入和写库全部完成，记录失败文件与 Chunk 数；
4. 在“只检索”能力可用时先查看候选片段；
5. 提问一条资料内问题，检查答案、来源与原文一致；
6. 提问一条资料外问题，检查系统明确说明证据不足；
7. 重启应用，核对日志中的索引版本和持久化路径，再查询。只有确认启动时加载了已有索引、没有重新导入资料，才能用这个实验验证持久化；单凭“重启后还能回答”无法排除自动重建；
8. 在关闭自动导入、固定旧索引版本的测试条件下修改源资料，确认仅修改文件不会改变旧索引的内容；再执行更新流程，构建新版并复测。如果应用本来会自动监控资料变化，应检查它触发更新的日志，而不是期待结果永远不变。

建议测试资料：

```text
晨星实验室的门禁测试码是“橙色-42”（仅为虚构教学数据）。
晨星实验室每周五下午进行设备维护。
```

预期：资料内问题应返回对应事实并标出来源；询问“周一几点维护”应拒绝或说明资料未提供。不要用公开常识作测试，否则即使检索失败，模型也可能猜对。


## 9. 两种工具怎样选择（Choosing the Tool）

|需求|LlamaIndex|LangChain-Chatchat|
|---|---|---|
|学习每一步数据流|代码可逐层观察，适合|平台封装较多|
|快速提供知识库 UI|需要自行开发|通常已集成|
|自定义检索/评估流程|代码组合灵活|需受平台扩展点约束|
|多用户、模型配置管理|需要自行实现|提供较完整应用层|
|长期维护成本|由自己的代码质量决定|还要跟随平台版本与迁移|

二者不是必须二选一。可以先用 LlamaIndex 做可测量原型，再决定是否将能力接入平台；也可以使用 Chatchat 快速验证需求，同时通过日志与 API 保留底层可观测性。


## 10. 故障诊断：验证第一处失败边界（Troubleshooting）

|现象|先验证的输入与输出|常见原因|
|---|---|---|
|客户端连接失败|服务地址是否监听、健康检查是否成功|服务未启动、端口或网络错误|
|提示模型不存在|服务端模型列表|名称拼写错误、模型未拉取|
|文件数为 0|资料目录、扩展名、读取日志|路径错误、权限或解析器缺失|
|建立索引时报维度错|嵌入输出维度与集合 Schema|混用模型或旧集合|
|检索不到虚构事实|解析正文、Chunk、候选 Node|切分、嵌入或旧索引问题|
|证据正确但回答错误|最终提示与 LLM 原始响应|提示、上下文冲突、模型能力|
|重启后数据消失|持久化目录和实际加载路径|只建内存索引或加载了别处|

日志要能关联请求 ID、索引版本、模型名、Chunk ID 与耗时；不要为了调试把机密文档全文无条件写入日志。

> [!question] 理解检查
> 重启后查询结果消失，为什么不能直接断定“向量库坏了”？

> [!answer]- 参考答案
> 还需确认是否执行过持久化、启动时是否加载了同一目录、路径是否相对不同工作目录，以及应用是否仍指向原集合。


## 11. 最小独立任务（Independent Practice）

1. 用一份包含两条虚构事实的文本建立 LlamaIndex 索引；
2. 分别打印 Document 数、Retriever 返回的文本和最终答案；
3. 持久化后结束程序，再从磁盘加载，不允许重新读取 `data/`；
4. 完成资料内和资料外测试；
5. 写出同一知识库若迁移到 Chatchat，需要配置的生成模型、嵌入模型、向量存储和知识源四类输入；
6. 修改源文本但不重建，解释旧结果；随后构建新索引并记录版本。

> [!question] 独立验收
> 如何证明第二次查询来自磁盘加载的旧索引，而不是重新扫描了源文件？

> [!answer]- 参考答案
> 加载程序只读取 `storage/`，不调用 `SimpleDirectoryReader`；日志显示加载的索引版本，并且修改 `data/` 后结果仍保持旧内容。


## 12. 第一次必须掌握与以后再查（Learning Priorities）

第一次必须掌握：核心对象职责、生成与嵌入模型区别、构建/持久化/加载、Retriever 与 Query Engine 区别、资料内外验收和版本边界。复杂 Agent、分布式部署、平台插件机制与高级回调可在主链路稳定后再查。


## 13. 参考资料与验证范围

下面接口按2026-10-13可访问官方文档静态核对；未安装依赖、启动模型或执行持久化。代码可读和语法通过，不等于在你的设备已跑通。包版本、模型语言能力、前缀和资源用量仍需实际验收。

- LlamaIndex Documentation, *Loading Data*。
- LlamaIndex Documentation, *Vector Store Index*。
- [LlamaIndex 持久化、加载及外部后端边界](https://developers.llamaindex.ai/python/framework/module_guides/storing/save_load/)。
- [LlamaIndex Ollama 适配器与请求参数](https://developers.llamaindex.ai/python/framework/integrations/llm/ollama/)。
- LlamaIndex Documentation, *Retriever*。
- LangChain-Chatchat README 与 0.3.1 开发指南：用于确认 0.3.x 的平台职责与 YAML 配置边界。

- [LlamaIndex向量索引](https://developers.llamaindex.ai/python/framework/module_guides/indexing/vector_store_index/)
- [Chatchat官方仓库与版本入口](https://github.com/chatchat-space/Langchain-Chatchat)
