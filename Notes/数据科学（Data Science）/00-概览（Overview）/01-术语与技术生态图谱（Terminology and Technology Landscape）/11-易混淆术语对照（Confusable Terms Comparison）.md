---
title: 易混淆术语对照（Confusable Terms Comparison）
aliases:
  - NLP 与 AI 易混淆术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - terminology/comparison
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-09-29
---
# 易混淆术语对照（Confusable Terms Comparison）
## 0. 使用方法（How to Use）

本篇不创建第二套主定义，而是集中回答面试和工作沟通中最容易混用的边界。先看“判断问题”，再回对应主题笔记理解完整数据流。

## 1. 文本单位与表示（Text Units and Representations）
### 1.1 字符、词、子词与 Token

|术语|判断方式|关键边界|
|---|---|---|
|字符（Character）|书写系统的字符单位|不一定是模型最小单位|
|词（Word）|语言学或分词器识别的词语|中文词边界需要算法判断|
|子词（Subword）|可复用的词片段|在词表大小与序列长度间折中|
|Token|具体 Tokenizer 最终输出|还可以是标点、空格或字节片段|

### 1.2 Tokenizer 与传统分词器

传统分词器主要寻找词边界；模型Tokenizer通常还提供词表编号及特殊标记处理。Padding与Attention Mask是否产生取决于配置和批处理入口，不能假设每次编码都自动补齐。中文先用 Jieba 分词，并不代表必须把分词结果再喂给所有预训练模型。

### 1.3 Token、Token ID 与 Embedding

```text
Token："apple"
→ Token ID：314
→ Embedding：[0.12, -0.44, ...]
```

以上ID与向量为教学示意，不是真实Tokenizer输出。Token是具体分词方案的单位，可对应文本或字节片段及特殊标记；不一定能独立解码为完整字符。Token ID是该词表的离散编号，Embedding是相应的连续表示。

### 1.4 Word2Vec、Embedding Model 与 LLM

|对象|主要输出|常见用途|
|---|---|---|
|Word2Vec|静态词向量|词相似、传统特征|
|Embedding Model|句子或文档向量|检索、聚类、去重|
|LLM|后续 Token 或文本|生成、推理、结构化输出|

## 2. 模型学习与适配（Model Adaptation）
### 2.1 预训练、微调与推理

- **预训练**从大规模数据学习基础权重。
- **微调**用目标数据改变全部或部分参数。
- **推理**固定权重处理当前输入并产生输出。

### 2.2 SFT、指令微调、PEFT、Adapter 与 LoRA

- SFT 描述使用带目标输出样本的监督训练方式。
- 指令微调是面向自然语言指令与回答的 SFT。
- PEFT 是只训练较少参数的一类方法总称。
- Adapter 是插入小型可训练模块的做法。
- LoRA 用低秩矩阵表示权重更新，是常见 PEFT 技术。

### 2.3 微调与 RAG

微调改变模型行为或专项能力；RAG 在请求时提供可更新、可引用的外部证据。事实更新频繁时优先考虑 RAG，稳定行为和格式适配可能需要微调；二者可以组合。

### 2.4 LoRA 与量化

LoRA 主要降低微调参数量；量化降低权重或激活位宽。QLoRA 会把量化基础模型与 LoRA 训练组合，但两者概念仍不同。

## 3. RAG 与检索（RAG and Retrieval）
### 3.1 知识库、关系型数据库、Vector Store 与向量数据库

- 知识库是包含内容、权限、版本和流程的业务知识体系。
- 关系型数据库按 Schema、键和事务保存结构化业务数据，擅长精确查询与关联。
- Vector Store 是保存和查询向量的接口抽象。
- 向量数据库是提供持久化、索引、过滤和扩展能力的具体系统。

### 3.2 Retriever 与 Reranker

Retriever 从全库快速召回候选，目标偏高召回；Reranker 在小候选集中精排，目标偏高排序质量。Reranker 无法恢复从未被召回的证据。

### 3.3 稀疏、稠密与混合检索

稀疏检索依赖词项匹配，适合编号和专名；稠密检索依赖 Embedding，适合语义近似；混合检索融合两类信号。

### 3.4 Document、Chunk 与 Context

Document 是上层资料对象；Chunk 是索引和检索单位；Context 是本次请求最终交给模型的内容集合。一个 Document 可产生多个 Chunk，Context 可来自多个 Document。

## 4. 应用控制与工具（Application Control and Tools）
### 4.1 Chain、Workflow 与 Agent

Chain 是预定步骤序列；Workflow 加入显式分支、循环和状态；Agent 让模型参与下一动作选择。控制权越开放，越需要权限、预算、终止和审计边界。

### 4.2 Tool、Function Calling 与 API

Tool 是对 Agent 暴露的能力；Function Calling 是模型表达结构化调用意图的机制；API 是服务之间的调用合同。应用把 Tool Call 映射到 API 或本地函数并负责真正执行。

### 4.3 State、Context、Memory 与 Checkpoint

- State：当前流程的结构化变量与进度。
- Context：本次计算可见信息。
- Memory：跨步骤或会话保存并取回信息的机制。
- Checkpoint：持久化某一时刻 State，支持恢复和回放。

## 5. 框架、平台与协议（Frameworks, Platforms, and Protocols）
### 5.1 LangChain、LangGraph 与 LlamaIndex

- LangChain 提供模型、消息、Prompt、Tool、Retriever 和 Agent 等应用组件。
- LangGraph 强调有状态、循环、Checkpoint 和人工中断的图式控制流。
- LlamaIndex 强调数据接入、Document/Node、索引、Retriever 和 Query Engine。

三者可以组合，不是互斥模型产品。

### 5.2 LangChain、Dify 与 Coze

LangChain 是代码框架；Dify 和 Coze 更偏可视化 AI 应用平台，提供配置、工作流、知识库、发布和运营能力。平台可能内部调用框架或模型服务。

**Dify 与 Coze**都属于平台层，但托管边界、部署方式、区域产品、节点和发布渠道可能不同；应按当前官方产品判断，不能把某一时刻的界面差异写成永久定义。

### 5.3 MCP、REST API、SDK 与插件

- MCP 是 Host、Client 和 Server 交换 Tool/Resource/Prompt 等能力的协议。
- REST API 是 HTTP 接口风格。
- SDK 是某种语言对 API 或协议的实现封装。
- 插件是宿主产品中的扩展单元，权限和生命周期由宿主决定。

MCP Server 可以在内部调用 REST API，SDK 可以实现 MCP Client；这些概念位于不同层。

### 5.4 LangGraph 与图数据库

LangGraph 的图表示执行节点和控制边；图数据库的图表示实体与关系数据。名称相似不代表用途相同。

### 用一个动作判断自己是否真的分清

想换聊天模型接入或组合 Prompt/Parser，先看 LangChain 的组件合同；想控制状态、循环、人工暂停与恢复，先看 LangGraph；想定位一次请求在哪一步出错、比较多次实验，先看 LangSmith。三者可同时服务同一个应用，LangSmith 不是 LangGraph 的另一个执行引擎。

记不清 Node、Reducer、Checkpoint 和 Trace 时，回到 [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/07-Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）#5. LangGraph|从最小状态图到追踪的复习示例]]，不用在这里维护第二套解释和代码。

## 6. 模型、运行时与服务（Model, Runtime, and Service）
### 6.1 架构、权重、格式、运行时、服务与应用

```text
模型架构：计算结构
→ 权重：学到的数值
→ 格式：保存张量、图或元数据的约定（不一定包含完整架构）
→ 推理运行时：怎样在硬件执行
→ 模型服务：怎样通过进程/网络调用
→ 应用平台：怎样加入业务、权限和工作流
```

单独的权重文件可能还依赖配置、模型代码、Tokenizer与外部权重，改扩展名不会转换模型。完整交付边界见[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/00-推理运行时与容量知识笔记|模型制品与运行时]]。

### 6.2 Transformers 与 PyTorch

PyTorch 提供张量、自动微分、训练和执行基础；Transformers 提供大量预训练模型、Tokenizer 和生成接口，通常使用 PyTorch 等后端。

### 6.3 ONNX 与 ONNX Runtime

ONNX 是模型交换格式；ONNX Runtime 是执行 ONNX 模型的运行时。

### 6.4 Ollama 与 vLLM

Ollama 偏向本地模型获取、管理和易用服务；vLLM 偏向高吞吐 LLM 推理服务、调度和连续批处理。选型取决于开发便利、模型支持、吞吐、并发和运维目标。

## 7. 服务可靠性与性能（Reliability and Performance）
### 7.1 Cache 与数据库

Cache作为加速副本保存可丢失、可重建的数据；事实来源保存不可丢失的业务状态。但“数据库”是系统类别，不天然等于事实权威：数据库也可被用作缓存，真实来源还可能是对象存储或事件日志。角色由一致性、持久化与恢复合同决定，不能只按产品名判断。

### 7.2 Queue 与数据库

Queue 传递待处理任务或事件，强调消费与解耦；数据库保存业务状态并支持查询。可靠系统通常用数据库记录 `job_id` 状态，用 Queue 驱动后台处理。

### 7.3 Timeout、Retry、Rate Limit 与 Circuit Breaker

- Timeout 限制一次等待时间。
- Retry 重新尝试可恢复且安全重试的操作。
- Rate Limit 控制进入系统的请求量。
- Circuit Breaker 在下游持续失败时快速失败并隔离故障。

### 7.4 Load Balancing 与 Scaling

负载均衡把请求分给现有实例；扩缩容改变实例或单实例资源数量。只有一个实例时也可有代理，但无法通过分流获得高可用。

### 7.5 延迟、TTFT、TPOT、吞吐量与并发量

延迟看完整请求；TTFT 看第一个 Token；TPOT 看后续生成速度；吞吐量看单位时间处理总量；并发量看同时在系统中的请求。指标高低不能脱离工作负载和目标单独比较。

### 7.6 Logs、Metrics 与 Traces

Logs 记录事件细节；Metrics 聚合数值趋势；Traces 连接一次请求跨服务的路径。三者通过 Trace ID 等上下文关联后才能高效排错。

## 8. 身份与安全（Identity and Security）
### 8.1 Authentication 与 Authorization

Authentication 判断“你是谁”；Authorization 判断“你能做什么”。前者成功不代表后者自动允许。

### 8.2 Hash、Encryption、Encoding 与 HMAC

密码学Hash生成摘要，设计上难以由摘要恢复输入，但低熵输入仍可枚举猜测；它不是加密，也不单独证明来源。Encryption用密钥保护机密性；Encoding改变表示；HMAC用共享秘密验证完整性与持钥方来源。

### 8.3 Salt 与 Pepper

Salt 每个密码独立且可与哈希同存；Pepper 是可选共享秘密，必须与数据库分开保存。

### 8.4 Session、Cookie 与 JWT

Session 是服务端登录状态；Cookie 是浏览器存储和发送数据的机制；JWT 是可携带 Claims 的 Token 格式。Cookie 可以装 Session ID 或 JWT，三者不是同义词。

### 8.5 OAuth、OIDC 与 JWT

OAuth 2.0是授权框架；OIDC在其上增加身份层；JWT是令牌格式。OIDC的ID Token按规范是JWT，而Access Token不必是JWT；不能把“不是所有Token都用JWT”误读为ID Token也可任意换格式。ID Token供客户端验证登录身份，不能直接当成任意资源API的访问凭据。[OIDC Core §2](https://openid.net/specs/openid-connect-core-1_0.html#IDToken)

### 8.6 RBAC 与 ABAC

RBAC 按角色分配权限，管理简单；ABAC 根据主体、资源、动作和环境属性动态判断，表达力强但更复杂。

### 8.7 Prompt Injection 与 Jailbreak

Prompt Injection 让不可信输入影响应用指令或工具行为，可来自外部文档；Jailbreak 通常指用户主动绕过模型行为限制。两者都不能只靠一句系统提示彻底解决。

## 9. 容器与虚拟机（Container and Virtual Machine）

容器隔离进程和依赖，通常共享宿主机内核；虚拟机运行独立客体操作系统和内核。容器更轻量，虚拟机隔离边界通常更完整。

## 10. 复习题（Review Questions）

> [!question] 1. Token ID 和 Embedding 哪一个携带可学习的连续表示？

> [!answer]- 参考答案
> Embedding。Token ID 只是离散词表索引。

> [!question] 2. 微调和 RAG 哪个更适合频繁更新的企业文档？

> [!answer]- 参考答案
> 通常优先 RAG，因为资料可独立更新、检索和引用，不必每次重新训练权重。

> [!question] 3. Retriever 没召回正确证据时，Reranker 能否补救？

> [!answer]- 参考答案
> 不能。Reranker 只能重排已有候选。

> [!question] 4. Workflow 与 Agent 的面试一句话区别是什么？

> [!answer]- 参考答案
> Workflow 由程序显式决定控制流；Agent 让模型在允许范围内参与选择下一动作。

> [!question] 5. MCP 与 REST API 为什么不是替代关系？

> [!answer]- 参考答案
> MCP 规定 AI Host 与能力 Server 的发现和调用语义；Server 内部仍可通过 REST API 访问实际系统。

> [!question] 6. ONNX 文件为什么不能自己执行？

> [!answer]- 参考答案
> ONNX 是格式，需要 ONNX Runtime 或其他兼容运行时加载并执行。

> [!question] 7. Retry 和 Circuit Breaker 的作用方向有什么不同？

> [!answer]- 参考答案
> Retry 在可恢复失败后再次尝试；Circuit Breaker 在下游持续失败时停止继续请求并快速失败。

> [!question] 8. JWT 有签名为什么仍不应放密码？

> [!answer]- 参考答案
> 签名主要保证未被篡改，不保证内容机密；Claims 常可直接解码查看。

> [!question] 9. OAuth、OIDC 和 JWT 分别是什么类别？

> [!answer]- 参考答案
> OAuth 是授权框架，OIDC 是身份协议层，JWT 是 Token 格式。

> [!question] 10. 日志很多为什么仍可能缺乏可观测性？

> [!answer]- 参考答案
> 若日志没有稳定结构、Trace ID、指标和跨服务关联，就难以从外部解释整体系统状态和未知故障。

> [!question] 11. Cookie、Session 和 JWT 怎样组成两种常见登录方式？

> [!answer]- 参考答案
> 服务端 Session 模式常由 Cookie 携带 Session ID；无服务端 Session 的方案可由 Cookie 或 Header 携带 JWT，但仍需验证和授权。

> [!question] 12. Cache 与数据库最关键的责任边界是什么？

> [!answer]- 参考答案
> Cache 保存可丢失、可重建的加速副本；数据库或其他真实来源保存必须持久存在的业务状态。

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
