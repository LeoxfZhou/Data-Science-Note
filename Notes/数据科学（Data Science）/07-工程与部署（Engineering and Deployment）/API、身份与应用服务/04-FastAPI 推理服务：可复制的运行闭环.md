---
title: FastAPI 推理服务：可复制的运行闭环
status: published
created: 2026-10-14
tags:
  - engineering/api
  - engineering/template
  - c-teacher
version_scope: Python 3.11+；Pydantic v2；FastAPI Lifespan与TestClient
---
# FastAPI 推理服务：可复制的运行闭环

现在要把一个评分函数交给别人调用。函数在你的编辑器里算出0.55还不够：别人怎样传两个特征？服务启动时读哪一版参数？文件放错了怎么办？一次预测需要重新加载吗？

这篇从一个能手算的模型替身起步，让你先看清**启动加载 → 请求校验 → 模型计算 → 阈值判断 → 返回版本 → 测试**。随后换成真实模型时，哪些地方不变、哪些必须重验，就有了清楚的边界。

> [!note] 学习位置
> 需要会创建Python文件和虚拟环境。[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API、身份与应用服务/01-FastAPI：从请求到可信的数据契约|请求与数据契约]]与[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API、身份与应用服务/02-身份与资源：依赖注入、授权和生命周期|身份与生命周期]]解释本模板采用的框架机制。模板完整代码在本篇，不要求来回拼其他笔记。

## 1. 先算出一个结果，再决定服务要承诺什么

我们假设上游已经把评论转换为两个特征，顺序固定为`length`、`exclamation_count`。教学权重分别为0.08、0.6，偏置为−2。输入`[20, 1]`时，先计算未压到概率范围的分数，称为Logit：

$$
z=20\times0.08+1\times0.6-2=0.2
$$

再用Sigmoid把分数映射到0到1之间：

$$
p=\frac{1}{1+e^{-z}}\approx0.549834
$$

这里$e$是自然常数，$z$是刚算出的标量，$p$是替身模型的正类分数。阈值（Threshold）为0.5时，`p >= threshold`，返回positive；改成0.8则返回negative，**模型参数和分数并没有变化，只是决策规则变了**。

这些参数是人为给定的，没有训练与评测依据，不能将输出理解为经过校准的真实情感概率。模板也不接收原始文本、不做分词；客户端必须按约定提取特征。这里保留一般有限实数接口，真实“字数/计数”服务还应补非负整数、计数规则和长度上限，不能因为字段名字叫count就认为已经验证了业务语义。

|接口|输入|输出/状态|用途|
|---|---|---|---|
|`GET /live`|无正文|`{"status":"alive"}`|进程当前能处理这个请求|
|`GET /ready`|无正文|模型版本或503|是否具备当前业务所需模型|
|`POST /v1/predictions`|两个有限数、可选阈值|label、score、model_version|完成一次即时计算，不创建持久资源，成功用200|

模型版本可以公开用于复现，内部磁盘路径不应出现在预测响应里。后面的响应模型只列出三个字段；它不代替认证和对象授权。本机教学服务先不开放到公网。

> [!question] 理解检查
> 把`[20, 1]`交换成`[1, 20]`仍然有两个数字，为什么可能没有类型错误却得出完全不同的结果？

> [!answer]- 参考答案
> 长度合同只检查数量，不知道每个位置真正表示什么。交换后权重乘到了不同特征；必须同时固定提取规则、名称与顺序，不能只看Shape。

## 2. 文件先按责任分，不按框架名堆

创建一个新的空项目目录，不覆盖已有项目。按下面相对路径保存后续代码：

```text
review_service/
├── pyproject.toml
├── artifacts/
│   └── manifest.json
├── src/review_service/
│   ├── __init__.py
│   ├── settings.py
│   ├── schemas.py
│   ├── model.py
│   └── main.py
└── tests/
    └── test_api.py
```

运行入口是`main.py`中的应用对象。它先通过配置找到制品清单（Manifest：描述版本、特征及参数的文件），再调用模型适配器（Adapter：把具体模型藏在稳定方法后面的对象）。路由只处理请求，不负责猜权重文件格式。

`src/review_service/__init__.py`保存为以下内容，使目录明确成为包：

```python
"""Minimal prediction service package."""
# 结果：包标识文件；不在导入包时加载模型或启动服务。
```

`pyproject.toml`：

```toml
[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "review-service"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = ["fastapi>=0.121.0,<1", "pydantic>=2,<3", "uvicorn[standard]"]

[project.optional-dependencies]
test = ["pytest", "httpx"]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["src"]
# 结果：运行依赖与测试依赖分开；这是兼容范围声明，不是精确锁文件。
```

测试工具不必全部进入生产镜像。实际交付仍需解析并锁定依赖，在选定Python/系统上验证；宽范围本身不能保证未来任意版本兼容。

## 3. 模型还没运行，先把制品和配置对齐

`artifacts/manifest.json`：

```json
{
  "model_version": "reviews-demo-v1",
  "feature_names": ["length", "exclamation_count"],
  "weights": [0.08, 0.6],
  "bias": -2.0
}
```

结果是一个本地教学制品：清单直接包含全部参数，不需要下载权重。真实模型可记录权重文件名、哈希、输入类型和维度；哈希验证文件身份，不证明来源可信或模型质量。

`src/review_service/settings.py`：

```python
from dataclasses import dataclass
import os
from pathlib import Path

@dataclass(frozen=True)
class Settings:
    artifact_dir: Path

def load_settings() -> Settings:
    raw = os.getenv("APP_ARTIFACT_DIR", "artifacts")
    if not raw.strip():
        raise ValueError("APP_ARTIFACT_DIR不能为空")
    return Settings(artifact_dir=Path(raw))

# 定义结果：调用时读配置；相对路径相对于进程工作目录，不是本文件目录。
# 本段导入不读取模型；启动时由模型加载器验证目录和manifest。
```

默认从项目根启动，因此`artifacts`指向上面的目录。换启动目录时，设置`APP_ARTIFACT_DIR`为实际绝对路径，或确保工作目录正确；不要找不到文件就静默切换到某个旧模型。

## 4. 两个有限数也可能算坏：把适配器写成明确边界

先独立写模型，不导入FastAPI。这样即使HTTP接口失败，也能单独检查“读清单和计算”这一步。除特征顺序与权重数量，还要检查参数有限、版本非空、清单结构明确。

有限输入并不保证乘积/求和仍有限，例如两个极大数相乘可能上溢。下面分两次防守：先验证输入和制品，再验证中间Logit。Sigmoid分段避免对极大的正数求指数，但不能代替前面的上溢检查。

`src/review_service/model.py`：

```python
from dataclasses import dataclass
import json
import math
from pathlib import Path

EXPECTED_FEATURES = ("length", "exclamation_count")

class PredictionInputError(ValueError):
    """Input cannot be processed within this model's numeric contract."""

def finite_number(value):
    if type(value) not in (int, float):  # bool也是int子类，故这里明确排除。
        raise ValueError("需要数字，而非布尔值或字符串")
    try:
        number = float(value)
    except OverflowError as exc:
        raise ValueError("数值超出浮点范围") from exc
    if not math.isfinite(number):
        raise ValueError("数值必须有限")
    return number

@dataclass(frozen=True)
class ReviewModel:
    version: str
    feature_names: tuple[str, ...]
    weights: tuple[float, ...]
    bias: float

    @classmethod
    def from_manifest(cls, payload):
        expected = {"model_version", "feature_names", "weights", "bias"}
        if not isinstance(payload, dict) or set(payload) != expected:
            raise ValueError("清单字段不完整或存在未知字段")
        version = payload["model_version"]
        if not isinstance(version, str) or not version.strip():
            raise ValueError("模型版本必须是非空字符串")
        if payload["feature_names"] != list(EXPECTED_FEATURES):
            raise ValueError("特征名称或顺序与服务合同不一致")
        raw_weights = payload["weights"]
        if not isinstance(raw_weights, list) or len(raw_weights) != 2:
            raise ValueError("需要两个权重")
        return cls(version, EXPECTED_FEATURES,
                   tuple(finite_number(x) for x in raw_weights),
                   finite_number(payload["bias"]))

    @classmethod
    def load(cls, artifact_dir: Path):
        path = artifact_dir / "manifest.json"
        if not path.is_file():
            raise FileNotFoundError(f"缺少模型清单: {path}")
        # 只加载受部署控制的制品，不接受用户上传任意路径。
        return cls.from_manifest(json.loads(path.read_text(encoding="utf-8")))

    def predict_proba(self, features):
        try:
            if len(features) != len(self.weights):
                raise ValueError("特征数量不一致")
            values = [finite_number(x) for x in features]
            products = [x * w for x, w in zip(values, self.weights)]
            if not all(math.isfinite(x) for x in products):
                raise ValueError("乘积上溢")
            logit = math.fsum([*products, self.bias])
            if not math.isfinite(logit):
                raise ValueError("Logit不是有限数")
        except (ValueError, OverflowError) as exc:
            raise PredictionInputError("输入超出当前模型可计算范围") from exc
        if logit >= 0:
            return 1.0 / (1.0 + math.exp(-logit))
        exp_logit = math.exp(logit)
        return exp_logit / (1.0 + exp_logit)

def to_label(score, threshold):
    return "positive" if score >= threshold else "negative"

# 定义结果：load/from_manifest验证制品，predict_proba计算分数，to_label应用阈值。
# to_label的调用方必须先保证score和threshold在[0,1]内；本段未读文件或预测。
```

两条Sigmoid分支为什么算的是同一个东西？当$z<0$时，把原式的分子分母同时乘以$e^z$，得到$e^z/(1+e^z)$。这时只计算非正数的指数，不会因为原式需要$e^{-z}$而产生巨大中间值。例如$z=-1000$时，`exp(1000)`会溢出，而`exp(-1000)`在浮点计算中下溢为0，返回的分数也就是0；数学上的值只是极接近0，并非恰好0。当$z\geq0$时沿用原式，指数$-z$同样非正。前面的Logit检查仍不可省，因为代数改写修复不了已经上溢的乘积。

为什么把`from_manifest()`与`load()`分开？前者只验证已解析数据，后者额外承担文件读取。测试能直接给字典触发各种错误；真实启动仍会经过同一套验证，不会“测试走简化逻辑，生产另走一套”。

这个适配器也有边界：受控清单大小、可信路径和部署权限由外层保证；它不是不可信JSON上传服务，也没有验证重复JSON键。不要把它用于加载任意用户制品。直接调用数据类构造器会绕过清单验证，正常入口应使用`load()`或`from_manifest()`。

> [!question] 理解检查
> 既然请求和权重都通过了isfinite，为什么还检查乘积与Logit？只写稳定Sigmoid是否足够？

> [!answer]- 参考答案
> 有限数运算仍可能上溢。稳定Sigmoid只避免指数计算的某种上溢，不能让已经变成无穷的中间分数重新可信；应在进入Sigmoid前拒绝。

## 5. 路由只接收符合合同的数据

数据模式（Schema）描述字段、类型和约束。`src/review_service/schemas.py`：

```python
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat

StrictFinite = Annotated[FiniteFloat, Field(strict=True)]

class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: Annotated[list[StrictFinite], Field(min_length=2, max_length=2)]
    threshold: Annotated[StrictFinite, Field(ge=0.0, le=1.0)] = 0.5

class PredictionResponse(BaseModel):
    label: Literal["positive", "negative"]
    score: Annotated[FiniteFloat, Field(ge=0.0, le=1.0)]
    model_version: str

# 定义结果：拒绝额外字段、错误数量、非有限值及字符串/布尔值数字。
# PredictionRequest(features=[20, 1]).model_dump()期望为
# {'features': [20.0, 1.0], 'threshold': 0.5}；本段只定义类。
```

严格浮点字段仍可接收整数数值，但不会把`"20"`或`true`猜成有效特征。这里有意比原模板的宽松转换更严格；调用方应按JSON数字发送。输入合同错误通常返回422；输出合同错误属于服务内部问题，不能当作用户一定传错。

## 6. 用启动阶段准备模型，三个端点共享它

应用工厂（Application Factory）是创建应用对象的函数，不是每次请求都调用它。Lifespan在每个服务进程启动时加载模型，退出时释放引用；请求只读取已有对象。

`src/review_service/main.py`：

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from .model import PredictionInputError, ReviewModel, to_label
from .schemas import PredictionRequest, PredictionResponse
from .settings import Settings, load_settings

def create_app(settings: Settings | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        runtime = settings if settings is not None else load_settings()
        app.state.model = ReviewModel.load(runtime.artifact_dir)
        try:
            yield
        finally:
            del app.state.model  # 释放本进程引用；真实运行时还需其关闭方法。

    app = FastAPI(title="Review Prediction API", version="1.0.0", lifespan=lifespan)

    def available_model(request: Request) -> ReviewModel:
        model = getattr(request.app.state, "model", None)
        if model is None:
            raise HTTPException(503, "模型尚未就绪")
        return model

    @app.get("/live")
    def live():
        return {"status": "alive"}

    @app.get("/ready")
    def ready(request: Request):
        model = available_model(request)
        return {"status": "ready", "model_version": model.version}

    @app.post("/v1/predictions", response_model=PredictionResponse)
    def predict(payload: PredictionRequest, request: Request):
        model = available_model(request)
        try:
            score = model.predict_proba(payload.features)
        except PredictionInputError as exc:
            # 不向外返回内部路径、堆栈或制品内容。
            raise HTTPException(422, "输入超出模型可计算范围") from exc
        return PredictionResponse(label=to_label(score, payload.threshold),
                                  score=score, model_version=model.version)
    return app

app = create_app()
# 定义结果：导入创建应用但不加载制品；Lifespan启动才加载，退出删除引用。
# 成功预测返回200和三个公开字段；模型不可用返回503。
```

预测用普通`def`，因为本例计算同步执行。FastAPI在线程池调度同步路由，避免直接在异步事件循环里运行这一段；这不等于Python计算可无限并行，更不等于真实GPU模型线程安全。

活性（Liveness）看实例是否还可响应，就绪性（Readiness）看是否能接业务。本模板加载失败会阻止正常启动，不是保证你总能在启动失败时访问`/live`；正常运行后若模型状态缺失，ready与predict都明确拒绝。就绪检查也不证明模型准确率合格。

> [!question] 理解检查
> 将Uvicorn worker从1改成4，会不会让四个进程自然共用这一个app.state.model？

> [!answer]- 参考答案
> 不会。各进程有自己的应用和Lifespan，通常分别加载模型，内存/显存可能接近四份。跨请求复用不等于跨进程共享。

## 7. 先证明合同，不先开公网端口

`tests/test_api.py`：

```python
import json
import pytest
from fastapi.testclient import TestClient
from review_service.main import create_app
from review_service.model import ReviewModel, PredictionInputError
from review_service.settings import Settings

def manifest():
    return {"model_version": "test-v1",
            "feature_names": ["length", "exclamation_count"],
            "weights": [0.08, 0.6], "bias": -2.0}

def make_app(tmp_path, payload=None):
    artifacts = tmp_path / "artifacts"
    artifacts.mkdir()
    data = manifest() if payload is None else payload
    (artifacts / "manifest.json").write_text(json.dumps(data), encoding="utf-8")
    return create_app(Settings(artifact_dir=artifacts))

def test_prediction_and_cleanup(tmp_path):
    app = make_app(tmp_path)
    with TestClient(app) as client:
        assert client.get("/live").json() == {"status": "alive"}
        assert client.get("/ready").json() == {"status": "ready", "model_version": "test-v1"}
        response = client.post("/v1/predictions", json={"features": [20, 1]})
        assert response.status_code == 200
        result = response.json()
        assert set(result) == {"label", "score", "model_version"}
        assert result["label"] == "positive"
        assert result["score"] == pytest.approx(0.549833997312478)
        assert result["model_version"] == "test-v1"
        high = client.post("/v1/predictions", json={"features": [20, 1], "threshold": 0.8})
        assert high.json()["label"] == "negative"
        assert high.json()["score"] == result["score"]
    assert not hasattr(app.state, "model")

@pytest.mark.parametrize("payload", [
    {"features": []}, {"features": [1]}, {"features": [1, 2, 3]},
    {"features": ["20", 1]}, {"features": [True, 1]},
    {"features": [20, 1], "threshold": -0.1},
    {"features": [20, 1], "threshold": 1.1},
    {"features": [20, 1], "unknown": 7},
])
def test_bad_requests(tmp_path, payload):
    with TestClient(make_app(tmp_path)) as client:
        response = client.post("/v1/predictions", json=payload)
        assert response.status_code == 422

def test_missing_manifest(tmp_path):
    app = create_app(Settings(artifact_dir=tmp_path / "missing"))
    with pytest.raises(FileNotFoundError):
        with TestClient(app):
            pass  # 启动失败，不应进入服务阶段。

def test_wrong_feature_order(tmp_path):
    data = manifest()
    data["feature_names"].reverse()
    with pytest.raises(ValueError):
        with TestClient(make_app(tmp_path, data)):
            pass

def test_numeric_boundaries():
    model = ReviewModel.from_manifest(manifest())
    assert model.predict_proba([-1e6, 0]) == 0.0  # 指数下溢到0，非上溢异常。
    with pytest.raises(PredictionInputError):
        model.predict_proba([float("nan"), 0])
    bad = manifest()
    bad["bias"] = float("inf")
    with pytest.raises(ValueError):
        ReviewModel.from_manifest(bad)
    large = manifest()
    large["weights"] = [1e308, 1e308]
    with pytest.raises(PredictionInputError):
        ReviewModel.from_manifest(large).predict_proba([2.0, 2.0])

# 期望结果：pytest收集12个用例并通过；无真实端口、外部模型或生产数据库。
# tmp_path是各用例的临时路径；pytest可能按保留策略留存，不保证离开测试立即删除。
```

NaN不是标准JSON数字，所以测试在模型层直接构造，避免HTTP客户端先拒绝序列化导致测错边界。HTTP层还可通过原始畸形正文测试解析行为；不能把“客户端无法发送”当作服务端已拒绝。

`with TestClient(app)`执行Lifespan，让测试覆盖与启动相同的加载、清理。测试通过仍不证明真实PyTorch/ONNX制品、网络代理或设备性能正常。

## 8. 安装、调用，再定位第一处失败

以下命令在新项目根执行，安装会访问包索引并写虚拟环境，不要在不信任的项目里直接运行安装脚本：

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[test]'
pytest -q
uvicorn review_service.main:app --host 127.0.0.1 --port 8000 --reload
# 期望：测试通过；开发服务监听本机8000端口，/docs显示三个端点。
# Windows激活命令不同；生产禁用--reload，并另外配置进程与代理管理。
```

另开一个终端调用：

```bash
curl -s -X POST 'http://127.0.0.1:8000/v1/predictions' \
  -H 'Content-Type: application/json' \
  -d '{"features":[20.0,1.0],"threshold":0.5}'
# 期望输出结构：{"label":"positive","score":0.549833997312478,"model_version":"reviews-demo-v1"}
# 浮点尾数允许数值容差，不以JSON字段顺序作为合同。
```

|症状|先查哪一边界|不应怎么补救|
|---|---|---|
|模块找不到|是否在正确虚拟环境安装，src包是否发现|随意改全局Python路径|
|启动缺manifest|工作目录、APP_ARTIFACT_DIR、文件权限|静默加载另一个旧模型|
|特征合同不一致|清单名称/顺序/权重与提取器|随意交换数字让请求通过|
|请求422|数量、有限数字、阈值、额外字段、计算范围|把所有异常都吞成score=0|
|实例503|模型状态、启动和资源日志|把未就绪伪装成200|
|结果与手算不同|参数版本、特征顺序、预处理和阈值|只检查score介于0和1|

> [!question] 理解检查
> 一个测试只断言标签属于positive/negative且分数在0～1，为什么可能放过“所有请求固定返回0.5”的错误？

> [!answer]- 参考答案
> 这些只检查格式和范围，不检查计算。还要使用可手算样本、精确版本与数值容差断言，并改变阈值证明只改变标签、不改变分数。

## 9. 核心跑通后，再加真实模型和生产能力

替换点首先是适配器，不是把框架API散落进每个路由：

- PyTorch：加载可信`state_dict`，核对架构，设`eval()`，推理用`torch.inference_mode()`，输入与模型设备一致。两种设置职责不同，不能互相替代。
- ONNX Runtime：创建`InferenceSession`，核对输入/输出名称、Dtype和Shape，确认实际执行提供程序；会加载不等于预处理相同。
- Scikit-learn：固定训练与运行版本，只加载可信来源制品；Pickle类反序列化可执行代码，不接受用户任意上传。

还需将清单补齐权重文件名、SHA-256、输入类型/形状、预处理与输出语义，加载前验证。哈希来源也须可信；路径解析不能允许用户越过制品目录。真实概率是否校准、阈值是否合适，要用评测决定。

下面是可选层，不是当前模板已实现的功能：

|扩展|先决定什么|验证什么|
|---|---|---|
|批处理|批次形状、最大批量、逐项失败或整批失败|内存、尾延迟与公平性，不只是再套一层列表|
|GPU并发|每进程模型副本、线程安全、同时推理上限|1/2/4并发的延迟与显存；不能盲目加worker|
|超时与背压|有界队列、并发/大小限制、过载状态|客户端超时后底层计算是否还在继续|
|安全|认证授权、准确CORS来源、上传上限、密钥与依赖补丁|隐藏/docs不算认证；容器非root也不替代授权|
|可观测性|请求ID、模型版本、错误类别、分段计时|排队/预处理/推理/后处理分别测，不默认记录敏感正文|

如果服务调用远端模型并流式返回，接着看[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API、身份与应用服务/03-流式响应：从增量文字到可靠结束|流式响应]]；不能把客户端断开当作供应商必然停止计费。

最后做一次真实替换练习：选已有的本地小模型，不在本模板里自动下载；保持路由合同，增加小型真实制品集成测试，覆盖正常、空输入、错误形状、NaN、缺文件、版本不兼容。记录各阶段耗时和并发资源曲线，区分本机运行与静态核对。删掉模型文件应启动失败，交换特征清单应拒绝，ready和预测版本应一致，响应不得泄露内部路径。

> [!question] 综合迁移
> 模型能加载、接口能返回200、ready也成功，为什么还不能宣布完成真实模型替换？

> [!answer]- 参考答案
> 还没有证明预处理、特征顺序、输出后处理、数值、版本、错误和并发共同正确。200是一次调用结果，不是模型质量或完整部署验收。

## 参考与验证层级

- [FastAPI Lifespan](https://fastapi.tiangolo.com/advanced/events/)、[测试](https://fastapi.tiangolo.com/tutorial/testing/)、[多进程](https://fastapi.tiangolo.com/deployment/server-workers/)。
- [Pydantic严格模式](https://docs.pydantic.dev/latest/concepts/strict_mode/)、[数值类型](https://docs.pydantic.dev/latest/api/standard_library_types/#floats)。

> [!note] 验证边界
> 教学参数仅用于合同与计算测试，不声称是训练模型。框架测试需安装依赖；实际运行范围在批次验证记录中单独列出。静态检查、纯模型计算、真实HTTP、GPU和部署性能不是同一个验证层级。
