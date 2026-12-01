---
title: "FastAPI、Flask、ONNX 与模型部署速查表（FastAPI, Flask, ONNX, and Model Deployment Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - engineering/deployment
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "FastAPI 0.115+；Flask 3.x；ONNX/ONNX Runtime 当前稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-10-12
verified_at: 2026-09-26
---
# FastAPI、Flask、ONNX 与模型部署速查表（FastAPI, Flask, ONNX, and Model Deployment Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
服务启动时一次加载模型，单请求只做验证、预处理、批处理调度、推理和后处理。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级依赖后应重新运行示例与测试。
## 2. 包级安装与导入索引（Package Installation and Import Index）
### 2.1 FastAPI、Uvicorn 与 Pydantic（FastAPI, Uvicorn, and Pydantic）
- **安装包（Distribution）**：`fastapi`、`uvicorn`、`pydantic`；表单和文件上传另需 `python-multipart`。
- **导入模块（Import Module）**：`fastapi`、`uvicorn`、`pydantic`；`python-multipart` 由 Starlette/FastAPI 间接使用，一般不直接导入。
- **安装命令（Installation）**：`python -m pip install -U fastapi 'uvicorn[standard]' pydantic python-multipart`。
- **用途（Purpose）**：FastAPI 提供 ASGI 路由与 OpenAPI，Uvicorn 运行 ASGI 应用，Pydantic 验证输入输出模型。
- **正式笔记（Detailed Note）**：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 请求、响应与数据契约]]、[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 依赖、安全、路由与测试]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|应用|`FastAPI(lifespan=...)`|返回 ASGI 应用|
|数据模型|`class Input(BaseModel): ...`|定义验证与序列化 schema|
|文件上传|`UploadFile` / `File(...)`|解析 multipart 流；需要 `python-multipart`|
|启动服务|`uvicorn module:app --host ... --port ...`|启动常驻 ASGI 服务|

```python
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

class Item(BaseModel):
    value: int

app = FastAPI()

@app.post("/double")
def double(item: Item) -> dict[str, int]:
    return {"result": item.value * 2}

response = TestClient(app).post("/double", json={"value": 3})
print(response.status_code, response.json())  # 输出: 200 {'result': 6}
```
```bash
uvicorn module_name:app --host 0.0.0.0 --port 8000
# 启动常驻网络服务；生产环境需配置进程管理、超时、访问日志和反向代理。
```
```python
import multipart

print(isinstance(multipart.__version__, str))  # 输出: True
# FastAPI 接收 Form 或 UploadFile 时会检查该依赖；不需要在路由代码中直接导入。
```
### 2.2 Flask（Flask）
- **安装包（Distribution）**：`Flask`。
- **导入模块（Import Module）**：`flask`。
- **安装命令（Installation）**：`python -m pip install -U Flask`。
- **用途（Purpose）**：轻量 WSGI Web 应用、路由、请求与响应处理。
- **正式笔记（Detailed Note）**：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API与跨语言服务/01-Flask图像推理服务模板|Flask 机器学习推理服务模板]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|应用|`Flask(__name__)`|返回 WSGI 应用|
|注册路由|`@app.get(path)` / `@app.post(path)`|原地更新路由表|
|JSON 请求|`request.get_json()`|返回 Python 对象或错误响应|
|JSON 响应|`jsonify(data)`|返回带 JSON MIME 类型的 Response|

```python
from flask import Flask

app = Flask(__name__)

@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}

with app.test_client() as client:
    response = client.get("/health")
    print(response.status_code, response.get_json())  # 输出: 200 {'ok': True}
```
### 2.3 ONNX 与 ONNX Runtime（ONNX and ONNX Runtime）
- **安装包（Distribution）**：`onnx`；CPU 推理为 `onnxruntime`，GPU 推理通常为 `onnxruntime-gpu`，同一环境避免同时安装 CPU/GPU 变体。
- **导入模块（Import Module）**：`onnx`、`onnxruntime`（惯例别名 `ort`）。
- **安装命令（Installation）**：`python -m pip install -U onnx onnxruntime`；GPU 版本按官方兼容矩阵安装。
- **用途（Purpose）**：ONNX 定义和校验模型图，ONNX Runtime 负责跨平台推理。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/01-模型制品与ONNX：从导出到数值验收]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|读取模型|`onnx.load(path)`|读取文件并返回 ModelProto|
|校验模型|`onnx.checker.check_model(model)`|成功返回 `None`，无效模型抛异常|
|创建会话|`ort.InferenceSession(path, providers=[...])`|加载模型并返回推理会话|
|输入信息|`session.get_inputs()`|返回输入 NodeArg 列表|
|执行推理|`session.run(output_names, feeds)`|返回 NumPy 数组列表|
|可用执行器|`ort.get_available_providers()`|返回当前环境 Provider 名称列表|

```python
import onnx
import onnxruntime as ort

print(isinstance(onnx.__version__, str))  # 输出: True
print(isinstance(ort.get_available_providers(), list))  # 输出: True
# InferenceSession 会读取模型文件；Provider 可用性取决于安装包、系统和硬件。
```
### 2.4 Core ML Tools（Core ML Tools）
- **安装包（Distribution）**：`coremltools`。
- **导入模块（Import Module）**：`coremltools`，惯例别名为 `ct`。
- **安装命令（Installation）**：`python -m pip install -U coremltools`；受支持的 Python、macOS 与模型前端版本必须按官方矩阵核对。
- **用途（Purpose）**：把 PyTorch/TensorFlow 模型转换为 Apple Core ML 格式并检查模型规格。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/03-YOLOv5训练到部署的一致性验证|09-YOLOv5 架构、训练与部署边界（YOLOv5 Architecture, Training, and Deployment）]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|转换|`ct.convert(model, inputs=..., convert_to='mlprogram')`|返回 MLModel；执行模型转换|
|加载|`ct.models.MLModel(path)`|读取 Core ML 模型并返回对象|
|保存|`model.save(path)`|写 `.mlpackage` 或 `.mlmodel`|
|预测|`model.predict(inputs)`|在支持的平台返回输出字典|

```python
import coremltools as ct

print(isinstance(ct.__version__, str))  # 输出: True
# ct.convert(...) 会加载并转换模型，可能占用大量内存并写出 .mlpackage/.mlmodel。
```
### 2.5 texttable 命令行表格（texttable Console Tables）
- **安装包（Distribution）**：`texttable`。正式来源中的 `text-table` 写法不是当前常用安装名，速查表使用可核验的 PyPI 名称。
- **导入模块（Import Module）**：`texttable`。
- **安装命令（Installation）**：`python -m pip install -U texttable`。
- **用途（Purpose）**：在终端输出纯文本表格，某些模型导出/检查脚本将其作为辅助依赖。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/03-YOLOv5训练到部署的一致性验证|09-YOLOv5 架构、训练与部署边界（YOLOv5 Architecture, Training, and Deployment）]]。

```python
from texttable import Texttable

table = Texttable()
table.add_rows([["name", "value"], ["loss", 0.2]])
print("loss" in table.draw())  # 输出: True
```
## FastAPI 接口（FastAPI APIs）
类型注解和 Pydantic 模型同时生成验证与 OpenAPI schema。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|应用|`app=FastAPI(lifespan=lifespan)`|返回 ASGI 应用|
|GET|`@app.get('/health')`|注册路由|
|POST|`@app.post('/predict',response_model=Output)`|注册并验证响应|
|请求体|`payload: InputModel`|解析并验证 JSON|
|路径参数|`item_id:int`|验证 URL 路径值|
|查询参数|`limit:int=Query(10,ge=1,le=100)`|验证查询值|
|依赖|`Depends(get_service)`|注入请求依赖|
|错误|`raise HTTPException(status_code=400,detail=...)`|返回结构化 HTTP 错误|
|上传|`UploadFile`|返回流式临时文件接口|
|测试|`TestClient(app)`|返回同步测试客户端|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。

### 组合示例（Combined Example）
```python
from fastapi import FastAPI
from fastapi.testclient import TestClient
app=FastAPI()
@app.get("/health")
def health(): return {"ok":True}
r=TestClient(app).get("/health")
print(r.status_code,r.json())
# 期望输出:
# 200 {'ok': True}
```
### 严格输入与业务约束（Strict Input）

`Field(strict=True)` 约束字段的类型转换；`ge`/`le` 约束数值范围，二者不是同一件事。普通 Python 注解不执行相同校验，校验通过也不代表授权通过。

```python
from pydantic import BaseModel, Field, ValidationError

class Query(BaseModel):
    top_k: int = Field(default=5, strict=True, ge=1, le=20)

print(Query(top_k=3).model_dump())  # 输出: {'top_k': 3}
try:
    Query(top_k="3")
except ValidationError as exc:
    print(exc.errors()[0]["type"])  # 输出: int_type
# Pydantic v2 示例；严格模式的不同输入类型规则不能泛化为“从不转换”。
```

详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/01-FastAPI：从请求到可信的数据契约#数字字符串能不能算数字：转换和严格模式|宽松转换与严格验证]]。

## 密码与流式响应入口（Passwords and Streaming）

- 密码验证保存带算法参数和盐的完整哈希，不保存可还原的明文。`pwdlib` 提供哈希、验证与升级接口；升级保存还要防止覆盖并发密码重置。详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/02-身份与资源：依赖注入、授权和生命周期#4. 密码不是拿来解密的：保存验证材料|密码验证与升级]]。
- SSE 是服务端持续推送文本事件的格式。应用先把事件编码为 `event`、`data` 和结束空行，再交给流式响应发送；HTTP 200 不等于生成完成。详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/03-流式响应：从增量文字到可靠结束#4. 把事件交给FastAPI，再让浏览器接收|SSE 编码、接收与终止]]。

> [!question] 理解检查
> SSE 连接断开且没有收到应用约定的完成事件，可以把已收到的半段文字标记为成功吗？

> [!answer]- 参考答案
> 不可以。连接结束只说明传输停止，应按协议判定未完成或失败；是否重连和重放还需单独设计，不能把 EOF 当作成功。

## Cookie写入与浏览器请求边界

|遇到的问题|先核对|不能当作修复|
|---|---|---|
|跨源请求没有Cookie|Fetch credentials、Cookie作用域/SameSite、浏览器政策|仅增加CORS响应头|
|已有Cookie却仍401|会话有效期、撤销、服务端验证|把来源改成通配|
|写请求返回403|CSRF令牌/来源及资源授权分别检查|看到登录成功就跳过校验|
|允许CSRF自定义头仍失败|预检和实际服务端令牌验证是两关|把预检成功当写入授权|
|取消请求后结果未知|查询操作状态，按同一业务键恢复|认定后端已回滚再新建请求键|

同步令牌须绑定当前会话、显式回传并在副作用前验证，不放URL/日志；SameSite、HttpOnly与POST各有职责，不能替代完整防护。详细过程及拒绝用例：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/02-身份与资源：依赖注入、授权和生命周期#7.2 浏览器自动带来身份，为什么还要检查写入意图|Cookie会话与CSRF]]。

## 异步任务、幂等与恢复（Async Jobs, Idempotency, and Recovery）
长时间解析或推理可先返回 `202 + job_id`，由持久后台任务完成；202 只表示接受处理，不代表成功或人工审核通过。Python 的 `async` 本身不提供重启恢复。

|对象或控制点|输入与职责|输出、状态与边界|
|---|---|---|
|任务 ID|标识已经建立的任务|查询状态仍检查用户对任务的访问权限|
|幂等键（Idempotency Key）|限定业务范围内，同一次提交的稳定键|同键同内容返回原任务；同键不同内容返回冲突|
|数据库唯一约束|保护并发提交和唯一业务结果|进程内字典不能替代多工作进程间的约束|
|Outbox|业务事务内同时写任务和待发送事件|投递器可补发；可能重复发送，消费端仍须幂等|
|租约与执行令牌|限定当前执行者的有效资格|提交结果时核对令牌，拒绝恢复后的旧执行者覆盖|
|审核版本|提交 expected_version|当前版本变化则返回冲突，不能把旧确认套到新结果|

```text
submit(scope, key, payload_hash):
    authenticate_and_authorize(scope)
    if existing(scope, key):
        return old_job_id if same_payload else conflict_409
    transaction:
        insert_job_with_unique_key()
        insert_outbox_event()
    return accepted_202_with_job_id
# 英文伪代码，非某个框架的可直接调用 API。
# 结果：同一业务提交只建立一个任务；并发冲突由事务与唯一约束处理。
# 队列投递仍可能重复，结果提交还需唯一约束、状态与执行令牌检查。
```

排查顺序：原任务是否存在 → 消息是否投递 → 当前谁有执行资格 → 结果是否已入库 → 消息是否已确认。结果入库后、消息确认前退出是必须测试的重复执行窗口。临时服务故障有限重试并退避；输入损坏或越权不靠重试解决。Outbox 不会让对象存储与数据库自动组成一个事务，上传成功但登记失败的对象需要对账。

> [!question] 理解检查
> 为什么用了消息队列还要数据库幂等约束？

> [!answer]- 参考答案
> 结果提交与消息确认之间可能退出，消息重投后任务再次执行。队列传递消息，数据库约束保护业务结果；两者职责不同。

项目中的完整数据流与失败推演：[[Work/04-项目（Projects）/Fire Project/01-项目表达与复盘（Project Presentation and Retrospective）#9. 异步任务、幂等和故障恢复|Fire Project 异步任务与恢复]]。

通用发布边界：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位#6.2 迟到 Worker 为什么不能复活已删除文档（Stale Worker Protection）|版本化发布与删除防复活]]。

故障实验：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复#5. 把“还欠一次发送”与任务一起保存|Outbox]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复#6. 旧Worker醒来，为什么不能覆盖新结果|状态转换与执行代次]]；验收设计：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/02-身份与资源：依赖注入、授权和生命周期#8. 用测试证明“拒绝发生在副作用之前”|集成测试矩阵]]。

## Flask 与服务生命周期（Flask and Lifecycle）
Flask 核心轻量，验证、schema 和依赖管理需自行组合。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|应用|`app=Flask(__name__)`|返回 WSGI 应用|
|路由|`@app.get('/health')`|注册视图|
|JSON 请求|`request.get_json()`|返回 Python 对象或错误|
|JSON 响应|`jsonify(result)`|返回 Response|
|错误处理|`@app.errorhandler(ExceptionType)`|注册错误转换|
|应用配置|`app.config.from_prefixed_env()`|从前缀环境变量加载|
|请求上下文|`g.model`|保存单请求状态|
|测试客户端|`app.test_client()`|返回测试客户端|
|Gunicorn|`gunicorn 'package:create_app()' -w 4`|启动多 worker 服务|
|健康检查|`区分 liveness/readiness`|返回进程/依赖可用性|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。

### 组合示例（Combined Example）
```python
from flask import Flask
app=Flask(__name__)
@app.get("/health")
def health(): return {"ok":True}
with app.test_client() as c:
    r=c.get("/health"); print(r.status_code,r.json)
# 期望输出:
# 200 {'ok': True}
```
## ONNX、推理优化与生产（ONNX and Production Inference）
导出只是第一步，必须用代表性输入比较数值和动态形状。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|导出|`torch.onnx.export(model,args,path,input_names=...,dynamic_axes=...)`|写 ONNX 文件|
|检查|`onnx.checker.check_model(model)`|无效图抛 ValidationError|
|会话|`ort.InferenceSession(path,providers=[...])`|返回推理会话|
|输入元数据|`session.get_inputs()`|返回输入节点列表|
|运行|`session.run(output_names,input_feed)`|返回 NumPy 输出列表|
|执行提供器|`session.get_providers()`|返回可用 provider 顺序|
|动态量化|`quantize_dynamic(input,output,weight_type=QInt8)`|写量化模型|
|批处理|`按最大批量或等待时间聚合请求`|提高吞吐并增加延迟|
|预热|`启动时执行若干代表性推理`|初始化内核与缓存|
|并发限制|`Semaphore / worker 数 / GPU 队列`|防止显存和延迟失控|
|监控|`延迟分位数、吞吐、错误率、队列、漂移`|返回服务健康指标|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。

### 组合示例（Combined Example）
```python
import numpy as np
x=np.array([[1.,2.]],dtype=np.float32)
print(x.dtype,x.shape)
# 期望输出:
# float32 (1, 2)
```
## Java 与 Python 跨语言服务（Cross-language Services）

Java 标准库不需要 PyPI 安装。Spring MVC 注解来自 Java 项目的 Spring Web 依赖，由 Maven/Gradle 管理，不是 Python import；下面的框架调用只用于快速查职责，完整上下文见详细笔记。

|功能（Operation）|实际写法（Usage）|返回值与状态变化|
|---|---|---|
|数据传输对象|`record AskRequest(String question) {}`|声明字段和访问方法，不自动完成非空业务校验|
|响应正文控制器|`@RestController`|标记 Spring MVC 控制器，返回对象经转换器写入正文|
|绑定请求|`@PostMapping("/v1/ask")` 与 `@RequestBody AskInput input`|POST JSON 转为项目 DTO，业务授权仍须实现|
|连接等待|`HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build()`|构造可复用客户端，不发起请求|
|请求等待|`HttpRequest.newBuilder().uri(uri).timeout(Duration.ofSeconds(5))`|配置请求构建器，不等于整条业务截止时间|

查询顺序：字段/类型/单位 → 身份与权限范围 → HTTP/业务状态 → 超时与取消 → 副作用与幂等 → 日志关联。JPA 是持久化规范、MyBatis 以 SQL 映射为核心；两者的本地事务都不能自动撤销远端模型或工具的副作用。

```text
# 职责伪代码，不是某个框架 API；输入是已完成认证和字段校验的请求。
result = ai_client.call(validated_request, remaining_budget)
# 结果：经合同校验的响应，或明确错误；不能把超时偷偷改为空字符串。
```

详细代码和确定输出：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API与跨语言服务/00-Java与Python服务协作知识笔记|Java/Spring 与 Python AI 协作]]。

## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，确认数据、损失和指标链路正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：冻结随机行为、关闭梯度、统一预处理并验证输出 schema。
- **性能（Performance）**：先测量数据加载、计算、通信与后处理，再针对瓶颈优化。
- **上线（Production）**：增加输入校验、超时、批处理、监控、回滚和隐私保护。
## 常见错误与排查（Common Errors and Troubleshooting）
- **维度错误**：记录每个关键张量的 `shape/dtype/device`，按模块契约逐层核对。
- **训练不稳定**：检查输入归一化、标签范围、损失配对、学习率、梯度范数和 NaN/Inf。
- **指标虚高**：排查数据泄漏、重复样本、错误划分、阈值选择和只看单一平均指标。
- **推理漂移**：确保训练与服务使用同一 tokenizer、类别表、归一化统计和模型版本。
- **资源泄漏**：及时关闭文件、图像、客户端与进程；长任务持续观察 CPU/GPU/内存。
- **版本漂移**：固定主要依赖并以官方迁移说明处理弃用，不静默忽略警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/01-模型制品与ONNX：从导出到数值验收]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/03-YOLOv5训练到部署的一致性验证|09-YOLOv5 架构、训练与部署边界（YOLOv5 Architecture, Training, and Deployment）]]
- [[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 请求、响应与数据契约]]、[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 依赖、安全、路由与测试]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/03-用NumPy验证神经网络学习|基于 NumPy 的三层 BP 神经网络]]
- [[Work/04-项目（Projects）/智能车闸/02-Mock教学模板/01-智能闸杆架构与Mock项目模板|智能闸杆系统架构与项目模板]]
- [[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/04-FastAPI 推理服务：可复制的运行闭环|FastAPI 机器学习推理服务模板]]
- [[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API与跨语言服务/01-Flask图像推理服务模板|Flask 机器学习推理服务模板]]
## 文本上传的检查顺序（Text Upload Checks）

先限定输入字节，再按约定编码解码、按明确格式解析、校验记录字段，最后清洗去重并由响应模型输出。CSV 用解析器处理引号和字段内换行；坏编码不使用 `errors="ignore"` 隐藏。路由读取上限不等于入口请求体上限，Multipart 暂存、上传时间和并发还需部署层控制。

实操：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/01-FastAPI：从请求到可信的数据契约#同一种“文本”，三种文件格式怎样归一|三种文本格式到统一响应]]；示例明确区分纯函数离线验证与未运行的 HTTP 路由。

上传安全不能止于读取字节：先隔离，再按类型与资源预算解析，最后授权发布；超时停止等待不等于解析进程已终止。见 [[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/06-安全边界：让不可信输入停在权限之外#3. 收到文件，只是接收完成，不是知识库发布完成|上传安全生命周期]]。

模型输出也属于不可信提案：Schema 正确后仍须检查工具与资源权限，身份和批准状态不能由文档或模型提供。见 [[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/06-安全边界：让不可信输入停在权限之外#4. 文档可以提供事实，不能批准自己的工具调用|提示注入与执行边界]]。

## 日志与追踪关联（Logs and Trace Correlation）

- 日志默认只接收必要元数据，未知字段和原始请求不直接记录；允许列表优于试图穷举秘密名称，但不能识别误放在合法字段里的密钥。
- Request ID 是业务关联字符串，Trace ID/Span ID 表达追踪与操作关系；发送端注入上下文，接收端提取后建立 Span，不是每个服务都另起一个根。
- 计时 print 只测本地耗时；完整追踪还需要插桩、上下文传播、采样与导出。外部 Trace Header 不能代替用户认证。
- 详细示例：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/03-观测与容量：从一次慢请求到服务目标#2. 先定义允许记录什么，再收集日志|安全日志字段]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/03-观测与容量：从一次慢请求到服务目标#8. 从本地计时走到跨服务追踪|父子 Span 与传播]]。

## 容量与成本口径（Capacity and Cost Measurement）

- 量化验收分开看容量、速度、质量；`get_memory_footprint()` 不是推理请求的峰值显存。Scale 过大会增大舍入误差，范围过窄会截断；静态激活校准先跑浮点模型收集分布，再确定量化参数，最终测试集不参与选择。数值例与参数边界见 [[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/02-模型量化：从表示误差到容量与质量验收|量化与内存权衡]]。
- 普通全注意力 KV 有效数据估算：`2 × 层数 × KV头数 × 每头维度 × 缓存元素字节数 × 活跃请求缓存长度之和`。使用 KV 头数而非 Query 头数；权重 4-bit 不表示缓存也是 4-bit，分页、共享、滑窗、压缩和多卡需另核实际布局。
- 连续批处理在迭代边界移出完成请求、接纳等待请求；空出槽位仍须满足 Token/KV 预算，新请求 Prefill 也可能影响正在 Decode 的请求。详见 [[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/04-LLM推理服务：从加载模型到并发容量#3. 先算状态，再讨论能接多少人|缓存计算与调度示例]]。
- 限流控制进入速度，并发控制执行数量，队列限制等待数量；三个边界不能互相替代。见 [[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复#7. 限流、并发和排队，分别限制哪一段|令牌桶]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复#8. 槽位满了，别把等待藏进无限协程|有界排队与降级]]。调用方超时不代表后台计算已经释放资源。
- P95 必须附时间窗、样本量与统计对象；成功请求变快可能只是慢请求变成超时。失败不从分母删除，缺失耗时不填零，不平均多个副本的 P95。
- 一次业务任务可以包含多次调用，成本归集所有尝试后再除以成功任务数；未知 usage 标待对账，不能算免费。
- 固定并发测试会随服务变慢而少发请求；固定到达速率还需记录没能发出的次数。报告计划、实际开始、成功完成三种数量，不能混称 QPS。
- 示例与边界：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/03-观测与容量：从一次慢请求到服务目标#5. 为什么成功请求变快，服务反而可能更差|分位数]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/03-观测与容量：从一次慢请求到服务目标#6. 重试成功以后，账不能只算最后一次|重试成本]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/03-观测与容量：从一次慢请求到服务目标#7. 压测先问“请求怎样来”，再问“每秒多少”|压测设计]]。

> [!question] 理解检查
> 压测计划 20 QPS，实际仅开始 18 QPS，可以直接按 20 QPS 报告容量吗？

> [!answer]- 参考答案
> 不可以。先查未发出请求的原因，并核对实际完成吞吐、失败率和尾延迟；计划速率不是已经验证的系统容量。

## 官方参考（Official References）
- [FastAPI 文档](https://fastapi.tiangolo.com/)
- [Uvicorn 文档](https://www.uvicorn.org/)
- [Flask 文档](https://flask.palletsprojects.com/)
- [Pydantic 文档](https://docs.pydantic.dev/)
- [ONNX Runtime 文档](https://onnxruntime.ai/docs/)
- [FastAPI Request Body](https://fastapi.tiangolo.com/tutorial/body/)
- [FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/)
