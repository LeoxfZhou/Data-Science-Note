---
title: TensorRT：从模型图到硬件执行计划
status: approved_new_library
created: 2026-10-15
tags:
  - learning-tree/knowledge
  - engineering/tensorrt
---
# TensorRT：从模型图到硬件执行计划

同一个模型图可以有不止一种计算办法。例如相邻操作能否合并，某个矩阵乘法用哪种GPU实现，临时数据放多大空间，都可能影响速度。ONNX说明要计算什么，却不意味着已经为你部署的显卡选好了最快方案。

**TensorRT**是面向NVIDIA硬件的推理优化工具链。本篇沿着“模型图 → 构建计划 → 目标环境执行 → 验收”走，不把`.engine`后缀当作加速证明。先理解构建与运行的区别，再看输入尺寸和精度怎样限制可选方案，最后用检测模型走一次完整交付。

必要前置只需了解[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/01-模型制品与ONNX：从导出到数值验收|模型图与数值验收]]及[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/02-模型量化：从表示误差到容量与质量验收|量化误差]]。不要求先掌握GPU内核编程。

## 1. 模型会算，不代表计算方式已经适合这台机器

假设前篇小分类器已经通过数值对照。把它交给优化工具，不是重新训练权重，而是在既定图语义和精度约束内安排执行。**算子融合（Operator Fusion）**可以减少某些中间数据写回和启动开销；选择不同实现则可能利用不同硬件能力。但图外的图片解码、上传、排队和结果处理并不会自动消失。

这解释了一个常见现象：Engine计算更快，完整接口却没快多少。假设一次请求顺序执行，模型计算耗时5毫秒，其余解码、传输等共45毫秒，总共50毫秒。把模型计算降到2毫秒，模型这段快了2.5倍，但完整请求仍要47毫秒，只缩短了6%。这些是教学数字，假设其他阶段不变且没有重叠执行；真实系统还要测排队和并行影响。必须先区分“测模型”与“测业务”，不能拿前者代替后者。

## 2. 构建Engine：为目标环境选择执行方式

**解析器（Parser）**先把ONNX读成TensorRT的网络定义（Network）。网络里保存算子关系、权重和类型；不支持的节点要在这个边界定位，不是盲目改opset数字。

接下来，**构建器（Builder）**结合网络、输入范围和配置选择执行方案。某个算子的具体实现称为**执行策略（Tactic）**。构建器可以测试候选策略，并结合内存与精度约束选择；如果设备同时被其他重负载占用，测时噪声可能影响选择。

构建结果是**执行引擎（Engine）**，可序列化保存为`.engine`或`.plan`文件。它包含已选方案及所需制品信息，不是另一个训练框架。运行时（Runtime）把它反序列化，再创建**执行上下文（Execution Context）**保存本次执行所需状态、形状和资源关联。

实际运行顺序是：加载Engine → 选择形状配置 → 设置本次输入尺寸 → 准备输入输出缓冲区 → 提交GPU执行 → 等待完成后读取结果。提交到执行流（Stream）不一定意味着计算已经完成；内存不能在计算还读取时释放。

**工作区（Workspace）**是某些实现所需的临时计算空间。限制过小可能排除某些策略；调大上限也不等于GPU永远占满这块空间，更不保证一定变快。模型权重、执行上下文和其他请求也要占内存，必须一起测量。

> [!question] 理解检查
> 为什么生产部署不应把“每个请求重新构建Engine”当成正常推理流程？

> [!answer]- 展开答案
> 构建是在搜索并保存执行方案，可能耗时且占用大量资源；请求阶段应加载已验证Engine并使用执行上下文完成计算。构建时间和请求延迟是两类指标。

## 3. 输入尺寸不固定时，要先告诉构建器准备什么范围

固定形状模型只接受确定尺寸。若图片尺寸或批次会变化，模型图需表达动态维度，构建时还要提供**优化配置（Optimization Profile）**。其中Min和Max约束允许范围，Opt给出重点优化尺寸；Opt不是每次强制改成的输入大小。

以输入名`images`、布局`[N, C, H, W]`为例：

|位置|示意尺寸|含义|
|---|---|---|
|Min|`1×3×320×320`|每个对应维度的下界|
|Opt|`8×3×640×640`|典型负载与优化点|
|Max|`16×3×1280×1280`|每个对应维度的上界|

这不是“范围里的任意组合都天然可用”。模型可能要求高宽能被步幅整除，多输入之间可能有尺寸关系，插件也可能限制形状。所有这些都要同时满足。范围越大，构建搜索、内存规划和测试责任可能越大；不要为了省事把Max设成一个几乎不可能运行的数字。

`trtexec`是构建和测量Engine的命令行工具。下面假定`model.onnx`已存在、输入名确为`images`且相关维度动态，目标机器已安装与模型兼容的TensorRT。输出目录应使用新的实验目录，避免覆盖旧制品。

```bash
trtexec --onnx=model.onnx \
  --minShapes=images:1x3x320x320 \
  --optShapes=images:8x3x640x640 \
  --maxShapes=images:16x3x1280x1280 \
  --saveEngine=model.engine
# 输出模式：构建/基准日志及model.engine；失败时查看首个报错。
# 副作用：使用GPU时间和内存并写入文件；本机未执行。
```

输入名不匹配、固定维度被当成动态范围或尺寸越界都不是“GPU不够快”。先修合同，再谈优化。测试至少覆盖最小、典型、最大和实际业务常见形状，而不是只测Opt。

## 4. 为什么Engine不能当作到处通用的模型文件

执行策略和运行库有关，也和目标GPU能力有关。默认情况下，不应假定一份Engine能在任意TensorRT版本、GPU架构或插件组合上加载。某些版本支持扩大版本或硬件兼容范围，但需要显式选择和验证，也可能牺牲硬件专用优化。

每次构建记录GPU型号与计算能力、驱动、CUDA/TensorRT版本、ONNX哈希与opset、配置、精度、Profile、工作区、插件版本、Engine哈希及日志。模型输入和任务相同还不够，环境差异必须可追踪。

```bash
nvidia-smi
# 输出模式：GPU、驱动和当前资源信息；没有NVIDIA环境时不可用。
python -c 'import tensorrt as trt; print(trt.__version__)'
# 输出模式：当前Python环境的TensorRT版本，不证明CLI也已安装。
trtexec --help
# 输出模式：实际安装版本支持的命令参数；据此核对示例。
```

Python包安装成功不保证包含`trtexec`；要按发行方式确认工具位置。Jetson还要遵守其JetPack支持组合，不能把桌面最新安装步骤直接移植过去。长期保留源权重、ONNX、导出方法、配置和黄金样本，Engine只是可重建的下游制品，不应成为唯一真源。

## 5. 改精度时，不仅改一个导出开关

FP32、FP16/BF16和INT8是不同数值路线。浮点低精度也需要硬件和算子支持；INT8还需要正确量化范围。检查实际层类型、转换和执行信息，不要由文件名推断所有层都采用同一种精度。

这里有一条必须写明的版本边界：TensorRT 11不再支持弱类型网络。网络类型要由图明确表达，不应继续把旧版本`--fp16`或`--int8`命令当成跨版本通用示例。升级时依据[官方trtexec迁移指南](https://docs.nvidia.com/deeplearning/tensorrt/latest/api/migration/tensorrt-10x-to-11x-trtexec.html)处理，不只是换参数拼写。

**显式量化（Explicit Quantization）**在图中用量化/反量化节点（Quantize/Dequantize, Q/DQ）表达数值变换和尺度，使量化语义成为图的一部分。旧版7～10系列存在构建时隐式校准路线；11系列应转向当前支持的显式量化工具链，不能继续照搬旧`IInt8Calibrator`示例。

准备INT8图时，代表性校准输入用于选择量化范围，独立测试集用于评价结果。光照、目标尺度、场景和预处理都可能影响激活分布。训练中已携带量化信息的模型可能走不同路径，不要求再机械做相同PTQ校准。通用原则是保留数值范围来源与验证证据，而不是永远实现同一个校准类。

> [!question] 理解检查
> 换TensorRT版本后旧校准接口不存在，是不是说明新的版本不支持INT8？

> [!answer]- 展开答案
> 不是。接口和表示路线改变，不等于能力消失。要核对目标版本怎样接收显式量化图、哪些算子和精度受支持，并重新验证制品，不能把旧API当作量化的定义。

## 6. 用检测模型串起一次导出与验证

前面的小分类器适合检查张量，现在换成检测模型，是为了看到框、置信度与后处理怎样影响业务验收。仍沿用相同顺序：先固定基线，再导出，最后对照，而不是生成Engine后才临时找几张看起来正常的图片。

准备你已经拥有的可信检测权重、代表性校准数据和独立验证集。以下路径都是需要替换的本地路径，不会替你生成数据。校准与验证的划分要显式管理：校准配置指向校准子集，质量评估配置指向未参与选量化参数的数据。普通预训练模型只能覆盖其训练类别；没检出消防业务对象，不一定是Engine坏了。

### 先固定原框架结果

```python
from ultralytics import YOLO

model = YOLO("your_detector.pt")
results = model.predict(
    source="validation_images/", imgsz=640, batch=8,
    device=0, verbose=False,
)
print(len(results))
# 输出模式：实际处理的图片数量；结果含各图的检测对象。
# 副作用：加载本地权重并使用GPU；本机未运行。
```

保存权重版本、图片清单、尺寸、批次、置信度与NMS配置，才能把后面的差异归因到制品变化。若图里已经包含非极大值抑制（NMS），调用端不能不加判断地再做一遍；若图不含，则必须保留同样的后处理。导出任务和模型头不同，原始输出合同也可能不同。

### 每种精度放到独立实验目录

下面示例使用当前官方文档的`quantize`参数。旧版本的`half`/`int8`写法不能与它混用。先复制可信权重到新的实验目录，是为了避免两次导出覆盖同名`.engine`或中间`.onnx`；复制只发生在你运行示例时，不是本轮对Vault来源的移动。

```python
from pathlib import Path
import shutil
from ultralytics import YOLO

source = Path("your_detector.pt")
if not source.is_file():
    raise FileNotFoundError(source)

for precision in (16, 8):
    run_dir = Path(f"engine-experiment-{precision}")
    run_dir.mkdir(exist_ok=False)  # 已有实验就停止，避免静默覆盖。
    local_weight = run_dir / source.name
    shutil.copy2(source, local_weight)
    options = dict(
        format="engine", imgsz=640, batch=8, dynamic=True,
        workspace=4, quantize=precision, device=0,
    )
    if precision == 8:
        options.update(data="calibration_dataset.yaml", fraction=1.0)
    engine_path = YOLO(str(local_weight)).export(**options)
    print(precision, engine_path)
    # 输出模式：精度与生成的Engine路径；中间文件依安装版本而异。
    # 副作用：复制权重、构建并写文件，消耗GPU/内存；未在本机执行。
```

`imgsz=640`描述图像输入尺寸；`batch=8`参与导出批次合同，动态模式下还要检查实际生成Profile，不能自行假定所有尺寸都支持。`workspace=4`表示相应工作区上限为4 GiB，不是进程显存总上限。`quantize=16`选择FP16路线，`quantize=8`选择INT8路线。此处`fraction=1.0`使用所配置校准数据的完整比例，不等于质量测试集也应混进去。

导出器是对底层流程的封装：当前工具链会按TensorRT版本选择合适量化路线，已携带QAT范围的权重可能不再执行PTQ校准。必须保存导出日志与实际版本，不用一段高层调用掩盖底层版本差异。参数依据见[Ultralytics TensorRT导出文档](https://docs.ultralytics.com/integrations/tensorrt)。

### 用同一业务标准检验生成物

将上一段实际打印的路径填入下面的`engine_path`，不要猜中间文件名。这里专门使用检测任务，因此`metrics.box.map`才是合适的结果字段；分类或分割需要对应任务指标。

```python
from ultralytics import YOLO

engine_path = "engine-experiment-16/your_detector.engine"
engine = YOLO(engine_path, task="detect")
metrics = engine.val(
    data="heldout_dataset.yaml", imgsz=640, batch=8, device=0,
)
print(metrics.box.map)
# 输出模式：验证集检测mAP；不能提前写一个假定准确率。
# 副作用：运行推理和评估，可能生成验证输出目录；本机未运行。
```

同时对原框架、浮点Engine和INT8 Engine做比较。先确认可加载与接口正确，再看原始张量误差、框和任务指标，最后在完整业务流程下检查。小数值误差可能让边界框越过阈值或改变NMS保留顺序，因此张量接近不等于mAP必然不变。

其他模型沿用验收层次，但换任务证据：分类看Top-1/Top-5等，分割看IoU/Dice及像素对齐，语言模型看任务输出和生成体验；不要统一写成一个无定义的“准确率”。

## 7. 测到的速度，究竟包含哪段工作

现在假设Engine确实能运行。测量前先写清边界：模型GPU执行、主机与设备的数据复制、图片解码与缩放、后处理、网络排队，可以分别测，也可以合起来测，但不能把不同边界的数字直接比较。

尤其注意版本变化：TensorRT 11的`trtexec`默认测量不包含数据传输，需要相应选项才能把传输纳入。即使纳入，它仍不代表业务接口里的解码、排队与网络全都被测到。应读取当前版本帮助和[官方迁移说明](https://docs.nvidia.com/deeplearning/tensorrt/latest/api/migration/tensorrt-10x-to-11x-trtexec.html)，记录实际计时选项。

构建时间、冷启动和预热单独报告，再收集稳态多次样本。GPU通常异步提交，需要正确同步或设备事件；不能只计CPU发起调用到返回的时间。比较双方固定硬件、功耗状态、并发、批次、形状分布、精度及前后处理，也避免设备正在被其他重任务占用。

### 平均值可能藏住慢请求

**百分位数（Percentile）**回答“有多少比例的样本不超过这个耗时”。P95关注靠后的慢请求，P99更靠近尾部。计算方法不止一种，报告要固定方法；下面采用最近秩法，先排序，取第`ceil(p×n)`个样本，约定P0取最小值。

```python
import math
from statistics import median

def latency_percentile(values, fraction):
    if not values or not math.isfinite(fraction) or not 0 <= fraction <= 1:
        raise ValueError("需要非空样本与[0,1]内的有限比例")
    if any(not math.isfinite(v) or v < 0 for v in values):
        raise ValueError("耗时必须是有限非负数")
    ordered = sorted(values)
    index = max(0, math.ceil(fraction * len(ordered)) - 1)
    return ordered[index]

latencies_ms = [5.2, 4.8, 5.1, 6.0, 4.9]
print(median(latencies_ms))  # 输出: 5.1
print(latency_percentile(latencies_ms, 0.95))  # 输出: 6.0
print(latency_percentile(latencies_ms, 0.99))  # 输出: 6.0
# 只有五个样本时，P95和P99都接近最大值；不能据此估计真实长尾。
```

除了P50/P95/P99，还要记录样本/秒或Token/秒、峰值显存与主机内存、失败率、任务指标和输入分布。样本吞吐必须按处理样本数计算，而不是把批次次数直接当图片数。错误与超时不能从统计分母里悄悄删除。

> [!question] 理解检查
> 两份报告分别写“2 ms”和“8 ms”，前者只测GPU计算，后者测图片解码到最终框输出。能否说前者系统快四倍？

> [!answer]- 展开答案
> 不能。计时边界不同，分子没有可比性。应在同一输入、硬件与工作负载下统一边界，再分别比较计算与端到端结果。

## 8. 从第一个失败处回查，不先怪硬件

|失败位置|优先核对|
|---|---|
|解析ONNX|首个不支持的算子、域、opset与插件|
|构建Engine|Profile关系、精度支持、工作区、显存和版本|
|加载Engine|运行库、GPU、插件与构建兼容条件|
|提交输入|输入名、dtype、真实尺寸、缓冲区和Profile|
|输出不一致|原始张量、预处理、校准分布、敏感层、解码与NMS|
|性能变差|预热、同步、数据复制、Shape/Batch、策略及计时边界|

独立实践的终点不是一份Engine，而是一份可复测的报告：源权重和交换图 → 浮点Engine → 有代表校准数据时的INT8 Engine；为每个制品保存环境、哈希、配置、同一黄金集输出、任务指标、P50/P95/P99、吞吐与资源峰值。没有条件做INT8时明确留空，不用随机校准数据制造“已完成”。

> [!question] 综合迁移
> Engine在开发机表现良好，换GPU后加载失败。为什么应优先保留并使用ONNX重建，而不是删除原图只反复修改Engine文件？

> [!answer]- 展开答案
> Engine是针对环境生成的执行结果，直接修改文件无法重新选择合法策略。上游图、权重和构建配置才提供可追踪的重建依据；在目标环境重新构建后仍要重新验收。
