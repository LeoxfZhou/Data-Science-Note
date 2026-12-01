---
title: 大语言模型推理、量化与运行时术语（LLM Inference, Quantization, and Runtimes）
aliases:
  - LLM 推理运行时术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - llm/inference
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-10-02
---
# 大语言模型推理、量化与运行时术语（LLM Inference, Quantization, and Runtimes）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与主链路（Learning Goal and Main Flow）

训练完成后，模型仍只是磁盘上的制品。推理阶段要把制品加载到运行时和硬件中，把请求转换成 Token，并逐步产生输出。

```text
服务准备：加载权重与配置 → 初始化运行时 → 就绪
每次请求：用户消息 → 配套Tokenizer → 已就绪运行时
        → Prefill处理输入 → Decode逐步生成 → 流式或完整结果
```

模型通常在服务准备时加载并跨请求复用，不应每个请求都重新加载；冷启动或切换模型另行记录成本。

第一次必须掌握推理、上下文窗口、Prefill、Decode、KV Cache、量化、运行时与模型服务的区别。详细专题见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]。

容量、缓存、制品与测量的完整概念整理见[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/00-推理运行时与容量知识笔记|推理运行时与容量知识笔记]]。

## 1. 推理与自回归生成（Inference and Autoregressive Generation）

**重要度：核心高频。**

### 1.1 它是什么

推理（Inference）是在不更新模型权重的情况下，用已有参数处理输入并产生输出。自回归生成每一步预测下一个 Token，再把它追加到前缀中继续预测。

```text
消息 → Token ID → Logits → 概率过滤/采样 → 新 Token
                                   ↑              ↓
                                   └──── 新前缀 ──┘
```

- **Logits**：Softmax 前的候选分数，不是概率。
- **概率分布（Probability Distribution）**：归一化后各候选 Token 的概率。
- **采样（Sampling）**：按规则从候选分布选出下一个 Token。
- **停止条件（Stop Condition）**：结束 Token、长度上限或指定停止序列等。

推理不负责把一次聊天自动写回模型权重。应用可以重放历史消息，让模型“看起来记得”，这属于上下文管理。

### 幻觉、知识截止与上下文污染（Hallucination, Knowledge Cutoff, and Context Contamination）

- 幻觉（Hallucination）是模型生成流畅但缺乏可靠依据或与事实冲突的内容；知识截止表示训练知识不覆盖较新信息；上下文污染表示错误、恶意或无关输入影响模型判断。
- 改善方法包括检索可信资料、要求引用、结构化验证、工具调用、拒答策略和人工复核，但不能承诺完全消除幻觉。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

## 2. Temperature、Top-k 与 Top-p

**重要度：工作常用。**

- **温度（Temperature）**调整概率分布尖锐程度；低温通常更集中，高温更随机。
- **Top-k**只保留概率最高的 $k$ 个候选。
- **Top-p**保留累计概率达到阈值的最小候选集合。

这些参数只改变“怎样从已有概率中选择”，不能给模型增加事实知识。事实任务通常降低随机性，但低温也不能保证正确。

### Temperature、Top-p、Stop 与 Seed（Sampling Controls）

Temperature 在实现上通常先缩放 logits；Top-p 再筛选候选范围。两者决定怎么选下一个 Token，而 **Stop** 决定何时结束。**Seed** 固定部分随机源，只在供应商和执行路径支持时提高可重复性，不保证跨版本完全一致。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

## 3. 上下文窗口（Context Window）

**重要度：核心高频。**

上下文窗口是一次推理可共同处理的 Token 总预算，通常包含系统指令、历史消息、用户输入、工具结果、RAG 证据和预留输出。

```text
输入 Token + 计划输出 Token ≤ 上下文上限
```

窗口大不等于模型能同等重视所有位置，也不等于长期记忆。超限时需要截断、摘要、检索或重新组织上下文。

### Token、上下文窗口与消息角色（Tokens, Context Window, and Message Roles）

- 预算按 Token 而不是字数计；最大输出长度只限制生成端，不会扩大上面的总窗口。
- System、User、Assistant 等消息角色用于表达指令层级和历史对话，但具体优先级与支持方式取决于模型和 API。应用仍必须在代码层执行权限和数据校验。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

### Prompt、Few-shot 与结构化输出（Prompting, Few-shot, and Structured Output）

- 稳定 Prompt 应明确任务、输入边界、约束、输出 Schema 和失败行为。Few-shot 示例通过展示输入输出对帮助模型理解标签边界和格式。
- 结构化输出必须由程序解析并通过 Schema 校验；语法正确不代表业务正确，仍要检查枚举、范围、权限和资源存在性。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

## 4. Prefill、Decode 与 KV Cache

**重要度：核心高频。**

- **预填充（Prefill）**：并行处理已有输入 Token，建立各层中间状态。
- **解码（Decode）**：一次或少量产生新 Token，受内存带宽、Batch 和缓存影响明显。
- **键值缓存（Key-Value Cache, KV Cache）**：保存过去 Token 在注意力层中的 Key/Value，避免每次生成都重算完整前缀。

```text
长输入 ─→ Prefill ─→ KV Cache
                       ↓ 复用
                 Decode Token 1
                       ↓ 更新缓存
                 Decode Token 2 ...
```

KV Cache 用显存换计算，序列更长、并发更高或层数更多时占用会增加。它保存的是当前推理状态，不是模型训练出的永久知识。

### KV Cache、显存、吞吐与延迟（KV Cache, VRAM, Throughput, and Latency）

- 容量规划要把并发、序列长度、层数、KV 头数与缓存精度一起计算；“权重放得下”并不意味着还有足够空间缓存所有请求。
- 吞吐量（Throughput）衡量单位时间完成的 Token 或请求，延迟（Latency）衡量单请求等待。增大批次通常提高吞吐，但可能增加排队和首 Token 延迟。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/00-推理运行时与容量知识笔记|大语言模型推理服务架构与选型（LLM Inference Serving Architecture and Selection）]]。

### 共享头与潜在缓存：保存的东西变了

MHA 为每个查询头保存 K/V；MQA 让所有查询头共用一组 K/V；GQA 让每组查询头共享 K/V。查询头仍各自计算匹配，只是历史状态的存储量不同。例如同样 8 个查询头，K/V 头数可分别是 8、1、2，不能把共享理解为只做一次查询。

MLA（多头潜在注意力）的压缩缓存方案保存联合K/V潜变量，并在DeepSeek-V2设计中额外保存解耦的位置键，不能套普通GQA公式随便换头数。实际实现也可能展开并缓存完整K/V，估算容量应核对实现版本、真实缓存形状与数据类型，不能只凭架构名称宣称节省了多少显存。FlashAttention 改的是分块与显存读写，不直接改变这些缓存结构。应先定位权重、KV 容量还是临时内存瓶颈，再检查模型与内核支持：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/长上下文与稀疏计算/01-长对话怎样继续读：位置表示与KV缓存|现代注意力、KV 压缩与长上下文（Modern Attention, KV Compression, and Long Context）]]。


## 5. 模型制品、Checkpoint 与格式（Artifacts and Formats）

**重要度：工作常用。**

- **模型制品（Model Artifact）**：部署所需的权重、配置、Tokenizer 和元数据集合。
- **Checkpoint**：用于恢复训练或保存阶段状态，可能包含优化器和进度。
- **部署制品（Deployment Artifact）**：为推理裁剪、转换或量化后的文件集合。
- **模型格式（Model Format）**：权重和计算图怎样序列化，例如 PyTorch 权重、SafeTensors、ONNX 或 GGUF。

格式只是文件约定，不能自己执行。ONNX 是格式；ONNX Runtime 才是加载并执行 ONNX 模型的软件。

## 6. 数值精度与量化（Precision and Quantization）

**重要度：核心高频。**

量化（Quantization）用更少位数表示权重或激活，目标通常是减少内存、带宽和计算成本。

- **FP32、FP16、BF16**：浮点格式，精度、范围和硬件支持不同。
- **INT8、INT4**：常见低位整数表示，需要缩放信息解释数值范围。
- **训练后量化（Post-training Quantization, PTQ）**：训练完成后校准或转换。
- **量化感知训练（Quantization-aware Training, QAT）**：训练时模拟量化误差，使模型适应低精度。
- **仅权重量化（Weight-only Quantization）**：主要压缩权重。
- **权重-激活量化（Weight-activation Quantization）**：同时量化权重和运行中激活，要求更严格。

```text
高精度权重
→ 选择量化方案（按方案需要准备校准数据）
→ 低位权重/激活表示
→ 在目标硬件运行并重新评估质量与速度
```

量化不等于 LoRA。LoRA 改变微调方式；量化改变数值表示和执行成本。位数更低也不保证端到端更快，运行时与硬件必须支持相应内核。

### 量化（Quantization）

- 上面的量化思路也能用于 KV Cache；它与权重量化是不同配置。除质量损失外，还要考虑校准成本、算子限制和硬件兼容。
- 权重量化不等于 KV Cache 量化，也不保证所有硬件都加速。必须用目标任务、延迟、吞吐和显存实测。

详细学习：[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/02-训练系统验证：从梯度等价到DeepSpeed恢复|06-DeepSpeed 分布式训练、ZeRO 与性能评测（DeepSpeed Distributed Training, ZeRO, and Performance Evaluation）]]、[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/02-模型量化：从表示误差到容量与质量验收|02-模型量化、数值精度与内存权衡（Model Quantization, Numerical Precision, and Memory Trade-offs）]]。

## 7. 推理运行时与模型服务（Runtime and Model Serving）

**重要度：核心高频。**

- **推理运行时（Inference Runtime）**：加载模型、分配设备内存、执行算子并管理缓存。
- **模型服务（Model Server）**：在运行时外提供 HTTP、gRPC 或兼容 API，管理请求、Batch、并发和生命周期。
- **客户端（Client）**：构造请求并消费响应，不负责模型底层执行。

```text
Python / Web 客户端
→ 模型服务端口
→ 推理运行时
→ 模型权重 + GPU/CPU
```

### 7.1 常见工具位置

- **PyTorch**：通用张量、训练和推理框架。
- **Transformers**：模型配置、Tokenizer、预训练模型和生成接口库，通常建立在 PyTorch 等后端上。
- **Ollama**：偏向本地模型获取、管理和易用服务入口，详见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/03-Ollama 本地服务与调用实践|02-Ollama 本地模型服务与客户端调用（Ollama Local Model Service and Client Calls）]]。
- **vLLM**：面向高吞吐 LLM 服务的推理引擎与服务层，重点优化调度、KV Cache 和批处理。
- **ONNX Runtime**：执行 ONNX 图的跨平台运行时。
- **TensorRT**：面向 NVIDIA GPU 的优化与推理工具链，可生成硬件相关 Engine。

这些工具可以组合或替换某一层，不是同一类别的简单排名。

### 云端模型与本地模型选型（Cloud and Local Model Selection）

- 托管模型API通常降低运行维护门槛，但仍有网络、配额、供应商、价格与数据处理边界；自租云GPU属于自建服务，不能因在云端就省略加载、容量和运维责任。
- 本地模型提供更强的数据和运行控制，但需要显存、吞吐规划、模型更新、监控和安全维护。选型应同时衡量质量、延迟、吞吐、成本、隐私、可用性和团队运维能力。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/01-大模型推理、上下文与生成控制|01-大语言模型推理、上下文与生成参数（LLM Inference, Context, and Generation Parameters）]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|03-OpenAI 兼容接口、鉴权与多厂商切换（OpenAI-compatible APIs, Authentication, and Provider Switching）]]。

### vLLM 与推理服务（vLLM and Model Serving）

- vLLM 面向大语言模型高吞吐推理，核心目标是高效管理模型权重、请求批处理和键值缓存（Key-Value Cache, KV Cache）。
- 连续批处理（Continuous Batching）在已有请求生成过程中动态加入新请求，减少 GPU 空闲；调度仍需在吞吐、公平性和单请求延迟之间权衡。

详细学习：[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/00-推理运行时与容量知识笔记|大语言模型推理服务架构与选型（LLM Inference Serving Architecture and Selection）]]。

### KV 分页、算子融合与阶段分离

**PagedAttention**像把不同请求的历史 K/V 放进可按需分配的小格子，通过块表定位，主要减少缓存内存浪费；**FlashAttention**让注意力分块计算并保持全局归一化，主要减少算子中间数据读写。前者管理缓存布局，后者优化执行过程，可以组合，不能互相替代。

**Prefill/Decode 分离**把处理输入与逐 Token 生成安排到不同服务实例，中间需要传递 KV 状态。长输入造成排队干扰时可能有价值，但网络传输也可能抵消收益。判断顺序应是：先定位排队、计算、内存或通信瓶颈，再选方法，最后同时验收首字、后续输出速度与总成本。

详细学习：[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/04-LLM推理服务：从加载模型到并发容量#5. 缓存管理、注意力内核、分离部署各解决不同瓶颈|推理优化的三个层次]]。

### 模型文件、运行时和 HTTP 服务不要混成一个东西

模型文件保存权重与配置；运行时把这些数值加载到设备上并执行算子；服务层接收多个客户端请求、排队并返回结果。Ollama 偏易用的本地模型管理与服务；vLLM 偏高吞吐推理调度；llama.cpp 偏 GGUF 模型及多种硬件上的本地推理。适配格式、模型结构与功能随版本变化，并不是任意权重都能互换加载。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
request = {model: "deployed-model", messages: [{role: "user", content: "Explain RAG"}]}
response = model_service.generate(request)
# 输出结构：{text: "生成文本", usage: {用量字段}, finish_reason: "结束原因"}
# 服务端负责选择权重和运行时；这个客户端调用不会在本机加载权重。
```

先查服务是否存活和模型是否加载，再查请求合同与生成参数，最后看模型质量；把端口连接失败归因于 Prompt 是查错层。操作细节见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/03-Ollama 本地服务与调用实践|02-Ollama 本地模型服务与客户端调用（Ollama Local Model Service and Client Calls）]]。

## 8. 性能术语（Performance Terms）

**重要度：核心高频。**

- **延迟（Latency）**：一次请求从开始到完成的时间。
- **首 Token 延迟（Time to First Token, TTFT）**：从发出请求到收到第一个输出 Token 的时间，常受排队和 Prefill 影响。
- **每输出 Token 时间（Time per Output Token, TPOT）**：常用口径为(最后Token到达时刻−首Token到达时刻)/(输出Token数−1)，仅适用于至少两个输出Token。需注明客户端或服务端计时，流式事件数不一定等于Token数，不能直接当作GPU单步算子耗时。
- **吞吐量（Throughput）**：单位时间完成的请求数或 Token 数。
- **并发量（Concurrency）**：同一时间正在处理或等待处理的请求数。
- **批处理（Batching）**：将多个样本共同计算。
- **连续批处理（Continuous Batching）**：动态让新请求加入、已完成请求退出，提高在线服务利用率。

低单请求延迟与高吞吐量可能冲突。扩大 Batch 可提高吞吐，但也可能增加等待时间和显存占用。

### Token 成本、延迟分位数与压力测试（Token Cost, Latency Percentiles, and Load Testing）

- 单次成本通常由输入 Token、输出 Token、Embedding、重排和基础设施共同构成；缓存命中率和上下文长度会显著影响成本。
- P50是中位延迟，P95是声明统计口径下的95%分位数；有限样本及插值方法影响具体取值，不能当作未来请求保证。固定窗口、请求范围与分位数算法，并单列超时和失败，避免丢弃慢失败请求后宣称提速。平均值会掩盖尾延迟（Tail Latency）。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

深入资料：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|02-Hugging Face Transformers（Hugging Face Transformers）]]。

深入资料：[vLLM 官方文档](https://docs.vllm.ai/)。

## 9. 复习题（Review Questions）

> [!question] 1. 推理为什么通常不等于训练？

> [!answer]- 参考答案
> 推理使用固定权重做前向计算；训练还要计算损失、反向传播并更新权重。

> [!question] 2. Logits 为什么不能直接解释成概率？

> [!answer]- 参考答案
> Logits 是未归一化分数，需要经过 Softmax 等变换才能形成概率分布。

> [!question] 3. 降低 Temperature 能否保证回答真实？

> [!answer]- 参考答案
> 不能。它只减少采样随机性；模型已有的错误分布在低温下仍可能稳定地产生错误答案。

> [!question] 4. 上下文窗口为什么不等于长期记忆？

> [!answer]- 参考答案
> 上下文是当前请求可见的 Token；请求结束后是否保留由应用决定，模型权重不会因此自动更新。

> [!question] 5. Prefill 和 Decode 的主要工作有什么不同？

> [!answer]- 参考答案
> Prefill 处理已有输入并建立缓存；Decode 复用缓存逐步生成新 Token。

> [!question] 6. KV Cache 为什么会增加显存占用？

> [!answer]- 参考答案
> 它把历史 Token 的键和值保存在各层，供后续查询复用。一个请求变长需要存更多位置；十个同时生成的请求还各有自己的历史，所以权重放得下不代表并发推理也放得下。释放已结束请求的缓存不会删除模型权重。

> [!question] 7. ONNX 与 ONNX Runtime 的关系是什么？

> [!answer]- 参考答案
> ONNX 是模型表示格式，ONNX Runtime 是加载并执行该格式的软件运行时。

> [!question] 8. LoRA 和量化分别解决什么问题？

> [!answer]- 参考答案
> LoRA 降低任务微调需要训练和保存的参数；量化降低权重或激活的数值位宽，以减少推理资源成本。

> [!question] 9. TTFT 高但 TPOT 正常时优先检查什么？

> [!answer]- 参考答案
> TTFT 是首个 Token 前的等待，TPOT 是后续生成节奏；先查排队、长输入的 Prefill、网关和冷启动。例如排队 5 秒后每 Token 都很快，优化采样循环并不能消除那 5 秒。应分段计时，而不是把总慢都归因于模型计算。

> [!question] 10. 为什么吞吐量提高可能让单请求等待更久？

> [!answer]- 参考答案
> 服务可能等待组成更大 Batch 或同时调度更多请求，从而提高硬件利用率，却增加排队时间。

## 10. 官方资料（Official References）

- [Ollama API Introduction](https://docs.ollama.com/api/introduction)
- [vLLM Documentation](https://docs.vllm.ai/en/latest/)
- [ONNX Runtime Documentation](https://onnxruntime.ai/docs/)

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
