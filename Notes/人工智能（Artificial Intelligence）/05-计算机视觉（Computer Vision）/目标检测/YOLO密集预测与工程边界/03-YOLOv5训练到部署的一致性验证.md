---
title: YOLOv5训练到部署的一致性验证
status: promoted
created: 2026-10-19
implementation_reference: ultralytics/yolov5 v6.0
---
# YOLOv5训练到部署的一致性验证

概念参考：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/00-YOLO结构与训练策略知识笔记#8. YOLOv5 v6.0的结构与输出|YOLOv5结构与工程知识]]。

需要时回看[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/02-检测结构与训练配方怎样协作#6. 到YOLOv5时，名称相似也要重新读接口|v5结构与解码]]；候选框如何去重见[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/02-框怎样学习与去重：锚框、回归与 NMS#6. 同一目标被画了多次：NMS|NMS的具体过程]]。这些链接用于补足局部疑问，不要求先背完各代网络。

> [!info] 本组阅读位置
> 按“网格与多尺度机制 → 结构和训练配方 → 工程一致性”阅读；链接用于衔接，不要求先精通整套视觉课程。

- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/01-从网格责任到多尺度密集预测|1. 从网格责任到多尺度密集预测]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/02-检测结构与训练配方怎样协作|2. 检测结构与训练配方怎样协作]]

一张街景照片里有近处的行人，也有远处的行人。你在训练程序里看见框画得很准，换成导出的模型后，框却整体向下偏。这时先别急着重新训练：模型可能没有变差，只是部署程序把补在图片上下的灰边也算进了原图坐标。

这篇沿着同一张图检查五个交接点：**标注怎样描述原图 → 图片怎样进入网络 → 训练怎样产生权重 → 导出怎样改变运行方式 → 预测怎样还原并验收**。每次交接都要说清输入、输出及谁负责转换。检测器的结构原理不在这里重新讲一遍。

## 1. 固定版本和输入输出契约

“用了YOLOv5”还不够精确。同名模型跨版本可能换掉输入层、池化结构或导出接口。本篇以官方仓库 `ultralytics/yolov5` 的 `v6.0` 为实现参照；这是为了能追溯代码，不表示推荐把旧依赖未经安全检查直接用于新生产项目。

先把一次调用说完整：程序接收一张解码后的彩色图片，缩放并补边，统一颜色顺序，把像素转换成网络要求的数值和维度；网络给出候选框与分数，后处理筛掉重复框，再还原到原图坐标。**读取图片、网络前向和业务结果是三个不同接口**，不能认为一个 `.onnx` 文件自动包含整条流程。

对于标准三尺度模型、640×640输入、80类，解码后的候选数为：

$$
3(80^2+40^2+20^2)=25200.
$$

三个尺度每个位置各有3种参考框。每个候选带中心坐标、宽高、目标性分数及80个类别分数，总计85个数，所以常见的解码结果形状是 `(B, 25200, 85)`。这里 `B` 是批量张数，25200不是最终检测到的物体数；大多数候选随后会被过滤。类别数、输入尺寸或检测层变化时，不能硬编码这个形状。

输入也要明确：官方常见前处理把图片转换为RGB、按通道在前排列为 `(B, 3, H, W)`，并把像素缩放到0～1。若用OpenCV读取，起点通常是BGR；若用其他封装，先检查它是否已经转换，避免再交换一次。训练时检测头返回的原始多尺度张量与推理时解码结果不同，不应拿训练态输出直接当像素框。

交付模型时同时交付类别名称及编号、代码版本、预处理参数、坐标格式、分数含义和后处理阈值。仅有权重文件不能证明这些条件一致。

## 2. 先让标签确实指向原图中的那个人

YOLO文本标签通常一行一个物体：`class_id center_x center_y width height`。类别编号从0开始，后四项相对**原始图片宽高**归一化；它们不是左上角坐标，也不是网格内偏移。

假设原图宽500、高300，行人的框是左上角 `(50, 30)`、右下角 `(150, 270)`。中心为 `(100, 150)`，宽100、高240，因此标签为：

```text
0 0.2 0.5 0.2 0.8
# 含义：类别0；中心在原图宽的20%、高的50%；框宽20%、框高80%。
```

注释用于阅读，不要把这行注释写入训练标签文件。只有确实没有目标的图片才是负样本；“尚未标注”不能冒充“没有目标”，否则模型会受到相反监督。

训练前先把标签还原画回原图，抽查近景、远景、边缘和空图。数值都在0～1内仍可能标错，例如交换宽高、类别编号错位、误把左上角当中心。数据划分应隔离同一视频的高度相似帧或同一场景近重复图片，否则验证集会高估泛化。

> [!question] 理解检查
> 原图先补灰边变成正方形，再把原标签直接交给网络，为什么可能出错？

> [!answer]- 参考答案
> 标签描述的是原图坐标；缩放和平移后，物体在新画布中的位置及归一化比例会变化。图像与框必须使用同一次几何变换，不能只改变图片。

## 3. 等比缩放后，灰边也是坐标的一部分

信箱式缩放（Letterbox）先保持宽高比缩放，再补边，让图片适配网络尺寸。它不把瘦高的人直接拉成矮胖的人，但因此多出了一步：预测还原时要去掉补边。

还是宽500、高300的图片，目标画布640×640。缩放比例是：

$$
r=\min(640/500,640/300)=1.28.
$$

缩放后宽640、高384，垂直还差256，因此上、下各补128像素。原图点 `(50, 30)` 进入画布后为 `(64, 166.4)`：先乘1.28，再给纵坐标加128。反过来必须先减128再除1.28，不能交换顺序。

这段代码只验证坐标关系，不读取或缩放真实图片：

```python
scale = 1.28
left, top = 0, 128
original_point = (50.0, 30.0)
canvas_point = (
    original_point[0] * scale + left,
    original_point[1] * scale + top,
)
restored_point = (
    (canvas_point[0] - left) / scale,
    (canvas_point[1] - top) / scale,
)
print(tuple(round(v, 2) for v in canvas_point))  # 输出: (64.0, 166.4)
print(tuple(round(v, 2) for v in restored_point))  # 输出: (50.0, 30.0)
```

上述例子使用固定正方形画布。v6.0官方 `letterbox()` 默认 `auto=True`，会把剩余补边按 `stride` 取模，求满足步长要求的较小矩形；本例256对32取模为0，结果可为384×640，而不是640×640。若部署模型要求固定640×640，应明确采用固定尺寸分支，不能把默认行为想当然地当成正方形。

还要区分三种选项：`scaleup=False`不允许放大小图；`scaleFill=True`在相应分支直接拉伸到指定尺寸，宽高缩放比例可不同；`color=(114,114,114)`是默认补边颜色，不是图像归一化后的数值。`auto`与`scaleFill`在该实现中有分支优先级，不应同时打开后猜行为。

余量为奇数时，两侧整数边框可能相差1像素。官方函数返回的半补边值也可能为小数；部署端应复现与训练/验证一致的坐标约定，并保留实际变换元数据，不另写一套取整规则。

### 把同一次变换保存下来，再还原完整的框

单个点说明了顺序，真正画框还需要处理四个坐标及越界。下面保留固定画布、允许放大、等比缩放这一条分支，**不实现图片重采样，也不实现 `auto` 或拉伸分支**。`original_hw` 和 `target_hw` 都按高、宽传入；框则按 `x1, y1, x2, y2`，不要把两种顺序混用。

```python
import math

def letterbox_geometry(original_hw, target_hw=(640, 640)):
    h, w = original_hw
    target_h, target_w = target_hw
    sizes = (h, w, target_h, target_w)
    if any(not isinstance(v, int) or isinstance(v, bool) or v <= 0 for v in sizes):
        raise ValueError("image dimensions must be positive integers")

    ratio = min(target_h / h, target_w / w)
    resized_h, resized_w = round(h * ratio), round(w * ratio)
    if min(resized_h, resized_w) == 0:
        raise ValueError("resized image would have a zero dimension")
    # 半补边用于该实现的连续框坐标约定；整数边框用于实际画布。
    pad_x = (target_w - resized_w) / 2
    pad_y = (target_h - resized_h) / 2
    borders = (
        round(pad_x - 0.1), round(pad_y - 0.1),
        round(pad_x + 0.1), round(pad_y + 0.1),
    )  # 顺序：left, top, right, bottom。
    return ratio, (resized_h, resized_w), (pad_x, pad_y), borders

def restore_xyxy(box, ratio, padding_xy, original_hw):
    h, w = original_hw
    if min(h, w) <= 0 or not math.isfinite(ratio) or ratio <= 0:
        raise ValueError("invalid geometry")
    x1, y1, x2, y2 = box
    pad_x, pad_y = padding_xy
    if not all(math.isfinite(v) for v in (*box, pad_x, pad_y)):
        raise ValueError("coordinates must be finite")
    if x1 > x2 or y1 > y2:
        raise ValueError("expected ordered xyxy corners")
    # 先去补边，再除缩放；最后限制在原图边界，不先四舍五入。
    return (
        min(w, max(0.0, (x1 - pad_x) / ratio)),
        min(h, max(0.0, (y1 - pad_y) / ratio)),
        min(w, max(0.0, (x2 - pad_x) / ratio)),
        min(h, max(0.0, (y2 - pad_y) / ratio)),
    )

ratio, resized_hw, padding_xy, borders = letterbox_geometry((300, 500))
restored = restore_xyxy((64, 192, 320, 448), ratio, padding_xy, (300, 500))
print(ratio, resized_hw, padding_xy, borders)
# 输出: 1.28 (384, 640) (0.0, 128.0) (0, 128, 0, 128)
print(tuple(round(v, 1) for v in restored))
# 输出: (50.0, 50.0, 250.0, 250.0)
```

这次框例使用原图中的另一块区域，目的是验证四角还原，而非沿用第2节的标签数值。计算过程中保留浮点数；展示时才取一位小数，避免较小框反复取整积累误差。

再改变两个条件检验函数，而不是只验证一个恰好对称的例子。以下代码接着上一块运行：

```python
ratio, resized_hw, padding_xy, borders = letterbox_geometry((301, 500))
assert resized_hw == (385, 640)
assert padding_xy == (0.0, 127.5)
assert borders == (0, 127, 0, 128)
# 结果: 奇数补边左右/上下不必相同；半补边与整数边框不能混成一个字段。

outside = restore_xyxy((-10, -10, 700, 700), 1.28, (0, 128), (300, 500))
assert outside == (0.0, 0.0, 500, 300)
# 结果: 越界坐标被裁到原图；这不代表框一定有检测价值。

try:
    letterbox_geometry((0, 500))
except ValueError as error:
    print(error)  # 输出: image dimensions must be positive integers
```

若整个框都在灰边里，裁剪后可能变成零面积框，后处理还要过滤；不能把坐标合法误认为检测正确。上面的往返检查验证连续框坐标约定，不证明图片插值逐像素可逆。部署若采用另一种对齐约定，应保存并使用那一次实际变换的元数据，不能直接混用本函数。

## 4. 标签不是发给所有候选框的同一份作业

现在图片和框对齐了，网络却会产生数万个候选。假如让所有候选都去拟合近处那个人，远处的人就没有自己的预测位置；假如全部都当背景，网络又学不会检测。因此训练先做**目标分配（Target Assignment）**：决定哪些位置、哪些锚框负责哪个真实物体。

锚框（Anchor）是参考宽高，不是已经找出的物体。v6.0先把真实框宽高换算到各检测层的网格尺度，再比较它与各锚框的宽高比例。比例差异足够小的可以匹配，不是只选全局最大IoU的一个框。一个真实目标因此可能产生多个正样本。

这里的 `anchor_t` 是比例差异阈值。以网格尺度下真实宽高 `(4, 2)`、锚框宽高 `(2, 2)` 为例，宽高比例为 `(2, 1)`；同时检查比例及倒数，最大偏差为2。阈值设4时符合小于4的要求。若真实框改为 `(10, 2)`，最大偏差为5，就不符合。实际阈值应读本次超参数文件，不把示意值当所有版本常量。

目标中心靠近格子边界时，v6.0还会按条件把监督扩到邻格。这样“从左格挪一点点到右格”不必造成责任突然完全切换；但不是无条件把周围八格全部标正。正样本索引输出包含图片编号、锚框编号、网格行列，后面的损失只在对应位置读取预测。

训练前的自动锚框检查（AutoAnchor）处理另一个问题：现成锚框是否适合本数据的宽高分布。它可检查适配度并在需要时搜索更合适的参考尺寸；这属于训练准备，不是每次反向传播都把锚框当普通模型参数更新。修改类别或图像尺寸也不等于自动解决锚框不匹配。

### 三类错误分别由谁纠正

一个负责行人的候选，可能框歪了、目标性过低，或把人分成其他类别。三个损失分别提供反馈：

- **框损失**在匹配的正样本上比较预测框与真实框。v6.0使用完整交并比（Complete IoU，CIoU）相关损失，除了重叠还考虑中心与形状；没有正样本时不能凭空计算正样本框误差。
- **目标性损失**覆盖各候选位置。负位置通常目标为0；正位置不是一律为1，该版本使用脱离梯度并截断到非负的CIoU质量作为目标。这让“有物体”与“框得如何”发生联系，不能直接当校准好的类别概率。
- **类别损失**在正样本上学习类别。该版本多类使用基于原始分数的二元交叉熵 `BCEWithLogitsLoss`，单类时跳过这一项。不要先手动做Sigmoid再交给这个损失，否则接口语义错了。

三者加权求和，权重属于训练配置。分类使用独立二元目标时，标签平滑也不能照搬“其他类别均分剩余概率”：v6.0的平滑目标为正类 `1−ε/2`、负类 `ε/2`，而不是要求所有类别目标之和等于1。

> [!question] 理解检查
> 一张空图没有正样本，是不是就完全没有训练作用？

> [!answer]- 参考答案
> 不是。它通常没有正样本框和类别损失，但仍可通过目标性损失约束背景位置的误报。前提是真正的空图，而不是漏标图片。

## 5. 一次参数更新之后，还留下了哪些状态

损失计算完，优化器（Optimizer）根据梯度更新训练参数；动量等状态会影响下一次更新，所以恢复训练不仅需要模型权重。v6.0的训练入口提供SGD和 `--adam` 选项，不应给它套上其他版本的优化器参数。

自动混合精度（Automatic Mixed Precision，AMP）让适合的运算使用较低精度，并配合梯度缩放；它不等于把所有输入和参数永久转换成FP16。学习率预热（Warmup）则让早期更新逐步进入目标范围，后续调度继续改变步长。它们改变训练行为，不改变“输出框最后必须还原到原图”的契约。

指数移动平均（Exponential Moving Average，EMA）另外维护一份平滑参数。可把它理解为降低相邻更新的抖动：训练模型刚变了，EMA副本只向新值靠近一部分。验证时使用EMA并不意味着优化器正在更新EMA副本；二者职责不同。

v6.0训练期间的检查点包含当前模型、EMA、EMA更新次数、优化器状态及轮次等。`last.pt`指最近保存的状态，`best.pt`按验证适应度选择；“best”不是业务测试集保证，也不一定代表每一类都最好。训练正常结束会对last/best执行优化器清理，因此续训前应检查实际检查点仍有何种状态。已清理权重可以作为新微调的起点，但不能假称与未中断训练完全等价。

实验记录至少保留数据划分与版本、代码commit、环境、类别顺序、超参数、日志和检查点。曲线下降只能证明某个训练目标在下降，还要看独立验证集、各类别和失败样本。近景识别很好而远景漏检严重时，总平均指标可能掩盖业务问题。

## 6. 导出成功之后，先证明结果没有换含义

开放神经网络交换格式（ONNX）描述可由其他运行时执行的模型计算图。导出主要改变表示及执行后端，不应悄悄改变类别编号、输入颜色或坐标系。但某些导出路径可能包含不同后处理，因此必须检查实际输入输出，不能只看扩展名。

先在同一张图上分层比较：原图一致；预处理后的张量一致；网络候选输出的形状、含义和数值在约定误差内；相同阈值与非极大值抑制（NMS）后结果可接受；最后再检查框还原。若只比较最终画出的框，无法知道偏差来自模型、阈值还是几何变换。

v6.0的导出脚本直接提供TorchScript、ONNX、CoreML和TensorFlow系列分支。TensorRT、NCNN、Edge TPU等部署链路各有额外转换、算子、硬件或量化条件，不能写成这个tag直接接受所有后端名称。CoreML文件也不要机械套用后来版本的产物后缀。

后端选型要从实际设备出发，而不是只换文件后缀。ONNX可交给ONNX Runtime、OpenCV DNN等执行，但各自支持的算子、版本和执行提供程序不同，应实际加载测试。TensorRT Engine通常为具体环境构建，不能默认换GPU或运行时版本仍可用；部分版本支持显式兼容模式，但有前提和代价，不能把它视为所有旧Engine已有的能力。参见[NVIDIA兼容性说明](https://docs.nvidia.com/deeplearning/tensorrt/latest/inference-library/engine-compatibility.html)。

CoreML面向Apple平台，TFLite面向相应轻量运行环境；Edge TPU还要求匹配的编译与受支持计算路径。FP16、INT8和剪枝也不是同一种“变小”：前两者改变数值表示，剪枝改变保留的结构或权重模式。量化路径可能需要代表性数据来确定数值范围，应覆盖真实输入分布，再验收精度；生成较小文件不证明硬件加速已生效。这里保留选择边界，不假设本篇旧版本导出脚本能完成所有转换。

常用导出参数的职责如下：

|参数|输入含义与结果|应检查的边界|
|---|---|---|
|`--weights`|选择可信检查点作为模型来源|类别及架构必须对应；不要加载不可信的pickle权重|
|`--include onnx`|只请求ONNX导出分支|不是同时请求完整业务前后处理|
|`--imgsz 640 640`|提供导出示例的高宽|固定尺寸模型不能随意喂另一种尺寸|
|`--dynamic`|请求动态轴|运行时仍有约束；不是所有尺寸和批量自动正确|
|`--opset 13`|明确ONNX算子集版本|与目标运行时支持范围一起验证，避免CLI与函数默认值差异|
|`--device cpu`|选择导出所用设备|该版本CPU不能配合`--half`|
|`--half`|在支持路径上请求半精度|还需硬件、算子和精度验证，不等于必然更快|

**脚本打印结束不等于模型可用。** 某些导出函数捕获异常后只打印失败；应检查文件新生成、能被目标运行时加载、真实输入能执行、输出可对齐。不要因为旧同名文件仍存在就误判本次导出成功，实验目录应隔离。

## 7. 最小实践：从小数据检查到导出对照

先使用已获授权、脱敏且标注正确的少量图片检查管线，再进行正式训练。下面用单类行人举例；20张左右仅适合流程冒烟测试，不能据此宣称泛化性能。训练、验证、测试按独立场景划分，样本不足时明确指标不稳定，不把同一图放入三个集合。

在一个新的实验目录中准备数据：

```text
experiment/
  street.yaml
  street/
    images/train/  images/val/  images/test/
    labels/train/  labels/val/  labels/test/
  yolov5/          # 固定v6.0仓库，命令在这里运行
```

相同图片和标签使用相同文件名主干，例如 `frame001.jpg` 对应 `frame001.txt`。`street.yaml`如下；它是配置文件，不是Python：

```yaml
path: ../street
train: images/train
val: images/val
test: images/test
nc: 1
names: [person]
```

这里的 `path: ../street` 与命令的运行目录配套：在 `experiment/yolov5/` 中执行时，它指向相邻的 `experiment/street/`。v6.0读取配置后拼接 `path` 与 `train/val/test`，并不自动把相对路径解释为YAML文件所在目录。如果把命令移到别处执行，先改成正确的路径，必要时在本地配置中使用绝对路径；不要只搬走YAML就期待含义不变。

以下命令会访问网络、安装依赖、下载可能缺失的权重并写入实验产物。只在专用环境执行，不在笔记Vault中运行；先核对旧版本与本机Python/PyTorch兼容性。这里记录流程，不声称已在本机完成训练或导出。

```bash
git clone --branch v6.0 --depth 1 https://github.com/ultralytics/yolov5.git
cd yolov5
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
git rev-parse HEAD
# 输出模式: 当前代码commit；保存它和成功安装后的环境版本，不只写“v6”。

python train.py --data ../street.yaml --weights yolov5s.pt \
  --imgsz 640 --batch-size 4 --epochs 3 --workers 0 \
  --device cpu --project runs/learning --name street_smoke
# 副作用: 建立训练目录，保存配置、日志及权重；3轮仅验证流程，不保证模型可用。
# CUDA机器可把device改为0；不要在没有CUDA的机器照抄此改法。
```

没有加 `--exist-ok`：同名目录存在时，官方脚本可能增加后缀。必须从日志确认实际路径，下面命令假设首次运行确实生成了 `runs/learning/street_smoke/`。

```bash
python val.py --data ../street.yaml \
  --weights runs/learning/street_smoke/weights/best.pt \
  --imgsz 640 --batch-size 1 --device cpu
# 输出模式: 验证指标和耗时；另外查看逐图漏检、误检，不把小样本指标当上线证明。

python export.py --weights runs/learning/street_smoke/weights/best.pt \
  --include onnx --imgsz 640 640 --opset 13 --device cpu
# 期望产物: 对应best.onnx；需实际检查加载和输出，不仅检查扩展名或结束日志。
```

上述 `val.py` 默认使用验证集。只有模型与阈值选择结束后，才用同一入口增加 `--task test`评估配置中的测试集；`--iou-thres`控制NMS，不是把评估指标中的所有IoU门槛统一改成该数值。若要查看逐类汇总，可增加 `--verbose`。这些选项已经按v6.0入口核对，仍不等于命令已实际执行。

最后选取同一批未参与训练的图片，在PyTorch与ONNX运行时对照。将同一预处理张量交给两端，保存候选输出并记录最大绝对误差、相对误差和最终检测差异；容差取决于数值精度与业务要求，不凭空给所有后端设统一通过值。完成选择和调参后再使用独立测试集报告结果，测试集不能反复用于调阈值。

## 8. 测速要测用户等待的时间，而不是只测一个漂亮数字

网络前向耗时只覆盖计算图；端到端延迟还包括读取、解码、缩放、传输、NMS和结果序列化。先决定要优化哪一个，再比较设备或后端。

吞吐量是单位时间处理多少张，单请求延迟是一个请求从进入到结果可用等多久。一次batch处理8张耗时40ms，平均每张计算成本5ms、吞吐约200张/秒，但这一批的请求并不是每个只等5ms；还可能先等组批。GPU异步执行时，应在正确同步边界或使用设备事件计时，否则容易只测到提交任务的时间。

测速记录模型规模、权重、设备、运行时版本、输入尺寸、精度、batch、预热次数、重复次数及统计口径。报告中位数和高分位延迟，说明是否包含前后处理。n/s/m/l/x主要体现深宽等规模选择，P6类配置还会改变检测尺度；更大的模型不保证在你的设备上满足实时性，更小也不保证业务召回足够。

配置中的深度因子影响模块重复次数，宽度因子影响通道数，但还会经过取整等实现规则，不能说因子翻倍就让整网精确翻倍。权重文件大小还受保存精度、训练状态影响，不等于激活峰值或真实运行内存。端侧应检查热降频与峰值内存；服务器除了吞吐，还要看排队与尾延迟；小数据集则优先排查过拟合、类别失衡和域偏移，不只升级模型规模。

出错时按首次分歧定位：类别错先查编号映射；框整体平移先查补边；框大小成比例出错先查缩放和宽高顺序；仅导出后异常先查输入布局、解码是否重复和算子支持；显存不足再看输入尺寸、batch和运行时占用，不直接删掉必要预处理。

> [!question] 综合迁移
> PyTorch框正确，ONNX框偏移，但两端输入张量完全相同。下一步应该重训，还是继续定位？

> [!answer]- 参考答案
> 继续定位。先比较网络原始/解码输出的含义和数值，再检查NMS与坐标还原是否相同，尤其是否重复解码、重复去padding。只有证据指向模型训练本身，重训才有针对性。

## 实现依据

- [YOLOv5 v6.0 检测头](https://github.com/ultralytics/yolov5/blob/v6.0/models/yolo.py)
- [v6.0 前处理](https://github.com/ultralytics/yolov5/blob/v6.0/utils/augmentations.py)
- [v6.0 标签分配与损失](https://github.com/ultralytics/yolov5/blob/v6.0/utils/loss.py)
- [v6.0 训练及检查点](https://github.com/ultralytics/yolov5/blob/v6.0/train.py)
- [v6.0 导出入口](https://github.com/ultralytics/yolov5/blob/v6.0/export.py)
