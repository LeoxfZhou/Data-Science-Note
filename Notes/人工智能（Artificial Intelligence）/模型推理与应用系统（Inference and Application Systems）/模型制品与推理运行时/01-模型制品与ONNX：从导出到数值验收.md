---
title: 模型制品与ONNX：从导出到数值验收
status: approved_new_library
created: 2026-10-15
tags:
  - learning-tree/knowledge
  - engineering/inference
---
# 模型制品与ONNX：从导出到数值验收

知识整理入口：[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/00-推理运行时与容量知识笔记|00-推理运行时与容量知识笔记]]。基础阅读顺序为制品与ONNX → 模型量化 → LLM推理服务；TensorRT独立深入，不是服务讲义的必修前置。

你训练了一个小分类器：输入四个数，输出三个类别的分数。在自己的Python程序里，它能算出结果。现在另一个同事要在C++程序里使用它，你把权重文件发过去，事情就完成了吗？

还没有。同事至少会问：四个数按什么顺序排列？要不要归一化？三个分数分别对应哪三个类别？文件里的数字要按什么计算步骤使用？

本篇顺着这次交付走：**说明交付物 → 固定输入输出 → 导出计算图 → 检查并运行 → 比较结果 → 接入目标程序**。先理解每一步接住了什么问题，再深入图结构和检查工具。你只需知道张量有形状和类型，以及模型会用参数计算输出；不用先学完C++或编译器。

## 1. 交付的不只是一个权重文件

**权重（Weights）**是模型学到的数值参数。例如一个线性层要算“输入乘权重，再加偏置”，权重文件保存数值，却未必同时保存你写的Python类和业务预处理。

**模型制品（Model Artifact）**是这次模型交付需要的文件集合。除了权重，往往还有模型结构配置、类别表、输入约定和版本记录；语言模型还要匹配分词器。它不是某一种固定文件后缀。

先把容易混淆的对象放回这次交付：

|对象|在交付中承担什么工作|不能据此推断什么|
|---|---|---|
|权重或`state_dict`|保存参数及相关状态；加载方需要匹配的结构|不能只凭后缀保证能独立执行|
|计算图（Computational Graph）|描述运算及数据之间的连接|图存在不代表所有后端都能执行|
|模型格式（Model Format）|规定怎样保存权重、图或元数据|格式本身不会进行推理|
|推理运行时（Inference Runtime）|加载模型、安排算子、管理执行资源|能加载不等于结果与原程序一致|
|执行引擎制品（Engine）|保存针对目标环境构建的执行计划，例如TensorRT Engine|不能默认跨任意GPU或软件版本使用|

**检查点（Checkpoint）**还可能含训练进度、优化器状态，用于接着训练；推理交付通常不需要把全部训练状态带上。PyTorch权重、SafeTensors、ONNX、GGUF各有格式职责，不能通过改扩展名互换。

这里选择**开放神经网络交换格式（Open Neural Network Exchange, ONNX）**，是想把运算及参数交给另一个支持它的程序。**ONNX Runtime（ORT）**则是后面负责加载并执行图的软件。可以把它们理解为“计算说明书”和“执行说明书的程序”，但说明书仍有版本和算子支持限制，不是万能翻译器。

`onnx`包还提供参考执行器`onnx.reference`，用于理解、调试算子语义；它与面向部署优化的ORT不是同一个执行器，不能用参考执行速度代表生产性能。源模型也不限定为PyTorch：不同训练框架需要各自支持的导出或转换路径。

## 2. 同样四个数，顺序错了也能算出结果

假设四列特征的含义已经在训练时约定。接收方把第二列和第三列交换，矩阵乘法仍可能正常运行，结果却失去原来的含义。因此我们先写**输入输出契约（Input/Output Contract）**：不只写“输入一个数组”，而是写它的名字、类型、形状和语义。

本篇教学模型的契约是：

- 输入名`features`，32位浮点数，形状`[N, 4]`；`N`是一次共同计算的样本数，每一行是一份样本。
- 四列保持训练时的固定顺序；是否标准化以及均值、尺度由制品一起规定，不在服务里随意重新拟合。
- 输出名`logits`，形状`[N, 3]`；每行三个数是类别分数，不是已经归一化的概率。
- 输出列与类别表一一对应，不能仅按数值大小猜类别名称。

先把“顺序错了”落到一笔具体计算。后面的教学模型用三个输出分别取输入的前三列，偏置为0；假定三个输出列依次对应类别A、B、C。权重仅为演示，不代表训练出的业务规律。

| 交给模型的输入行 | 模型算出的三个分数 | 按最大分数选择 |
|---|---|---|
| 按约定顺序`[1, 2, 3, 4]` | `[1, 2, 3]` | 类别C |
| 错把第2、3列交换为`[1, 3, 2, 4]` | `[1, 3, 2]` | 类别B |

第一行的第二个输出是`0×1 + 1×2 + 0×3 + 0×4 + 0 = 2`；第二行相同位置变成`0×1 + 1×3 + 0×2 + 0×4 + 0 = 3`。模型忠实执行了同一套乘加，错误发生在输入列的对应关系。两行都是四个浮点数，矩阵运算和形状检查都可以成功，业务类别却改变了。

这是一笔手算，不是ONNX实测。它也说明黄金样本为什么应保存原始字段到数组的转换：如果源模型和新运行时同时收到同一份**已被错误交换**的数组，两边输出仍可能完全一致，数值对齐检查无法替你发现上游语义错误。

如果换成图像模型，`[N, 3, 224, 224]`只表达四个维度，并不会自动告诉接收者颜色顺序是RGB还是BGR、数值是0～255还是0～1。**NCHW**表示批次、通道、高、宽的轴顺序；即使总元素数量相同，NHWC也不能直接当成NCHW。

先明确归一化、裁剪、Resize、Softmax或检测框后处理是在图里面还是调用代码里面。把同一操作做两遍，或者双方都认为对方会做，都会造成部署偏差。

> [!question] 理解检查
> 同事传入的数组形状和类型都正确，输出也没有报错，为什么还不能说交付成功？

> [!answer]- 展开答案
> 还可能有列顺序、归一化、颜色或类别表不一致。形状验证保护“能否参与计算”，语义契约保护“计算的是不是同一件事”。需要用同一批冻结输入对照原程序输出和业务结果。

## 3. 把计算交给另一个程序：导出ONNX

**导出（Export）**不是把文件另存为一个后缀，而是让导出器描述模型计算，转成目标格式支持的算子及参数。我们提供一份示例输入，帮助导出器确定计算路径和输入结构；这份数据不代表全部业务测试。

先在专用环境安装所需库。下面命令会联网下载软件，不能在不清楚用途的现有环境里直接升级全部依赖：

```bash
python3 -m venv .venv-onnx-demo
source .venv-onnx-demo/bin/activate
python -m pip install torch onnx onnxscript onnxruntime numpy
# 副作用：创建隔离Python环境并安装导出及CPU推理依赖；没有下载模型权重。
# Windows PowerShell使用 .venv-onnx-demo\Scripts\Activate.ps1 激活。
python -m pip freeze
# 输出模式：当前环境包与版本，作为实验环境记录；它不替代直接依赖声明。
```

这里安装CPU版ORT便于先验证数据流；需要GPU时按官方兼容矩阵选择包、驱动和库，同一环境不要混装CPU/GPU两个发行变体。库能导入和GPU真正执行仍是两次检查。

下面是完整的最小导出示例。权重是为观察结果手工设定的，不是训练好的业务分类器；因此能精确推导输入`[1,2,3,4]`得到`[1,2,3]`，但不能拿它评价模型准确率。

```python
from pathlib import Path
import torch
from torch import nn

class TinyClassifier(nn.Module):
    def __init__(self):
        super().__init__()
        self.linear = nn.Linear(4, 3)

    def forward(self, features):
        return self.linear(features)

model = TinyClassifier().eval()
with torch.no_grad():
    model.linear.weight.copy_(torch.tensor([
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
    ]))
    model.linear.bias.zero_()

example = torch.tensor([[1.0, 2.0, 3.0, 4.0]], dtype=torch.float32)
with torch.inference_mode():
    print(model(example).tolist())  # 期望输出: [[1.0, 2.0, 3.0]]

output_dir = Path("exports-demo")
output_dir.mkdir(exist_ok=True)
output_path = output_dir / "linear.onnx"
if output_path.exists():
    raise FileExistsError("请选择新的实验目录，不覆盖已有模型")

program = torch.onnx.export(
    model,
    (example,),                 # 一个位置参数仍要写成元组。
    input_names=["features"],
    output_names=["logits"],
    dynamo=True,
)
program.save(output_path)
# 结果：成功导出时写出exports-demo/linear.onnx；本例固定输入形状[1,4]。
# 输出为[1,3]类别分数；尚未验证ORT执行和数值对齐。
```

`eval()`让模型采用评估行为，`inference_mode()`避免本次计算记录训练梯度，两者不是同一个开关。这个模型没有Dropout或BatchNorm，仍保留这一步以建立正确交付顺序。

当前示例显式选择`dynamo=True`，返回的`ONNXProgram`再负责保存。要支持变化的批次，应在这条导出路径使用`dynamic_shapes`；旧路径的`dynamic_axes`不能不分导出器直接照搬。最终选择的opset还要由目标运行时支持范围决定，而不是越新越好。[PyTorch导出接口](https://docs.pytorch.org/docs/2.14/onnx.html)

接下来要回答：文件确实生成了，但里面声明的输入、算子和外部数据是否完整？这属于图检查；只有再交给目标运行时执行，才能进入数值验收。

## 4. 打开图，先确认交出去的到底是什么

ONNX文件由**ModelProto**这样的结构保存整体模型信息，其中的图包含输入、输出、计算节点和参数。这里的Proto来自协议缓冲区（Protocol Buffers）的结构化表示，不是另一种神经网络。

沿本例走一遍：`features`进入线性运算，与已保存参数共同得到`logits`。图优化可能把它表达为一个Gemm，也可能拆成矩阵乘法和加法；验收依据是语义和结果，不是要求每次导出节点数量完全一样。

你会看到以下信息，但先记住它们回答的问题：

- **节点（Node）**：这一站做什么运算，读取哪些值，产生哪些值；`op_type`表示算子种类，`domain`区分算子所属定义域。
- **属性（Attribute）**：随节点保存的配置，例如某个算子的轴；它不同于每次请求传入的张量。
- **初始化器（Initializer）**：图内保存的常量张量，常用于权重。旧图或可覆盖权重的图可能同时把它列在输入中，所以不能看见`graph.input`就说都是业务方必须传入的数据。
- **值信息（ValueInfo）**：名字、类型和形状。固定维度是具体数字，符号维度如`batch`表示变化的轴，未知维度则连符号也没有。符号名不会自动规定业务允许的最小/最大值。

若某个阈值要由每次请求决定，就应把它纳入可变化的接口，而不是无意固定成节点属性。图还可保存生产工具、版本、许可说明、自定义键值及节点文档；这些是追踪来源的线索，不是对来源真实性的独立证明。

### 版本不是一个数字

**中间表示版本（IR Version）**规定模型结构协议；**算子集版本（Opset Version）**规定某个域采用哪一代算子定义。同一个模型可以为不同域声明不同opset，不能拿IR版本替代opset。

例如默认域声明opset18，并不要求图里每一个算子都有一个“18版”；解析器根据该版本选择适用的算子定义。导出器、ONNX检查库和ORT运行时也各有自己的软件版本，应分别记录。直接把图的版本字段从新数字改成旧数字，不会自动把算子的语义转换成旧版。

### 先读声明，再检查一致性

下面独立读取前面导出的文件，不依赖上一段的Python变量。这个展示函数只支持本篇使用的普通张量输入；遇到序列、映射等类型时明确停止，不把它们打印成假张量。

```python
import onnx
from onnx import TensorProto

graph_model = onnx.load("exports-demo/linear.onnx", load_external_data=True)

def tensor_contract(value_info):
    if not value_info.type.HasField("tensor_type"):
        raise TypeError("本示例只展示普通张量合同")
    tensor_type = value_info.type.tensor_type
    if not tensor_type.HasField("shape"):
        shape = "unknown-rank"
    else:
        dims = []
        for dim in tensor_type.shape.dim:
            if dim.HasField("dim_value"):
                dims.append(str(dim.dim_value))
            elif dim.HasField("dim_param"):
                dims.append(dim.dim_param)
            else:
                dims.append("?")
        shape = "[" + ", ".join(dims) + "]"
    return f"{value_info.name}: {TensorProto.DataType.Name(tensor_type.elem_type)}{shape}"

initializer_names = {item.name for item in graph_model.graph.initializer}
runtime_inputs = [item for item in graph_model.graph.input
                  if item.name not in initializer_names]
for item in runtime_inputs:
    print("input", tensor_contract(item))
for item in graph_model.graph.output:
    print("output", tensor_contract(item))
# 期望结构：input features: FLOAT[1, 4]；output logits: FLOAT[1, 3]。
print("IR:", graph_model.ir_version)
print("producer:", graph_model.producer_name, graph_model.producer_version)
print("metadata:", [(item.key, item.value) for item in graph_model.metadata_props])
# 输出模式：实际保存的生产工具及自定义元数据；空字段表示文件未提供。
print("opsets:", [(item.domain or "ai.onnx", item.version)
                  for item in graph_model.opset_import])
print("nodes:", len(graph_model.graph.node))
print("initializers:", len(graph_model.graph.initializer))
# 输出模式：实际导出器写入的版本和图统计，不预先编造节点数量。
onnx.checker.check_model(graph_model, full_check=True)
print("checker: PASS")  # 期望：合法图输出此行；失败时抛异常，不返回False。
```

初始化器过滤是在区分“已有默认参数”和“每次业务数据”，不意味着所有运行时都禁止覆盖初始化器。最终仍要读取运行时暴露的接口。本例没有稀疏初始化器；通用审计器还应处理稀疏初始化器及其他ONNX类型。

**结构检查器（Checker）**检查模型是否符合其支持的协议规则。`full_check=True`还进行形状推导检查，但不等于验证任意自定义算子的实现正确。对于超大模型，应按官方API使用路径检查，避免先把巨大模型序列化成字节；检查器通过仍不能证明可信、安全或足够快。[ONNX Checker接口](https://onnx.ai/onnx/api/checker.html)

### 形状推导不是拿数据跑一遍

**形状推导（Shape Inference）**沿算子规则传播形状与类型，例如从矩阵乘法输入维度推导输出维度。它不计算实际分类分数，遇到动态控制流、自定义算子或不完整信息时也可能无法推完整。

```python
from pathlib import Path
import onnx
from onnx import shape_inference

source = onnx.load("exports-demo/linear.onnx", load_external_data=True)
inferred = shape_inference.infer_shapes(source, check_type=True, strict_mode=True)
target = Path("exports-demo/linear.inferred.onnx")
if target.exists():
    raise FileExistsError(target)
onnx.save(inferred, str(target))
# 结果：另存增加可推导元信息的模型；没有真实执行推理，不覆盖原始制品。
```

大模型有时把参数放在旁边的**外部数据（External Data）**文件中。只复制`.onnx`可能留下计算图却丢掉权重；只计算主文件SHA-256也不能证明旁边的权重没变。交付必须把这些文件作为一个集合记录路径、大小与哈希。

### 用Netron沿数据流看图

**Netron**是模型结构查看器，方便检查输入输出、算子连接及参数，不负责证明运行结果正确。安装后可执行`netron exports-demo/linear.onnx`，或用下面入口：

```python
import netron
netron.start("exports-demo/linear.onnx")
# 副作用：通常启动本地查看服务并打开浏览器；不是推理测试。
# 需另行安装netron；敏感模型不要上传到不受控的在线查看器。
```

从输入走到输出，确认名字、类型、轴顺序、动态维、图内归一化/转置/Resize/Softmax、权重是否意外变成输入、自定义域和训练专用节点；也看输出是分数、概率还是检测框。图特别短可能是常量折叠或部分逻辑没有导入，不必然代表错误。

同时核对模型大小和参数量是否异常。即使看到Softmax，也只能说明存在归一化运算，不能据此认定输出概率已经经过业务校准。

> [!question] 理解检查
> 图末尾没有Softmax，checker却通过了，是否应该立刻补一个Softmax？

> [!answer]- 展开答案
> 先看输出合同。本例约定logits，直接按最大分数选类别不需要先归一化；盲目补Softmax会改变输出语义。checker检查结构，不替你决定业务合同。

## 5. 让目标运行时算一次：输入名也是接口

现在拿到了合法图，但还没有真正得到目标程序中的输出。ORT的**会话（Session）**负责加载模型、进行相关优化并安排执行。通常在启动阶段创建并复用，不是每个请求重新加载一次。

**执行提供程序（Execution Provider, EP）**为某类设备或后端提供算子执行能力。本例先明确使用CPU，避免把驱动问题与模型合同问题混在一起。

```python
import numpy as np
import onnxruntime as ort

session = ort.InferenceSession(
    "exports-demo/linear.onnx", providers=["CPUExecutionProvider"]
)
print([(item.name, item.type, item.shape) for item in session.get_inputs()])
# 期望结构：[('features', 'tensor(float)', [1, 4])]
print([(item.name, item.type, item.shape) for item in session.get_outputs()])
# 期望结构：[('logits', 'tensor(float)', [1, 3])]
features = np.array([[1, 2, 3, 4]], dtype=np.float32)
outputs = session.run(["logits"], {"features": features})
print(outputs[0].tolist())  # 期望输出: [[1.0, 2.0, 3.0]]
print(outputs[0].shape)     # 期望输出: (1, 3)
# run返回输出列表；指定的输出名顺序决定这里的返回顺序。
```

`feeds`字典把实际数组绑定到图输入名；给错名字、类型或维度时，应修合同，而不是盲目`reshape`。如果将`features`改成全零，本例偏置也为零，输出应为三个零；这检查的是另一条输入，不是把所有输出固定写死。

`ort.get_available_providers()`告诉你该环境暴露哪些EP；`session.get_providers()`显示会话所用EP配置。两者都不能单独证明每个节点实际跑在GPU。多EP优先级可能把不支持的节点放到后备CPU，造成设备复制开销，应结合运行日志或profiling检查实际分配；未接受的回退应使验收失败，而不是看到“CUDA”字符串就放行。

### 一次一个样本跑通，批量就一定能跑吗

前面的图固定`[1,4]`，传`[8,4]`不能假设可用。**动态形状（Dynamic Shape）**让指定维度在运行时变化，但“四列特征”仍可固定；动态不是随意改rank和轴含义。

选择现代导出路径时，可以在前面导出脚本中将示例换成`torch.ones(2, 4)`，并传入`dynamic_shapes={"features": {0: torch.export.Dim("batch", min=1, max=32)}}`。这里键对应`forward`参数名。使用批次2作示例是为了不把特殊的单元素轴误当成预期的变化轴；具体约束是否能导出仍取决于模型及导出器。

即使导出的ONNX输入显示`batch`，服务仍应自行拒绝业务预算外的批次，不能假设所有导出约束都会在每个运行时自动强制。至少测试最小、典型、最大尺寸，以及超限拒绝路径。新图保存为新文件，保留原静态图作对照。

## 6. 能运行之后：数值、业务与性能分别验收

本例手工参数容易核对，但复杂模型即使没有报错，也可能因为导出路径、算子实现或预处理不同而发生偏差。先把**同一份输入数组**交给源模型与ORT，保存原始输出，暂时不要只比较最终类别。

先回答“差了多少”，再回答“差得是否可以接受”。以下函数适用于普通实数浮点输出；拒绝空数组、非有限值和形状不一致，防止异常数据被平均值掩盖。

```python
import numpy as np

def compare_outputs(reference, actual):
    ref, got = np.asarray(reference), np.asarray(actual)
    if ref.shape != got.shape or ref.size == 0:
        raise ValueError("输出必须同形状且非空")
    if ref.dtype.kind != "f" or got.dtype.kind != "f":
        raise TypeError("本比较器只接受实数浮点输出")
    ref, got = ref.astype(np.float64), got.astype(np.float64)
    if not (np.isfinite(ref).all() and np.isfinite(got).all()):
        raise ValueError("输出包含NaN、Inf或转换溢出")
    with np.errstate(over="raise", invalid="raise"):
        error = np.abs(ref - got)
        maximum = float(error.max())
        # 先缩放再求平均，避免多个极大误差求和溢出。
        mean = 0.0 if maximum == 0.0 else float((error / maximum).mean() * maximum)
    return {"max_abs": maximum, "mean_abs": mean}

report = compare_outputs([1.0, 2.0, 3.0], [1.0, 2.001, 2.999])
print(round(report["max_abs"], 6))   # 输出: 0.001
print(round(report["mean_abs"], 6))  # 输出: 0.000667
try:
    compare_outputs([1.0], [float("nan")])
except ValueError:
    print("rejected")  # 输出: rejected
```

接回这三个数：逐位置的绝对误差约为`[0, 0.001, 0.001]`，最大值是`0.001`，平均值是`0.002 / 3 ≈ 0.000667`。代码没有直接把大误差相加，而是先除以最大值，变成`[0, 1, 1]`，求平均后再乘回`0.001`；数学上仍是同一个平均值，但能避免求和时的部分溢出风险。若最大误差为0，说明所有位置都相同，直接返回均值0，避免除以0。

为什么要看两种误差？均值说明整体偏差，最大值帮助发现少数位置的严重偏移。仅有它们仍不足以自动判通过，还要预先选定合适容差：

```python
import numpy as np

reference = np.array([[1.0, 2.0, 3.0]])
actual = np.array([[1.0, 2.0, 3.0]])
assert actual.shape == reference.shape
np.testing.assert_allclose(actual, reference, rtol=1e-4, atol=1e-5, equal_nan=False)
print("numeric comparison passed")  # 输出: numeric comparison passed
# 这是比较器演示，不是对尚未运行的ONNX文件出具验收结论。
```

`atol`是绝对误差容限，`rtol`是随参考值大小变化的相对容限，逐元素比较大致要求`|actual-reference| ≤ atol + rtol×|reference|`。接近零时绝对项尤其重要。浮点精度、算子和业务对误差的敏感度不同，不能把此处两个数字当通用标准，也不能测试失败就无限放宽容差。

接近也不等于决策必然相同。假设另一条样本的参考分数为`[1.0, 3.001, 3.000]`，目标运行时给出`[1.0, 3.000, 3.001]`：逐位置最大绝对差约为0.001，但最大分数对应类别从B变成C。这里仍是手算示意，是否满足数值容差取决于事先约定；它说明靠近决策边界时，小数值扰动也可能改变结果，因此还需任务指标和边界样本。不能为了让类别一致而事后随意改标签表或阈值。

原始张量接近之后，还要测试类别表、阈值、坐标缩放、批次对应关系。分类看预测及任务指标，检测还看解码和非极大值抑制（Non-Maximum Suppression, NMS），分割看像素对齐和区域指标；这些后处理可能把相近张量解释成不同业务结果。

### 快不快，要先说计时边界

**冷启动（Cold Start）**包括加载和初始化，**预热（Warm-up）**让典型执行路径先跑几次。只测预热后的算子时间，不包含上传、解码和排队；完整请求延迟则可能包含这些。两者都有用途，但不能混写成同一个“推理耗时”。

比较前固定模型版本、输入数据及形状分布、精度、设备、线程和并发。GPU执行常异步，计时要使用正确同步或设备事件；CPU计时方法不能不加说明地移植过去。记录吞吐、延迟分布、错误率和内存峰值，别只留最好一次。

> [!question] 理解检查
> 新运行时平均延迟更低、分类结果也一致，为什么还不能仅凭这两项批准上线？

> [!answer]- 展开答案
> 要确认测试输入、计时边界和失败分母一致，还要检查尾延迟、资源峰值、边界形状及业务后处理。丢弃超时请求后算出的“更低平均值”，可能只是隐藏了最慢请求。

## 7. 同事怎样复现你的结果：把合同和样本一起交付

现在你已经证明自己的输入能得到正确输出。但同事收到文件后，还不知道你测试的是哪个版本。模型文件名都叫`linear.onnx`，也可能里面的权重早已不同。因此交付不是只发一个附件，而是发一组可以互相核对的材料。

**黄金样本（Golden Sample）**是保留了输入及参考结果的测试样本。本例可以保存`[[1, 2, 3, 4]]`与`[[1, 2, 3]]`，再加零输入、边界形状和不同批次。它帮助定位迁移后哪一环变了，但不能替代真实业务测试集。

建议交付包明确区分下面几类文件，不要求所有项目机械照搬目录名：

```text
delivery/
  source/       源模型结构、权重来源和导出方法
  exchange/     linear.onnx及其实际需要的外部权重
  runtime/      运行时版本、后端配置与启动方法
  contracts/    输入输出、列顺序、预处理、类别与容差
  golden/       参考输入、输出和对应业务结果
  reports/      文件哈希、结构检查、数值和性能记录
```

**哈希（Hash）**用于检测文件内容是否改变。把每个文件的SHA-256与大小记录到清单，接收方重新计算后比较，就能发现传错版本或文件损坏。哈希本身不证明来源可信：攻击者若能同时替换文件和清单，两者仍可能一致；真实性还需要可信渠道或签名。

模型使用外部权重时，检查的是整组文件，不能只对`.onnx`算一次哈希。分词器、类别表或归一化配置改变，也会改变最终输出，即使权重完全相同。

### 先确认安全，再加载文件

结构检查不是安全沙箱。未知模型可能包含超大张量、复杂图或特殊算子；解析、形状推导和执行都会消耗资源。应先确认来源、许可、大小与文件清单，再在受限进程或隔离环境内检查，限制内存、时间及文件访问。不因运行checker而加载未知自定义插件。

外部权重路径也要验证：解析后的实际路径应位于批准的制品目录内，不能让`../`或符号链接把读取带到目录外。不能只检查路径字符串前缀；应按路径对象解析后验证归属，并控制目录在检查与读取期间不被不可信进程修改。

## 8. C++接入：名字、形状与内存必须一起有效

Python例子已经说明怎样把`features`送给运行时。换成C++，模型计算不会因此改变，但有一个新问题：**这块数据的内存由谁保管，它会活到什么时候？**

ONNX Runtime的C++接口包装了底层C接口。资源获取即初始化（Resource Acquisition Is Initialization, RAII）意味着对象负责在生命周期结束时释放资源；它减少手动释放，却不代表所有返回视图都拥有独立内存。拿到一个指针或形状视图时，仍要保留其所有者。

先只打印接口，不急着运行。下面骨架面向类Unix平台；Windows模型路径使用发行版要求的宽字符路径。需要目标平台的ONNX Runtime头文件和链接库，本机尚未编译验证。

```cpp
#include <onnxruntime_cxx_api.h>
#include <iostream>

int main() {
    try {
        Ort::Env environment{ORT_LOGGING_LEVEL_WARNING, "contract-check"};
        Ort::SessionOptions options;
        options.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);
        Ort::Session session{environment, "exports-demo/linear.onnx", options};
        Ort::AllocatorWithDefaultOptions allocator;

        std::cout << "inputs=" << session.GetInputCount() << '\n';
        std::cout << "outputs=" << session.GetOutputCount() << '\n';
        for (std::size_t index = 0; index < session.GetInputCount(); ++index) {
            const auto name = session.GetInputNameAllocated(index, allocator);
            // 保留类型对象：下面的张量类型视图借用它的生命周期。
            const auto type_info = session.GetInputTypeInfo(index);
            if (type_info.GetONNXType() != ONNX_TYPE_TENSOR) {
                std::cerr << "This example accepts tensor inputs only\n";
                return 1;
            }
            const auto tensor_info = type_info.GetTensorTypeAndShapeInfo();
            const auto shape = tensor_info.GetShape();
            std::cout << "input=" << name.get()
                      << ", rank=" << shape.size() << '\n';
            // name仍存在时使用name.get()；不把裸指针保存到外层长期使用。
        }
        // 本例模型的预期输出：inputs=1、outputs=1、input=features, rank=2。
        // 这里只检查元数据，没有执行Run，不证明预测正确。
    } catch (const Ort::Exception& error) {
        std::cerr << "Runtime contract check failed: " << error.what() << '\n';
        return 1;  // 模型无法加载等错误应成为调用方可识别的失败。
    }
}
```

注意这两步不能随意缩成`session.GetInputTypeInfo(index).GetTensorTypeAndShapeInfo()`后长期保存结果。当前接口返回的张量类型信息视图借用类型对象；临时所有者在语句结束时释放，随后再访问视图可能失效。保留`type_info`让所有权一目了然。

接下来真正调用`Run`之前，依次检查：

1. **名字**：输入`features`和输出`logits`来自元数据与合同，不能靠第一个字符串猜。多输出模型还要逐一解释每个结果。
2. **类型与形状**：输入是连续的`float32[1, 4]`，不是只要rank等于2就行。动态维先用本次真实尺寸替换；计算元素总数前拒绝非法维度，并检查乘法溢出。
3. **内存**：使用外部缓冲区创建张量时，确认API是否借用内存。借用情况下原缓冲区必须在推理读取完成前保持有效，不能创建后立即释放、扩容或移动。异步执行尤其要等完成信号。
4. **执行**：配置好CPU或GPU后端及对应内存位置后再调用`Run`。CPU缓冲区不能只换个设备标签就成为GPU数据。
5. **结果**：验证输出数量、类型、真实形状和有限值，再做类别解释。最后和Python使用同一黄金样本比较，证明语言切换没有改变合同。

> [!question] 理解检查
> C++程序能成功加载模型，也读到输入rank为2。为什么仍可能在一次调用中出错，甚至不报错却分类错误？

> [!answer]- 展开答案
> rank没有说明每个维度、类型、布局与内存生命周期。输入可能不是4列、缓冲区已失效，或四列的语义顺序错了。前两类可能触发错误；列顺序错却保持合法形状时，程序可能运行成功但结果不对。

## 9. 把检查变成可重复的工具

每次手工打印模型信息，容易漏掉版本或把旧结果当成新结果。下面把前面的动作组合成`inspect_onnx.py`：输入路径，先做检查，再输出JSON报告。报告只证明其明确列出的检查，不包含真实推理或业务验收。

为便于读懂，这个起步工具接受**可信、内嵌权重、张量输入输出的小模型**，主动拒绝外部权重。拒绝不是ONNX不支持，而是避免在没有完整路径审计时自动读取模型指定的其他文件。正式大型制品应使用第7节的整包清单和受限检查流程，不删掉拒绝条件后就宣称安全。

```python
import argparse
import hashlib
import json
from pathlib import Path

import onnx
from onnx import TensorProto


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def reject_external(message):
    # 遍历嵌套消息，不能只检查顶层initializer而漏掉子图常量。
    if message.DESCRIPTOR.full_name == TensorProto.DESCRIPTOR.full_name:
        if message.data_location == TensorProto.EXTERNAL or message.external_data:
            raise ValueError("外部权重需要独立的整包路径审计")
    for field, value in message.ListFields():
        if field.message_type is not None:
            if field.is_repeated:
                for child in value:
                    reject_external(child)
            else:
                reject_external(value)


def contract(value):
    if not value.type.HasField("tensor_type"):
        raise ValueError("此工具只汇总张量接口，不把序列或映射伪装成张量")
    tensor = value.type.tensor_type
    shape = None  # None表示未知rank；[]才是已知的零维标量。
    if tensor.HasField("shape"):
        shape = []
        for dim in tensor.shape.dim:
            shape.append(dim.dim_value if dim.HasField("dim_value") else
                         dim.dim_param if dim.HasField("dim_param") else None)
    return {"name": value.name,
            "dtype": TensorProto.DataType.Name(tensor.elem_type), "shape": shape}


def inspect(path, full_check=False, infer=False):
    path = path.resolve(strict=True)
    if not path.is_file() or not 0 < path.stat().st_size <= 256 * 1024**2:
        raise ValueError("需要非空、至多256 MiB的普通模型文件")
    before = sha256(path)
    model = onnx.load(path, load_external_data=False)
    reject_external(model)  # 在checker和形状推导之前执行。
    onnx.checker.check_model(model, full_check=full_check)
    if infer:
        model = onnx.shape_inference.infer_shapes(
            model, check_type=True, strict_mode=True)
    constants = {x.name for x in model.graph.initializer}
    constants.update(x.values.name for x in model.graph.sparse_initializer)
    report = {
        "path": str(path), "sha256": before,
        "ir_version": model.ir_version,
        "opsets": [{"domain": x.domain or "ai.onnx", "version": x.version}
                   for x in model.opset_import],
        "node_count": len(model.graph.node),
        "initializer_count": len(model.graph.initializer),
        "sparse_initializer_count": len(model.graph.sparse_initializer),
        "inputs": [contract(x) for x in model.graph.input if x.name not in constants],
        "outputs": [contract(x) for x in model.graph.output],
        "checker": "PASS", "full_check": full_check,
        "shape_inference_applied": infer, "inference_executed": False,
    }
    if sha256(path) != before:
        raise RuntimeError("检查期间模型文件改变，报告无效")
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("model_path", type=Path)
    parser.add_argument("--full-check", action="store_true")
    parser.add_argument("--infer-shapes", action="store_true")
    parser.add_argument("--json", dest="report_path", type=Path)
    args = parser.parse_args()
    report = inspect(args.model_path, args.full_check, args.infer_shapes)
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    if args.report_path is not None:
        # x模式拒绝覆盖已有报告或模型；父目录须事先存在。
        with args.report_path.open("x", encoding="utf-8") as stream:
            stream.write(rendered + "\n")
    print(rendered)


if __name__ == "__main__":
    main()
# 输出模式：JSON含哈希、版本、接口、检查状态；不输出预测结果。
# 失败模式：路径、大小、外部权重或checker错误会抛异常并非零退出。
```

从`main()`开始读：先解析路径和开关，再由`inspect()`读取图并调用`reject_external()`。后者沿嵌套消息继续向下检查，就像检查文件夹时不能只看最外一层；子图中的张量也可能引用外部权重。确认没有这种引用后，才交给checker与可选形状推导，最后提取接口并生成报告。因此打印`checker: PASS`只表示图检查通过，报告仍明确写着`inference_executed: false`。

`--full-check`开启更完整的检查；`--infer-shapes`另外推导并汇总形状，不改写源模型；`--json`保存新报告，省略时只打印。文件大小上限只是本示例的保守限制，不是ONNX上限，也不能限制解析后内存；仍须隔离和资源配额。两次哈希比较能发现一般意外变更，不能防住恶意并发替换，检查目录必须保持受控。

```bash
python inspect_onnx.py exports-demo/linear.onnx --full-check --infer-shapes \
  --json exports-demo/linear.audit.json
# 结果：打印并新建审计JSON；已有同名报告时拒绝覆盖。
# 这条命令不执行模型推理，也不生成部署性能结论。
```

把它接回本篇实操：第3节导出小模型 → 本节生成报告 → 第5节用ORT执行同一输入 → 第6节比较参考输出 → 保存合同、黄金样本与报告。再故意把输入改成三列，确认运行时会拒绝；把四列调换，观察合法形状也可能产生错误语义。前者练接口检查，后者说明为什么还需要业务样本。

### 外部权重不是不能检查，而是换成整包验收

上面的小工具故意拒绝外部数据，不能因此把大型模型从交付流程里丢掉。已经通过第7节来源、实际路径、完整文件清单及资源限制审查的制品，可以在受控副本中采用路径检查：

```python
from pathlib import Path
import onnx

approved_model = Path("approved-delivery/exchange/model.onnx")
onnx.checker.check_model(str(approved_model), full_check=True)
# 结果：检查通过时无返回值；失败时抛异常；路径模式可解析相邻外部数据。
# 前提：整个包已经按正文审查；本段不会自动完成路径安全或信任检查。
# 本机未执行，不把此调用当成任何真实模型的验收证据。
```

随后对主图及每个外部文件分别保存大小、SHA-256和相对路径；沿第5～6节执行目标运行时与数值比较。可容纳的模型才用`onnx.load(..., load_external_data=True)`把数据加载到内存；大模型不要为了打印元信息强行加载全部权重。超大图的形状推导应核对当前`infer_shapes_path`接口及输出外部数据布局，在新目录保存产物后重新核对整包清单。上面的内嵌模型JSON报告不能代替这一整包记录。

## 10. 出错时回到第一个失败边界

加载失败先查文件、权限与外部数据；checker失败再查IR、opset、节点引用和拓扑；会话创建失败查目标运行时支持的域、算子及后端库；输入被拒绝查名字、类型和每个维度。运行成功但数值不同，才沿预处理、模型模式、导出、算子实现和后处理逐层比较。

GPU没有参与时，应分别查安装包、可用后端、会话配置和实际节点分配。Netron图突然变短，可能是常量折叠，也可能是逻辑留在图外，不能仅凭节点数判断损坏。不要用调整阈值掩盖数值偏移，也不要直接修改opset版本字段冒充算子转换。

> [!question] 综合迁移
> 同事只替换了类别表，模型哈希、checker和数值对照都没变。原验收结论还能完整沿用吗？

> [!answer]- 展开答案
> 不能。模型数值证据可以继续作为相关证据，但业务解释已经变化，应更新整包版本并重新验证类别映射及业务结果。验收对象是交付系统，不只是权重字节。

## 依据与继续深入

- [ONNX加载与保存](https://onnx.ai/onnx/api/serialization.html)：加载外部权重的选项。
- [ONNX检查器](https://onnx.ai/onnx/api/checker.html)：检查层级及其参数。
- [ONNX Runtime C++入口](https://onnxruntime.ai/docs/get-started/with-cpp.html)：目标平台SDK与示例。

后续量化篇处理“模型太大时怎样压缩数值”，TensorRT篇处理“怎样为目标硬件构建执行计划”，服务篇处理“多个请求怎样共享有限资源”。这些都建立在本篇已经固定的输入输出和验收合同上。
