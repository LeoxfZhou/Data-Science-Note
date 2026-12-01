---
title: FastAPI：从请求到可信的数据契约
status: published
created: 2026-10-14
tags:
  - engineering/api
  - c-teacher
version_scope: Python 3.11+；Pydantic v2；FastAPI接口按官方文档核对
---
# FastAPI：从请求到可信的数据契约

> [!note] 双层阅读
> 按概念查阅本主题：[API身份与后台任务知识笔记](<00-API%E8%BA%AB%E4%BB%BD%E4%B8%8E%E5%90%8E%E5%8F%B0%E4%BB%BB%E5%8A%A1%E7%9F%A5%E8%AF%86%E7%AC%94%E8%AE%B0.md>)。连续学习顺序为请求合同 → 身份与资源 → 流式响应 → 后台任务；完整推理服务实践保持独立用途。


你已经写好了一个评分函数：给它一组特征，它返回一个分数。在自己的Python程序里，调用它并不难。但现在，网页、手机或者另一个同事的程序也想使用它。它们不能直接访问你电脑里的Python变量，而且可能传来空列表、拼错字段，甚至把内部调试信息当成公开结果索要。

本篇要解决的就是：**怎样把一个函数变成其他程序能够正确调用、出错时也知道发生了什么的服务？**

先记住这条路：请求抵达 → 找到处理函数 → 取出并验证输入 → 执行业务 → 检查公开输出 → 返回响应。我们会沿一个评分接口走通，再处理文件上传和测试；不要求先学完整个网络工程。

> [!note] 学习位置
> 必要前置只有Python函数、字典、列表和基本类型提示。`list[float]`表示浮点数列表，但Python本身不会只因为这个注解就检查网络输入。
> 本篇先处理数据合同。类型正确不等于有权访问；身份验证和模型的加载、释放是后续服务链的职责。需要补HTTP传输细节时，可以看[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/03-HTTP客户端：会话、重试与完整下载|HTTP请求、会话与合规采集]]，不需要先通读才能开始。

## 1. 先让一个请求走完整条路

应用程序编程接口（Application Programming Interface, API）就是程序之间约定的调用方式。这里用超文本传输协议（Hypertext Transfer Protocol, HTTP）传递消息：调用方是客户端，提供评分的一方是服务端。

想象客户端寄来一个有明确字段的信封：

- 方法`POST`说明这次要提交数据执行操作。
- 路径`/scores`说明找评分功能。
- 请求头（Header）中的`Content-Type: application/json`说明正文按JSON解释。
- 请求体（Body）是`{"features": [2, 4], "threshold": 3}`。

服务器不能只回一句“处理过了”。它还要给状态码（Status Code）和响应体：例如`200`，以及`{"score": 3.0, "label": "pass"}`。这样客户端才知道调用成功，也知道怎样取出结果。

这里的评分规则故意很简单：求均值，再和阈值比较。它不是训练好的模型，目的是先看清服务边界；后面换成神经网络，接收和验证请求的职责仍然存在。

FastAPI负责把HTTP输入交给Python函数，并按声明验证、序列化结果。它遵循异步服务器网关接口（Asynchronous Server Gateway Interface, ASGI）；Uvicorn是负责监听端口、把网络请求交给这个应用的服务器。先区分两个对象：**框架组织应用逻辑，服务器把它接到网络上。**

下面用Pydantic这个数据验证库声明两份规则：`BaseModel`让类的字段声明成为可执行检查，`Field`补充长度等约束，`FiniteFloat`要求数字不能是NaN或无穷值。输入模型检查客户端交来的数据，输出模型限定公开结果。这样的字段结构与约束也叫数据模式（Schema）；它只描述数据合同，不证明内容真实或访问已获授权。

把下面代码保存为独立示例的`main.py`：

```python
import math
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

app = FastAPI(title="Review API", version="1.0.0")

class ScoreRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: list[FiniteFloat] = Field(min_length=1, max_length=20)
    threshold: FiniteFloat = 0.5

class ScoreResponse(BaseModel):
    score: FiniteFloat
    label: str

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}

@app.post("/scores", response_model=ScoreResponse)
def score(payload: ScoreRequest):
    # 先除后加减少直接求和的上溢风险，但浮点舍入下仍不能保证结果有限。
    size = len(payload.features)
    value = sum(item / size for item in payload.features)
    if not math.isfinite(value):
        raise HTTPException(422, "输入超出当前评分实现的数值范围")
    return {
        "score": value,
        "label": "pass" if value >= payload.threshold else "review",
        "debug_path": "internal-only",  # 不在公开响应模型中，不应发给客户端。
    }

# 状态变化：导入模块后注册两个路由，没有监听端口。
# 请求：POST /scores，JSON为 {"features": [2, 4], "threshold": 3}
# 期望响应：200，{"score": 3.0, "label": "pass"}，没有debug_path。
# features为空时预期422，score函数不会被调用。
```

先不用背每个类。输入模型`ScoreRequest`是进门检查，`score()`是业务，输出模型`ScoreResponse`决定哪些结果可以出门。**数据契约（Data Contract）**就是双方对字段、类型、边界以及失败形式的约定。它不只是文档，而是执行时也会检查的规则。

现在才启动服务：

```bash
uvicorn main:app --reload
# 副作用：在本地启动HTTP服务，默认地址为http://127.0.0.1:8000。
# main是可导入模块，app是其中的应用对象；需要先安装相应依赖。
# --reload用于开发时监听源码变化，不作为生产部署配置。
```

通常可以打开`/docs`查看交互文档，或读取`/openapi.json`中的接口描述。OpenAPI是描述HTTP接口的标准；这些文档由声明生成，不能证明程序满足业务或安全要求。

> [!question] 理解检查
> 如果函数定义好了，但没有启动Uvicorn，网页能直接调用它吗？如果`/docs`展示了正确字段，就证明接口安全吗？

> [!answer]- 参考答案
> 不能。定义应用只建立处理规则，还需要服务器接收网络请求。文档只能展示声明；对象权限、真实模型行为和错误处理仍需实现及测试。

### 从评分动作到可查询资源

假设评分结果需要留存，客户端之后还要查看编号7的结果。接口可以把评分记录当资源：`POST /scores`提交计算并创建记录，`GET /scores/7`读取该记录；若只是即时算一次、不保存，则本篇原来的POST评分也可以按其合同返回200。路径类似不代表两种业务合同相同，状态码也要跟着实际行为决定。

|客户端需要|请求示意|服务端必须解释的结果|
|---|---|---|
|创建并保存评分|POST /scores，提供features|创建成功可返回201、资源ID及位置|
|读取已保存评分|GET /scores/7|200返回公开表示；没有权限或不存在按策略拒绝|
|查询一批记录|GET /scores?limit=5|按授权范围返回有限记录，不因limit合法就允许看所有用户|

这叫按资源组织HTTP接口。常见的表述性状态转移（Representational State Transfer, REST）还包含客户端/服务端分离、无状态、缓存约定、统一接口和分层等约束，不是“URL写名词”或“用了FastAPI”就自动满足。无状态要求本次请求足以解释操作，而不是依赖服务端记住上一条请求选了哪个评分；服务端仍然可以保存评分资源。严格REST与服务端Session不是同一个设计合同，不能混称。[REST原始论述](https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)

OpenAPI可把这三个路径、输入字段、状态码和响应模型列成可读取的接口描述；它不会替我们保存评分、判断所有者或实现重试去重。资源设计决定业务含义，文档展示合同，执行与检查才落实合同。

## 2. 同一个请求中的数字，可能来自不同地方

评分已经能往返。接下来客户端要问：“查询编号7的评分记录，只取前5条解释，并把本次请求编号带回来。”如果所有参数都从JSON里找，就会漏掉路径、查询串和请求头。

路由（Route）是“HTTP方法和路径 → 处理函数”的对应关系。FastAPI根据路径中的占位符、参数类型和显式标记选择取值位置，不是看到某个参数名就随意搜索整个请求。

|参数放在哪里|客户端怎样提交|服务端怎样声明|得到什么|
|---|---|---|---|
|路径参数（Path Parameter）|`/items/7`|路径`{item_id}`及`Path(ge=1)`|验证后的整数7|
|查询参数（Query Parameter）|`?limit=5`|不在路径中的普通标量，或显式`Query()`|验证后的整数5|
|JSON请求体|`{"features":[2,4]}`|Pydantic模型参数|模型对象，不再是原始字节|
|请求头|`X-Request-ID: req-9`|`Header()`|字符串或约定的类型|
|Cookie|浏览器携带`session_id=...`|`Cookie()`|Cookie值；本身不证明身份|
|表单文件|Multipart上传文件|`File()`和`UploadFile`|字节或上传文件对象|

`Annotated[T, ...]`把“Python类型T”和“框架如何取值、验证”的额外说明放在一起。下面还是完整的独立小应用：

```python
from typing import Annotated
from fastapi import FastAPI, Header, Path, Query

app = FastAPI()

@app.get("/items/{item_id}")
def read_item(
    item_id: Annotated[int, Path(ge=1)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    x_request_id: Annotated[str | None, Header()] = None,
) -> dict[str, object]:
    return {"item_id": item_id, "limit": limit, "request_id": x_request_id}

# 请求：GET /items/7?limit=5，带请求头X-Request-ID: req-9。
# 期望响应：{"item_id": 7, "limit": 5, "request_id": "req-9"}。
# 不提供limit时取20；limit=0不合法，预期422，不会自动改成1。
# request_id只演示取值和回传；不得把它当用户身份或直接信任用于日志。
```

常用约束的功能要和输入位置一起记：`ge`、`le`限定数值上下界；`min_length`、`max_length`限定长度；`pattern`约束字符串模式。`Header(alias="X-Model-Version")`显式指定头名称；默认头名称映射通常会把参数里的下划线换成连字符。`include_in_schema=False`只隐藏文档项，**不隐藏真实接口，也不提供认证**。

### 路径匹配也有顺序

如果先写`/users/{user_id}`，字符串`me`可能被它当成普通用户ID。应把固定路径放在同类动态路径之前：

```python
from fastapi import FastAPI
app = FastAPI()

@app.get("/users/me")
def current_user():
    return {"user": "current"}

@app.get("/users/{user_id}")
def user_by_id(user_id: str):
    return {"user": user_id}

# 请求GET /users/me的期望结果：{"user": "current"}。
# 模块导入只注册规则，没有实际读取身份；current是教学占位值。
```

不要重复注册同一方法和路径来期待“两个函数都执行”。路由选择不是处理流水线；重名冲突还可能让文档描述和实际匹配变得难以判断。

> [!question] 理解检查
> 客户端把`limit`放进JSON，但接口只声明`Query()`，服务端会自动用它覆盖查询参数吗？

> [!answer]- 参考答案
> 不会按这种跨位置搜索规则取值。输入位置属于合同；应按查询串提交，或明确修改接口的请求体模型和测试。

## 3. 找到了输入，还不能直接交给模型

现在已经知道从哪里取值，但“拿到一个值”和“拿到可以计算的值”是两回事。客户端可能发来`"3"`、`0`、`null`或拼错的`topk`。Pydantic是执行数据验证并构造Python模型对象的库：它按照声明检查字段，必要时进行允许的转换，失败则产生验证错误。

普通Python注解不自动检查；Pydantic模型构造/验证才会执行相应检查。FastAPI把模型用于请求时，会在调用业务处理函数之前验证请求体。**不要把这句话扩展成“整个请求过程无副作用”**：中间件和部分依赖可能已经运行，所以昂贵或写入操作仍应放在清晰的验证、授权边界之后。

### 数字字符串能不能算数字：转换和严格模式

假设检索最多允许取20条结果。`"3"`可以被宽松规则转换成3，但0不能因为接近合法范围就自动变成1。

```python
from pydantic import BaseModel, Field, ValidationError

class SearchOptions(BaseModel):
    top_k: int = Field(default=5, ge=1, le=20)

print(SearchOptions(top_k="3").model_dump())  # 期望输出: {'top_k': 3}
print(SearchOptions.model_validate({"top_k": 3}, strict=True).top_k)
# 期望输出: 3

for payload, strict in [({"top_k": "3"}, True), ({"top_k": 0}, False)]:
    try:
        SearchOptions.model_validate(payload, strict=strict)
    except ValidationError as exc:
        print(exc.errors()[0]["type"])
# 后两行期望输出:
# int_type
# greater_than_equal
```

严格模式（Strict Mode）限制隐式转换，适合要求调用者准确提交类型的字段。`model_validate(..., strict=True)`只影响这一次验证；长期启用可在字段中加`strict=True`，或在模型中用`ConfigDict(strict=True)`。严格不等于“所有类型在所有输入渠道都完全不转换”：JSON没有原生日期对象，因此日期等类型的JSON与Python输入规则可能不同。

`model_dump()`导出模型为普通字典；`.dict()`是旧版风格接口，新代码优先用v2写法。普通`dataclass`不会仅凭注解自动执行这一套验证。

### 不提供和提供空值，不是同一件事

客户端完全没写一个字段，和写了`null`，表达的是不同状态。`str | None`只说允许空值，没有默认值时仍然必填。

```python
from pydantic import BaseModel, ConfigDict, Field, ValidationError

class RequestOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")
    explanation: str | None                # 必须提交，可明确传null。
    tags: list[str] = Field(default_factory=list)  # 每个实例得到独立列表。

print(RequestOptions(explanation=None).model_dump())
# 期望输出: {'explanation': None, 'tags': []}
try:
    RequestOptions()
except ValidationError as exc:
    print(exc.errors()[0]["type"])  # 期望输出: missing
try:
    RequestOptions(explanation=None, tagz=[])
except ValidationError as exc:
    print(exc.errors()[0]["type"])  # 期望输出: extra_forbidden
```

因此请求合同至少回答四个问题：字段在哪、什么类型、能否省略、允许什么边界。`extra="forbid"`能尽早暴露拼写错误；它不会判断一个合法`document_id`是否属于当前用户，也不会证明一个数值来自可靠传感器。

### 列表里的对象，也需要逐层约定

如果以后评分服务接受图片URL，不能只声明“一个列表”。列表长度决定单次工作量，每个元素也要有明确结构。

```python
from pydantic import BaseModel, Field, HttpUrl

class ImageInput(BaseModel):
    url: HttpUrl

class BatchRequest(BaseModel):
    images: list[ImageInput] = Field(min_length=1, max_length=8)

sample = BatchRequest(images=[{"url": "https://example.com/a.png"}])
print(str(sample.images[0].url))  # 期望输出: https://example.com/a.png
# 结果：列表元素已成为ImageInput对象；没有下载任何图片。
```

`HttpUrl`检查的是URL格式，不检查图片是否存在、能否安全访问。真正下载时还要限制协议、私网地址、重定向目标、超时、响应大小及实际解码内容，避免服务器端请求伪造（Server-Side Request Forgery, SSRF）：攻击者让你的服务器去请求本不该访问的内部地址。

模型数值还要考虑`NaN`和无穷值。第一节用`FiniteFloat`拒绝非有限输入，但有限输入参与复杂运算后仍可能溢出；输出校验或业务层还需检查计算结果，不能把输入合法当成数值稳定性的证明。

甚至均值也有这个边界：三个接近浮点最大值的数，数学上的均值仍应有限，但“每个先除以3，再逐项相加”可能因舍入得到无穷。第一节因此显式拒绝当前实现算不出的输入；这不是说数学问题无解，也不是完整的高精度均值算法。真实接口应根据业务量纲限制数值范围，并选择满足精度要求的计算方法。

把这些约束合在一起，下面是另一个明确的模型输入合同：2～20个特征、阈值0～1。这里的阈值是假定下游模型输出有界分数后的决策阈值，不是第一节任意均值的同一个取值范围。

```python
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: Annotated[list[FiniteFloat], Field(min_length=2, max_length=20)]
    threshold: Annotated[FiniteFloat, Field(ge=0.0, le=1.0)] = 0.5

sample = PredictionRequest(features=[1.2, 3.4])
print({"feature_count": len(sample.features), "threshold": sample.threshold})
# 期望输出: {'feature_count': 2, 'threshold': 0.5}
# 结果：完成输入模型验证，未调用模型；特征不足2个或阈值越界会抛ValidationError。
```

> [!question] 理解检查
> 文档编号7通过严格整数校验，图片URL也通过`HttpUrl`，为什么仍不能立即读取文档并下载图片？

> [!answer]- 参考答案
> 字段校验只证明格式和类型符合声明。文档还需要存在性、身份与对象权限检查；URL还需要网络目标和内容安全检查。两者都不能靠Schema代替授权或外部事实验证。

## 4. 输入合法，输出也不该原样发出去

业务函数常拿到比客户端更多的信息：模型文件路径、数据库主键、密码哈希、调试堆栈。把整个字典返回，功能可能“能用”，却已经泄漏内部信息。

响应模型（Response Model）是公开输出的白名单。FastAPI据此验证、序列化和过滤普通返回值；返回结构不符合合同属于服务端实现问题，不应该把错误形状悄悄交给客户端。它不会自动证明“返回的是这个用户有权看的记录”。

第一节已经看到`debug_path`被过滤。另一个值得单独看的边界是注册：输入必须带密码，公开输出却绝不能带密码，因此不要强行共用输入输出模型。

```python
from fastapi import FastAPI, status
from pydantic import BaseModel

app = FastAPI()

class UserCreate(BaseModel):
    username: str
    password: str

class UserPublic(BaseModel):
    username: str

@app.post("/users", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate):
    # 只演示响应过滤，不实现注册、存储或密码哈希；不可当作生产注册接口。
    return {"username": payload.username, "password_hash": "internal-only"}

# 请求JSON：{"username":"mei","password":"demo-only"}
# 期望响应：201，{"username":"mei"}；没有password或password_hash。
```

这里201演示创建型接口的响应合同；真实注册必须先安全完成创建。若只是即时计算一个分数、不创建持久资源，200通常更贴切。

显式`response_model`优先于函数的返回类型声明参与响应模型处理。直接返回`Response`子类或流式内容时，不能假定它们经过同样的自动过滤；这是你自己构造响应的边界，需要自己维护公开内容和格式。不要为了消除报错就随意设置`response_model=None`。

### 更新一部分，为什么会误删另一部分

类似的“不能原样全发”也出现在更新操作。客户端只想把价格30改成28。如果把默认的`name=None`也写回去，就会把原来的名字清掉。

```python
from pydantic import BaseModel

class ItemPatch(BaseModel):
    name: str | None = None
    price: float | None = None

stored = {"name": "book", "price": 30.0}
patch = ItemPatch(price=28.0)
updated = {**stored, **patch.model_dump(exclude_unset=True)}
print(updated)  # 期望输出: {'name': 'book', 'price': 28.0}
print(ItemPatch(name=None).model_dump(exclude_unset=True))
# 期望输出: {'name': None}；明确传入None不等于未提供。
```

`exclude_unset=True`只导出明确设置的字段。是否允许清空名字、价格能否为负，仍需业务规则；这个示例只演示“没传”和“传了空值”的区别。

> [!question] 理解检查
> 返回模型过滤掉密码哈希，但服务拿错了另一位用户的订单，这个响应安全吗？

> [!answer]- 参考答案
> 不安全。输出字段白名单防止多余字段泄漏，不能修复选错对象。查询和写入都要绑定经过验证的身份与对象权限。

## 5. 成功、失败和重试，需要双方说同一种话

客户端提交空列表时，是它违反合同；模型暂时未加载时，是服务不能完成请求；合法查询没找到任何匹配项，则可能是正常结果。三种情况如果都返回`200 + success=false`，客户端和监控很难区分下一步该做什么。

|状态|表达什么|调用方下一步判断|
|---|---|---|
|200|该操作正常完成；查询结果可以为空|继续使用业务结果，仍核对业务合同|
|201|已创建资源|按接口取得新资源标识或位置|
|204|成功但无响应体|不要强行把空正文解析为JSON|
|400|请求整体无效|修正请求；并非所有解析错误都固定用这个码|
|401|凭据缺少或无效|获取/更新有效凭据；认证方案通常配合`WWW-Authenticate`|
|403|已知身份无权执行|调整授权，不靠重复请求解决|
|404|资源不存在，或策略不暴露其存在|检查标识；不要据此绕过访问控制|
|409|与当前资源状态冲突|重新读取状态，按业务处理冲突|
|422|FastAPI默认的请求验证失败|看具体字段错误并修正|
|429|超过服务限流|按服务合同和重试时间退避，不能立即轰炸|
|503|依赖/模型等暂不可用|在时间预算、幂等条件允许时有限重试|

4xx不等于绝不重试，429就是常见反例；5xx也不等于放心重试。幂等（Idempotency）指重复同一操作和执行一次对目标状态有相同预期影响，不要求每次返回相同字节。

|方法|通常表达的操作|重复调用边界|
|---|---|---|
|GET|读取|应遵守安全读取语义，不借查询修改业务状态|
|POST|提交、创建或触发操作|协议不保证幂等；具体服务可实现幂等合同|
|PUT|替换指定资源|应按幂等语义设计|
|PATCH|部分修改|“设价格为28”可幂等，“价格加1”则不是|
|DELETE|删除指定资源|删除效果应幂等；第二次返回404不必然破坏幂等性|

不要按“有没有Body”选择方法；GET正文的工具和代理兼容性存在限制，查询条件通常放查询参数。写入接口响应丢失时，客户端未必知道服务是否已经执行。幂等键必须配合服务端去重、内容一致性和并发控制，不能只在Header塞一个随机ID就宣布安全。

### 报错要可判断，但不能顺手泄漏内部内容

`HTTPException`让处理函数提前结束，并生成约定的HTTP错误。`detail`既可以是字符串，也可以是可序列化结构。客户端应该依赖稳定错误代码，不依赖可能改写的中文句子。

```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()
ITEMS = {"a": {"name": "apple"}}

class ErrorBody(BaseModel):
    code: str
    message: str

@app.get("/items/{item_id}")
def read_item(item_id: str):
    item = ITEMS.get(item_id)
    if item is None:
        error = ErrorBody(code="ITEM_NOT_FOUND", message="item 不存在")
        raise HTTPException(status_code=404, detail=error.model_dump())
    return item

# GET /items/missing的期望响应：404，
# {"detail": {"code": "ITEM_NOT_FOUND", "message": "item 不存在"}}。
# 本段未发请求；不会向客户端回传堆栈、内部路径或原始敏感请求。
```

定义`ErrorBody`不意味着所有框架错误自动采用同一格式。若用自定义异常处理器统一默认验证错误，文档、客户端和测试都要同步；响应模型的服务端错误也不能混成客户端422。

生产日志不能直接记录完整请求体或把所有异常原文返回给用户：输入可能含密码、令牌和个人资料。对于已经发出响应头的流式接口，中途失败不能再把200改成500，必须另有应用事件或未完成状态；后续流式篇会专门展开。

> [!question] 理解检查
> 删除第一次返回204，第二次返回404，能只因为状态码不同就说它不幂等吗？合法搜索得到空数组，应不应该一律返回500？

> [!answer]- 参考答案
> 不能。幂等看重复操作对目标状态的影响，不要求响应相同。合法搜索无匹配通常是正常的200加空结果；服务崩溃才是另一种失败。

## 6. 当输入变成文件：先把字节变成可信记录

评分服务可以接受JSON，但批量材料可能来自文件。多部分表单（Multipart Form Data）用于在一个请求里传文件及表单字段；处理上传通常需要`python-multipart`依赖。

`UploadFile`提供文件名、客户端声明的内容类型以及可读取的文件对象；底层可从内存暂存转向临时磁盘。它不是“安全文件证书”。文件名、后缀和MIME内容类型都可能由客户端伪造。

先看图片入口：字节大小限制保护读取资源，实际解码才验证内容确实是图片。

```python
from typing import Annotated
from fastapi import FastAPI, File, HTTPException, UploadFile

app = FastAPI()
MAX_BYTES = 2 * 1024 * 1024

@app.post("/images")
async def upload_image(file: Annotated[UploadFile, File()]):
    try:
        if file.content_type not in {"image/png", "image/jpeg"}:
            raise HTTPException(415, "只接受 PNG 或 JPEG")
        content = await file.read(MAX_BYTES + 1)
        if len(content) > MAX_BYTES:
            raise HTTPException(413, "文件超过 2 MiB")
        # 这里只演示上传入口；真正用于模型前还须解码、检查格式/像素/宽高。
        return {"filename": file.filename, "size": len(content)}
    finally:
        await file.close()  # 成功和异常都释放本例持有的上传资源。

# 定义结果：注册/images；本段未执行上传。
# 期望：不接受的声明类型415，读取超限413，否则返回文件名和字节数。
# 该“否则”不代表已经证明图像真实、安全或推理成功。
```

`MAX_BYTES + 1`是为了区分“恰好上限”和“至少超过一字节”。但它只限制本次应用读取量，不能阻止框架在进入路由前已经接收和暂存大请求。入口代理/服务器还需上传时间、请求体大小、临时磁盘、并发限制。大文件更适合受控流式处理或对象存储上传流程。

文件名不能直接拼接服务器路径；压缩图还需像素总量限制，压缩包要检查解压倍率。上传成功和推理成功是不同阶段，错误应分别定位。

### 同一种“文本”，三种文件格式怎样归一

下一步接收TXT、JSONL和CSV。不要让解析器猜。先定合同：TXT每个非空行一条文本；JSONL每个非空行一个含字符串`text`的对象；CSV有且只有一个`text`列。

三种入口最后都变成字符串列表，然后做相同的空白归一、精确去重和统计。这个例子选择**坏记录整批拒绝**，不是悄悄跳过。为了独立验证数据规则，先写不依赖HTTP的纯函数：

```python
import csv
import json
from io import StringIO

def analyze_text(payload: bytes, kind: str) -> dict:
    if kind not in {"txt", "jsonl", "csv"}:
        raise ValueError("unsupported format")
    if len(payload) > 2 * 1024 * 1024:
        raise ValueError("file too large")
    # 不用errors="ignore"丢弃坏字节；否则输入损坏会被伪装成解析成功。
    text = payload.decode("utf-8")
    rows = []
    if kind == "csv":
        reader = csv.DictReader(StringIO(text, newline=""), strict=True)
        if reader.fieldnames != ["text"]:
            raise ValueError("CSV requires exactly one text column")
        for row in reader:
            if None in row or row["text"] is None:
                raise ValueError("CSV row has incorrect column count")
            rows.append(row["text"])
    else:
        for number, line in enumerate(text.splitlines(), 1):
            if not line.strip():
                continue  # 空白物理行不算记录；对象里的空白text则要拒绝。
            if kind == "txt":
                rows.append(line)
            else:
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(f"invalid JSONL at line {number}") from exc
                if not isinstance(record, dict):
                    raise ValueError(f"expected object at line {number}")
                rows.append(record.get("text"))
    if not rows:
        raise ValueError("no records")
    clean = []
    for value in rows:
        if not isinstance(value, str) or not value.strip():
            raise ValueError("text must be a non-empty string")
        clean.append(" ".join(value.split()))
    unique = list(dict.fromkeys(clean))  # 保留首次出现顺序，不是语义去重。
    return {"records": len(clean), "unique": len(unique), "texts": unique}

print(analyze_text(b"A  B\nA B\nC\n", "txt"))
# 输出: {'records': 3, 'unique': 2, 'texts': ['A B', 'C']}
print(analyze_text(b'{"text":"A"}\n{"text":"A"}\n', "jsonl"))
# 输出: {'records': 2, 'unique': 1, 'texts': ['A']}
print(analyze_text(b'text\n"A, B"\n', "csv"))
# 输出: {'records': 1, 'unique': 1, 'texts': ['A, B']}
```

现在数据流已经看得见：字节 → UTF-8文本 → 按格式解析的记录 → 字段校验 → 清洗后列表 → 首次出现顺序去重 → 统计对象。CSV的引号和字段内换行交给CSV解析器，不能按逗号或每个物理行手工拆开。

把下面代码接在**同一文件的`analyze_text`定义之后**，才把它连到HTTP：

```python
from typing import Annotated, Literal
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

app = FastAPI()

class TextReport(BaseModel):
    records: int
    unique: int
    texts: list[str]

@app.post("/texts", response_model=TextReport)
def upload_text(
    file: Annotated[UploadFile, File()],
    kind: Annotated[Literal["txt", "jsonl", "csv"], Query()],
):
    try:
        # 同步路由可在线程池执行；使用底层同步文件接口，不阻塞事件循环。
        payload = file.file.read(2 * 1024 * 1024 + 1)
        if len(payload) > 2 * 1024 * 1024:
            raise HTTPException(413, "file too large")
        try:
            return analyze_text(payload, kind)
        except UnicodeDecodeError as exc:
            raise HTTPException(422, "expected UTF-8") from exc
        except (ValueError, csv.Error) as exc:
            raise HTTPException(422, "invalid text file") from exc
    finally:
        file.file.close()

# 定义结果：POST /texts?kind=txt接收Multipart文件。
# 正常返回TextReport JSON；超限413，编码/内容错误422；错误不回传坏行或堆栈。
# 本段未启动服务；需要FastAPI/Pydantic/python-multipart及前面的analyze_text。
```

路由只负责传输、受限读取、错误映射和关闭文件；纯函数负责数据规则。这种分工让错误不再全被叫成“接口坏了”。注意线程池也有限，清洗会改变原空白，不适合必须保留排版的材料；返回全部文本只适合小样本，生产场景应按隐私和响应体预算改成摘要或存储标识。

> [!question] 理解检查
> TXT例子输出`records=3, unique=2`，为什么不是读到第三行就直接记为第3条唯一记录？如果JSONL一行坏了，本例能否保留其他行继续成功？

> [!answer]- 参考答案
> 先清洗，再按清洗后的精确文本去重，所以`A  B`和`A B`变成同一条；行数不等于唯一数。本例合同是整批拒绝坏记录，不能偷偷改成跳过，否则统计含义和调用方预期会变。

## 7. 能正确处理一个请求，还要避免它堵住别人

如果评分函数要等待远端模型两秒，服务能否趁等待处理另一个用户？异步（Asynchronous）让程序在可等待的操作期间把执行机会交给其他任务；事件循环（Event Loop）负责调度这些协作任务。它不是把任何计算都自动放到后台的魔法。

FastAPI调用普通`def`路由或同步依赖时可以使用线程池；直接由你的`async def`函数调用的普通辅助函数，不会仅因为它是`def`就被自动搬到线程池。

```python
import asyncio
from fastapi import FastAPI

app = FastAPI()

@app.get("/remote-metadata")
async def remote_metadata():
    await asyncio.sleep(0.01)  # 模拟可让出执行机会的等待，不是模型计算。
    return {"status": "received"}

@app.post("/cpu-prediction")
def cpu_prediction():
    # 同步入口由框架在线程池调用；这里只返回占位结果，没有执行真实推理。
    return {"label": "example"}

# 定义结果：注册两个端点；期望响应分别包含status或label。
# 没有实测并发/吞吐；线程池不证明模型线程安全或GPU资源充足。
```

选择顺序是：先看调用的库能否真正`await`，再选函数形式。同步网络SDK通常用同步路由或显式执行器隔离；长CPU计算可能需要进程或任务队列；共享GPU需要并发上限、批处理和显存预算。队列、线程和进程都有容量，不是无限缓冲区。

在异步函数里调用`time.sleep()`或同步长推理，会阻塞当前事件循环线程。超时停止等待也不等于后台计算已经停下，取消和资源释放还需具体运行时支持。

> [!question] 理解检查
> 把`def predict()`改名为`async def predict()`，内部仍直接调用同步模型，为什么吞吐不一定提升，甚至其他请求也变慢？

> [!answer]- 参考答案
> 改关键字没有产生可让出控制权的等待，同步计算仍占住事件循环线程。要按库的执行方式安排线程/进程/模型服务，并限制并发，而不是只改函数声明。

## 8. 用测试证明合同，而不是只看一次200

测试客户端（TestClient）能在同一进程里向应用构造请求，不需要先监听真实网络端口。我们先换成一个更容易核对的求和函数，专门测试“正常请求抵达业务，空列表在业务前被拒绝”。这与前面的评分示例作用不同：这里要观察业务调用次数。

```python
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field

app = FastAPI()
calls = []

class SumRequest(BaseModel):
    values: list[int] = Field(min_length=1)

@app.post("/sum")
def calculate_sum(payload: SumRequest):
    calls.append(tuple(payload.values))
    return {"total": sum(payload.values)}

def test_contract():
    calls.clear()
    with TestClient(app) as client:
        good = client.post("/sum", json={"values": [2, 3]})
        assert good.status_code == 200
        assert good.json() == {"total": 5}
        bad = client.post("/sum", json={"values": []})
        assert bad.status_code == 422
    assert calls == [(2, 3)]  # 还证明被拒绝的请求没有进入这个业务函数。

# 定义结果：pytest可发现test_contract；运行成功时该测试通过。
# 本段没有调用测试；不同测试要隔离全局calls，不能把它用作生产状态存储。
```

还要测试缺字段、类型错误、边界值、未知资源、敏感字段过滤和依赖失败。文件纯函数应覆盖三种合法格式、空文件、坏UTF-8、JSONL非对象/坏JSON、CSV错列、空白字段、重复记录和超限文件。

“模拟外部服务的返回”（Mock）只能证明代码在这些模拟条件下怎样响应。若你模拟返回`{"text":"ok"}`，实际SDK却返回对象中的`message.content`，测试通过也不能证明真实集成正确。替身需覆盖输入参数、返回结构和异常；供应商合同还要用脱敏真实样本或受控集成测试核对。

```python
from unittest.mock import Mock

def extract_text(client):
    response = client.generate(prompt="demo")
    return response["message"]["content"]

client = Mock()
client.generate.return_value = {"message": {"content": "ok"}}
print(extract_text(client))  # 输出: ok
client.generate.assert_called_once_with(prompt="demo")
client.generate.side_effect = TimeoutError("demo timeout")
try:
    extract_text(client)
except TimeoutError:
    print("timeout")  # 输出: timeout
# 结果：验证自定义client合同及异常传播；generate不是某厂商SDK的通用接口。
```

接口测试也不能替代真实服务器、代理、TLS、多进程和浏览器流式验证。尤其不能只断言200：返回另一位用户的数据也可能是200；没有错误写入、没有调用未授权模型，往往和返回值一样重要。

## 9. 把合同迁移到一个批量评分任务

现在自己实现`POST /scores`的批量版：输入1～32行特征，每行恰好3个有限浮点数；阈值在`[0,1]`；每行输出`label`、`score`，以及统一`model_version`。这里要求分数在`[0,1]`，因此不要未经变换就沿用第一节的任意均值当概率。

你的实现应能让另一个人只看模型和测试，就回答输入形状、公开输出和失败边界：

1. 输入与输出分开建模，拒绝额外字段。
2. 空批次、超过32行、每行列数不对、阈值越界或非有限值都明确拒绝。
3. 正常批次和最大批次能工作；输出条数与输入行数一致，顺序不乱。
4. 内部结果即使增加`model_path`，公开响应也不能出现这个字段。
5. 测试正常、最大批次、错误形状、过滤内部字段；说明为什么选择`def`或`async def`。
6. 在OpenAPI里核对实际输入输出Schema，但不用文档展示代替测试。

> [!question] 综合检查
> 所有输入类型都合法，但一次请求带来百万行，为什么仍可能是不合格接口？

> [!answer]- 参考答案
> 类型约束和资源预算是两层边界。合法的超大输入仍能耗尽内存、计算和队列；需要批量上限、入口字节限制及容量控制，不能只检查每个元素的类型。

> [!question] 综合检查
> 模型预测成功，但返回模型验证失败，应把它解释成“客户端请求不合法”吗？

> [!answer]- 参考答案
> 通常不应。输入已被接受，服务端却没生成自己声明的输出，是服务实现或依赖结果的问题。应定位失败并避免回传内部数据，而不是用422责怪调用方。

## 参考与验证边界

- [FastAPI：请求体](https://fastapi.tiangolo.com/tutorial/body/)、[响应模型](https://fastapi.tiangolo.com/tutorial/response-model/)、[异常](https://fastapi.tiangolo.com/tutorial/handling-errors/)、[文件上传](https://fastapi.tiangolo.com/tutorial/request-files/)。
- [Pydantic：严格模式](https://docs.pydantic.dev/latest/concepts/strict_mode/)、[模型与导出](https://docs.pydantic.dev/latest/concepts/models/)。
- [FastAPI：异步与线程池边界](https://fastapi.tiangolo.com/async/)、[测试](https://fastapi.tiangolo.com/tutorial/testing/)。

> [!note] 验证层级
> 2026-10-14已执行文本解析和Mock纯Python例子，核对11项文本错误/边界断言；另实际执行5段独立Pydantic示例，输出与注释一致。均值处理函数用明确的HTTP异常替身核对正常与上溢分支，不冒充响应序列化测试。全部Python代码通过AST；捆绑环境使用Pydantic 2.13.5，但缺少FastAPI和HTTPX，未启动服务或运行TestClient。网络部署、代理、真实模型与并发压力未验证。
