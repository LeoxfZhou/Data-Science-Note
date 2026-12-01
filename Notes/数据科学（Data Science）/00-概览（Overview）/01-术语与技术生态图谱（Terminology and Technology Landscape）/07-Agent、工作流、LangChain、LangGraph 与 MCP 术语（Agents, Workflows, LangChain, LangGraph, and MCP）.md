---
title: Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）
aliases:
  - Agent 与 MCP 术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - agent/mcp
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-09-29
---
# Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与控制权主线（Learning Goal and Control Flow）

这篇最重要的问题不是“哪个框架更强”，而是谁决定下一步、状态保存在哪里、外部动作如何被约束。

```text
固定程序决定下一步 ─────────────→ Workflow / Chain
模型在允许范围内选择下一动作 ───→ Agent
外部能力按统一协议暴露 ─────────→ MCP Server
```

第一次必须掌握 Chain、Workflow、Agent、Tool、Function Calling、State、LangChain、LangGraph 和 MCP。

完整机制与配套讲义见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/00-Agent工具状态与MCP知识笔记|Agent工具状态与MCP知识笔记]]；本页用于按职责定位术语。

## 1. Chain、Workflow 与 Agent

**重要度：核心高频。**

- **链（Chain）**：把若干步骤按预定顺序连接，输入经过每一步得到输出。
- **工作流（Workflow）**：包含分支、循环、并行、状态和人工节点的显式控制流程。
- **智能体（Agent）**：让模型根据当前目标、状态和可用工具选择下一动作，并在观察结果后继续决策。

### 1.1 三者的数据流

```text
Chain：输入 → A → B → C → 输出

Workflow：输入 → 条件判断 ─┬→ A ─┐
                           └→ B ─┴→ 汇总

Agent：目标 → 模型选择 Tool → 执行 → Observation
         ↑                          ↓
         └──── 更新状态并继续/停止 ──┘
```

步骤稳定、风险较高或需要可预测审计时优先 Workflow；工具选择确实依赖开放语义判断时才需要 Agent。Agent 不是“会聊天的模型”的同义词。

**多智能体系统（Multi-agent System）**让多个具有不同角色、状态或工具范围的 Agent 协作。它可能改善职责隔离，也会增加消息协调、重复调用、成本、死循环和责任归属问题；单 Agent 或固定 Workflow 能解决时不应机械增加 Agent 数量。

### 1.2 Iteration、Batching、Fan-out 与 Aggregation

**重要度：工作常用。**

- **迭代（Iteration）**：对列表中的每个元素执行同一子流程，并保留元素与结果的对应关系；
- **循环（Loop）**：在条件成立时重复执行，次数可能预先未知，因此必须设置终止条件；
- **批处理（Batching）**：把大量元素拆成较小批次，以控制上下文、吞吐、限流和成本；
- **扇出（Fan-out）**：把任务拆成多个可独立执行的分支；
- **扇入或聚合（Fan-in / Aggregation）**：把分支结果按稳定 ID 合并，并同时保留失败记录与覆盖率。

并发完成顺序不等于原始顺序。每个元素应携带 `item_id` 或来源索引；否则客服记录、报告章节、图片或分镜可能与错误结果配对。完整实践见 [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/AI工作流（AI Workflows）/01-批量业务分析与多模态内容生产工作流（Batch Business Analysis and Multimodal Content Production Workflows）|批量业务分析与多模态内容生产工作流]]。

### Agent、工具调用与固定工作流（Agent, Tool Calling, and Fixed Workflows）

- 智能体（Agent）让模型依据当前状态选择下一步动作；工具调用（Tool/Function Calling）让模型生成结构化工具名称与参数，可信代码验证并执行工具，再把结果返回模型。
- 固定工作流（Explicit Workflow）由代码显式规定步骤与分支，适合路径稳定、合规严格和失败代价高的任务。控制流明确不等于输出必然确定：节点仍可能调用模型、网络或变化中的数据库。Agent 适合步骤无法完全预先列出、需要基于中间结果选择工具的任务。

> [!tip] 大白话理解（Plain-language Intuition）
> 工作流像按清单做事，Agent 像根据现场情况决定下一步。能用清单稳定解决的问题，不必增加一个会自由选择步骤的决策者。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/05-MCP：让工具跨应用与进程复用|05-MCP 协议、Python SDK 与 LangChain 集成（MCP Protocol, Python SDK, and LangChain Integration）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/03-LangGraph：把分支、循环与并行写成图|01-LangGraph 状态、节点、边与执行模型（LangGraph State, Nodes, Edges, and Execution Model）]]。

### LLM、RAG 与 Agent 复习入口（LLM, RAG, and Agent Recall Entry Points）

复习时先沿功能与数据流定位漏洞，再回到详细笔记练习：

- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/05-大语言模型推理、量化与运行时术语（LLM Inference, Quantization, and Runtimes）|大语言模型推理、量化与运行时术语（LLM Inference, Quantization, and Runtimes）]]
- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/06-RAG、知识库、向量检索与重排序术语（RAG, Knowledge Bases, Vector Retrieval, and Reranking）|RAG、知识库、向量检索与重排序术语（RAG, Knowledge Bases, Vector Retrieval, and Reranking）]]
- [[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/07-Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）|Agent、工作流、LangChain、LangGraph 与 MCP 术语（Agents, Workflows, LangChain, LangGraph, and MCP）]]

### 多模型供应商与复杂多 Agent（Multiple Providers and Multi-agent Systems）

- 多供应商接入需要能力发现、错误映射、价格与速率限制、模型版本和数据边界；不能静默假设参数完全等价。
- 多 Agent 把职责分配给多个模型角色，会增加消息、状态、一致性、成本和评测难度。只有可证明的角色分工和并行收益才值得采用。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/02-工具调用与 Agent：让程序掌握执行权|LangChain Agent 与本地工具（LangChain Agents and Local Tools）]]。

## 2. Tool 与 Function Calling

**重要度：核心高频。**

- **工具（Tool）**：模型或工作流可以请求执行的外部能力，例如查天气、读数据库或创建工单。
- **工具模式（Tool Schema）**：工具名、用途、参数类型和约束组成的机器可读合同。
- **函数调用（Function Calling / Tool Calling）**：模型输出结构化调用意图，由应用验证并执行。
- **Observation**：工具执行后返回给模型或工作流的结果。

```text
用户：上海天气怎样？
→ 模型输出 {tool: "weather", city: "上海"}
→ 应用校验参数和权限
→ 真正调用天气服务
→ 结果作为 Observation 返回模型
→ 模型组织回答
```

模型提出调用不等于工具已经执行。应用必须负责权限、参数验证、超时、副作用确认和结果审计。

**插件（Plugin）**是由特定宿主管理生命周期和权限的扩展单元；**SDK**是开发者在代码中调用 API 或协议的语言封装；**API**是双方通信合同。三者都可能包装工具，但不是 Tool Calling 的同义词。

### Tool Schema 与参数验证（Tool Schema and Argument Validation）

- 工具 Schema 应包含稳定名称、明确用途、参数类型、必填项、枚举和边界。模型产生的参数是不可信输入，必须再次进行 Schema、权限和业务规则校验。
- 工具描述应区分相近工具，避免模型因名称含糊选错；不能在描述中放入密钥或内部安全策略。

工具名相似时，用描述说明何时调用、返回什么和是否有副作用。Schema 是第一道类型边界，工具内部仍要校验资源归属。

```python
# 简化真实代码：已从 langchain.tools 导入 tool。
@tool
def estimate_days(distance_km: int) -> int:
    """Estimate delivery days for a non-negative distance in kilometers."""
    if distance_km < 0:
        raise ValueError("distance must be non-negative")
    return 1 + distance_km // 500

print(estimate_days.invoke({"distance_km": 600}))  # 期望输出: 2
# 结果：Tool 包装名称、说明和参数信息；本例直接调用工具，不经过模型选择。
```

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/02-工具调用与 Agent：让程序掌握执行权|LangChain Agent 与本地工具（LangChain Agents and Local Tools）]]。

### 工具执行结果与结构化错误（Tool Results and Structured Errors）

- 工具执行层应返回成功数据、明确失败或结果尚未确认的状态，并说明错误类别、可否安全重试和用户可见消息。请求超时可能只是响应丢失，外部动作仍可能已经完成；先按稳定业务操作标识查真实状态，不把超时直接解释成“没有执行”，也不伪造成功。工具调用ID负责消息配对，业务操作ID负责识别同一业务意图；幂等保护还需要执行端实现。
- 工具结果重新进入上下文时应限制长度、去除敏感字段并保留来源标识。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/02-工具调用与 Agent：让程序掌握执行权|LangChain Agent 与本地工具（LangChain Agents and Local Tools）]]。

## 3. Planning、State、Memory 与 Checkpoint

**重要度：工作常用。**

- **规划（Planning）**：把目标拆成候选步骤或选择下一动作。
- **状态（State）**：工作流当前节点、变量、消息和工具结果的结构化集合。
- **上下文（Context）**：本次计算可见的信息。
- **记忆（Memory）**：跨步骤或会话保留并再次取用的信息机制。
- **检查点（Checkpoint）**：把某个时刻的工作流状态持久化，支持暂停、恢复、回放或人工审核。
- **中间件（Middleware）**：在模型或工具调用前后统一执行日志、权限、限流、重试和内容处理。
- **人在回路（Human in the Loop, HITL）**：在高风险动作前暂停并要求人工批准或修正。

“记忆”不表示模型权重自动学习；很多记忆只是数据库记录、摘要或下次重新放入上下文的消息。

### 对话历史、状态与长期记忆（Conversation History, State, and Long-term Memory）

- 对话历史（Conversation History）记录消息；短期状态（Working State）记录当前任务的中间变量、已调用工具和剩余步骤；长期记忆（Long-term Memory）保存跨会话可复用的信息。
- 长期记忆写入需要用户范围、来源、有效期、隐私和删除能力。不能把所有对话自动永久保存，也不能把模型总结当作未经验证的事实。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/04-Agent 状态、记忆、恢复与人工审核|Agent 状态、短期记忆与中间件（Agent State, Short-term Memory, and Middleware）]]。

## 4. LangChain

**重要度：核心高频。**

LangChain 是构建 LLM 应用的代码框架，提供模型、消息、Prompt、Tool、Retriever、Agent 和中间件等统一抽象。它负责把组件连接起来，不提供模型权重，也不自动保证提示词、检索或权限设计正确。

```text
Prompt / Messages
→ Model
→ Structured Output 或 Tool Call
→ Retriever / Tool / Middleware
→ 应用结果
```

### 4.1 LCEL 与 Runnable

- **LangChain Expression Language（LCEL）**：用可组合 Runnable 表达数据流的方式。
- **Runnable**：具有统一调用、批量、流式和组合接口的可执行组件。

LCEL 适合声明组件管线；需要显式状态、循环和恢复时通常进入 LangGraph。

### 4.2 组件：每一段接收什么、交出什么

以“把一句话改写成简明说明”为例：Prompt 模板把 `topic` 等字段放入消息；Chat Model 接收消息并产生 AI 消息；Output Parser 提取或校验输出。Retriever 接收问题返回 Document 列表；Tool 接收参数执行操作。它们可以组合，但检索、生成和执行副作用不是同一职责。

```python
# 简化真实代码：已导入 ChatPromptTemplate、StrOutputParser；model 是已配置的聊天模型。
prompt = ChatPromptTemplate.from_template("Explain {topic} in two sentences.")
chain = prompt | model | StrOutputParser()
answer = chain.invoke({"topic": "RAG"})
# 结果: answer 是字符串；内容由模型生成，不保证固定措辞或事实正确。
# 顺序: dict -> PromptValue/messages -> AIMessage -> str。
```

`|` 在这里调用组件组合能力，不是把模型当普通字符串拼接；`invoke()` 执行单次输入。批量与流式是否可用、怎样传播还取决于组件实现。Parser 不会自动证明事实正确；结构化结果仍需 Schema 与业务验证。

不要把“三个产品”记成从简单到复杂必须依次替换的三代框架。当前 LangChain 的高层 Agent 构建在 LangGraph 之上；需要直接控制节点、边和恢复策略时可以直接使用 LangGraph，也可以在节点中调用普通函数而不用 LangChain。[官方职责说明](https://docs.langchain.com/oss/python/langchain/overview)。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/01-从模型到应用：固定工作流与 LangChain#6. LangChain 到底解决什么问题|LangChain 组件与模型调用]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/02-提示词、结构化输出与结果校验|Prompt、结构化输出与 LCEL]]。

## 5. LangGraph

**重要度：核心高频。**

LangGraph 是面向有状态、可循环、可持久化 Agent/Workflow 的编排框架。节点执行逻辑，边决定控制流，State 在节点之间传递，Checkpoint 支持恢复和人工中断。

```text
START
→ 模型节点
→ 条件边：是否需要工具？
  ├─ 是 → Tool 节点 → 更新 State → 回模型节点
  └─ 否 → END
```

LangGraph 不是图数据库。这里的“图”描述执行控制流，不负责存储实体关系。

进一步学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/03-LangGraph：把分支、循环与并行写成图|LangGraph 状态、节点、边与执行模型]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/04-Agent 状态、记忆、恢复与人工审核|LangGraph 持久化、恢复、流式输出与人工审核]]。

### 5.1 State、Node、Edge 与 Reducer 怎样合作

State 是节点共享的数据合同；Node 读取当前状态并返回更新；Edge 决定执行哪个节点；Reducer 决定更新如何并入某个字段。默认更新通常覆盖同名字段，列表不会仅因类型是 list 就自动追加。`compile()` 将图定义变成可执行对象，`invoke()` 才开始处理输入。

```python
# 简化真实代码：已导入 TypedDict，以及 langgraph.graph 的 StateGraph、START、END。
class State(TypedDict):
    text: str
    normalized: str

def normalize(state: State):
    return {"normalized": state["text"].strip().lower()}

builder = StateGraph(State)
builder.add_node("normalize", normalize)
builder.add_edge(START, "normalize")
builder.add_edge("normalize", END)
app = builder.compile()
result = app.invoke({"text": "  HELLO  ", "normalized": ""})
print(result["normalized"])  # 期望输出: hello
```

此例故意没有 LLM：LangGraph 管的是执行流程。条件边可以根据状态选择路由，工具节点可将结果写回 State，再回到模型节点形成循环；循环需要步骤与成本上限。具体状态合并规则见 [Graph API](https://docs.langchain.com/oss/python/langgraph/graph-api)。

### 5.2 暂停恢复不是“把 Python 堆栈原样冻住”

Checkpointer 保存执行状态，`thread_id` 用来关联某次会话/运行的检查点；节点调用 `interrupt()` 可以提出人工审核，批准后以 `Command(resume=...)` 提供恢复值。恢复中被中断节点可能从头执行，因此扣款、发邮件等副作用不能未经保护放在中断前反复执行。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
app = compile_graph(checkpointer=persistent_store)
run(app, input, thread_id="request-42")   # 到审核点暂停，等待用户确认具体动作与参数。
resume(app, decision, thread_id="request-42")
# 恢复时使用相同 thread_id，才能找到之前保存的状态。
# 审批绑定具体参数；有副作用的动作使用幂等键，防止恢复时重复执行。
```

`thread_id`用于定位状态，不是用户身份或授权凭证；应用还需验证该用户有权读取、恢复对应运行。检查点存在不等于获得新的执行许可。

内存型 saver 适合演示，进程退出后不等于有可靠恢复；持久化还需存储、权限和保留策略。重试、回放和恢复也不自动撤销已经发生的外部动作。[中断与恢复说明](https://docs.langchain.com/oss/python/langgraph/interrupts)。

### 5.3 LangSmith：观察与评测，不负责替图决定下一步

LangSmith 用于记录调用轨迹、调试、管理评测数据与比较实验，也提供 Prompt 管理等能力。Trace 是一次请求的整体轨迹，Run/Span 是其中一段模型、检索或工具操作；它帮你找出“哪一步慢、输入输出哪里不对”，但记录并不天然等于质量评测。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
trace = start_trace(request_id)
documents = traced_retrieve(query)  # 记录耗时、安全元数据与获准记录的输出摘要。
answer = traced_generate(query, documents)
evaluate(answer, reference, rubric) # 根据参考答案和量表评分；这与记录耗时是两项工作。
# 一次请求包含检索与生成两个子步骤；评测另产生质量分数。
```

使用 LangChain/LangGraph 时可接入追踪；不用它们的普通应用也可以接入 LangSmith。追踪只能看到已接入/埋点的边界，不会自动知道所有底层操作或模型内部推理。发送生产输入前先做脱敏、权限和留存判断；不要把完整客户文档默认上传。[可观测性接入](https://docs.langchain.com/langsmith/observability-quickstart)。进一步学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

## 6. LlamaIndex、Dify 与 Coze

**重要度：工作常用。**

- **LlamaIndex**：偏向把数据接入、Document/Node、索引、Retriever 和 Query Engine 组织起来。
- **Dify**：提供可视化 AI 应用、知识库、工作流、模型接入与发布管理的平台。
- **Coze / Coze Studio**：提供面向 Bot/Agent 和工作流的应用平台能力，具体节点与发布渠道随区域和版本变化。

LangChain/LlamaIndex 更偏代码框架；Dify/Coze 更偏应用平台。平台可以在内部使用框架或调用模型服务，但不能因此视为模型本身。

### 低代码平台与代码实现（Low-code Platforms and Code Implementations）

- Dify、Coze 等平台可快速提供模型连接、知识库、工作流、UI 和观测能力，适合原型、演示和标准流程。
- 代码实现通常具有更强的数据契约、版本控制、测试、部署和底层调试能力。平台版本应作为对照，不替代对检索、权限和工具执行链路的理解。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/01-从模型到应用：固定工作流与 LangChain|Dify、Coze 与 Coze Studio 平台实践（Dify, Coze, and Coze Studio Platform Practice）]]。

### Dify、Coze、LangChain 与 LlamaIndex（Low-code and RAG Platforms）

- Dify/Coze 提供可视化编排、模型连接和发布能力；LangChain/LlamaIndex 提供代码层组件与工作流抽象。深入学习应能解释它们封装的解析、检索、状态、工具、追踪和部署步骤。
- 同时掌握多个框架的目标不是记忆 API，而是比较数据契约、可测试性、可观测性、版本稳定性和供应商锁定。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/01-从模型到应用：固定工作流与 LangChain|Dify、Coze 与 Coze Studio 平台实践（Dify, Coze, and Coze Studio Platform Practice）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/01-从模型到应用：固定工作流与 LangChain#6. LangChain 到底解决什么问题|LangChain 架构、消息与模型调用（LangChain Architecture, Messages, and Model Calls）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/03-LlamaIndex 与 Chatchat 的可观察实践|RAG 框架实践：LangChain-Chatchat 与 LlamaIndex（RAG Framework Practice with LangChain-Chatchat and LlamaIndex）]]。

### 在同一个知识库问答场景里比较

LlamaIndex 中 Document 偏向原始文档容器，Node 常表示切分后的检索单元；Retriever 找到相关单元，Query Engine 在检索后组织回答。Dify/Coze 则把输入、知识检索、模型和条件分支等职责暴露为应用配置或可视化节点，还要管理变量、凭据与发布入口。

```text
documents -> parse/chunk -> nodes -> index
question -> retriever -> evidence -> response_synthesis -> answer
# Index 支持检索；Query Engine 协调检索与答案合成。
```

在平台上拖出“LLM 节点”，仍要指定模型、输入变量和输出合同；拖出“知识检索节点”也仍要处理切分、权限和无结果情况。图形化只是配置方式，不会取消这些知识。详见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/03-LlamaIndex 与 Chatchat 的可观察实践|06-RAG 框架实践：LangChain-Chatchat 与 LlamaIndex（RAG Framework Practice with LangChain-Chatchat and LlamaIndex）]]。

## 7. MCP（Model Context Protocol）

**重要度：核心高频。**

### 7.1 为什么需要

每个 AI 应用若都为文件、数据库、GitHub 和业务系统写私有适配，会形成大量重复集成。模型上下文协议（Model Context Protocol, MCP）定义 Host 与能力提供方之间发现和调用上下文能力的统一方式。

### 7.2 Host、Client 与 Server

```text
用户
→ MCP Host（AI 应用，控制权限与上下文）
  → MCP Client（与一个 Server 维护连接）
    → MCP Server（暴露 Tool / Resource / Prompt）
      → 本地文件、数据库或远端 API
```

- **Host**：承载模型和用户体验，创建 Client，聚合上下文并执行安全策略。
- **Client**：代表 Host 与特定 Server 建立会话、协商能力和路由消息。
- **Server**：暴露聚焦的上下文与操作能力，可以是本地进程或远端服务。

### 7.3 Tool、Resource 与 Prompt

- **Tool**：可执行动作或动态查询，通常由模型提出调用。
- **Resource**：可读取的上下文数据，例如文件内容或数据库记录。
- **Prompt**：服务器提供的可复用提示模板或交互入口。
- **Transport**：承载协议消息的通信方式，不改变 Tool/Resource/Prompt 的语义。

MCP 不是 REST API 的替代品，也不是自动获得系统权限的“万能插件”。Server 常在内部调用 REST、SDK 或本地系统；Host 仍需做授权、用户同意、参数校验和结果隔离。

**MCP 与 Function Calling 的边界**：Function Calling 说明模型怎样表达结构化调用意图；MCP 说明 Host/Client/Server 怎样发现和调用外部能力。Host 可以把 MCP Tool 转换成模型可见的 Tool Schema，再执行模型提出的调用。

### 7.4 从发现工具到真正调用

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
capabilities = client.initialize(server)
tools = client.list_tools()                  # 发现工具名称及输入参数结构。
proposal = model.choose_tool(user_request, tools)
validate_schema_and_authorization(proposal) # 可信应用执行参数和权限校验，不靠模型承诺。
result = client.call_tool(proposal.name, proposal.arguments)
# 结果是已获授权工具返回的数据或错误，不是模型猜测的执行结果。
```

这些是职责级伪代码，不对应某个 SDK 的逐字调用。工具定义来自外部服务也不能视为可信指令；服务端同样需要鉴权与业务校验。没有批准执行时，系统状态应是“待确认”而不是伪造成功结果。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/05-MCP：让工具跨应用与进程复用|MCP 协议、SDK 与集成]]。

## 8. Agent 安全边界（Agent Safety Boundaries）

**重要度：核心高频。**

- 工具使用最小权限，读写能力分离。
- 高风险副作用要求人工批准。
- 外部文本和 Tool 返回值按不可信数据处理，防止提示注入。
- 限制最大循环次数、执行时间、成本和可访问资源。
- 记录模型决策、工具参数、结果和最终状态，便于审计。

### 步骤、时间、成本与循环限制（Step, Time, Cost, and Loop Limits）

- Agent 必须设置最大步骤、总超时、Token/金额预算、单工具并发和重复调用检测。每一步保存输入、工具、参数、结果、延迟和决策理由的安全摘要。
- 重复调用要区分有界轮询、可安全重试与无进展循环。已提交任务返回运行标识时，可在时间预算内查询同一任务；一次观察超时不等于任务结束。无法确认状态的写操作先查询或核实，不重新发起副作用；无有效任务且持续无进展时再终止、换策略或请求帮助。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/02-工具调用与 Agent：让程序掌握执行权|LangChain Agent 与本地工具（LangChain Agents and Local Tools）]]。

### 高风险工具与人工确认（High-risk Tools and Human Approval）

- 发送消息、删除文件、付款、写数据库、执行代码和修改权限可能产生副作用，应按实际风险设置最小权限、白名单、参数预览及必要人工确认。已明确授权范围内的普通操作不必每次重复询问；高风险或越出授权范围的动作仍须确认，操作系统或平台强制许可也不能由业务授权代替。
- 确认必须绑定具体工具、参数和过期时间；用户批准“查看订单”不能被复用为“取消订单”。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Agent工具状态与MCP/04-Agent 状态、记忆、恢复与人工审核|LangGraph 持久化、恢复、流式输出与人工审核（LangGraph Persistence, Recovery, Streaming, and Human Review）]]。

## 9. 复习题（Review Questions）

> [!question] 1. Workflow 与 Agent 的核心控制权差异是什么？

> [!answer]- 参考答案
> Workflow 的步骤和分支主要由程序显式定义；Agent 允许模型根据目标、状态和工具结果选择下一动作。

> [!question] 2. 什么场景更适合固定 Workflow 而不是 Agent？

> [!answer]- 参考答案
> 步骤稳定、风险高、需要严格审计或结果必须可预测时，显式 Workflow 更合适。

> [!question] 3. 模型输出 Tool Call 后，工具是否已经执行？

> [!answer]- 参考答案
> 没有。模型只产生结构化调用意图，应用还要验证参数、权限和副作用后才真正执行。

> [!question] 4. State、Context 和 Memory 怎样区分？

> [!answer]- 参考答案
> State 是当前任务的进度与数据，例如“已查到 3 条证据、还差一个来源”；Context 是这一次发给模型的消息和证据；Memory 是保存并再次取用历史信息的机制，例如下次会话仍能找回用户偏好。保存了历史，并不代表每次都把全部历史放进 Context。

> [!question] 5. LangChain 和 LangGraph 的常见分工是什么？

> [!answer]- 参考答案
> LangChain 提供模型、Prompt、Tool、Retriever 等高层组件；LangGraph适合显式状态、循环、持久化和人工中断的复杂控制流。

> [!question] 6. LangGraph 为什么不是图数据库？

> [!answer]- 参考答案
> LangGraph 的图表示执行节点和控制边；图数据库的图表示实体和关系数据，两者职责不同。

> [!question] 7. LangChain 与 Dify 的层次区别是什么？

> [!answer]- 参考答案
> LangChain 是代码框架；Dify 是提供可视化配置、知识库、工作流、发布和运营能力的应用平台。

> [!question] 8. MCP Client 与 MCP Server 分别做什么？

> [!answer]- 参考答案
> Client 由 Host 创建并维护到某个 Server 的协议连接；Server 暴露 Tool、Resource 和 Prompt 等能力。

> [!question] 9. MCP 为什么不能代替权限系统？

> [!answer]- 参考答案
> MCP 规定能力怎样发现和调用，不会自动决定用户是否有权执行动作。Host、Server 和下游系统仍需认证、授权与审计。

> [!question] 10. Agent 调用写操作前至少应有哪些保护？

> [!answer]- 参考答案
> 最小权限、参数校验、副作用预览或人工批准、超时与次数限制，以及完整审计记录。

> [!question] 11. 为什么并发迭代结果必须携带稳定 ID？

> [!answer]- 参考答案
> 并发任务的完成顺序可能变化；稳定 ID 用于把结果重新关联到原始记录，并让失败重试不会重复或错配其他结果。

> [!question] 12. LangSmith 能否代替 LangGraph 的状态恢复？

> [!answer]- 参考答案
> 不能。追踪与评测帮助发现哪一步出了问题；状态恢复需要图的检查点、会话标识和恢复逻辑。观察到一次失败，不代表已经保存足够状态或能安全重做外部副作用。

## 10. 官方资料（Official References）

- [LangChain Overview](https://docs.langchain.com/oss/python/langchain/overview)
- [LangGraph Overview](https://docs.langchain.com/oss/python/langgraph/overview)
- [Model Context Protocol Architecture](https://modelcontextprotocol.io/specification/2025-11-25/architecture)
- [LlamaIndex Concepts](https://developers.llamaindex.ai/python/framework/getting_started/concepts/)

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]

核对依据（2026-09-29）：[LangChain](https://docs.langchain.com/oss/python/langchain/overview)、[LangGraph](https://docs.langchain.com/oss/python/langgraph/graph-api)、[LangSmith](https://docs.langchain.com/langsmith/observability-quickstart)、[LlamaIndex](https://developers.llamaindex.ai/python/framework/getting_started/concepts/)、[Dify](https://docs.dify.ai/en/quick-start)、[Coze Studio](https://github.com/coze-dev/coze-studio)、[MCP](https://modelcontextprotocol.io/docs/learn/architecture)。用于核对本篇相关职责与简化调用，不表示覆盖所有版本和部署环境。
