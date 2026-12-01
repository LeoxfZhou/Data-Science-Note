---
status: promoted
title: HTTP客户端：会话、重试与完整下载
tags:
  - Python
  - HTTP
  - 数据采集
---
# HTTP客户端：会话、重试与完整下载

你要从一个已授权的资料服务读取文档列表，再下载需要的文件。第一次请求返回200，却是一张登录页；第二次创建解析任务后超时，你不知道任务是否已经创建；第三次文件只下载了一半。

这三个问题不能都用“再请求一次”解决。本篇沿**构造请求→检查响应合同→维护会话→判断能否重试→完整交付数据**走通客户端职责。只需懂函数、异常、字典和字节；不用先手写Socket。示例域名`example.test`是占位符，不是真实服务。

## 1. 先讲清你向谁要什么

**HTTP客户端**主动发出请求，服务端处理后返回响应。请求的方法说明操作意图，URL指定资源，头（Header）携带认证和内容类型等元信息，体（Body）承载提交的数据。JSON只是体的一种编码格式，不是HTTP本身。

```text
# 协议示意，不是可执行代码：
GET /items?page=2 HTTP/1.1
Host: example.test
Accept: application/json

HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"items": [{"id": 1}]}
# 结果：客户端仍需确认状态、媒体类型和items字段，才能把记录交给下一步。
```

GET用于安全读取；POST常用于提交或创建。方法规定语义，但错误的服务实现可能违反它，不能仅看方法名字就放心重试。假如`POST /tasks`返回202和`task-17`，只代表接受处理，不代表文档解析完成；客户端还要根据任务编号查询状态。

访问前先确认授权、数据用途、接口条款与允许频率。`robots.txt`提供自动访问约定，不替代授权；遇到403、验证码或限流先核对权限，不能把更换代理或伪装客户端当作默认解法。优先正式API，只采集被允许的资料。

## 2. 把请求意图交给Requests

**Requests**是同步HTTP客户端：调用时当前线程等待网络操作。返回的`Response`包含状态、响应头和内容，而不是直接返回业务列表。

|参数/属性|在这次调用中负责什么|
|---|---|
|`url`|协议、主机、资源路径|
|`params={"page": 2}`|编码进URL查询串，不是JSON体|
|`headers`|如`Accept`声明期望格式，认证头依接口合同提供|
|`cookies`|携带适用Cookie；不自动取得访问权限|
|`json={"document_id": 1}`|序列化为JSON体并设置对应内容类型|
|`data`|表单字典或原始字节等；不要与`json`混用|
|`timeout=(3.05, 20)`|连接和读取等待上限，单位秒；默认`None`不设超时|
|`response.content`|响应体字节；可能已由客户端解压，不等于抓包中的原始线上字节|
|`response.text`|按编码解释后的文本；编码判断错误时可能乱码|
|`response.json()`|解析JSON，可能失败；解析成功也不代表业务成功|

```python
# API调用片段：需替换为已授权真实服务；不作为离线运行例。
import requests

response = requests.get(
    "https://api.example.test/items",
    params={"page": 2, "q": "python"},
    headers={"Accept": "application/json"},
    timeout=(3.05, 20),
)
response.raise_for_status()
payload = response.json()
print(response.url)             # 输出模式: 最终URL，可能包含查询串或重定向后的地址。
print(type(payload).__name__)   # 输出模式: dict/list等，仍需按业务合同检查。
# 副作用：向指定服务发送请求；占位域名不能据此声称运行成功。
```

`raise_for_status()`对4xx/5xx抛Requests的`HTTPError`；不是“非200就抛错”，也不检查JSON字段。检查最终URL可以发现请求被带到登录入口，但重定向本身也可能正常，需要结合接口约定。

## 3. HTTP成功，还不等于拿到了要的数据

假设本接口明确承诺“200 + application/json + items为对象列表”。那就依次检查这三层：

1. 状态表示这次操作是否成功；不要把202当成异步任务完成。
2. `Content-Type`是不是约定的JSON媒体类型，而不是登录HTML。
3. JSON结构与业务状态是否符合要求，而不是`{"error": ...}`或`items`混入字符串。

|状态|常见含义|处理起点|
|---|---|---|
|2xx|成功类别，具体由接口规定|检查响应结构和任务状态|
|3xx|重定向|核对最终地址、凭据和访问边界|
|400/401/403|参数、身份或权限问题|纠正输入/授权；不要原样无限重发|
|404|资源未找到|核对地址与生命周期；延迟可见须有接口依据|
|429|频率或额度限制|遵守服务提示与预算|
|500/502/503/504|服务或网关失败|判断是否暂时、重做是否安全；不能仅凭类别下结论|

`Retry-After`可能是等待秒数，也可能是HTTP日期。如果要求等30秒而任务只剩5秒，不应提前重试；应结束本轮或交给稍后调度。并非所有4xx都绝不重试，也不是所有5xx都值得重试。

Requests的`ConnectTimeout`、`ReadTimeout`属于`requests.exceptions.Timeout`，与内置`TimeoutError`不是同一个异常体系。HTTP错误、连接错误等属于`RequestException`；JSON解码和应用字段校验还要分别处理。不要把所有异常吞成空列表，否则“确实没有数据”和“没拿到数据”无法区分。

## 4. 下一次请求为什么还记得你：会话与连接池

**会话（Session）**保存默认头、Cookie，并复用底层连接池。连接池省去反复建连的成本；Cookie延续服务端要求的状态，两者不是同一个机制。

下面只准备请求，不发送网络。这样可以看到“会话默认配置→实际请求头”的变化：

```python
import requests

with requests.Session() as session:
    session.headers.update({"User-Agent": "ResearchClient/1.0"})
    session.cookies.set("preference", "compact", domain="example.test", path="/")
    prepared = session.prepare_request(
        requests.Request("GET", "https://example.test/items", params={"page": 2})
    )
    print(prepared.url)                    # 输出: https://example.test/items?page=2
    print(prepared.headers["User-Agent"])  # 输出: ResearchClient/1.0
    print("preference=compact" in prepared.headers.get("Cookie", ""))  # 输出: True
# 状态变化：Session关闭；prepare_request只构造请求，没有取得服务器数据。
```

真实Cookie可能含敏感会话令牌，不写入笔记、日志和仓库；密钥使用受控配置或密钥管理。Session能带回Cookie，不证明你获准自动访问登录后数据。会话过期应重新走正规授权流程。

流式响应须消费完或关闭，连接才能被适当地释放/复用；HTTP客户端也应明确关闭。不要在热循环中每次创建一个全新客户端，再期待它共享连接池。

## 5. 超时以后，先问“结果未知还是明确失败”

客户端提交解析任务，服务端已创建`task-17`，但响应在返回途中丢失。客户端读取超时，只能说明自己没及时拿到响应，不能证明任务未创建。

**连接超时（Connect Timeout）**限制建立连接的等待；**读取超时（Read Timeout）**限制等待响应数据的间隔。`timeout=(3, 10)`并不保证整个操作13秒内结束：地址候选、重定向、分块读取和多次尝试都会影响总耗时。

**总截止时间（Deadline）**把这项业务的等待与重试放在一个预算里：

```python
from time import monotonic

started = monotonic()
deadline = started + 5.0
now = started + 4.0  # 教学模拟已花4秒，不真实等待。
remaining = max(0.0, deadline - now)
next_delay = 2.0
print(remaining)               # 输出: 1.0
print(next_delay < remaining)  # 输出: False
# 结果：剩1秒，不再安排2秒退避；此判断不会打断已经阻塞的调用。
```

下载每隔5秒收到数据，读取超时设10秒，仍可能下载很久。真正的总期限要由所用客户端、任务调度和取消设计共同落实；仅在请求开始前比较时钟不足以强制中断后续阻塞。

## 6. 安全重做与不要扎堆：幂等、退避和抖动

**幂等（Idempotency）**表示同一操作重复执行，预期业务效果与一次相同。“把状态设为archived”可以幂等，“每次新增一条任务”通常不幂等。它不要求日志次数或响应字节完全相同。GET、PUT、DELETE等有幂等语义，POST可通过接口设计提供幂等，但不默认具备。

**幂等键（Idempotency Key）**标识一次逻辑操作：创建任务首次提交与其重试沿用同一个键、同一输入；确实创建另一任务时才换键。服务端还必须实现并发去重、输入一致性校验和结果保存。只添加`X-Request-ID`并不能自动获得这些能力。

客户端因此先问“重做是否安全”，再问“等多久”。**指数退避（Exponential Backoff）**逐步增加等待上限，例如0.25、0.5、1秒；**随机抖动（Jitter）**在范围内取等待时间，避免所有客户端同时重试。它只调度重试，不会撤销第一次写入。

三层各最多尝试3次，最坏会产生27次下游调用。应明确哪一层负责重试，并共享次数、期限和服务端限额。深入服务端状态处理见[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复|服务保护与有界恢复]]。

> [!question] 理解检查
> 创建任务超时后，等了更久、换了新幂等键再提交，能防止重复创建吗？

> [!answer]- 参考答案
> 不能。等待改变时机，新键却表示新操作；旧操作可能已经完成。应按接口的稳定键及查询/重放合同恢复，不用退避替代去重。

下面仅模拟已确认安全的读取动作。`attempts`含首次调用，测试注入记录等待的函数，不真实睡眠。这不是完整HTTP重试器：

```python
import math
import random
import time

def retry(operation, attempts=3, *, base=0.25, cap=2.0,
          sleep=time.sleep, jitter=random.uniform):
    if isinstance(attempts, bool) or not isinstance(attempts, int) or attempts < 1:
        raise ValueError("attempts must be a positive integer")
    if not all(isinstance(x, (int, float)) and not isinstance(x, bool)
               and math.isfinite(x) and x >= 0 for x in (base, cap)):
        raise ValueError("base/cap must be finite nonnegative numbers")
    for index in range(attempts):
        try:
            return operation()
        except TimeoutError as error:  # 仅本例的模拟异常，不是Requests.Timeout。
            if index + 1 == attempts:
                raise RuntimeError("重试耗尽") from error
            ceiling = min(cap, base * 2**index)
            sleep(jitter(0.0, ceiling))

calls = 0
def flaky():
    global calls
    calls += 1
    if calls < 3:
        raise TimeoutError("temporary")
    return "ok"

waits = []
print(retry(flaky, sleep=waits.append, jitter=lambda low, high: high / 2))  # 输出: ok
print(calls)  # 输出: 3
print(waits)  # 输出: [0.125, 0.25]
```

最后成功或失败后都不再等待；`ValueError`等未约定暂时性异常立即传播。真实版本还需处理Requests异常、状态码、`Retry-After`、取消与总期限，不能把这里的捕获改成“任何异常都重试”。

如果使用Requests适配器层的自动重试，`urllib3.util.Retry`用来描述允许的方法、失败类别、次数和退避，再通过`HTTPAdapter(max_retries=...)`挂到Session。构造Retry对象本身不会发送请求，也不会自动作用于所有Session。它的`total`是重试次数，和上例包含首次调用的`attempts`不是同一计数；方法白名单、状态集合及`Retry-After`处理也要核对，不能仅把自写循环的次数原样抄进去，更不能两层同时负责同一重试预算。

### 6.1 同一个幂等键回来，服务端可能正处于什么状态

沿用创建解析任务：用户提交文档7，键为upload-42。幂等记录至少需要区分“没有认领”“正在执行”“已经有结果”；键还应与用户/租户、操作和请求内容绑定，避免其他用户或另一份文档误拿旧结果。下面是机制示意，不承诺所有服务采用相同状态码或保存时长。

|观察到的状态|正确恢复方向|不能做什么|
|---|---|---|
|第一次出现这个键|原子认领，再按合同执行|先查没有、任意执行，最后才写键|
|同键同输入仍在执行|按接口等待、返回处理中或查询原任务|创建第二个任务来“补偿没响应”|
|同键同输入已有task-17|返回/查询原结果|每次生成新任务编号|
|同键却换成文档8|按合同拒绝输入冲突|误返回文档7的结果|
|业务可能完成，去重记录未可靠保存|按持久化记录与恢复流程核对|把没有记录直接解释为没有副作用|

为什么“先查再创建”不够？两个请求可以同时查到没有upload-42，于是各自创建task-17、task-18。必须用原子占位或唯一约束让同一键只有一个执行者，并协调业务写入与结果记录；只在客户端串行发送不能约束其他进程或超时重发。

如果服务已经创建task-17，却在保存结果前崩溃，重启后的恢复仍需辨认已执行效果。数据库事务、业务唯一编号或跨系统协调各有边界，不能从一个内存字典示例推出“保证只执行一次”。客户端应按服务明示的键有效期、执行中查询和失败重放规则处理；过期后仍用旧键，不保证原去重记录还存在。

这里只补足安全重试需要的服务端条件，数据库实现留在[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复|服务保护与恢复]]及持久化专题。当前离线retry函数没有实现这些服务端能力。

> [!question] 创建请求超时，客户端既没有task ID，又发现服务端只保证幂等键保存一天；两天后能直接沿用旧键保证不重复吗？
>
> [!answer]- 展开答案
> 不能。保存期限可能已过，旧结果是否仍可识别必须按接口查询与恢复合同核实。键字符串没变不等于去重状态永久存在；没有证据时应保留结果未知，而不是声称可以安全重新创建。

## 7. 需要异步时，换的是执行接口，不是失败语义

**HTTPX**同时提供同步`Client`和异步`AsyncClient`。后者可在等待网络时把控制权交回事件循环；不是把Requests调用放进`async def`就变成异步。

HTTPX区分连接、读取、写入和等待连接池四类超时。池超时可能是本客户端的可用连接名额不足，不等于远端慢。客户端并发名额也不等于每秒速率；快速请求可在一秒内反复使用名额。

```python
# API片段：示例域名不运行，不承诺固定远端内容。
import asyncio
import httpx

async def main():
    timeout = httpx.Timeout(10.0, connect=3.0, write=5.0, pool=2.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.get("https://api.example.test/items")
        response.raise_for_status()
        print(response.json())  # 输出模式：真实接口JSON，仍须业务校验。

# 使用真实授权服务时由asyncio.run(main())调用；当前只定义，不联网。
```

HTTPX的`raise_for_status()`对非2xx抛错，成功返回Response自身；Requests成功返回`None`，只对4xx/5xx抛HTTP错误，不能混用两者规则。两家的阶段超时都不自动等于总业务期限。

## 8. 证书报错不能靠关闭验证来修复

HTTPS使用TLS保护传输并验证服务端身份。Requests默认校验证书；`verify=False`会丢掉身份校验，不是修好信任链。

排查系统时间、域名及证书链，再检查CA证书包和组织代理所需的受信任CA。`verify="/实际路径/organization-ca.pem"`指定CA文件；路径不存在可抛`OSError`，不一定被`requests.exceptions.RequestException`捕获。配置问题应先验证路径并报告，不能把它假装成可重试网络故障。

代理决定通信经过哪里，不赋予访问权限，也不保证匿名。未知代理可能观察或篡改未保护流量，只使用获准且可信的代理。不要在示例中提交真实凭据或复制浏览器私密Cookie。

## 9. 下载结束前，不给半成品一个正式名字

Requests的`stream=True`推迟读取响应体，`iter_content(chunk_size=...)`逐块产生字节，避免一次加载整个大文件。字节块不等于完整JSON、文本字符、SSE事件或模型Token。

下载分两步：先写唯一临时文件；数据流正常结束且检查通过后，才替换目标。这样新文件失败时，旧目标不受影响。下面保留失败的临时文件用于诊断，不永久删除用户资料：

```python
from pathlib import Path
import tempfile

def save_chunks(chunks, target, max_bytes):
    """chunks是逐块bytes迭代器；调用者明确允许成功后替换target。"""
    if isinstance(max_bytes, bool) or not isinstance(max_bytes, int) or max_bytes < 0:
        raise ValueError("max_bytes must be a nonnegative integer")
    target = Path(target)
    written = 0
    # 与目标同目录，避免跨文件系统replace；唯一名避免固定.part互相覆盖。
    with tempfile.NamedTemporaryFile(
        mode="wb", dir=target.parent, prefix=target.name + ".", suffix=".part", delete=False
    ) as file:
        staging = Path(file.name)
        try:
            for chunk in chunks:
                if not isinstance(chunk, bytes):
                    raise TypeError("each chunk must be bytes")
                if written + len(chunk) > max_bytes:
                    raise ValueError("响应超过大小限制")
                file.write(chunk)
                written += len(chunk)
        except Exception as error:
            raise RuntimeError(f"下载未完成，诊断文件保留于 {staging}") from error
    # 仅正常消费完迭代器才提交；替换失败也保留staging供诊断。
    staging.replace(target)
    return written

directory = Path(tempfile.mkdtemp(prefix="http-download-demo-"))
target = directory / "data.bin"
print(save_chunks(iter([b"ab", b"cd"]), target, max_bytes=10))  # 输出: 4
print(target.read_bytes())  # 输出: b'abcd'
# 副作用：系统临时目录生成data.bin并保留；不在Vault运行删除操作。
```

该函数只证明“迭代器正常结束后才提交”，不能证明服务端给了完整业务文件。真实流程还应校验媒体类型、最终URL、内容签名/摘要以及协议规定的完整性条件；必要校验必须在`replace`之前完成。`Content-Length`还可能对应压缩后的传输体，不能总与解压后的`iter_content`长度直接比较。

同目录原子替换意味着其他读取者不会看到这个路径下逐步写入的半成品，不等于断电持久性，也不解决两个写者竞争同一目标。此函数明确允许成功时替换旧目标；生产调用者仍须定义目标所有权、并发互斥或版本化命名。

实际Requests调用关系如下，复用上方函数，但以下是依赖真实服务的片段：

```python
# 非独立运行片段：需要上面的save_chunks、Path及已授权url/target。
with session.get(url, stream=True, timeout=(3.05, 20)) as response:
    response.raise_for_status()
    size = save_chunks(response.iter_content(chunk_size=64 * 1024), target, max_bytes=10_000_000)
# 结果：正常完整消费后替换target；失败抛异常，响应上下文关闭。
# 若接口另要求摘要/格式验证，应先扩展提交前验证，不直接把此片段用于该合同。
```

对模型生成流尤其不能把断流后的半段答案与新请求结果直接拼接：新请求可能生成不同内容。应按服务的事件/续传合同处理，区分部分结果、完整结束和失败，不把“连接关闭”一律当成功。

## 10. 翻页时，同样要区分“读完了”与“走不下去了”

分页可能用页码、下一页URL、游标或时间窗口。**游标（Cursor）**是服务给出的继续读取位置，不是客户端随意加一的数字。本例约定`next_cursor=None`才表示最后一页；重复游标是异常，不能静默返回部分数据。

```python
def collect_pages(fetch_page, first_cursor=None):
    cursor = first_cursor
    seen = set()
    result = []
    while True:
        if cursor in seen:
            raise ValueError("游标循环，结果不完整")
        seen.add(cursor)
        page = fetch_page(cursor)
        if not isinstance(page, dict) or not isinstance(page.get("items"), list):
            raise ValueError("page must contain an items list")
        if "next_cursor" not in page:
            raise ValueError("missing next_cursor")
        next_cursor = page["next_cursor"]
        if next_cursor is not None and not isinstance(next_cursor, str):
            raise ValueError("cursor must be str or None")
        result.extend(page["items"])
        if next_cursor is None:
            return result
        cursor = next_cursor

pages = {
    None: {"items": [1, 2], "next_cursor": "c2"},
    "c2": {"items": [3], "next_cursor": None},
}
print(collect_pages(lambda cursor: pages[cursor]))  # 输出: [1, 2, 3]
```

这个最小例子保留所有结果到内存，只适合小数据验证；大数据改用逐页处理并保存恢复点，仍须明确终止、重复记录、数据更新和一致性语义。已见游标只防循环，不防服务无限提供新游标；实际任务还要有页数/条数/时间预算，并把预算耗尽标为不完整。

分页并发也不能代替限速。假设最多同时2个请求，每个恰好0.1秒完成，持续补位的理想速率约为2÷0.1＝20次/秒；这是忽略开销的手算，不是客户端实测。若服务只允许2次/秒，即使并发数只有2也可能超额。调度器需把同一主机、账号或接口的初次请求和重试放进相应额度，并遵守Retry-After；各工作者独立睡眠不自动保证全局额度。游标有前后依赖时，还不能把未知下一页提前并发请求。

## 11. 不连真实服务，也能检查业务边界

最后把网络传输与业务验证分开。**传输接口（Transport）**只负责给业务层提供响应材料，测试替身返回可控材料，能稳定触发登录页、错误状态、错误字段等分支。

```python
from dataclasses import dataclass
from typing import Protocol

@dataclass(frozen=True)
class ResponseData:
    status_code: int
    content_type: str
    payload: object

class Transport(Protocol):
    def get_json(self, url: str, timeout: tuple[float, float]) -> ResponseData: ...

def fetch_items(transport, url):
    response = transport.get_json(url, timeout=(3.05, 20))
    if response.status_code != 200:  # 本接口合同要求200，不是所有HTTP接口都只能200。
        raise RuntimeError(f"HTTP {response.status_code}")
    media_type = response.content_type.split(";", 1)[0].strip().lower()
    if media_type != "application/json":
        raise ValueError("响应媒体类型不符")
    payload = response.payload
    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        raise ValueError("缺少items列表")
    if not all(isinstance(item, dict) for item in payload["items"]):
        raise ValueError("items必须是对象列表")
    return payload["items"]

class FakeTransport:
    def get_json(self, url, timeout):
        return ResponseData(200, "application/json; charset=utf-8", {"items": [{"id": 1}]})

print(fetch_items(FakeTransport(), "https://example.test/items"))  # 输出: [{'id': 1}]
# 不联网：这里只验证业务合同，未验证TLS、连接池或真实服务。
```

媒体类型按合同精确比较，不能用子串让`application/json-wrong`混过去；如果真实接口采用某种`+json`媒体类型，应明确加入合同。对象列表校验也不等于完整schema校验，若每个对象必须有整数`id`，还需增加字段约束。

真实适配器负责Requests/HTTPX调用、解码、超时和异常转换，业务层继续复用测试。不要用成功的FakeTransport实验声称网络链路已验证。

> [!question] 综合检查
> 把重试示例改成始终超时，或第一次就抛`ValueError`，分别调用和等待几次？

> [!answer]- 参考答案
> 默认3次尝试：始终超时调用3次、等待2次，最后保留异常原因抛失败；`ValueError`第一次就传播，等待0次。

> [!question] 综合检查
> 第二页返回第一页面的游标，你已经收到了不少记录，为什么不能直接返回这些记录并标记成功？

> [!answer]- 参考答案
> 当前没有达到接口规定的末页，数据可能缺失。应该报告循环及不完整状态，后续决定恢复或人工检查，不能用“有一些数据”代替“收集完成”。

## 参考资料

- [Requests Quickstart](https://requests.readthedocs.io/en/latest/user/quickstart/)与[Advanced Usage](https://requests.readthedocs.io/en/latest/user/advanced/)。
- [Requests API与异常](https://requests.readthedocs.io/en/latest/api/)及[证书路径处理源码](https://requests.readthedocs.io/en/latest/_modules/requests/adapters/)。
- [HTTPX客户端](https://www.python-httpx.org/advanced/clients/)、[四类超时](https://www.python-httpx.org/advanced/timeouts/)与[状态检查](https://www.python-httpx.org/quickstart/#response-status-codes)。
- [HTTP语义RFC 9110](https://www.rfc-editor.org/rfc/rfc9110)。

系统整理与概念查阅：[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与HTTP可靠通信知识笔记]]。
