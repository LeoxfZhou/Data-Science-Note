---
title: 常用 NLP 与 AI 系统架构链路（Common NLP and AI System Architecture Flows）
aliases:
  - 常用 AI 系统架构
tags:
  - notes1.0/published
  - c-teacher/1.0
  - ai/architecture
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: scenario-driven
created: 2026-09-22
updated: 2026-09-29
---
# 常用 NLP 与 AI 系统架构链路（Common NLP and AI System Architecture Flows）
## 0. 学习目标与使用方法（Learning Goal and Usage）

单独认识 `Retriever`、`Queue` 或 `Gateway` 仍可能不知道项目怎样运行。这篇用十条工作常见链路回答：先经过什么、每个组件产生什么、为什么需要下一层、失败时从哪里开始检查。

第一次学习建议先看 `1、3、4、5、7、9`；其余按实际项目查询。以下是职责示意与设计案例，不代表已实现或上线的个人项目；箭头表达主要数据流，不意味着每种系统都必须包含全部组件。

## 1. 用户注册、密码存储与登录（Registration and Login）

**场景**：网站需要保存用户登录凭据，但数据库泄漏时不能直接暴露明文密码。

```text
注册：
浏览器提交 username + password
→ TLS 保护传输
→ 应用校验密码规则
→ Argon2id 生成 Salt、应用成本参数并计算哈希
→ 数据库保存 user_id + 编码哈希

登录：
浏览器提交 username + password
→ 按 username 读取编码哈希
→ Argon2id verify
→ 成功：创建 Session 或签发 Token
→ 后续请求再做 Authorization
```

**为什么要逐层存在**：TLS 保护网络传输；Argon2id 降低数据库泄漏后的离线猜测速度；Session/Token 携带认证结果；Authorization 限制具体资源权限。

**第一失败检查点**：先区分用户不存在、密码验证失败、会话创建失败还是权限拒绝。日志不得记录明文密码或完整凭据。

## 2. 文本分类从语料到 API（Text Classification Lifecycle）

**场景**：把客服消息分类为退款、物流、账户和其他。

```text
历史消息 + 标签
→ 按部署目标隔离用户/时间及关联重复样本
→ 仅用训练集拟合需学习的预处理；固定已有Tokenizer版本
→ 训练分类模型
→ 验证阈值与错误类型
→ 保存模型 + Tokenizer + Label Map
→ 模型服务
→ 应用 API 返回类别、分数和模型版本
```

模型文件不能脱离 Tokenizer 和标签映射独立解释。离线准确率也不能代替线上输入 Schema、延迟和漂移监控。

**第一失败检查点**：输出类别错位时先检查 Label Map 和预处理版本，不要立刻重新训练。

### 文本处理 API 的设计与验收（Text-processing API Design and Validation）

- **问题（Problem）**：统一接收 TXT、JSONL 与 CSV，完成清洗、去重和统计，同时对坏编码、空文件和超大文件给出可诊断错误。
- **关键设计（Key Design）**：上传层限制大小和类型；解析层按格式分派；清洗层保持纯函数；统计层输出 Pydantic Schema；日志只记录元数据和错误类型。
- **测试重点（Test Focus）**：正常文件、空文件、编码错误、异常行、重复记录、超限文件、并发上传与外部依赖失败。
- **排错与边界（Troubleshooting and Boundaries）**：哪些操作会阻塞事件循环？文件读取、Pandas 清洗和 CPU 密集统计都可能阻塞；应根据规模选择线程池、进程池、流式处理或后台任务。

详细学习：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/00-Python数据表达与控制流知识笔记|Python数据表达与控制流]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python函数、资源与状态]]、[[Notes/01-操作速查/01-编程基础（Programming）/03-Python 并发与网络编程速查表（Python Concurrency and Network Programming）]]。

## 3. LLM 在线推理服务（Online LLM Inference）

**场景**：多个客户端通过统一 API 使用公司部署的大语言模型。

```text
客户端
→ API Gateway：TLS、认证、限流、路由
→ 应用服务：输入校验、Prompt、业务规则
→ 模型服务：调度、Batch、流式响应
→ 推理运行时：Tokenizer、Prefill、Decode、KV Cache
→ GPU / CPU + 模型制品
```

**为什么分层**：Gateway 管统一入口，应用服务理解业务，模型服务管理请求和并发，运行时执行模型计算，硬件提供算力。

**第一失败检查点**：
- 401/403：先查认证授权；
- 429：查限流或容量；
- TTFT 高：查排队、冷启动和 Prefill；
- TPOT 高：查 Decode、硬件和并发；
- 输出格式错：查应用 Prompt 与结构化合同。

### 统一大模型调用服务的设计与验收（Unified LLM Gateway Design and Validation）

- **接口（Interface）**：同一 API 选择本地或云端 Provider，支持普通、流式和结构化回答。
- **可靠性（Reliability）**：连接/读取超时、有限重试、并发上限、取消传播和错误分类。
- **可追踪性（Traceability）**：记录 Provider、模型、请求 ID、延迟、Token、结束原因和错误类型，不静默切换模型。
- **测试（Testing）**：Mock 供应商边界，覆盖成功、超时、`429`、无效 JSON、客户端取消和模型不可用。
- **排错与边界（Troubleshooting and Boundaries）**：为什么不自动切换模型？静默切换会改变质量、价格、隐私边界和可复现性；若业务需要降级，必须显式记录策略与实际使用模型。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

## 4. RAG 索引链（RAG Indexing Pipeline）

**场景**：把产品手册做成可检索知识库。这里展开向量实现；关键词或结构化检索也是RAG的可选路径，不必全部生成Embedding。

```text
PDF / HTML / 数据库
→ Loader 读取来源
→ Parser 提取正文、标题、页码和表格
→ 清洗与去重
→ Chunker 切片并保留 Metadata / ACL
→ Embedding Model 生成向量
→ Vector Store 建索引
→ 保存 manifest：来源、版本、模型、维度、时间
```

**为什么需要 Manifest**：只看到向量无法判断它来自哪个版本、哪种模型或是否已经覆盖最新资料。Manifest 支持重建、审计和蓝绿切换。

**第一失败检查点**：先随机抽查解析文本和 Chunk，再检查 Embedding/索引；不要在原文已经乱码时只调检索参数。

## 5. RAG 查询链（RAG Query Pipeline）

**场景**：用户询问产品退款规则，系统必须根据最新版手册回答并给出处。

```text
用户问题
→ 认证与知识库 ACL
→ 可选 Query Rewrite / Decomposition
→ 可信检索边界内：带 Metadata Filter 的稀疏/稠密召回
→ 可选 Reranker 精排
→ Context Assembly：去重、排序、引用、Token 预算
→ LLM 生成
→ 有依据的答案 + Citation + 版本信息，或说明缺证据
```

**为什么可在Retriever后加Reranker**：前者取候选，后者重新比较小候选集；是否采用要看质量与成本，重排不保证证据充分。过滤计划可以不同，但越权内容不得离开可信检索边界进入模型或未授权的重排服务。

**第一失败检查点**：答案错时先查看最终Context。若缺证据，分别查初次召回、重排截取和组装截断；有证据仍答错，再查版本冲突、模型使用和引用绑定。

### 法规知识库项目的设计与验收（Regulation RAG Design and Validation）

- **数据（Data）**：只使用允许公开访问的法规，保存文档版本、条款、页码和来源 URL。
- **基础版本（Baseline）**：解析、结构切块、Embedding、Top-K、带引用回答和无答案拒答，不依赖大型框架。
- **对照版本（Comparison）**：使用一个 RAG 框架复现相同数据契约和评测集，比较开发效率与可控性。
- **测试（Testing）**：至少包含直接事实、跨段、歧义和无答案问题；追踪每个答案到原文。
- **排错与边界（Troubleshooting and Boundaries）**：更换 Embedding 为什么需要重建索引？因为新模型产生的向量空间不同，旧文档向量与新查询向量不可直接比较。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

### 多用户 RAG 后端的设计与验收（Multi-user RAG Backend Design and Validation）

- **架构（Architecture）**：FastAPI 接口层 → 认证与权限 → PostgreSQL 主数据 → 后台解析/Embedding → pgvector 检索 → LLM 流式生成；Redis 只承担明确的缓存、会话、限流或任务状态场景。
- **一致性（Consistency）**：唯一约束防重复；状态机记录处理进度；删除采用可重试协调流程；模型不可用不影响已上传数据。
- **安全（Security）**：每次查询带租户过滤，密码安全哈希，上传限制，密钥不入库不入日志。
- **证据（Evidence）**：两名测试用户隔离、故障重试、删除后不可召回、Mock 模型失败、端到端数据流图。

详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|01-FastAPI 请求、响应与数据契约（FastAPI Requests, Responses, and Data Contracts）]]。

### 可评测企业级 RAG 的设计与验收（Evaluated RAG Design and Validation）

- **评测集（Evaluation Set）**：至少覆盖事实、跨段、歧义和无答案问题，并标注相关 Chunk。
- **对照实验（Ablation）**：比较两种 Chunk 配置、稀疏与向量检索、混合检索以及加入 Reranker 前后。
- **指标（Metrics）**：Recall@K、MRR/NDCG、答案正确性、忠实度、引用准确性、拒答、P50/P95 延迟和成本。
- **证据（Evidence）**：保存配置、结果、图表和至少 20 个 Bad Case；不能只展示挑选出的成功示例。
- **排错与边界（Troubleshooting and Boundaries）**：指标下降如何定位？先看检索命中和排名，再检查最终上下文，最后检查生成与引用，按阶段缩小范围。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|04-RAG 原理、文档切分、嵌入与检索（RAG Principles, Chunking, Embeddings, and Retrieval）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|05-RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]。

## 6. Agent、Tool Calling 与 MCP（Agent Tool Flow）

**场景**：AI 助手需要查日历、读项目文件并创建工单。

```text
用户目标
→ Host 中的 Agent 读取允许的 Tool Schema
→ 模型提出 Tool Call
→ 应用检查参数、权限与副作用
→ MCP Client 把请求发给对应 MCP Server
→ Server 调用本地系统或远端 API
→ Observation 返回 Agent State
→ 模型决定继续、询问用户或结束
```

**为什么Host必须实施安全控制**：模型只提出动作，Host验证调用范围与用户授权；Server及下游系统同样要验证身份、参数与资源权限，不能只信任Host传来的声明。协议不自动赋予系统权限。

**第一失败检查点**：区分模型没有选择工具、Schema 参数错误、MCP 连接失败、下游 API 失败和权限拒绝。

### 文档研究助手的控制流（Document Research Assistant Control Flow）

研究助手将用户目标变为检索与工具调用，状态记录已查证证据和剩余预算；生成回答前要检查来源，缺证据时说明不确定，而不是编造。

研究助手先明确问题，再判断需要知识库检索还是获准的只读工具；每次取回证据都保留来源，最后合成答案并核对引用。工具失败不能被解释成没有证据；应保留错误并按预算决定重试、降级或终止。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
# 伪代码：业务流程，不代表任一框架的真实 API。
state = {question: user_question, evidence: [], errors: [], steps: 0}
while state.steps < max_steps:
    action = choose_action(state)
    if action.kind == "finish":
        break
    observation = execute_validated_readonly_tool(action)
    state.steps += 1  # 失败调用也消耗步骤；另设总时间和费用预算。
    if observation.status == "success":
        state.evidence.extend(observation.sourced_records)
    else:
        state.errors.append(observation.error)  # 错误不是支持答案的证据。
answer = compose_with_citations(state)
# 结果：答案附证据来源；达到预算或证据不足时明确说明限制。
```

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

## 7. 异步文档处理（Asynchronous Document Processing）

**场景**：用户上传大型 PDF，解析、OCR 和索引可能需要几分钟，不能一直占用 HTTP 连接。

```text
Upload API
→ 对象存储保存原文件
→ 数据库事务保存 job_id、queued状态和待投递事件
→ 投递器向 Queue 发布任务（可重试）
→ Worker 原子认领任务与执行代次并标记 running
→ Parser / OCR / Chunk / Embedding
→ 写暂存结果与索引，核对版本、权限与当前执行资格
→ 校验后发布有效版本，登记 succeeded / failed 等真实终态
→ 客户端轮询、SSE 或回调获取状态
```

**为什么需要Queue**：它把“接受上传”和“耗时处理”解耦，支持削峰和独立扩容Worker。事务发件箱（Outbox）使任务与待投递事件一起提交，避免数据库已有任务而消息永久漏发；投递仍可能重复，消费者仍需幂等。多处写入不自动构成一个事务，旧Worker、删除后迟到结果和部分索引必须被版本与发布资格约束。详见[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记#10. 持久后台任务、幂等与恢复|后台任务与发布合同]]。

**第一失败检查点**：按 `job_id` 查状态流转；若重复处理，检查消息确认、幂等键和重试边界。

## 8. 高并发服务与故障隔离（High-concurrency Serving）

**场景**：营销活动让请求量突然增长，下游模型服务容量有限。

```text
客户端
→ Gateway 限流与配额
→ Load Balancer
→ 多个应用服务副本
→ Cache：复用安全且可缓存的结果
→ Queue：缓冲耗时异步任务
→ Circuit Breaker：下游持续失败时快速失败
→ Timeout + 有边界 Retry
```

限流防止系统被压垮；负载均衡分流；缓存减少重复计算；队列削峰；熔断避免把故障下游继续打死；重试只处理短暂且安全重试的失败。

**第一失败检查点**：先看入口请求率、429、队列积压、实例健康和下游错误率，再决定扩容或降级。

### 生产化部署的设计与验收（Production Deployment Design and Validation）

- **交付（Delivery）**：固定依赖的镜像、Compose、数据库迁移、健康检查、环境变量样例和可复现 README。
- **质量门禁（Quality Gate）**：lint、类型检查、单元/集成测试通过后构建同一镜像；失败阻止部署。
- **安全（Security）**：非 root、密钥不入镜像、上传限制、身份与权限、限流、最小工具权限和日志脱敏。
- **观测（Observability）**：Request ID 串联 API、检索、数据库与模型；记录错误、P50/P95、Token 和成本。
- **可靠性（Reliability）**：超时、有限重试、并发限制、幂等、明确降级、持久化和回滚。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

## 9. 可观测性与故障定位（Observability Flow）

**场景**：用户说“聊天助手今天偶尔要等 20 秒”，单看模型日志无法判断慢在哪里。

```text
请求进入 Gateway，生成/接收 Trace ID
→ App Span
→ Retriever Span
→ Model Span
→ 外部 Tool Span

每层输出结构化 Logs
Metrics 聚合请求率、错误率、TTFT、TPOT、队列和 GPU
Collector 接收并导出 Signals
Dashboard / Alert / Trace Search 用于定位
```

**为什么需要Context Propagation**：跨服务传递Trace ID与父Span等上下文，接收方创建关联Span并成功导出后，才能形成可查询轨迹。仅复制一个字符串不自动建立父子关系；采样或导出失败也会留下缺口。

**第一失败检查点**：指标判断是整体还是局部异常，Trace 定位最慢 Span，日志读取该 Span 的错误和业务上下文。

### 沿链路恢复记忆，而不是重背产品列表

面对“检索问答返回错误结果”，先用同一个请求标识找：输入问题与身份 → 实际检索条件 → 候选片段 → 重排顺序 → 发给模型的证据 → 回答与引用。若正确片段从未进入候选，先查解析、索引、过滤和召回；若证据正确但答案越界，先查上下文组装、模型输出与拒答策略。

只看到最终答案无法区分这两类错误。框架组件职责回顾见 [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/07-Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）|07-Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）]]；存储与 API 状态回顾见 [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/14-FastAPI、SQL、pgvector 与 Redis（FastAPI, SQL, pgvector, and Redis）|14-FastAPI、SQL、pgvector 与 Redis（FastAPI, SQL, pgvector, and Redis）]]。

## 10. 本地 AI 应用平台连接模型服务（Local AI Application Stack）

**场景**：Dify 或自建 LangChain 应用运行在容器中，Ollama/vLLM 运行在宿主机或另一服务中。

```text
浏览器
→ Dify / LangChain 应用层
→ Provider 配置：Base URL + Model + Credential
→ Ollama 或 vLLM 模型服务
→ 推理运行时与模型文件
→ CPU / GPU
```

容器中的 `localhost` 指向容器自己，不一定是宿主机。连接失败要依次检查网络地址、端口监听、容器到宿主机路由、模型名和认证，而不是反复下载模型。

**工具职责**：Dify/LangChain 组织应用；Ollama/vLLM 提供模型运行与服务；模型文件决定基础能力；硬件决定可用资源。

## 11. 复习题（Review Questions）

> [!question] 1. 密码注册链中 TLS 与 Argon2id 分别保护什么？

> [!answer]- 参考答案
> TLS 保护网络传输；Argon2id 保护数据库中的密码表示，提高泄漏后的离线猜测成本。

> [!question] 2. 文本分类部署时为什么要保存 Label Map？

> [!answer]- 参考答案
> 模型通常输出类别索引，Label Map 决定索引对应的业务类别；版本不匹配会产生语义错位。

> [!question] 3. LLM 请求返回 429 时应优先检查哪一层？

> [!answer]- 参考答案
> 优先检查 Gateway 或模型服务的限流、配额和容量，而不是修改 Prompt。

> [!question] 4. RAG 索引链为什么要先抽查 Parser 输出？

> [!answer]- 参考答案
> 原文若已乱码或结构丢失，后续 Chunk、Embedding 和检索只能处理错误输入，调检索参数无效。

> [!question] 5. RAG 答案错误时，最终 Context 有什么诊断价值？

> [!answer]- 参考答案
> 最终 Context 是实际交给模型的证据集合。正确片段未进入候选，要查解析、过滤和召回；进入候选却没进 Context，要查重排、去重和长度截断；Context 已有正确证据仍答错，才重点查生成与引用。这样不会把上下文组装丢证据误当成模型不会回答。

> [!question] 6. Agent 为什么不能直接执行模型给出的所有 Tool Call？

> [!answer]- 参考答案
> 模型和输入都可能出错或受注入影响，应用必须先验证参数、权限、成本和副作用。

> [!question] 7. 异步任务为什么要持久化 job_id 和状态？

> [!answer]- 参考答案
> HTTP 请求结束后仍要查询、恢复、重试和审计任务；只把消息放队列无法提供完整业务状态。

> [!question] 8. 限流、Queue 和熔断在高并发架构中的作用分别是什么？

> [!answer]- 参考答案
> 限流控制入口，Queue 缓冲异步负载，熔断在下游持续失败时快速失败并隔离故障。

> [!question] 9. 为什么 Trace ID 必须跨服务传播？

> [!answer]- 参考答案
> 传播上下文让各服务的Span建立关联；还需插桩、记录与导出。采样或丢失可能留下缺口，不能只凭Trace ID就宣称完整路径。

> [!question] 10. 容器里的应用连不上宿主机 Ollama 时，为什么不能只检查模型文件？

> [!answer]- 参考答案
> 故障更可能在容器网络、地址、端口监听、路由或 Provider 配置；模型文件正常也无法修复连接层问题。

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
