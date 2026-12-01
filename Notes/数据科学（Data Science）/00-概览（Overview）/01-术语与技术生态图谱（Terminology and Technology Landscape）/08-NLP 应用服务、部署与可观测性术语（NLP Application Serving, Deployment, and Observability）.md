---
title: NLP 应用服务、部署与可观测性术语（NLP Application Serving, Deployment, and Observability）
aliases:
  - AI 应用部署术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - engineering/deployment
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-09-29
---
# NLP 应用服务、部署与可观测性术语（NLP Application Serving, Deployment, and Observability）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与请求主链（Learning Goal and Request Path）

模型在本地Notebook中能运行，只说明该环境和该次输入下这条计算路径能够执行，不证明所有输入、资源边界与业务结果正确。生产系统还要接收请求、验证身份、管理并发、调用模型、处理失败并留下可追踪证据。

```text
客户端
→ API Gateway / Reverse Proxy
→ 应用服务
→ 模型服务 / 数据库 / 外部工具
→ 响应
  ↘ Logs + Metrics + Traces
```

第一次必须掌握 API、网关、应用服务与模型服务、容器、Queue、Cache、Timeout、Retry、Rate Limit、Circuit Breaker、Load Balancer 和 Observability。

完整机制可按问题进入[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|API身份与后台任务]]或[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|交付安全与运行恢复]]。

## 1. API、SDK 与 OpenAI-compatible API

**重要度：核心高频。**

- **应用程序接口（Application Programming Interface, API）**：规定调用方怎样提交输入、收到输出和处理错误的合同。
- **客户端（Client）**：发起调用并消费响应的程序或进程，例如浏览器、Python 应用或另一个服务。
- **软件开发工具包（Software Development Kit, SDK）**：把 API 或平台能力包装成特定语言的类、函数和辅助工具。
- **REST API**：使用 HTTP 资源、方法、状态码和表示形式组织接口的一种风格。
- **远程过程调用（Remote Procedure Call, RPC）**：让调用方像调用函数一样请求远端过程，常使用严格消息合同；它与 REST 的资源风格不同。
- **OpenAI-compatible API**：模仿 OpenAI 常见请求和响应形状的接口约定；不同供应商只保证声明的兼容范围。

```text
业务代码
→ SDK 构造 HTTP 请求
→ API 服务验证并处理
→ HTTP 响应
→ SDK 转成语言对象
```

SDK 不是服务本身；卸载 SDK 不会让远端 API 消失。兼容接口也不保证所有模型名、参数、流事件和 Tool Calling 细节完全一致。详见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

### HTTP、超时、幂等与退避（HTTP, Timeouts, Idempotency, and Backoff）

- HTTP 请求由方法（Method）、URL、Header 和可选 Body 组成，响应包含状态码、Header 和 Body。`2xx` 表示成功类别，`4xx` 表示请求或权限问题，`5xx` 表示服务器端失败，但业务仍需按具体状态码处理。
- 连接超时（Connect Timeout）限制建立连接的等待；读取超时（Read Timeout）常限制相邻数据到达之间的等待，具体语义依客户端。它不一定覆盖整个下载或多次重试，端到端还需总时间预算。例如[Requests的timeout](https://requests.readthedocs.io/en/latest/user/quickstart/#timeouts)不是完整响应下载的总时限。
- 幂等（Idempotency）表示同一请求重复执行的预期业务效果与一次相同，不要求响应码或日志完全相同。重试非幂等写操作需真正实现去重、原子认领等保护；只传一个名为幂等键的字段不够。

详细学习：[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/03-HTTP客户端：会话、重试与完整下载]]。

### Provider 抽象与模型 API（Provider Abstraction and Model APIs）

- Provider 抽象应统一应用真正依赖的能力，例如普通生成、流式生成、结构化输出、模型标识、Token 统计和错误分类，而不是强行假设所有供应商参数完全相同。
- 适配层负责把供应商响应转换为内部数据结构，并保留原始请求 ID、模型版本和结束原因，便于追踪。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

## 2. API Gateway 与反向代理（Gateway and Reverse Proxy）

**重要度：核心高频。**

- **反向代理（Reverse Proxy）**：代表后端服务接收客户端连接，再把请求转发给内部服务。
- **API 网关（API Gateway）**：在反向代理基础上承担路由、认证、限流、配额、版本、审计或协议转换等 API 治理职责。

```text
公网客户端
→ Gateway：TLS、认证、限流、路由
→ 内部 app-service / model-service
```

网关不负责模型推理，也不能修复应用内部错误；它负责统一入口和横切治理。

## 3. 模型服务、应用服务与微服务（Model and Application Services）

**重要度：核心高频。**

- **模型服务（Model Service）**：加载模型并提供推理接口。
- **应用服务（Application Service）**：处理用户、权限、业务规则、RAG、Prompt、工具调用和输出合同。
- **微服务（Microservice）**：围绕独立业务职责部署和演进的服务边界，不等于“把程序拆成很多容器”。

```text
应用服务：校验用户与业务输入
→ 调用 Retriever / 数据库 / 模型服务
→ 组合业务响应

模型服务：Tokenize → Runtime → GPU → 生成结果
```

分层可以独立扩缩模型和业务逻辑，但会增加网络、版本和观测复杂度。

### 3.1 进程、服务与部署位置

- **进程（Process）**是操作系统中的运行实例；**服务（Service）**是持续向其他组件提供能力的逻辑或部署单元，一个服务可以包含多个进程或副本。
- **本地部署（Local Deployment）**在个人设备运行，便于开发和隐私控制。
- **私有部署（Self-hosted / Private Deployment）**由组织在自有或受控基础设施运行并负责运维。
- **托管服务（Managed Service）**由供应商负责主要基础设施和运维，用户按 API 或平台使用。

## 4. 镜像、容器与编排（Image, Container, and Orchestration）

**重要度：工作常用。**

- **镜像（Image）**：只读的应用文件、依赖和启动配置模板。
- **容器（Container）**：由镜像创建的运行实例，包含进程和可写层。
- **数据卷（Volume）**：独立于容器可写层保存持久数据。
- **容器编排（Container Orchestration）**：管理多个服务的启动、网络、健康、扩缩和更新。
- **Docker Compose**：在单机或开发场景声明多服务、网络和卷。
- **Kubernetes**：面向集群的调度、服务发现、自愈、扩缩和滚动更新平台；本图谱只说明位置，不展开操作。
- **虚拟机（Virtual Machine）**：运行独立客体操作系统和内核的虚拟计算环境，通常比容器更重但隔离边界更完整。

容器不是虚拟机：它通常共享宿主机内核。删除容器会删除可写层，但不会自动删除独立卷。

### 镜像、容器、卷与端口（Images, Containers, Volumes, and Ports）

- 镜像（Image）是只读构建产物，容器（Container）是镜像的运行实例；卷（Volume）保存独立于容器生命周期的数据；端口映射把宿主端口转发到容器监听端口。
- 容器可删除重建，因此数据库数据、上传文件和索引不能只保存在容器可写层。容器不是虚拟机，也不应承载人工修改后的不可复现状态。

端口映射左边是宿主端口，右边是容器内应用监听端口；容器内应用还必须监听可被转发访问的地址。

```bash
# 简化真实命令：Docker 已启动，nginx:alpine 可用或允许拉取。
docker run --name recall-web -d -p 127.0.0.1:8080:80 nginx:alpine
# 输出模式：容器 ID；副作用：启动服务并绑定本机回环地址的 8080。
# 同名容器已存在会失败；不要为重跑示例自动删除已有容器。
```

这里只演示端口，未保存业务数据。数据库数据应另挂卷；Docker Desktop 的 Linux 容器通常运行在受管理的 Linux 虚拟机中。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

### Dockerfile、.dockerignore 与最小权限（Dockerfile, Build Context, and Least Privilege）

- Dockerfile 应固定必要版本、利用构建缓存、减少不必要系统包，并使用非 root 用户运行。
- `.dockerignore` 缩小构建上下文，避免 `.git`、虚拟环境、缓存、数据集、密钥和本机配置进入镜像。
- 多阶段构建（Multi-stage Build）可把编译工具留在构建阶段，只复制运行产物到最终镜像。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

### Docker Compose、网络、健康检查与持久化（Compose, Networking, Health Checks, and Persistence）

- Docker Compose 描述 API、PostgreSQL、Redis 等多服务开发或单机部署拓扑。服务在 Compose 网络中通过服务名通信，不能把容器内的 `localhost` 当成其他容器。
- `depends_on` 的启动顺序不等于依赖已经可用；应用仍需就绪检查、连接重试和迁移协调。

Compose 把服务、网络和卷写成一份声明。下面只演示数据库的生命周期；API 服务应在同一网络使用 `db` 而不是 `localhost` 访问它。

```yaml
# 结构示例：需要安全注入 DEMO_DB_PASSWORD；不会因为阅读而启动服务。
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DEMO_DB_PASSWORD:?set password locally}
    volumes:
      - db_data:/var/lib/postgresql/data
volumes:
  db_data: {}
# 状态变化：启动后数据库写入命名卷；未映射宿主端口。
```

这是 PostgreSQL 17 的路径示例，不应不查版本就改用任意新主版本。Compose 可以通过健康检查及 `condition: service_healthy` 等待依赖健康，但应用仍要处理依赖之后变得不可用。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

### CI/CD、质量门禁与回滚（CI/CD, Quality Gates, and Rollback）

- 持续集成（Continuous Integration, CI）在提交或合并请求上自动执行 lint、类型检查和测试；持续交付/部署（Continuous Delivery/Deployment, CD）把通过验证的同一构建产物推进到环境。
- 失败测试应阻止发布。密钥通过 CI Secret 注入，不能写入仓库或打印到日志。回滚应使用已知可用的不可变镜像或版本，而不是在线手改容器；还要核对数据Schema、配置与模型兼容，换回镜像不会撤销已经发生的外部副作用。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

## 5. 同步、异步、Queue 与 Worker

**重要度：核心高频。**

- **同步请求（Synchronous Request）**：调用方等待本次处理完成并直接拿结果。
- **异步任务（Asynchronous Task）**：服务先接受任务并返回任务 ID，后台稍后处理。
- **消息队列（Message Queue）**：缓冲任务或事件，解耦生产者和消费者。
- **Worker**：从队列取任务并执行的后台进程。
- **死信队列（Dead-letter Queue, DLQ）**：保存多次失败或无法处理的消息，供排查和补偿。

```text
上传 API → 返回 task_id
          ↓
        Queue → Worker → 结果存储
          ↑                 ↓
客户端按 task_id 查询状态或接收回调
```

Queue 能削峰和解耦，但会引入重复投递、顺序、幂等和状态追踪问题。

## 6. Cache（缓存）

**重要度：核心高频。**

缓存（Cache）把代价较高、可复用的结果暂存在更快介质中，例如 Tokenizer 结果、Embedding、模型响应或权限查询。

```text
请求 → Cache Key
  ├─ Hit：直接返回
  └─ Miss：计算/查询 → 写入 Cache → 返回
```

缓存不是真实来源。必须考虑失效时间、版本、权限隔离和“旧结果什么时候不能继续用”。对带用户隐私或非确定输出的模型请求，不能只按文本粗暴共享缓存。

## 7. Timeout、Retry 与 Backoff

**重要度：核心高频。**

- **超时（Timeout）**：规定最多等待多久，防止请求无限占用资源。
- **重试（Retry）**：失败后重新尝试同一操作。
- **退避（Backoff）**：让重试间隔逐步增加，常加入随机抖动（Jitter）避免大量客户端同时重试。
- **幂等（Idempotency）**：相同操作执行一次或多次，外部最终状态相同。

```text
请求失败
→ 判断错误是否暂时且操作是否安全重试
→ Backoff + Jitter
→ 重试或进入补偿/DLQ
```

不是所有错误都该重试。参数错误、权限拒绝和不可幂等写操作盲目重试可能放大故障或重复扣费。客户端超时或取消等待不证明服务端停止；写操作结果未知时先按原操作标识查询或对账。多个调用层各自重试会放大次数，应协调总预算并避免无界排队。

### 错误分类、有限重试与可观测性（Error Taxonomy, Bounded Retry, and Observability）

- 常见错误包括鉴权、限流、连接、读取超时、无效请求、内容安全拒绝、模型不可用和无效结构化输出。
- 记录模型、供应商、请求 ID、延迟、输入/输出 Token、结束原因和错误类别；不要记录密钥或默认记录完整敏感 Prompt。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

### 超时、重试、并发、缓存与降级（Timeouts, Retries, Concurrency, Caching, and Degradation）

- 每个下游调用需要连接、读取和总时间预算；重试必须有限且只处理适合的短暂故障；并发上限保护数据库、模型与自身资源。
- 缓存适合重复且允许陈旧的结果，Key 必须包含模型、参数、权限域和知识版本。降级策略可以是返回检索结果、切换明确标记的模型或稍后重试，不能静默伪造完整成功。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

## 8. Rate Limit、Quota 与 Circuit Breaker

**重要度：核心高频。**

- **限流（Rate Limiting）**：限制单位时间请求或 Token 数，保护服务容量。
- **配额（Quota）**：限制用户、租户或时间窗口可使用的总量。
- **熔断器（Circuit Breaker）**：下游连续失败时暂时停止请求，快速失败并给下游恢复时间。

```text
请求 → 限流检查
→ 熔断器状态
  ├─ Closed：正常调用
  ├─ Open：快速失败
  └─ Half-open：少量探测恢复情况
```

限流处理“量太多”，熔断处理“下游已经不健康”。二者都不等于重试。

## 9. Load Balancing、Scaling 与 Health Check

**重要度：核心高频。**

- **负载均衡（Load Balancing）**：把请求分配给多个可用实例。
- **水平扩缩（Horizontal Scaling）**：增加或减少实例数量。
- **垂直扩缩（Vertical Scaling）**：调整单实例 CPU、内存或 GPU 资源。
- **健康检查（Health Check）**：判断实例是否适合接收流量。
- **就绪检查（Readiness）**：实例是否已经准备接流量。
- **存活检查（Liveness）**：进程是否需要重启。

模型服务启动进程不代表权重已加载；若 Readiness 过早通过，负载均衡会把请求送给尚未可用的实例。

## 10. Streaming、SSE 与 WebSocket

**重要度：工作常用。**

- **流式响应（Streaming Response）**：服务器在完整结果结束前持续发送片段。
- **服务器发送事件（Server-sent Events, SSE）**：基于 HTTP 的服务器到客户端单向事件流，常用于 LLM Token 流。
- **WebSocket**：建立持久双向通信通道，适合双方都要主动发送消息的场景。

流式只能改善首段可见时间和交互体验，不一定降低完整请求总计算量。

### 普通响应与流式响应（Buffered and Streaming Responses）

- 普通响应在模型完成后一次返回，接口简单但首字节延迟较高；流式响应逐块传输，可降低用户感知等待，但必须处理断开、取消、半成品、背压和最终统计。
- 服务端发送事件（Server-Sent Events, SSE）适合服务器单向推送文本事件；WebSocket 适合需要双向持续通信的场景。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

## 11. Logs、Metrics、Traces 与 Observability

**重要度：核心高频。**

- **日志（Logs）**：记录离散事件及上下文，例如错误、模型名、状态码。
- **指标（Metrics）**：按时间聚合的数值，例如请求率、错误率、TTFT 和 GPU 利用率。
- **追踪（Traces）**：关联一次请求中已插桩、传播并成功记录的操作路径；采样、上下文丢失或导出失败都可能留下缺口，缺少Span不证明操作没有发生。
- **跨度（Span）**：Trace 中一个具体操作单元。
- **上下文传播（Context Propagation）**：在服务边界传递 Trace ID 等信息，使多个 Span 能被拼回同一请求。
- **可观测性（Observability）**：通过外部信号解释系统内部状态和未知故障的能力。

```text
一个用户请求
→ Gateway Span
→ App Span
→ Retriever Span
→ Model Span
→ 共享 Trace ID

同时产生 Logs 与 Metrics
```

只有日志不等于可观测性。若没有稳定字段、请求关联和指标，仍很难定位跨服务故障。

### 11.1 Request ID、Trace ID、Business ID、SLI 与 SLO

- **Request ID**标识一次入口请求。
- **Trace ID**关联一次请求跨服务产生的多个 Span。
- **Business ID**标识订单、任务或文档等业务对象，可跨多次请求存在。
- **服务等级指标（Service Level Indicator, SLI）**是实际测量值，例如成功率或延迟分位数。
- **服务等级目标（Service Level Objective, SLO）**是期望达到的可靠性目标，例如某时间窗内成功率目标。
- **模型质量监控（Model Quality Monitoring）**观察准确率、反馈、漂移、拒答和安全指标；系统健康不代表模型质量仍然有效。

### 11.2 多租户隔离（Multi-tenancy Isolation）

多租户系统让多个客户共享平台但隔离身份、数据、向量索引、缓存、日志和配额。仅在 Prompt 中写租户名不能形成隔离，必须在存储查询、Cache Key、权限和审计层携带可信租户标识。

### 日志、指标与追踪（Logs, Metrics, and Traces）

- 日志（Logs）记录离散事件，指标（Metrics）聚合可计算的时间序列，追踪（Traces）展示一次请求跨服务和阶段的因果路径。
- Request ID/Trace ID 应贯穿 API、检索、数据库、模型和后台任务。基础指标包括请求量、错误率、P50/P95/P99 延迟、检索耗时、候选数量、模型 Token、模型延迟与估算成本。

> [!tip] 大白话理解（Plain-language Intuition）
> 指标告诉你“系统整体哪里不对”，追踪告诉你“这一次请求卡在哪一步”，日志告诉你“那一步具体发生了什么”。三者相互补充。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

### 从“用户说很慢”走到可检验结论

日志记录具体事件；指标汇总请求数量、错误率和延迟分布；追踪把一次请求经过的各个服务与阶段连接起来。先用指标发现影响范围，再用 Trace 找慢步骤，最后用日志解释这一步发生了什么。

```text
request_id=r42, total=2400ms
  auth=10ms -> retrieval=1800ms -> model=550ms -> serialize=40ms
# 人为构造的串行轨迹：本次请求主要慢在检索。
# 还需检查多个请求，不能由这一条记录推断全系统瓶颈。
```

这不是实际压测结果，也不能由一次轨迹推出 p95。并行子步骤的耗时不能简单相加当总延迟；Token 和费用也应说明计数来源，日志中不保留原始密钥。详见 [[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

追踪采样与记录范围见[OpenTelemetry Sampling](https://opentelemetry.io/docs/concepts/sampling/)；采样后的轨迹不能直接当作全部请求的无偏统计。

深入资料：[Docker 官方文档](https://docs.docker.com/)。

深入资料：[GitHub Actions Secrets](https://docs.github.com/en/actions/reference/security/secrets)。

## 12. 复习题（Review Questions）

> [!question] 1. SDK 与 API 的关系是什么？

> [!answer]- 参考答案
> API 是通信合同；SDK 是某种语言对该合同的封装和辅助实现。SDK 不是远端服务本身。

> [!question] 2. API Gateway 与模型服务分别负责什么？

> [!answer]- 参考答案
> Gateway 负责统一入口、认证、限流和路由；模型服务负责加载模型并执行推理。

> [!question] 3. 为什么应用服务和模型服务常分层？

> [!answer]- 参考答案
> 业务规则、权限和 RAG 与模型计算的扩缩、版本、资源需求不同，分层便于独立演进，但增加网络与观测成本。

> [!question] 4. Queue 解决什么问题，又引入什么问题？

> [!answer]- 参考答案
> 它缓冲、削峰并解耦生产者和消费者；同时引入重复投递、顺序、幂等、状态追踪和失败补偿。

> [!question] 5. Cache 为什么不能被当成真实数据源？

> [!answer]- 参考答案
> 缓存可能过期、被驱逐或与真实来源不一致，必须有失效和回源策略。

> [!question] 6. 哪些错误通常不应直接重试？

> [!answer]- 参考答案
> 参数错误、认证授权失败和不可幂等写操作通常不能靠重试解决，盲目重试还会放大副作用。

> [!question] 7. 限流、重试和熔断分别解决什么？

> [!answer]- 参考答案
> 限流控制进入系统的负载；重试处理可能恢复的暂时失败；熔断在下游持续不健康时停止继续施压。

> [!question] 8. Liveness 正常为什么不代表服务已能接请求？

> [!answer]- 参考答案
> 进程可能活着但模型还未加载。Readiness 才表示依赖和初始化已经完成、适合接流量。

> [!question] 9. SSE 与 WebSocket 的常见选择边界是什么？

> [!answer]- 参考答案
> SSE 适合服务器向客户端单向推送；双方都需主动实时通信时更适合 WebSocket。

> [!question] 10. 日志、指标和追踪怎样配合定位慢请求？

> [!answer]- 参考答案
> 指标发现整体延迟异常，Trace 定位耗时服务与 Span，日志再提供该操作的参数、错误和上下文细节。

## 13. 官方资料（Official References）

- [OpenTelemetry Signals](https://opentelemetry.io/docs/concepts/signals/)
- [OpenTelemetry Traces](https://opentelemetry.io/docs/concepts/signals/traces/)
- [OpenTelemetry Context Propagation](https://opentelemetry.io/docs/concepts/context-propagation/)

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
