---
title: Ollama 本地服务与调用实践
status: approved
tags:
  - learning-tree/approved
  - llm/ollama
created: 2026-10-13
version_scope: "Ollama 原生 HTTP API及Python客户端；2026-10-13官方文档核对，真实服务未运行"
---
# Ollama 本地服务与调用实践

我们已经会写“按主要诉求分类”的消息，也知道要验证结果。现在问题变得具体：**这份消息应该交给谁？装一个 Python 包，电脑就会回答了吗？**

Ollama 提供模型管理与推理服务。先把它想成“替客户端装载模型并运行计算的后台”，而不是一个新的语言模型。本篇沿着同一条投诉，从磁盘模型到服务，再到终端、HTTP、Python与图形客户端，最后亲手定位不同层的失败。

> [!info] 学习位置
> 概念整理与查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/00-大模型调用与输出契约知识笔记|00-大模型调用与输出契约知识笔记]]；本篇保留逐步讲解与具体实现。
> 必要前置：知道终端命令、字典/JSON，以及“客户端发送请求、服务端处理并返回”。不要求事先掌握全部网络知识。
> 任务与校验合同见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/02-提示词、结构化输出与结果校验|上一篇]]。
> 本篇命令是供你在自己的测试环境执行的教学材料；本次写作没有安装包、拉取权重、启动服务或访问模型。

## 1. 从磁盘模型到一次本地回答

假设磁盘上已有一个本地模型。客户文本进入应用后，经历：

1. 客户端发送模型名、消息与选项。
2. Ollama 服务在地址和端口上接收请求。
3. 服务找到模型文件；未加载时先加载到内存/显存。
4. 推理运行时使用模型权重计算输出。
5. 服务把结果返回；客户端展示或校验。

这里至少有五个对象，状态不能混着看：

|对象|接收什么|保存/改变什么|交给下一步什么|
|---|---|---|---|
|模型制品|下载或导入得到的权重、配置等|磁盘文件|可加载的模型|
|Ollama 服务|HTTP请求|进程、模型加载状态、请求计算|完整JSON或流|
|命令行客户端（CLI）|人输入的命令/文本|可触发拉取、加载、卸载|终端结果|
|Python客户端/HTTP程序|地址、消息、参数|请求对象与应用状态|响应数据|
|ChatBox等图形客户端（GUI）|界面输入和服务配置|聊天记录与展示|用户可见回答|

因此，关闭 ChatBox 不等于停止 Ollama；卸载运行中的模型不等于删除磁盘文件；安装 `ollama` Python 包也不等于安装和启动后台服务。

还有一个容易漏掉的边界：**请求发到localhost，不一定证明计算完全在本机。** Ollama 也支持云模型。如果这次要求离线/内网，应选择实际本地模型，核对标签与运行状态，并确认没有转发或外部工具；不能只看地址。[官方鉴权说明](https://docs.ollama.com/api/authentication)区分本地API与云端身份要求。

## 2. 先学会观察状态，再做有副作用的操作

默认本地服务地址是 `http://localhost:11434`。`localhost` 指当前网络环境自己的机器，端口11434决定找哪个监听服务。先只检查，不因为失败就重装所有东西。

下面会用到 `curl`，它是从终端发送 HTTP 请求并读取响应的工具。这里用它询问服务版本，不会生成回答或下载模型；具体参数在命令后解释。

```bash
ollama --version
# 输出模式: 当前 CLI 版本；找不到命令时检查安装和 PATH。

curl --fail --silent --show-error --max-time 5 http://localhost:11434/api/version
# 输出模式: {"version":"实际版本"}；连接失败先检查后台服务与地址。

ollama list
# 输出模式: 磁盘已保存模型的 NAME/ID/SIZE 等列，可能为空。

ollama ps
# 输出模式: 当前已加载模型与运行信息，可能为空；不等于 list。
```

`curl` 是发 HTTP 请求的终端工具。`--fail` 遇HTTP错误返回失败退出状态；`--silent --show-error` 隐藏进度但保留错误；`--max-time` 给整个这次命令设总时间上限。版本检查用5秒，生成可能需要更长预算，不能照搬。

如果 CLI 有、服务没有，先按安装方式启动后台。`ollama serve` 可启动前台服务进程；桌面应用可能已经启动服务，不要再起一个抢相同端口的进程。它不是执行后立即返回的普通查询。

```bash
# 只在确认未启动服务的测试环境使用；持续占用当前终端。
ollama serve
# 状态变化: 启动监听与服务进程；Ctrl-C 结束这个前台进程。
# 已有服务占用端口时应检查现有进程，而不是随意杀掉它。
```

### 名称与标签决定加载谁

模型常用 `名称:标签` 区分规模、量化或版本。先从 `ollama list` 复制准确标识，避免漏标签。下列占位值必须替换，不能把尖括号当真实名称。

```bash
export OLLAMA_MODEL='<替换为实际本地模型完整名称>'
# 结果: 当前 shell 保存模型选择，不会自动下载或生成。

# 只有确实要下载该模型时再执行；会联网并占用磁盘。
ollama pull "$OLLAMA_MODEL"
# 状态变化: 拉取模型制品；模型大小与进度由选定模型决定。

ollama run "$OLLAMA_MODEL"
# 状态变化: 进入交互调用，可能加载模型；缺失模型时还可能触发拉取。
# 输入“按主要诉求分类：退款 billing，配送 delivery。包裹已到，但退款还没收到”
# 输出模式: 模型生成文本，不保证只返回类别或判断正确。

ollama stop "$OLLAMA_MODEL"
# 状态变化: 释放该模型运行内存，保留磁盘制品；下次请求可重新加载。
```

`ollama rm` 会移除模型文件，不是日常释放内存的方法。第一次学习只需区分：`list` 看磁盘，`ps` 看加载，`stop` 卸载运行状态。下载、停止服务、卸载会影响本机其他使用者，应在自己拥有的测试环境执行。

> [!question] 理解检查
> list里有模型，ps为空，但/api/version正常。这时缺什么？

> [!answer]- 参考答案
> 服务正在响应、文件也存在，只是模型目前未加载。正常请求可触发加载，不需要因此重装或删除模型。

## 3. 把投诉放进真实请求，观察完整响应

应用程序接口（Application Programming Interface，API）约定程序怎样交换数据。这里用HTTP发送JSON：请求到 `POST /api/chat`，服务按消息生成聊天回答。

先认清主要参数，再写请求：

|字段|输入及常见选择|改变哪一步|
|---|---|---|
|`model`|已确认的模型名称字符串|选取模型|
|`messages`|有序角色/内容对象数组|提供规则、新问题与实际要发送的历史|
|`stream`|布尔值；REST默认开启，初学先显式false|一次给完整响应，还是逐段返回|
|`options`|运行参数对象，如temperature、num_ctx、num_predict|控制生成和上下文等；以模型/后端支持为准|
|`format`|支持的JSON格式要求或Schema|约束结构，仍需客户端验证|
|`keep_alive`|如`"5m"`或`0`|请求后保留模型多久，0要求卸载|

[聊天API](https://docs.ollama.com/api/chat)还可能提供工具与思考相关字段，不能把它们当普通正文强行拼接。本篇只实现无工具的文本路径；开启新能力要扩展合同。

为避免 shell 中手拼JSON破坏引号，下面用Python标准库构造请求。`urlopen` 发送POST，返回可读取响应；`timeout` 是网络阻塞操作的超时设置，不是完整应用任务的总截止时间。

```python
import json
import os
from urllib.request import Request, urlopen

payload = {
    "model": os.environ["OLLAMA_MODEL"],
    "messages": [
        {"role": "system", "content":
         "按主要诉求分类：退款 billing，运输 delivery，不明 other。只输出 category JSON。"},
        {"role": "user", "content": "包裹已到，但退款还没收到"},
    ],
    "stream": False,
    "format": "json",
    "options": {"temperature": 0.2, "num_predict": 128},
}
request = Request(
    "http://localhost:11434/api/chat",
    data=json.dumps(payload).encode("utf-8"),
    headers={"Content-Type": "application/json"}, method="POST",
)
with urlopen(request, timeout=60) as response:
    # 教学上限：防止一次把异常大响应全部读入；真实服务还需入口/时间护栏。
    raw = response.read(1_000_001)
    if len(raw) > 1_000_000:
        raise RuntimeError("响应过大")
result = json.loads(raw)
if not isinstance(result, dict) or result.get("error"):
    raise RuntimeError("服务返回错误")
if result.get("done") is not True or result.get("done_reason") != "stop":
    raise RuntimeError("未正常完成，需要检查结束原因")
message = result.get("message", {})
if not isinstance(message, dict) or message.get("tool_calls"):
    raise RuntimeError("不是当前文本合同")
content = message.get("content")
if not isinstance(content, str) or not content.strip():
    raise RuntimeError("没有最终正文")
print(content)
# 输出模式: 如 {"category":"billing"}，具体结果依模型；还需用上一篇 parse_category 验证。
# 副作用: 请求本机服务、加载/运行模型；没有授权时不要改成公共或云端地址。
```

本例把`done_reason="stop"`作为无工具、完整文本分类的接受条件；这是任务合同，不是Ollama所有能力的通用成功判定。工具调用等合法响应可能需要不同的后续动作，而长度耗尽也不能仅凭`done=true`算分类成功。

这是“拿到完整结果再处理”的路径。HTTP成功后仍检查API错误、完成标志、停止原因与正文。128输出上限是实验配置，不是所有模型都够；带思考的模型可能把预算花在其他生成部分，应查该模型能力与结束状态，不能一味重复请求。

响应常包含 `model`、`created_at`、`message.content`、`done`、`done_reason`，以及 `total_duration`、`load_duration`、`prompt_eval_count`、`eval_count` 等元数据。耗时单位按官方字段定义是纳秒，Token数不是字符数。缺失统计保留未知，不用0替代未提供。

### generate与chat不要读错字段

`/api/generate` 通常接收单段 `prompt`，正文在 `response`；`/api/chat` 接收 `messages`，正文在 `message.content`。两者都能生成文字，但不能互换字段。

```bash
# 请将 LOCAL_MODEL 替换为已确认的真实本地模型名。
curl --fail --silent --show-error --max-time 120 \
  http://localhost:11434/api/generate \
  -H 'Content-Type: application/json' \
  -d '{"model":"LOCAL_MODEL","prompt":"只回复 OK","stream":false}'
# 输出模式: 包含 response、done 等字段的 JSON，文本不保证恰好是 OK。
# 副作用: 本地推理；此处是静态请求示例，不读取前面 OLLAMA_MODEL 变量。
```

此处保留第二个端点不是另开一套教程，而是让你能识别不同调用例子为什么读取位置不同。完整字段看[generate文档](https://docs.ollama.com/api/generate)。

## 4. 不想等全文：逐段到达还必须看见终点

流式传输（Streaming）把已生成的部分先发过来，让用户更早看到进展；不保证总生成时间更短。Ollama原生流通常按行发送JSON对象，不是一整份JSON，也不保证每行恰好一个词元。

先在离线数据中看到最重要的区别：下面有两个正文片段和一个结束事件。正文收到不等于生成完成，还要检查结束事件中的 `done=true` 和停止原因。以下函数只接受本文的文本合同，不处理工具调用。传入行的迭代器，返回正文和最终元数据；没有终点就抛异常。

```python
import json

def collect_ollama(lines):
    parts, final, size = [], None, 0
    for line in lines:
        if not line.strip():
            continue
        if final is not None:
            raise ValueError("完成后仍有额外事件")
        if len(line) > 20000:
            raise ValueError("单事件过大")
        chunk = json.loads(line)
        if not isinstance(chunk, dict) or chunk.get("error"):
            raise ValueError("无效事件或服务错误")
        message = chunk.get("message", {})
        if not isinstance(message, dict) or message.get("tool_calls"):
            raise ValueError("当前收集器不接受工具调用")
        piece = message.get("content", "")
        if not isinstance(piece, str):
            raise ValueError("正文片段不是字符串")
        size += len(piece)
        if size > 8000:
            raise ValueError("正文过大")
        parts.append(piece)
        if chunk.get("done") is True:
            final = chunk
    if final is None:
        raise ValueError("incomplete: 缺少完成事件")
    if final.get("done_reason") != "stop":
        raise ValueError("incomplete: 不是正常停止")
    text = "".join(parts)
    if not text.strip():
        raise ValueError("empty: 没有最终文本")
    return {"text": text, "finish_reason": final["done_reason"],
            "output_tokens": final.get("eval_count")}

lines = [
    '{"message":{"content":"bill"},"done":false}',
    '{"message":{"content":"ing"},"done":false}',
    '{"message":{"content":""},"done":true,"done_reason":"stop","eval_count":2}',
]
print(collect_ollama(lines))
# 输出: {'text': 'billing', 'finish_reason': 'stop', 'output_tokens': 2}
# 计数2是人工事件元数据，不代表真实模型将billing分成两词元。
try:
    collect_ollama(lines[:-1])
except ValueError as exc:
    print(str(exc).split(":")[0])  # 输出: incomplete
```

即使前两行已显示billing，最后一行没到也不能让记录变成“完整成功”。最后事件才可能带完整用量；提前退出会漏统计。思考字段不是最终答案，若业务需要保留/回传，应按模型协议单独处理且注意隐私，不能混进分类JSON。

要接真实 HTTP，需要同时改变请求和读取方式：请求中的 `stream` 改为 `True`，并在 `with urlopen(...) as response:` 内把响应行迭代器 `response` 传给 `collect_ollama`。不要继续沿用非流式示例的整段 `.read()` 加一次 `json.loads(raw)`：现在返回的是多条 JSON 事件，不是一个大 JSON 对象。退出 `with` 后连接关闭。

此函数在读完后返回文本，故意用于验收，不负责实时 UI。如果一边显示一边收集，应把已显示文字标作暂存，最终状态与业务校验通过后才提交。

> [!question] 理解检查
> 页面已经出现完整单词billing，但网络突然断了，为什么不能凭肉眼把这次请求算成功？

> [!answer]- 参考答案
> 应用还没确认服务正常结束，也可能遗漏拒绝、长度或用量状态。应保留部分结果与不完整标记，不把新请求的另一段输出拼到这里。

## 5. Python SDK只是更方便的客户端

软件开发工具包（Software Development Kit，SDK）封装HTTP与数据解析。Ollama Python包让你写 `client.chat` 而不是每次写JSON编码，但背后仍需要Ollama服务与模型。

```bash
which python
python -m pip --version
# 输出模式: 核对运行解释器和装包目标是否属于同一项目环境。

# 仅在选定虚拟环境且需要安装时执行；会联网和改变环境。
python -m pip install ollama
python -c "import ollama; print(ollama.__file__)"
# 输出模式: 当前环境中的包文件路径，不证明模型服务已启动。
```

`Client(host=...)` 保存目标服务配置；`chat` 接收模型与消息。官方SDK默认非流式，原生REST默认流式，所以这里显式写 `stream=False`，不要靠记忆猜默认值。

```python
import os
from ollama import Client

client = Client(host="http://localhost:11434", timeout=60)
response = client.chat(
    model=os.environ["OLLAMA_MODEL"],
    messages=[
        {"role": "system", "content": "退款为billing，运输为delivery，不明为other。只返回category JSON。"},
        {"role": "user", "content": "包裹已到，但退款还没收到"},
    ],
    stream=False, format="json", options={"temperature": 0.2},
)
if not response.done or response.done_reason != "stop":
    raise RuntimeError("生成未正常完成")
content = response.message.content
if response.message.tool_calls or not isinstance(content, str) or not content.strip():
    raise RuntimeError("不符合非空文本合同")
print(content)
# 输出模式: 模型JSON文本；交给上一篇分类校验器后才能读取category。
# 副作用: 发送请求；需服务运行、模型存在、SDK版本匹配。示例未实网运行。
```

[官方Python SDK](https://github.com/ollama/ollama-python)示例同时展示属性访问与字典式访问；不能简单把字典访问归为已失效的旧写法。本例统一使用属性访问，实际支持方式按所用版本的响应类型确认。记录 `ollama` 包版本与服务版本，升级后测同一合同。`ModuleNotFoundError` 先查Python环境；`Connection refused` 先查服务与地址；它们不是同一种故障。

## 6. ChatBox只换了输入界面，没有换掉计算链

ChatBox等图形客户端（GUI）提供输入框、会话与展示。选择Ollama提供方（Provider）后，核心配置是服务Host和模型名；先让REST成功，再让界面使用同一配置。

|配置|应填什么|不能混淆什么|
|---|---|---|
|Provider|Ollama对应选项|不是客户端自有云服务|
|API Host|如`http://localhost:11434`，以该Provider字段要求为准|不能随意加/v1或改https|
|Model|list里的完整名称|标签、规模、云/本地不能只看相似名字|

登录/付费提示可能来自选中的云服务或客户端功能，不证明所有本地Ollama请求必须登录。[客户端连接指南](https://docs.chatboxai.app/en/guides/providers/ollama)用于核对配置，不把某次按钮位置当永久知识。

做一次受控实验：先CLI/REST成功 → GUI成功 → 在你独占的测试环境停止Ollama服务 → GUI请求应失败 → 恢复后再成功。它证明GUI依赖服务，不证明回答事实正确。不要在共享服务上随意停机。

### localhost取决于请求从哪里发出

在宿主机运行Python，localhost指宿主机；在容器中运行Python，localhost通常指该容器。Docker Desktop容器访问宿主机常用 `host.docker.internal`；Linux原生环境可能需配置网关，不能照抄。Compose服务互访使用服务名与容器端口。

不要为解决容器连接失败就把无鉴权端口公开。默认本地API无需Key，与远程/云端身份要求不同；对外访问要有受控网络、认证、TLS、请求大小/并发限制与脱敏日志。Host配置、监听地址和防火墙都影响是否可达。

## 7. 回答慢或者内存不足，先分清三种状态

`list`可见表示磁盘有制品；`ps`可见表示已加载；`/api/version`响应表示服务在监听。这三者不互相替代。

`options.num_ctx` 配置运行上下文容量；例如8192是一个配置值，不代表模型在这个长度可靠，也不保证硬件能容纳。上下文和并发变大，KV Cache会变大，权重不变仍能内存不足。

`keep_alive` 控制请求后驻留时间：`"5m"`是五分钟，0要求请求后卸载，负值有长期保留语义，使用前确认资源预算。保留可减少下一次加载等待，也会让其他模型/程序少一部分内存。[FAQ](https://docs.ollama.com/faq)说明参数与服务环境配置的关系。

```python
payload = {
    "model": "LOCAL_MODEL",
    "messages": [{"role": "user", "content": "包裹已到，但退款还没收到"}],
    "stream": False,
    "options": {"temperature": 0.2, "num_ctx": 8192, "num_predict": 256},
    "keep_alive": "5m",
}
print(payload["options"]["num_ctx"])  # 输出: 8192
# 结果: 只构造请求对象；模型名仍待替换，没有发请求、没有分配8192 Token的缓存。
```

若拿到统计，`load_duration`帮助识别冷启动；`prompt_eval_duration`与输入量帮助识别预填充；`eval_count / (eval_duration / 1e9)`可估算该响应报告口径下的生成Token速率。先确认字段存在且耗时大于0，别除零，也别把它当整个系统并发吞吐。

|现象|第一检查点|修复方向|
|---|---|---|
|找不到ollama命令|程序/PATH|处理安装与终端环境|
|连接拒绝|版本端点、主机端口|启动或连接正确服务|
|模型不存在|list与请求完整标签|确认真实制品；需要时再决定下载|
|REST正常，Python失败|解释器、包版本、host|修客户端层|
|REST正常，GUI失败|Provider、Host、模型|对齐成功请求|
|首次慢后续快|加载耗时、ps|区分冷/热启动|
|内存不足|模型、量化、上下文、并发、其他进程|先减资源需求，不盲目重装|
|半截或空正文|最终状态、长度、工具/思考字段|按合同处理，不伪造成功|

## 8. 一次完整实操与验收

固定同一本地模型、同一规则与投诉，依次用CLI、REST、Python，GUI可选。记录真实模型名、是否连通、完成状态、正文、字段验证结果、首次/第二次耗时；CLI或GUI不暴露统计时记“不可得”，不填猜测数字。

验收分三层：链路是否成功 → category字段是否合法 → 主要诉求是否判对。不同客户端措辞不一致不必然有错，因为消息模板、历史、参数也可能不同；比较时尽可能对齐输入，不把客户端差异误说成模型学习。

> [!question] 综合练习
> REST成功，容器内请求localhost失败，应该先重新下载模型吗？

> [!answer]- 参考答案
> 不该。先检查网络命名空间和服务地址。宿主机REST已证明一条链路成功；容器localhost未必指宿主机，重新下载不改变路由。

> [!question] 综合练习
> 想测试冷启动，把ChatBox关掉再打开是否足够？

> [!answer]- 参考答案
> 不够。后台模型可能仍驻留。需要观察ps与加载统计，并在独占测试环境明确控制卸载状态；同时记录硬件与输入，不混入其他变量。

## 参考与下一步

第一次掌握对象分层、状态观察和完整响应；先会完成同模型多客户端验收；Modelfile、高级GPU分配和并发队列用到再深入。

- [Ollama CLI](https://docs.ollama.com/cli)、[Streaming](https://docs.ollama.com/capabilities/streaming)、[API鉴权](https://docs.ollama.com/api/authentication)。
- 下一步：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/04-模型 API、流式响应与供应商切换|把同一任务接到远端服务]]。
- 本篇离线收集器可在无模型条件下验证；真实REST/SDK/GUI、模型效果与性能需要你实际环境验收，本次未执行。

