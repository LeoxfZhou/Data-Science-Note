---
title: 模型 API、流式响应与供应商切换
status: approved
tags:
  - learning-tree/approved
  - llm/api
created: 2026-10-13
version_scope: "Chat Completions共同子集；OpenAI官方接口与SDK按2026-10-13文档核对，未发送模型请求"
---
# 模型 API、流式响应与供应商切换

上一篇，同一条投诉已经能送到本地模型。现在我们想把它交给另一家服务：**能不能只改一个网址，就认为程序仍然正确？**

先走一遍完整过程：程序选择服务和模型 → 携带凭据发出消息 → 接收完整回答或连续片段 → 判断是否正常结束 → 校验内容 → 才把分类交给业务。切换供应商要守住的是整条过程，而不只是“有文字回来”。

> [!info] 学习位置
> 概念整理与查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/00-大模型调用与输出契约知识笔记|00-大模型调用与输出契约知识笔记]]；本篇保留逐步讲解与具体实现。
> 先读 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/03-Ollama 本地服务与调用实践|本地服务]]，知道客户端和服务端的区别。
> 结果的JSON、字段和事实校验由 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/大模型调用与输出契约/02-提示词、结构化输出与结果校验|提示词、结构化输出与结果校验]] 承接。
> 本篇代码分为离线数据演示和真实接口模板。后者需要有效服务、授权与模型，可能计费；本次没有实际调用。

## 1. 先拆开网址、模型和密钥

接口（Application Programming Interface，API）是程序之间约定的输入输出。在这里，输入是模型名、消息和控制选项，输出是回答、结束状态及可用的用量信息。

假设客户端配置如下，三个值不是同一个东西：

|配置|它回答什么问题|换错会怎样|
|---|---|---|
|基础地址 `base_url`|请求交给哪一个服务，例如服务文档给出的 `https://.../v1`|路由不存在，或把数据交给错误服务|
|模型标识 `model`|这个服务具体运行哪个模型或部署|模型不存在、无权限或行为改变|
|凭据 `api_key`|谁被允许使用这个服务，费用计给谁|鉴权失败；泄漏后可能被他人使用|

基础地址下还有端点（Endpoint），如 `/chat/completions`。SDK会按接口方法拼接端点，所以不要把完整的 `.../v1/chat/completions` 再当作 `base_url`。以供应商文档为准，不能看见任何网址都自行补 `/v1`。

鉴权（Authentication）核实调用身份；授权（Authorization）决定身份能访问哪些资源。有效密钥不等于有权访问所有模型。密钥从环境变量或密钥服务取得，不写进笔记、Git、浏览器前端或日志。用户输入也不能随意决定带密钥请求的目的地址，否则可能把凭据送给攻击者。

常见HTTP请求头是 `Authorization: Bearer <API_KEY>`，JSON正文另用 `Content-Type: application/json`；尖括号内容只是占位，不是真实密钥。把Key放进 `.env` 仍需忽略该文件并控制访问，只在 `.env.example` 写变量名。客户端若把Key保存在本机，要检查存储和导出方式；怀疑泄漏应吊销并轮换，不能只删掉公开文字。

所谓 **OpenAI兼容接口**，通常表示它实现了某些相似的请求和响应结构，不代表完整复刻所有能力。下面先用常见的聊天补全（Chat Completions）共同子集讲清流程，再核对扩展能力。

### 编码产品、认证与模型后端是不同层

“使用原装产品还是接API”容易混淆三层：用户操作哪个产品、用什么身份认证和计费、请求实际交给哪个模型服务。官方客户端也可以通过API认证调用模型；选择API凭据不意味着换了客户端，更不意味着自动得到可私有化部署的模型权重。

以Claude Code为例，2026-10-26核对的[官方认证文档](https://code.claude.com/docs/en/authentication)列出Claude账户登录、Console/API及受支持云提供方等路径。它是Anthropic的编码产品，具体模型和请求后端仍须核对部署配置与实际调用记录；不能仅凭UI名称推断当前模型版本，也不能将订阅登录和API额度视为同一份账单。

例如团队在官方客户端前配置网关，客户端、网关、模型服务仍是三个角色：网关负责认证转换或路由，真正推理由后端承担。是否支持所需工具、流式事件和参数，要看接口合同；改变地址不保证兼容，也不证明内容留在本地。未经核对的中转服务不能被当作官方认证路径。面试说明实际使用时只展示脱敏配置和请求证据，不展示密钥，限流、预算和重试继续按本篇相应章节处理。

#### 比较编码产品：入口、模型、运行环境与成本分别看

不能把Claude Code固定定义成“终端Agent”，再把Codex固定定义成“桌面Agent”，并由此推出前者擅长架构、后者只能异步开发。Claude Code官方概览列出终端、IDE、桌面和浏览器入口；Codex也有CLI和IDE等入口，CLI可以交互式处理本地仓库，IDE入口可以使用编辑器中的文件与选区。[Claude Code概览](https://code.claude.com/docs/en/overview)、[Codex CLI](https://learn.chatgpt.com/docs/codex/cli)、[Codex IDE](https://learn.chatgpt.com/docs/codex/ide)（2026-10-26核对）。这些事实说明入口有重叠，不证明各入口全部功能相同。

TRAE也应明确具体产品和版本：其2026-03-31公告把新版SOLO描述为独立产品，而不是现有IDE的一个附加功能；旧教程中的IDE模式名称不能直接替代新版产品定位。[TRAE新版SOLO公告](https://www.trae.ai/blog/new_solo_beta_0331)。这是当时发布说明，不把公告中的早期体验资格或免费状态当作当前账户权益。

比较时沿一个真实任务逐层说明：

|层次|应核对的问题|不能直接推出的结论|
|---|---|---|
|交互入口|终端、编辑器或独立窗口；能否方便查看差分和中途纠偏|有图形界面就生成得更准|
|模型与设置|实际模型版本、推理设置和可用上下文|产品名就等于固定模型能力|
|上下文与工具|读取了哪些文件，规则/Skill如何加载，测试和搜索工具是否可用|宣称理解代码库就实际读过全部代码|
|运行环境|代码在何处执行、依赖是否齐全、权限与状态怎样恢复|本地窗口就代表所有处理都在本地|
|质量与总成本|同一验收下成功、回归、返工、人工投入、用量和费用|某次Token多就说明产品始终更贵|

例如都修复“库存0被当缺失”的问题，先给相同代码基线和验收：0合法、未知单独表示、负数拒绝、原权限保持。若一边能跑测试而另一边缺运行环境，差异不能只归于模型；若模型与推理设置也不同，测到的是两套实际配置的总体表现，不是纯粹客户端优劣。保留差分、失败记录、实际检查和总耗时，记录成本是否包含缓存、重试和工具费用；跨模型Token数还受分词等口径影响，不能只按原始数量比较价格或效率。

选型先看自己的工作方式与任务约束：需要边看代码边审查，考察编辑器集成；需要脚本化执行，考察CLI与自动化接口；需要长任务隔离，考察工作区、恢复和审查能力。以上是选择维度，不是某一品牌的独占能力。生图等扩展能力要核对实际工具与授权，不能据能生成图片就证明编码能力更强。未做同口径比较时，不给“架构最强”“必然最耗Token”等永久排名；个人使用题必须落到实际版本、任务和结果。

> [!question] 理解检查
> A工具完成了任务，B工具失败，但B没有安装项目测试依赖，可以说A模型更强吗？

> [!answer]- 参考答案
> 不能据此归因。先区分运行环境与模型能力；这次只证明两套实际配置的结果不同。要比较模型因素，需尽量控制其他条件并记录不能控制的差异。

### 配置先检查，再发请求

下面只有配置检查，不读取真实密钥、不访问网络。测试域名 `example.com` 不是可用模型服务。

```python
from dataclasses import dataclass
from urllib.parse import urlsplit
import math

@dataclass(frozen=True)
class ProviderConfig:
    name: str
    base_url: str
    model: str
    key_env: str
    timeout_seconds: float = 30.0

    def __post_init__(self):
        url = urlsplit(self.base_url)
        local = url.hostname in {"localhost", "127.0.0.1", "::1"}
        if not url.hostname or url.username or url.password:
            raise ValueError("基础地址必须有主机名，不能夹带账号密码")
        if url.scheme != "https" and not (local and url.scheme == "http"):
            raise ValueError("远端服务使用HTTPS；本机测试才允许HTTP")
        if url.query or url.fragment:
            raise ValueError("基础地址不应包含查询串或片段")
        if not all(v.strip() for v in (self.name, self.model, self.key_env)):
            raise ValueError("供应商、模型名和凭据变量名不可为空")
        if (not math.isfinite(self.timeout_seconds)
                or self.timeout_seconds <= 0):
            raise ValueError("超时必须是正的有限秒数")

config = ProviderConfig(
    name="test-provider",
    base_url="https://example.com/v1",
    model="your-enabled-model",  # 使用账户实际有权访问的模型标识。
    key_env="MODEL_API_KEY",
)
print(config.name, config.timeout_seconds)
# 输出：test-provider 30.0
```

这个检查防止明显配置错误，不替代域名白名单、网络出口控制或DNS安全校验。模型名通过配置替换；不同模型支持哪些参数，下一步要单独确认。

## 2. 一次非流式请求：先完整接收，再判定结果

非流式（Non-streaming）调用等服务生成后返回一份完整响应。核心输入是 `model` 和 `messages`；消息中的角色与内容已经在上一篇解释。为减少兼容性假设，先不传温度、工具或结构化输出参数；需要时再按能力合同开启。

先看一份**教学构造响应**。`choices` 是候选结果列表；本篇只请求一个结果。`message.content` 是文本，`finish_reason` 则解释为什么停止：

```python
sample_response = {
    "id": "demo-request",
    "model": "demo-model",
    "choices": [{
        "message": {"role": "assistant", "content": '{"category":"billing"}'},
        "finish_reason": "stop",
    }],
    "usage": {"prompt_tokens": 40, "completion_tokens": 8},
}
print(sample_response["choices"][0]["message"]["content"])
# 输出：{"category":"billing"}
```

内容不是唯一的判断条件：

- `stop`：模型正常结束或命中配置的停止条件；不保证分类正确。
- `length`：碰到长度限制，可能只剩半个JSON。
- `tool_calls`：模型要求调用工具，不是已经给出业务最终答案。
- `content_filter` 或拒绝字段：不能作为普通成功文本吞掉。
- 缺字段或未知值：按供应商合同处理，不默认成功。

先把这些协议差异挡在业务入口外。下面的适配器（Adapter）把单结果文本响应转换成应用自己的小结构；它不做前一篇讲过的 JSON 内容校验，两道门要分开：先确认响应完整、取出文本，再检查文本中的字段和业务含义。

```python
def normalize_chat(payload, request_id=None):
    if not isinstance(payload, dict) or payload.get("error"):
        raise ValueError("响应结构错误或包含服务错误")
    choices = payload.get("choices")
    if not isinstance(choices, list) or len(choices) != 1:
        raise ValueError("本应用要求恰好一个候选结果")
    choice = choices[0]
    if not isinstance(choice, dict):
        raise ValueError("候选结果不是对象")
    message = choice.get("message")
    if not isinstance(message, dict):
        raise ValueError("缺少message")
    if message.get("refusal") or message.get("tool_calls"):
        raise ValueError("拒绝或工具请求不能作为最终分类")
    if choice.get("finish_reason") != "stop":
        raise ValueError("生成未正常结束")
    content = message.get("content")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("本应用要求非空文本")
    return {
        "text": content,
        "model": payload.get("model"),
        "request_id": request_id,
        "response_id": payload.get("id"),
        "usage": payload.get("usage"),  # 缺失保留None，不能伪装成零费用。
        "generation_status": "completed",
    }

result = normalize_chat(sample_response, request_id="trace-demo")
print(result["generation_status"], result["text"])
# 输出：completed {"category":"billing"}
```

`request_id` 用来追踪请求；响应正文的 `id` 是响应对象标识，两者不一定相同。统一结构仍应保留供应商、模型版本及必要原始错误元数据，便于追查；不要因为“统一”把差异抹掉。

### 把适配器接到真实SDK

软件开发工具包（Software Development Kit，SDK）替你处理HTTP、序列化和响应对象。以下定义函数不会发请求；**只有主动调用函数才会访问服务，可能计费**。前提是安装适用的 `openai` 包，准备上面的配置和 `normalize_chat`。

```python
import os
from openai import OpenAI

def classify_remote(config, complaint):
    key = os.environ.get(config.key_env)
    if not key:
        raise ValueError(f"未设置凭据变量：{config.key_env}")

    with OpenAI(
        base_url=config.base_url,
        api_key=key,
        timeout=config.timeout_seconds,
        max_retries=0,  # 本例不自动重试；避免SDK与外层重试次数相乘。
    ) as client:
        response = client.chat.completions.create(
            model=config.model,
            messages=[
                {"role": "system", "content":
                 '按主要诉求分类，只返回JSON：退款为billing，配送为delivery，'
                 '无法确定为other；只包含category字段。'},
                {"role": "user", "content": complaint},
            ],
            stream=False,
        )
        return normalize_chat(
            response.model_dump(),
            request_id=getattr(response, "_request_id", None),
        )

# 不在笔记中自动调用。预期返回上述统一字典，text还须经过内容校验。
# 真实模型可能拒绝、超时、返回错误分类或不合法JSON，不能预写固定成功输出。
```

这里的 `timeout` 是SDK底层网络操作的超时配置，不是整个业务流程含多次重试、工具执行的总截止时间。需要总时限时，调用层还要维护截止时间并把剩余预算传给后续步骤。

官方第一方应用还可以使用 **Responses API**。它有自己的输入、输出事件和工具生命周期，不能把 `choices[0]` 解析器直接套过去。最小文本调用常见 `client.responses.create(model=..., input=...)` 和 `response.output_text`；复杂输出仍要检查响应状态、错误、拒绝及工具项。第三方写着“兼容”不代表支持 `/responses`。异步客户端 `AsyncOpenAI` 配合 `await` 避免阻塞服务事件循环，但并不让单个模型推理自动变快；并发数仍受连接池、配额与服务器容量限制。

> [!question] 理解检查
> HTTP成功且返回了合法JSON，但finish_reason是length，能直接录入分类吗？

> [!answer]- 展开答案
> 不能。协议层已告诉你输出因长度限制结束，当前应用应记录为不完整并按策略处理。反过来stop也只说明正常停止，仍要检查字段、类别和事实；两层校验不能互相替代。

## 3. 流式输出：看到片段不等于得到完整答案

流式响应（Streaming Response）在生成过程中不断发送增量。用户能更早看到文字，但应用多了一个职责：**把片段组成一次有明确终态的结果。**

Chat Completions常用服务器发送事件（Server-Sent Events，SSE）承载流；Ollama原生接口常用逐行JSON（NDJSON）。它们不是同一编码，也不是WebSocket。SDK已解析SSE时，你接收的是对象，不要再次用 `json.loads` 把对象当原始字节。直接处理HTTP流时，网络读取块也不等于完整SSE事件，不能按任意字节块直接解析JSON。

增量（Delta）可能是文字、角色声明、工具参数的一部分，也可能没有文字。一个片段不必等于一个词元。下面离线重建“billing”，先只处理**单结果纯文本合同**，不支持工具调用：

```python
def collect_chat_stream(events, max_chars=10000):
    pieces, size = [], 0
    finished = False
    usage = None
    for event in events:
        if not isinstance(event, dict) or event.get("error"):
            raise ValueError("流内错误")
        choices = event.get("choices")
        if not isinstance(choices, list):
            raise ValueError("缺少choices")
        if not choices:  # 某些接口最后单独发送用量，choices为空。
            if event.get("usage") is not None:
                usage = event["usage"]
            continue
        if finished or len(choices) != 1:
            raise ValueError("结束后仍有候选内容，或出现多个候选")
        choice = choices[0]
        if not isinstance(choice, dict) or choice.get("index", 0) != 0:
            raise ValueError("不支持的候选索引")
        delta = choice.get("delta")
        if not isinstance(delta, dict):
            raise ValueError("缺少delta")
        if delta.get("refusal") or delta.get("tool_calls"):
            raise ValueError("拒绝或工具调用超出本例合同")
        piece = delta.get("content")
        if piece is not None:
            if not isinstance(piece, str):
                raise ValueError("文本增量类型错误")
            size += len(piece)
            if size > max_chars:
                raise ValueError("输出超过应用字符预算")
            pieces.append(piece)
        reason = choice.get("finish_reason")
        if reason is not None:
            if reason != "stop":
                raise ValueError("流未正常完成：" + str(reason))
            finished = True
        if event.get("usage") is not None:
            usage = event["usage"]
    text = "".join(pieces)
    if not finished or not text.strip():
        raise ValueError("流不完整或没有可用文本")
    return {"text": text, "usage": usage, "generation_status": "completed"}

events = [
    {"choices": [{"index": 0, "delta": {"content": "bill"},
                  "finish_reason": None}]},
    {"choices": [{"index": 0, "delta": {"content": "ing"},
                  "finish_reason": None}]},
    {"choices": [{"index": 0, "delta": {},
                  "finish_reason": "stop"}]},
    {"choices": [], "usage": {"completion_tokens": 2}},
]
print(collect_chat_stream(events)["text"])  # 输出：billing
try:
    collect_chat_stream(events[:2])
except ValueError as exc:
    print(str(exc))  # 输出：流不完整或没有可用文本
```

这里的两次内容片段与示意用量只是人工构造，不是对真实分词的断言。正常结束之后的用量事件允许被接收；没有终止状态、只是连接断了，不能把缓冲区中的半截内容冒充完整结果。若供应商使用不同终态，修改该供应商的适配器并测试，不是取消检查。

真实SDK流要在退出时关闭，包括用户取消、超时、异常。下面是**控制流伪代码**，不是另一个可执行API：

```text
stream = open_stream(request)
try:
    for event in stream:
        check_deadline_and_cancellation()
        check_and_release_allowed_content(event)  # 检查前只进入服务器缓冲
        update_protocol_state(event)
    require_valid_terminal_state()
    validate_complete_content()
finally:
    close_stream()
# 过程：running → completed / incomplete / failed / cancelled / blocked。
# 只有协议完成且业务校验通过，才提交最终结果。
```

界面可以移除临时展示，但已被读取、复制或记录的内容不能据此收回；不能一边收到片段一边执行付款、发通知等副作用。工具参数也必须完整组装并校验后才能执行。慢客户端需要有界缓冲或取消策略，不能无限积压。关闭连接不保证供应商立即停止生成或免除已发生费用，应核对服务合同。

> [!question] 理解检查
> 页面已显示“billing”的前半段后断线，重新请求时能把新结果接到旧文本后面吗？

> [!answer]- 展开答案
> 不能。重新生成是一份新结果，不保证沿旧片段继续。旧请求标记incomplete，新请求使用独立缓冲区；不要把两次回答拼成看似完整的一次回答。

### 敏感内容分成两片，在哪一步拦截

把客户端发送口画在检查器之后。假设教学策略禁止原样输出`ABCD`，上游先给`AB`，随后给`CD`。如果每片独立检查，两次都不匹配却会在客户端拼出禁止串；如果先发第一片再检查合并结果，也已经泄露了前缀。

|收到的内容|服务器内部状态|客户端动作|
|---|---|---|
|`AB`|pending，保留未审尾部|暂不发送这段|
|再收到`CD`|组合成`ABCD`，策略命中|停止释放，标记blocked|
|取消后又迟到一个片段|本请求已经blocked|丢弃，不恢复显示|

这些是人工事件，不是实际模型输出。固定模式可用足够的尾部保留处理跨片匹配，但语义风险未必有固定长度；字符规范化、字节解码与模型Token边界也不能混用。更强的上下文审核会增加等待，某些任务应整答检查后再展示；检测器仍可能漏检或误检，不能靠一个窗口承诺所有内容安全。

命中或关键审核失败后，不再向外发未审内容，向实际生成调用传播取消，并释放资源；取消请求不证明远端已经停止，也不撤销已计费用。客户端可显示受控状态提示，不能在错误消息里再次复制敏感原文。未发送缓冲与后续会话按策略处理，日志、缓存和供应商已收到的信息分别核对，不能用“回滚上下文”声称泄漏已经消失。

验证需覆盖跨片命中、正常内容误拦、解码边界、检测超时、迟到片段和取消未完成，并检查实际发送口，而非只看界面最终没有文字。本节是机制推演，没有调用模型、部署过滤器或运行泄漏测试。

### 输出放不进一次请求，怎样分段而不丢任务

假设需要生成含政策、订单核对和处理建议的长报告，单次输出额度不足。这是任务拆分的理由，不是直接提高参数就必然解决。先固定覆盖清单与每段输入、输出合同，用可定位的证据支持各段；模型上下文仍要容纳本次输入与服务要求的输出预算。

|记录对象|保存什么|恢复时如何使用|
|---|---|---|
|总任务|目标、章节范围、术语、证据版本、总预算|核对没有缩小或改变用户要求|
|段落A|完整内容、证据引用、已验收状态|复用可靠内容，不重新生成整段|
|段落B|生成中草稿、结束原因、缺失部分|标为不完整，决定重生成该段或按明确边界继续|
|段落C|尚未开始、依赖A/B的字段|依赖满足后再生成，不能提前标完成|

例如B在半个JSON对象处截断，补一个右括号可能让它可以解析，却不能证明字段或列表完整。更稳妥的组织是独立段对象或有明确身份的记录批次，每段完整验证后提交；失败段保持草稿状态。若选择续写，给出总合同、必要前文、精确待补边界与禁止重复项，再检查拼接结果。摘要用于压缩工作上下文，不替代需要准确引用的原始证据。

完成全部段落后，还要核对章节覆盖、跨段数字、术语、引用和去重。A写“七天”，C不能在没有新证据时改成“九十天”；每段单独语法正确无法发现这个整体矛盾。达到时间或费用上限时交付已验证部分与缺口，不能把半成品包装为完整报告。流式显示让用户早点看到进度，但不突破输出上限，也不承诺断线后从同一Token续算。

多工具与多轮模型交互时，界面分别呈现获准的任务进度、工具状态和暂存答案。进度来自真实执行事件，不能把模型写的“查询成功”当回执；内部参数、秘密和调试信息不默认发给用户。事件关联任务、调用与顺序，重连需去重，取消传播到执行器并核对真实状态。最终完成由业务验收决定，不由最后一个字出现决定。

### 同一个任务的Token怎样汇总

假设一次任务调用两轮，服务报告第一轮输入1000、输出200，第二轮输入1500、输出100；这是教学数据。输入合计2500、输出300，而非只统计最后一轮，第二轮重发的历史若被服务计入，也不能自行扣掉。缓存用量若是总输入的子项，则按服务定义分类计费，不能再把它当额外输入重复相加。

有的事件是本次调用的累计快照：先报告输出50，结束报告100，累计应为100而非150。每次尝试保留唯一标识及最终/待核状态；报送重试需去重，业务重试产生的新调用则分别记录。流中断而拿不到usage时保留待核，本地分词可作为估算并标注口径，不能伪装成供应商账单。异步批量上报可以减少遥测请求开销，但不会减少已经发给模型的调用或Token。

### 少了40%，究竟少的是哪一种量

假设同一批任务原来共用10000个Token，现在用6000个，按相同计量范围手算降幅为(10000−6000)/10000=40%。这个数字只描述用量变化，不自动说明答案仍完整、费用降低40%或速度提高40%；输入与输出单价、重试、缓存和工具费用可能不同。

再看两条任务：第一条从1000降为500，第二条一直是100。总用量从1100降到600，所以总量降幅约45.45%；若先算每题降幅再平均，得到(50%+0%)/2=25%。前者按基线用量给长任务更大权重，后者给每题同样权重，回答的是不同问题。不能比较时换分母，又只报告更好看的数。

实际比较保留任务身份、模型与模板版本、每次尝试用量、缺失和失败原因，使用同一组任务及质量判据。核对必要条件、事实、格式和拒答是否退化，分开查看长短任务，必要时进行获准的人工或线上对照。若压缩漏掉退款例外而引起重试，减少一次输入不等于减少完成合格任务的总消耗。上述数值均为教学手算，没有对应个人项目实测；宣称收益需要能回查的原始记录。

## 4. 请求失败时，先判断发生了什么，再决定重试

“报错就再调用一次”很容易把临时故障变成重复计费，甚至重复执行工具。先区分：

|观察|先检查|是否直接重试|
|---|---|---|
|400或422|参数、消息结构、模型支持能力|原样重试通常无效，先修正请求|
|401或403|凭据、项目、模型权限、安全策略|先修正身份或权限，不暴力重试|
|404|基础地址、端点、模型/部署名|先定位请求去了哪里|
|429|速率限制，还是余额/配额耗尽|临时限流按策略等；余额耗尽不能靠等待重试解决|
|408、部分5xx或连接问题|服务是否暂时不可用、剩余时限、操作安全性|有条件、有限次数重试|
|读取超时或流断开|服务可能已经计算，甚至工具已执行|不能推断服务“什么也没做”|

错误分类必须结合响应正文的错误码和供应商文档，不是所有4xx都绝不重试，也不是所有5xx都应该无限重试。记录脱敏错误类别、状态码和请求ID，不直接输出含密钥或用户隐私的完整请求。

先沿一次调用看顺序：客户端建立连接 → 发送请求 → 服务端处理 → 客户端读取响应。超时是客户端停止等待，不是远端工作已被撤销。

- **连接超时（Connect Timeout）**：连接迟迟没有建立。例如服务地址不可达，客户端还没能通过这条连接发送业务请求。重试前先检查地址与服务状态；还要考虑代理、SDK 前置重试等情况，不能只凭最终错误就断言整次业务绝未执行。
- **读取超时（Read Timeout）**：等待响应数据超过限制。例如模型已开始生成，但迟迟没有下一个片段；也可能服务端已处理完，只是响应没送回来。它通常限制一次等待数据的时间，而不等于整项任务的总时长，具体以客户端设置为准。

因此，读超时后不能直接推断“没有结果，所以再做一次也没关系”。普通生成重试可能重复计费；若请求还会创建订单或发通知，则需要服务端的幂等或去重保障。总截止时间负责限制整项任务能等多久，和上述阶段超时配合使用。

### 为什么要退避，而且还要抖动

退避（Backoff）是在连续失败后逐渐延长等待；随机抖动（Jitter）让大量客户端不要同一时刻回来。先看不带抖动的基准间隔：

```python
def backoff_base(attempt, base=1.0, cap=30.0):
    if type(attempt) is not int or not 0 <= attempt <= 20:
        raise ValueError("本示例尝试索引必须在0到20之间")
    if not (0 < base <= cap):
        raise ValueError("要求0 < base <= cap")
    return min(cap, base * (2 ** attempt))

print([backoff_base(i) for i in range(6)])
# 输出：[1.0, 2.0, 4.0, 8.0, 16.0, 30.0]
```

真正重试还应同时具备最大尝试次数、总截止时间和取消信号。可在 `[0, backoff_base]` 中随机取等待时间；服务若提供 `Retry-After`，它可能是秒数或HTTP日期，应解析后结合剩余预算处理，不只写 `float(header)`。等待超过总预算就终止，不为遵守重试建议无限延长任务。

SDK可能已经自动重试，应用层再重试会叠加实际次数。本篇将 `max_retries=0` 是为了让示例行为可见，不表示所有生产场景都应关闭SDK重试。

### 重试生成与重试写入，是两个不同风险

幂等性（Idempotency）是同一业务操作重复执行不会额外改变最终业务状态。分类重试也可能重复收费、结果变化；若后面连着创建工单，就更要防止重复创建。

客户端重复发送一个 `request_id` 并不自动获得幂等。服务端必须对**同一业务键**做原子占位/唯一约束，核对请求参数，记录进行中或完成状态，并在重复请求时复用结果。先查询再执行再登记而没有原子保护，会被并发请求同时穿过。去重记录寿命也要覆盖实际重试窗口。追踪ID帮助找日志，幂等键帮助抑制重复副作用，职责不同。

## 5. 切换供应商：先列能力差异，再运行同一组测试

现在已有统一输入和结果适配器，换服务只需改配置了吗？还差“行为合同”：

|能力|要实际确认什么|不满足时如何处理|
|---|---|---|
|文本与消息角色|角色支持、内容格式、模型标识|适配消息；不能默默删除关键约束|
|结构化输出|仅JSON模式，还是支持指定Schema及哪些子集|按能力启用，始终保留应用校验|
|工具调用|参数片段、并行调用、调用ID和终态|有专门工具适配器再开启|
|图像输入|图像传法、尺寸限制、模型视觉能力|用同一脱敏图片与问题单独验收，文本成功不证明视觉支持|
|流式响应|增量格式、终止信号、拒绝、用量事件|供应商分别解析后归一|
|上下文和输出|模型/部署上限、截断和长度参数|发送前预算，超限明确失败|
|资源与费用|请求/词元限额、价格单位、缓存计价|限并发、预算和监控，不猜零费用|
|隐私与部署|数据去向、保留政策、许可证、区域限制|不满足任务要求就不发送|

模型名称、别名指向和支持能力会变化。记录实际版本或可取得的指纹，固定SDK依赖，升级后做回归；不能把一次可用当作永久兼容。

同一组投诉、期望分类和坏输入，要分别跑候选服务。至少观察正确率、格式通过率、拒绝与错误率、首字延迟（TTFT）、总延迟、吞吐和成本，不能只看谁文字先出现。改变并发、输入长度或输出长度会改变比较结果；用相同负载比较，并保留失败请求。

若价格按百万词元计，教学估算为：

$$
\text{cost}
=\frac{N_{\text{input}}}{10^6}p_{\text{input}}
+\frac{N_{\text{output}}}{10^6}p_{\text{output}}
$$

这里 $N_{\text{input}}$ 和 $N_{\text{output}}$ 分别是实际输入、输出词元数，两个 $p$ 是各自每百万词元的价格。例如假设输入单价为 2、输出单价为 6（同一货币单位，仅为教学示意），输入 1000、输出 200 个词元，则费用为 $1000/10^6\times2+200/10^6\times6=0.0032$。

两个价格必须使用同一币种和实际计价单位；缓存、推理词元、批处理或阶梯价格存在时分别计算。用量缺失就是未知，不能填写0。客户端日志记录耗时、状态、供应商、模型、重试次数及脱敏追踪信息；不要把完整投诉和密钥默认打印出来。

工具、图像或其他附加服务还可能有独立费用，需加到总成本。账户预算告警不必然是硬停机上限，要核对平台承诺。数据是否留存、是否用于训练、零保留有哪些端点例外，也依赖账户与配置；发送前最小化个人信息和内部资料，并让追踪、缓存、日志采用相同权限与保留边界。

### 选型比较要固定什么，换模型又该改变什么

继续用投诉分类。先冻结标签定义、可使用的数据、失败处理和验收输入，再比较候选；不能给A完整上下文，却给B截断消息，再把差异全归给模型。若不同服务采用不同适配提示，应公开比较的是各自完整配置；调优样本与最终评测分开，避免只把答案调到这几题上。

迁移分两步更容易定位：先保留原业务要求与基线提示，检查新接口的角色、结构输出、工具与终态合同；再针对确实出现的错误调整提示或参数，运行相关回归。若分类错误是旧规则含糊，应修正规则，而不是仅寻找更听话的模型。记录模型、模板、数据与适配器版本，新版返回成功也不证明原本正确的任务没有退化。

假设改为从投诉中抽取订单号、金额和时间，两模型给出“100元”和“100美元”。先核对原文币种与对象，不能把两个数都是100当作一致，更不能让第三个模型凭多数决定。每项候选保留证据位置、缺失和冲突；无证据就未知或交接。集成可能补充不同模型的弱点，也可能叠加相同误解。比较单模型与集成时纳入错误、漏项、拒答、延迟和总成本，新模型升级后重新判断是否仍需要双路。

生成接口能对话，不等于它提供合适的嵌入接口。检索端另核对编码模型、维度、归一化和距离合同；换编码器后，即使维度不变，旧文档向量与新查询向量也不一定处于兼容空间。需要重建时准备版本化索引与切换验证，不能只改模型字符串。

### 费用估算不是按代码行数套固定比例

代码行长度、分词、上下文重复、工具结果、重试与输出长度都改变用量，不能由“每千行代码”直接推出固定Token数。先采集获准任务的真实用量口径，按任务类别估计分布与失败成本；缺日志时只能给假设范围，不能包装为账单。前缀缓存是否命中、写入与读取怎样计价，应按实际服务条款确认，启用开关不证明全部输入享受缓存价格。

服务方设计价格还需区分成本与售价。模型运算、内存占用、并发利用率、空闲容量、网络、支持及工具费用构成成本的一部分；输入输出分项、长请求分档或套餐是产品选择，不是由上下文窗口标签唯一决定。支持128K表示容量边界，不表示每次都输入128K，也不证明单价一定高于32K。估算先写实际输入、输出和负载，报价再说明计费单位、包含项及超额规则。本节不提供市场报价或任何供应商的当前价格。

### 少调用一次之前，先确认能复用什么

费用优化不只是缩短本次输入。仍看客服分类：删掉“包裹已到，但退款还没收到”中的后半句，输入变短了，却把决定类别的依据删掉。比较方案应使用同一份任务验收，计入预处理、生成、修复和重试的总费用及延迟。上一节的0.0032是一次假设调用的计算；若一次相同用量的失败尝试后再成功一次，仅这两次生成就合计0.0064，还没有计入其他环节。这是手算示例，不是供应商报价或实际账单。

可以复用的对象不同，省去的工作也不同：

|对象|复用什么|本次还要做什么|
|---|---|---|
|审核后的常见问题库（FAQ）|某个明确问题及适用条件下的维护答案|核对问题身份、政策版本、适用条件与当前权限|
|答案缓存（Answer Cache）|以前已经产生并验收的最终结果|核对当前请求是否仍满足结果复用合同|
|前缀计算缓存（Prefix Cache）|模型服务对兼容输入前缀的计算|继续处理变化输入并生成；不是直接取回以前答案|

例如用户点击明确的“退货申请期限”问题ID，程序可在核对政策版本和商品适用条件后，直接返回已维护答案；无需让模型再猜用户点了哪个问题。自由输入“退款还没到账”则是另一问题，不能因为都有“退”字或语义分数接近，就返回退货申请期限。语义匹配只是候选识别，缺少商品、地区或日期条件时，仍要澄清或继续检索。

答案缓存的键不能只保存问题文本。假设A和B都问“我的额度多少”，缓存只按这句话索引，B可能得到A的私人额度。更完整的身份应考虑租户/用户可见范围、问题及必要上下文、知识版本、提示/生成配置版本；具体字段由哪些因素会改变答案来决定，不能照抄一个通用键就认为安全。对于投诉分类，即使不含私人额度，分类标签规则更新后也不能无条件复用旧规则的结果。

沿一次缓存命中继续检查：先确认调用者身份 → 找到候选结果 → 核对当前权限、版本和有效期 → 确认仍满足任务条件 → 才返回。命中只是找到了一个旧对象，不等于获得新的授权。权限撤销、政策变更或库存更新可能要求主动失效；存活时间（Time to Live，TTL）只限制最长陈旧时间，不保证这段时间内事实一直有效。高度动态或敏感个性化结果不适合仅凭文本相似度共享。

验收因此同时看命中率、合格答案率、过期误用、跨用户泄露、总延迟和实际费用。把所有问题都返回同一答案能取得极高命中率，却根本没完成任务。缓存是否值得加入，要以同一质量和权限约束下减少的真实工作判断，不能以增加了某个缓存组件作为优化成功证据。

> [!question] 理解检查
> 昨天缓存的答案仍在TTL内，但用户今天失去了对应资料的访问权限，能否直接返回？

> [!answer]- 参考答案
> 不能。命中与有效期不是当前授权；应重新核对权限并拒绝返回不再获准的内容，按策略失效相关缓存。仅延长或缩短TTL不能替代权限检查。

### 三层命中率为什么不一定能直接相加

假设请求先查精确答案缓存L1，未命中才查语义候选L2，再未命中才查FAQ匹配L3；每层返回前都已核对适用条件。用100000次请求作人工计数，三个比例分别指实际到达该层的请求中有多少命中：

|层|到达数|本层条件命中率|本层命中数|继续向后|
|---|---:|---:|---:|---:|
|L1|100000|8%|8000|92000|
|L2|92000|7%|6440|85560|
|L3|85560|5%|4278|81282|

总计18718次命中，占入口18.718%。第二层的7%不是入口100000次中的7000次，因此不能用8+7+5得到总命中率。反过来，如果报表明确三个数都以入口请求为分母、每次只计首次成功命中的层，三个互斥比例才可相加。并行查缓存或重复计入多个层时，还需按请求身份去重，不能套串行公式。

再看费用：若命中的大多是便宜请求，节省可能低于命中比例；若是昂贵多轮任务，也可能高于比例。应比较同任务、同质量下全部调用与缓存本身成本，包含过期误用后的返工。这是手算机制例，没有运行缓存服务，示意百分比不是推荐参数。

### 应用平台也是供应商吗？

Dify一类平台可能返回工作流运行ID、状态和 `outputs`，而不是聊天消息。原则仍然一样：**适配结构，同时保留业务终态。** `paused`、`partial-succeeded` 或等待人工输入不应归一成成功；`succeeded` 之后仍检查本应用所需输出字段。下面继续用平台工作流响应说明这个适配边界；部署与节点编排分别由容器及工作流讲义承担。

### 统一模型网关：适配之外还要管理身份、预算与故障

Provider适配器主要转换请求与响应；统一网关还决定谁可以调用什么、如何分配资源、失败后怎么办以及如何记录成本。应用内部的适配库与独立网关服务是不同部署方式，不是有一层函数封装就已具备多租户治理。最小链路是“验证调用方→检查任务与模型能力→资源准入→选择获准供应商→执行适配→返回并结算”，每一层保留足以定位问题的状态。

例如内部两个应用共享模型服务。网关先从可信凭据确定应用/租户，不相信请求正文自报的tenant_id；再按授权确定模型、数据区域和可用能力。调用方提交逻辑模型名或能力要求，网关映射到获准的供应商配置，密钥由服务端管理。不能接受任意base_url后携带平台密钥转发，否则统一接口反而可能把凭据和数据送往未批准地址。统一结果保留实际模型、结束状态、拒绝/错误与用量，不把供应商不支持的Schema或图像悄悄删掉。

限流与预算至少区分请求频率、Token速率、并发数和累计费用。多进程网关若各自维护独立计数，单实例限额不等于全局限额；共享额度需要原子更新或其他一致性机制。并发名额获得后在成功、失败、取消等退出路径释放；等待队列也要有长度和总截止时间，不能靠无限排队隐藏超载。

执行前可按输入与允许的最大输出预留预算，完成后按可信实际用量结算并释放多余预留。例如教学额度10个费用单位，两项请求各预留6；若并发检查都先看到10再分别扣减，就可能合计放行12。预留与扣减要原子化，且预留估算须覆盖业务要求的费用范围。用量缺失或取消后上游仍在运行时，不能直接按零费用结算；应记录待对账状态。网关预留不是供应商账单证明，价格版本、缓存计费、重试和附加服务仍要按实际合同归账。

重试按第4节的错误分类与总预算执行；熔断（Circuit Breaker）在某一路持续异常时暂时停止放量，再用有限探测判断恢复，避免每个请求都重复等待同一个故障。失败切换只在备选模型同时满足任务能力、隐私区域和成本约束时进行；鉴权失败不能通过换身份绕过，结构化输出不支持不能降成自由文本后仍报告合同成功。流式内容已交给用户时，不能把另一模型新生成的片段直接续到旧答案后，应返回明确失败或按产品合同重新开始并标识。

日志关联业务请求和每次上游尝试，记录模型/路由版本、错误、首字与总延迟、用量和重试；敏感正文与凭据不默认收集。灰度按稳定的任务或租户分组比较合同通过率、业务质量、拒绝、尾延迟和总成本，不能只看HTTP成功率。回滚路由配置只影响后续选择，不撤回已输出的文本、已产生的费用或工具副作用。缓存同样需按权限、模型/提示版本与时效隔离；具体供应商适配和流式例子复用前文，不在网关层另抄一套。

> [!question] 理解检查
> 统一接口成功切到便宜模型，但备选不支持任务要求的结构化Schema。是否算降级成功？

> [!answer]- 参考答案
> 不算。请求完成不等于任务合同满足，应选择真正具备能力的获准备选，或明确失败；不能默默删除要求来提高成功率。

### 平台工作流：从发布资源到业务结果

沿用海星咖啡的虚构会员编号HX。画布里回答正确以后，程序端仍要辨认调用的是哪份发布资源、事件是否结束，以及返回的是答案还是暂停状态。以下调用展示真实接口形状，数值和响应为教学构造，不是本机平台运行记录。


API 调用需要四项确定输入：服务区域/Base URL、已发布资源 ID、访问令牌和请求体。令牌只放在服务端环境变量中。

#### 先确定资源、身份与输入契约

Coze云端工作流同步调用的结构示例（区域、资源和字段以实际发布接口为准）：

```bash
curl --request POST 'https://api.coze.cn/v1/workflow/run' \
  --header "Authorization: Bearer ${COZE_API_TOKEN}" \
  --header 'Content-Type: application/json' \
  --data '{
    "workflow_id": "替换为已发布工作流ID",
    "parameters": {"question": "会员编号以什么开头？"},
    "is_async": false
  }'
# 输出是 JSON；验收 HTTP 状态、执行 ID/状态和工作流输出字段。
# 不应把模型生成文字写成固定输出；不同工作流定义的输出 Schema 不同。
```

Dify 应用通常也会生成应用级 API Key 与对应端点。应从当前发布页复制端点和请求 Schema，不把其他应用的 Key 或 ID 复用到当前应用。

对 Dify 工作流，`inputs` 的键必须对应开始节点变量；`user` 应是调用方生成的稳定、可追踪且不直接暴露个人信息的终端用户 ID。对 Coze 工作流，`parameters` 同样来自开始节点契约；只有应用内工作流或依赖 Agent 状态的工作流才按当前发布说明补充 `app_id` 或 `bot_id`，不能同时盲填所有 ID。

> [!question] 理解检查
> 为什么“令牌正确、HTTP 地址也正确”仍不能保证工作流调用成功？

> [!answer]- 参考答案
> 工作流还必须已发布，资源 ID 和区域必须匹配，令牌要有对应权限，请求字段也必须符合开始节点的输入契约。

#### 阻塞响应与流式事件是两种客户端状态机

阻塞（Blocking）模式让连接等待工作流结束，再返回一个完整 JSON；适合短流程和简单客户端。流式（Streaming）模式通常使用服务器发送事件（Server-Sent Events, SSE）持续返回事件帧；适合需要进度、增量输出、心跳或中断恢复的流程。

|模式|客户端输入|客户端收到什么|完成判定|主要风险|
|---|---|---|---|---|
|阻塞|请求体指定 `blocking` 或非流式执行|一次完整 JSON|检查业务状态与输出字段|网关、客户端或工作流超时；长时间没有进度|
|流式|请求体指定 `streaming`，或调用 SDK 的流式方法|多个 SSE/SDK 事件|等待明确完成事件；错误事件立即失败|把网络分块误当完整事件、漏帧、断线和只看 HTTP 200|

Dify 工作流当前支持 `blocking` 与 `streaming` 两种响应模式；流式响应中应根据事件对象识别 `workflow_finished`、错误和节点事件，并保留 `workflow_run_id`、`task_id` 等诊断标识。同步等待、流式与异步任务是不同维度，具体可用模式以所选端点和版本为准，不从旧教程推断其他模式。

Coze 的流式工作流会产生 Message、Error、Interrupt、Done 和 PING 等事件。PING 只维持连接，不是业务输出；Message 可能分多段；Interrupt 表示需要外部输入后再恢复；Done表示本次事件流结束，不独立证明业务结果完整或已经通过内容核验。官方 SDK 返回事件迭代器，客户端必须按事件类型分支，而不是把每个事件对象直接拼成答案。

SSE 是由空行分隔的字段帧，不等于“每次网络读取就是一条 JSON”。下面是仅用于 JSON 数据事件的教学解析器：输入已经解码、按行切分的字符串（不是任意网络分块），输出按空行结束的事件字典。依据 [HTML SSE 规范](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation)，连接结束时尚未闭合的事件不能派发。真实客户端还要处理 UTF-8 解码、重连、事件 ID、非 JSON 数据、读取超时和最大响应大小；这些没有在本例实现。

```python
from collections.abc import Iterable, Iterator
import json
from typing import Any


def parse_sse(lines: Iterable[str]) -> Iterator[dict[str, Any]]:
    event_name = "message"
    data_lines: list[str] = []

    for raw_line in lines:
        line = raw_line.rstrip("\r\n")

        # 空行结束一个事件帧；多行 data 要先拼接，再解析 JSON。
        if line == "":
            if data_lines:
                yield {
                    "event": event_name,
                    "data": json.loads("\n".join(data_lines)),
                }
            event_name = "message"
            data_lines = []
            continue

        # 以冒号开头的是 SSE 注释或心跳，不属于业务数据。
        if line.startswith(":"):
            continue
        field, separator, value = line.partition(":")
        if not separator:
            value = ""
        if value.startswith(" "):
            value = value[1:]  # 协议只移除一个空格，不任意 strip 字段内容。
        if field == "event":
            event_name = value or "message"
        elif field == "data":
            data_lines.append(value)

    # 到 EOF 直接结束；没有空行结束的 data 不产出事件。


sample_lines = ["event: Done\n", "data: {}\n", "\n"]
print(list(parse_sse(sample_lines)))
# 输出：[{'event': 'Done', 'data': {}}]
print(list(parse_sse(["event: Done\n", "data: {}\n"])))
# 输出：[]；JSON 字符串完整也不代表 SSE 帧已经闭合。
```

收到 `200` 只表示HTTP层返回成功，不能证明工作流业务成功。客户端还应检查 `Content-Type`、完成事件、业务状态、错误字段和必需输出；日志记录运行 ID、节点名、耗时和错误类型，但不记录完整令牌或敏感输入。

> [!question] 理解检查
> 为什么流式接口收到若干 Message 事件后仍不能立即把请求标记为成功？

> [!answer]- 参考答案
> Message 可能只是中间输出，之后仍可能出现 Error、Interrupt 或连接中断；客户端必须等待平台定义的完成事件，并检查最终业务状态。

#### 用适配层固定内部输出契约

适配层（Adapter）是平台原始响应与业务结果之间的翻译边界，不能只改字段名。先确认端点、响应模式和运行状态，再提取业务输出。Dify 聊天响应的 `message_id/answer` 不能直接用于工作流；以下针对 `/workflows/run` 的阻塞响应，按 [官方响应模型](https://github.com/langgenius/dify/blob/main/api/controllers/common/fields.py) 读取 `workflow_run_id`、`data.status` 与 `data.outputs`。结束节点中名为 `answer` 的输出是本应用自行定义的字段，不是所有工作流的固定字段。

下面只提取本应用需要的字段，输入是已解析的 JSON；HTTP 错误应先由网络层处理。本例不校验平台全部元数据，也不会把暂停、部分成功或未知状态升级为成功。

```python
from typing import Any


def normalize_dify_workflow(payload: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("response must be an object")
    run_id, data = payload.get("workflow_run_id"), payload.get("data")
    if not isinstance(run_id, str) or not run_id or not isinstance(data, dict):
        raise ValueError("invalid workflow response")
    status = data.get("status")
    if not isinstance(status, str) or status not in {
        "succeeded", "failed", "stopped", "partial-succeeded", "paused"
    }:
        raise ValueError("unknown workflow status")
    result = {"run_id": run_id, "status": status, "answer": None}
    if status != "succeeded":
        return result  # 保留运行状态；不把中间/部分输出呈现为完整答案。
    outputs = data.get("outputs")
    answer = outputs.get("answer") if isinstance(outputs, dict) else None
    if not isinstance(answer, str) or not answer.strip():
        raise ValueError("missing application answer")
    result["answer"] = answer
    return result


sample = {"workflow_run_id": "run-demo", "data": {
    "status": "succeeded", "outputs": {"answer": "会员编号以 HX 开头。"}}}
print(normalize_dify_workflow(sample))
# 输出：{'run_id': 'run-demo', 'status': 'succeeded', 'answer': '会员编号以 HX 开头。'}
print(normalize_dify_workflow({"workflow_run_id": "run-demo",
                               "data": {"status": "paused"}}))
# 输出：{'run_id': 'run-demo', 'status': 'paused', 'answer': None}
```

这里的运行 ID 和业务答案是教学构造，响应只列用到的字段，不是实际平台运行记录。返回 `succeeded` 说明平台运行完成且本应用输出类型合格，并不证明答案事实正确；还要核对知识证据。暂停交给恢复流程，失败交给诊断流程；错误详情保留在受控日志，不把供应商原始异常直接展示给终端用户。Coze、聊天与流式接口应分别写适配器和契约测试，不能套用这里的字段。

> [!question] 理解检查
> 为什么客户端不应直接让全部业务代码依赖平台原始响应字段？

> [!answer]- 参考答案
> 平台或端点更换时字段会变化；适配层把变化限制在一处，并让业务逻辑依赖稳定的内部契约。


官方核对入口：[Dify工作流API](https://docs.dify.ai/en/api-reference/guides/workflow)、[流式处理](https://docs.dify.ai/en/api-reference/guides/streaming)、[Coze流式SDK示例](https://github.com/coze-dev/coze-py/blob/main/examples/workflow_stream.py)。SDK示例中的自动恢复是演示，不应把固定resume_data作为所有人工输入或审批的答案；真实恢复需绑定当前运行、事件和获准输入。

## 6. 用一个小验收闭环证明“真的兼容”

### 从同一业务入口选择服务

下面复用本篇的 `ProviderConfig`。它只选择配置，不把“哪家厂商”分支散落到分类规则里；配置域名与模型仍是占位。

```python
providers = {
    "a": ProviderConfig("provider-a", "https://api-a.example.com/v1",
                        "model-a", "PROVIDER_A_KEY"),
    "b": ProviderConfig("provider-b", "https://api-b.example.com/v1",
                        "model-b", "PROVIDER_B_KEY"),
}

def select_provider(name):
    if name not in providers:
        raise ValueError("未知服务；可选：" + ", ".join(sorted(providers)))
    return providers[name]

selected = select_provider("b")
print(selected.name, selected.model)  # 输出：provider-b model-b
# 真实调用时把 selected 交给 classify_remote，业务分类函数不改。
```

这只证明配置可切换，不证明两家服务都可用。下面的验收才检查真实兼容性。


保留同一条投诉，不同时改提示词和模型，否则难以判断差异来自哪里：

1. 用离线构造响应测试适配器：正常文本、空结果、拒绝、length、工具调用、缺终态。
2. 对已授权测试服务发送同一任务，记录真实返回结构；密钥和个人信息不入日志。
3. 把文本交给上一篇的字段与业务校验，成功才写入业务结果。
4. 换第二个服务重复测试；不同字段由适配器处理，能力不足明确报告。
5. 注入或模拟超时、限流、流中断，确认有限重试、临时输出不会被当作最终结果。
6. 检查耗时与成本，保留可回退配置。没有第二个真实服务时，只能说完成了离线适配测试，不能宣称完成双供应商验证。

> [!question] 综合迁移一
> 同一个SDK能正常调用两家服务，第一家有usage，第二家没有。能把第二家的费用写成0，方便统计吗？

> [!answer]- 展开答案
> 不能。应保留未知状态，另按供应商可核对的计费记录补齐。统一结构是让业务知道如何处理差异，不是制造不存在的数据。

> [!question] 综合迁移二
> 收到429后等待并重试仍一直失败，而且错误正文说明账户配额耗尽。该加长指数退避吗？

> [!answer]- 展开答案
> 不该。先终止请求并报告配额问题，等待账户或预算处理。退避适合可能恢复的临时限流，不能创造额度。

> [!question] 综合迁移三
> 模型分类成功后创建工单的响应丢失，用户重新点击。为什么生成接口的request_id不能独自阻止两个工单？

> [!answer]- 展开答案
> 工单服务才掌握写入状态。它需要自己的稳定业务幂等键、原子约束和结果复用；模型请求追踪ID没有自动给工单数据库增加这些保证。

## 7. 继续深入与核对依据

- [OpenAI流式响应事件结构](https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events)：增量、结束原因及空choices用量事件。
- [OpenAI结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs)：结构约束与拒绝等边界。
- [OpenAI错误代码](https://developers.openai.com/api/docs/guides/error-codes)、[速率限制](https://developers.openai.com/api/docs/guides/rate-limits)：错误分类与有限重试。
- [OpenAI官方客户端入口](https://developers.openai.com/api/docs/libraries)：SDK与第一方接口用法。
- [OpenAI Python SDK](https://github.com/openai/openai-python)：`max_retries`、`timeout`、`_request_id`与客户端关闭；按所用版本核对，不能把本篇静态模板当作所有兼容厂商的实测结果。
- 第三方兼容服务必须再对照其自身文档和账户支持范围；本篇不为未知供应商保证兼容。

离线示例用于验证程序分支；安装SDK、收费请求、真实流式取消、供应商计费和部署负载测试均需实际环境验证，不能由静态检查替代。

