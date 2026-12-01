---
title: YOLOv8：从多尺度特征到类别和边界
tags: [learning-tree/approved, c-teacher/1.0]
status: published
c_teacher_version: "1.0"
created: 2026-10-14
updated: 2026-10-14
---

# YOLOv8：从多尺度特征到类别和边界

概念参考：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/00-目标检测基础知识笔记#YOLOv8：特征、距离分布与监督|YOLOv8机制知识]]。


学习位置：前一篇 [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/03-检测评估：从一次匹配到 AP 与业务指标|检测评估：从一次匹配到 AP 与业务指标]]。下一篇 [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/05-视频检测：从逐帧结果到可复核事件|视频检测：从逐帧结果到可复核事件]]。只在需要时回看；本篇会就地提醒必需概念。

## 0. 把前面的检测链装进一台具体模型

继续看同一条走廊：远处的车很小，近处的人很大，系统既要分清是什么，也要知道边界在哪里。YOLOv8把这些需求放进一次网络前向计算。本篇先让你看到整条链路，再沿每一步回答“为什么还缺这一块”。

必要前置是图片张量、框的坐标和IoU；不需要背熟所有历史YOLO。卷积可以先理解成用同一组可学习的小窗口提取局部模式，特征图是这些模式在不同位置的响应。我们接下来观察响应如何成为类别和四条边。

> [!note] 版本边界
> 本篇针对YOLOv8检测设计，不把后续YOLO版本倒写成YOLOv8。软件接口应在实际运行环境固定版本；当前文档的默认参数不等于历史版本默认参数。

## 1. 一张图片怎样变成多尺度候选

主干（Backbone）提取特征；颈部（Neck）让不同细节尺度交换信息；检测头（Detection Head）将特征转换成待解码的预测。这三个名称先记职责即可。

YOLOv8 检测器是无锚框（Anchor-free）的一阶段检测器。它接收图片张量，从多个尺度位置预测类别分数和边界距离；推理阶段再把这些表示解码成框。

```text
图片 B×3×H×W
  ↓ Backbone：提取多层视觉特征
多尺度特征
  ↓ Neck：自顶向下与自底向上融合
融合特征 P3/P4/P5
  ↓ 解耦 Head：分类分支 + 框分布分支
原始密集预测
  ↓ 解码、置信度筛选、NMS、坐标还原
每张图 0～N 个 {class_id, confidence, xyxy}
```

“无锚框”表示不为每个位置预设多组宽高锚框，不表示没有特征图位置、参考点或标签分配。

|阶段|输入|关键参数|输出|
|---|---|---|---|
|预处理|原始图片或图片列表|`imgsz`、颜色通道、归一化、Letterbox|`B×3×H×W` 图像张量|
|Backbone + Neck|图像张量|模型尺度、网络 YAML|P3/P4/P5 等多尺度特征|
|Detect Head|每个尺度的融合特征|类别数 `nc`、离散范围 `reg_max`|分类 logits 与四边距离分布|
|解码与后处理|原始密集预测|`conf`、`iou`、`max_det`、类别过滤|每张图的 `xyxy`、置信度与类别|

YOLOv8 检测头没有 YOLOv5 锚框头中的独立 objectness 输出分支。分类分数与框质量通过标签分配和损失共同对齐；不要把旧版 YOLO 的 `4 + 1 + C` 通道公式套到 YOLOv8。

> [!question] 理解检查
> 为什么无锚框模型仍有大量候选预测？

> [!answer]- 参考答案
> 多尺度特征图上的许多位置都会输出分类与边界表示，只是它们不再依附预设宽高的锚框。

## 2. Backbone：从像素提取分层特征

先看远处那辆车：边缘是局部线索，“车”是更综合的模式。主干逐层组合这些线索，但空间变小也可能丢掉小物体，所以后面需要多尺度融合。

Backbone 逐步降低空间分辨率、提高通道数，使浅层保留边缘和细节，深层积累语义。YOLOv8 常用卷积、C2f 与 SPPF 组成主干。

![[Attachments/Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/04-YOLOv8：从多尺度特征到类别和边界/04-YOLOv8：从多尺度特征到类别和边界-20260727113839511.png|650]]

*图 1：YOLOv8整体网络。图中“Head”区域包含了本文单独称作Neck的融合路径；两个标注层级不同，不表示结构冲突。沿下采样、上采样、拼接，最后到三个检测输出阅读。*

### 2.1 C2f 为什么存在

C2f 先用卷积产生两组隐藏特征：一组作为较短路径，另一组依次通过多个瓶颈块（Bottleneck，这里由卷积变换组成，可按配置带短接）；每个 Bottleneck 的输出都会参与最终拼接，再经卷积融合。名称不保证每次都缩窄通道，具体宽度由配置决定。它的目的不是“让网络神奇地更深”，而是在计算量、梯度传播和多深度特征复用间折中。

![[Attachments/Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/04-YOLOv8：从多尺度特征到类别和边界/04-YOLOv8：从多尺度特征到类别和边界-20260727113852347.png|520]]

*图 2：左侧C3与右侧C2f对照。重点看右侧各个Bottleneck输出怎样一起进入末端拼接；不是两边都叫C2f。*

### 2.2 SPPF 为什么放在主干末端

快速空间金字塔池化（Spatial Pyramid Pooling Fast, SPPF）让当前特征读取更大邻域：

SPPF 连续使用相同池化核扩大感受野，并拼接多个尺度的上下文。它改变的是特征可见范围，不会自动把任意尺寸输入变成固定尺寸输出。

> [!question] 理解检查
> C2f 中的短路径有什么价值？

> [!answer]- 参考答案
> 它保留较直接的信息和梯度路径，再与更深变换后的特征融合，减少所有信息都必须穿过同样深度的限制。

## 3. Neck：让小目标细节与高层语义相遇

小目标需要边缘，判断类别又需要周围语义；只保留浅层或深层都会少一类线索。特征金字塔网络（Feature Pyramid Network, FPN）将深层语义传向高分辨率层；路径聚合网络（Path Aggregation Network, PAN）的思想再补自底向上的传递。Neck 使用类似 FPN/PAN 的双向融合：高层特征上采样并与浅层特征拼接，随后又通过下采样把融合信息向深层传回。

```text
top_down: upsample(deep_features) -> concatenate(shallow_features) -> fuse
bottom_up: downsample(fused_features) -> concatenate(deeper_features) -> fuse
```

若输入为 $640\times640$，常见步长 8、16、32 对应约 $80\times80$、$40\times40$、$20\times20$ 的预测网格。确切通道数取决于模型规模和配置，不应把某个变体的数字当作所有 YOLOv8 的固定值。

> [!question] 理解检查
> 为什么只使用最深层特征通常不利于小目标？

> [!answer]- 参考答案
> 深层特征空间分辨率低，小目标可能在多次下采样后只剩极少位置；融合浅层细节能保留更精细的位置信息。

## 4. 解耦检测头：分类和定位分别输出

现在同一位置已经既看到细节也看到周围语义，但“像车吗”和“车边缘在哪里”仍是两种任务。解耦头（Decoupled Head）为它们保留不同输出分支，而不是把分类分数当作位置精度。

检测头接收每个尺度的融合特征，并分成两条职责不同的分支：

- 分类分支：每个位置对各类别输出 logits；
- 回归分支：为左、上、右、下四个方向输出离散距离分布。

这里的“位置”是特征网格上的**锚点（Anchor Point）**。它只是一个参考坐标，不带预设宽高，因此不违背 Anchor-free。解码时，从锚点分别向左、上、右、下移动预测距离，就得到 `xyxy` 框。

![[Attachments/Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/04-YOLOv8：从多尺度特征到类别和边界/04-YOLOv8：从多尺度特征到类别和边界-20260727113927486.png|560]]

*图 3：上方YOLOv5耦合头与下方YOLOv8解耦头对照。YOLOv8分类与回归分支职责不同，原始输出不是最终的xyxy、score、class表格，仍须解码。*

在这里讨论的YOLOv8检测头中，`reg_max`表示每条边的离散桶数；桶编号从0到`reg_max-1`。每个位置的原始输出通道数为：

$$
C_{out}=C_{classes}+4\times reg\_max
$$

例如 80 类、`reg_max=16`：

```python
num_classes = 80
reg_max = 16
channels_per_location = num_classes + 4 * reg_max
print(channels_per_location)  # 输出: 144
```

这 144 个通道不是 144 个最终框。回归分布要经 Softmax 与期望解码，类别 logits 也要转换为分数。

这里的logits是网络给出的原始分数，不必落在0到1之间。四边距离各自用Softmax把一组桶分数变成和为1的权重，再按桶编号加权求距离；分类分支则对各类别使用Sigmoid得到筛选分数。这两种转换作用不同，不能把所有144个数放进同一个Softmax。后面会用1.75这个距离具体算一次。

下面用一个确定的锚点和四边距离演示框解码。距离先在特征坐标中表示，再乘该层步长变成输入图像像素：

```python
from typing import Tuple


def distance_to_box(
    anchor_xy: Tuple[float, float],
    ltrb: Tuple[float, float, float, float],
    stride: int,
) -> Tuple[float, float, float, float]:
    """把锚点到左、上、右、下的距离解码为输入画布上的 xyxy。"""
    anchor_x, anchor_y = anchor_xy
    left, top, right, bottom = ltrb
    if min(left, top, right, bottom) < 0 or stride <= 0:
        raise ValueError("四边距离必须非负，stride 必须为正数")

    return (
        (anchor_x - left) * stride,
        (anchor_y - top) * stride,
        (anchor_x + right) * stride,
        (anchor_y + bottom) * stride,
    )


box = distance_to_box(
    anchor_xy=(10.5, 6.5),
    ltrb=(2.0, 1.5, 3.0, 2.5),
    stride=8,
)
print(box)  # 输出: (68.0, 40.0, 108.0, 72.0)
```

> [!question] 理解检查
> 为什么训练头的 144 个通道不能直接解释成 `[x1,y1,x2,y2,score,class]`？

> [!answer]- 参考答案
> 四条边各用多个离散桶表示概率分布，类别也以 logits 表示；它们需要解码和后处理后才成为最终框。

## 5. DFL：用分布表示边界距离

知道了四边距离，问题又来了：真实距离可能是1.75，不是整数。分布焦点损失（Distribution Focal Loss, DFL）让模型学习邻近桶的权重，而不是硬选一个格子。下面先看解码，再看训练怎样要求它输出这种权重。

单个连续距离可由相邻离散桶的概率分布表示。推理时对桶编号求期望：

$$
\hat d=\sum_{i=0}^{reg\_max-1}p_i i
$$

```python
probabilities = [0.0, 0.25, 0.75, 0.0]
distance = sum(index * probability
               for index, probability in enumerate(probabilities))
print(distance)  # 输出: 1.75
```

DFL 监督的是离散分布，解码输出仍是连续距离。最终通过参考点和特征步长把四边距离还原成图片坐标。

训练时，真实连续距离若落在相邻两个桶之间，会把监督权重分给这两个桶。例如目标距离为 `1.75`，桶 1 和桶 2 的目标权重分别为 `0.25` 和 `0.75`。因此 DFL 不是把真实距离粗暴四舍五入成整数。 对这一边，训练损失为$-0.25\log p_1-0.75\log p_2$；预测可以在其他桶仍有概率，并非强制只留下两个桶。两个预测分布即使期望同为1.75，分布损失也未必相同。

桶范围有限，目标超出时不能无损表示；实现需限制目标以免右邻桶越界。作为明确版本例，[Ultralytics v8.3.0 DFLoss](https://github.com/ultralytics/ultralytics/blob/v8.3.0/ultralytics/utils/loss.py)把目标上限设为reg_max−1−0.01。这个范围是特征单位，换成像素还要乘步长；不是固定只能预测16像素。推理计算期望，不再计算带真值的DFL损失。


> [!question] 理解检查
> 为什么概率集中在桶 1 和桶 2 时，仍能得到 1.75 这样的连续距离？

> [!answer]- 参考答案
> 解码取离散桶编号的加权期望，所以输出不必等于某个整数桶。

## 6. 标签分配：决定哪个位置负责哪个真值

训练时没有“每个位置天然属于哪个目标”的答案。标签分配器接收预测分类质量、预测框与真实框，输出正样本位置及其监督目标。

任务对齐分配器（Task-Aligned Assigner）不是只找“最像车”的位置，而是同时看类别分数与框的位置质量。它使用同时考虑分类与定位的对齐度，常用形式可概括为：

$$
t=s^{\alpha}\cdot u^{\beta}
$$

先用简化的 $\alpha=\beta=1$ 看为什么要相乘：位置A的类别分数为0.9、定位质量为0.2，对齐度是0.18；位置B分别为0.7和0.8，对齐度是0.56。因此B虽然没有最高类别分数，却更适合承担这个目标。指数控制两项对排序的影响；这些教学数值不是官方默认超参数。

其中 $s$ 是对应类别分数，$u$ 是定位质量；概念推演常用IoU，具体Ultralytics实现可能使用截断为非负的CIoU，须核对固定版本，不能把公式示意当成源码逐行实现；实现还会结合“锚点是否位于真实框内”、每个真值的 Top-k 候选和冲突消解。公式用于理解职责，`topk`、$\alpha$、$\beta$ 等具体参数应以所用版本源码为准。

```text
预测位置 + 分类分数 + 解码框 + Ground Truth
  ↓ 候选范围过滤
  ↓ 计算分类—定位对齐度
  ↓ 每个真值选择 Top-k 候选并处理冲突
正样本位置 + 分类目标 + 框目标
```

标签分配发生在当前预测的基础上，所以它是动态的：同一个特征位置在训练早期和后期可能获得不同的匹配质量。动态不等于随机，选择仍由候选范围、对齐度、Top-k 与冲突规则决定。

> [!question] 理解检查
> 只按分类分数选正样本会有什么风险？

> [!answer]- 参考答案
> 可能选中“认为类别对、但框离目标很远”的位置。联合定位质量能让分类可信度与框质量更一致。

## 7. 损失函数：分类、框形状和边界分布共同学习

YOLOv8 检测训练通常组合：

- 分类损失：二元交叉熵（Binary Cross-Entropy, BCE），比较类别logits与目标分数；logits是尚未转换为概率形式的原始分数；
- 框回归损失：完整交并比（Complete IoU, CIoU）在重叠之外考虑中心距离和长宽比，用于约束解码框；
- DFL：监督四边距离的离散分布。

$$
L=\lambda_{box}L_{box}+\lambda_{cls}L_{cls}+\lambda_{dfl}L_{dfl}
$$

三个 $L$ 分别是整体框、分类和边界分布的误差；三个 $\lambda$ 是各项误差的权重，不是模型预测的概率。先分别计算误差，再按权重求和得到用于反向传播的总损失，因此调整某个权重是在改变训练时更重视哪种错误，不是直接调高对应评估指标。

损失下降只说明训练目标变好，不等于验证 mAP 必然提升。必须在独立验证集上观察 AP、逐类错误和过拟合。

当前 `v8DetectionLoss` 的职责顺序可以概括为：

```text
拆分 Head 输出
  ↓
把距离分布解码成候选框
  ↓
Task-Aligned Assigner 产生前景掩码、目标类别分数和目标框
  ↓
所有位置计算分类 BCE
  ↓
只对前景位置计算框损失和 DFL
  ↓
乘以各项 loss gain，供反向传播
```

这个顺序解释了为什么标签分配需要当前预测框，也解释了为什么没有正样本的位置不会计算框回归损失。

> [!question] 理解检查
> 为什么已有 IoU 框损失还要 DFL？

> [!answer]- 参考答案
> IoU 类损失直接约束解码后的整体框；DFL 进一步监督每条边的离散距离分布，两者提供互补信号。

## 8. 训练与推理不是同一条尾部流程

```text
训练：Head 原始输出 → 解码 → 标签分配 → 分项损失 → 反向传播 → 参数更新
推理：Head 原始输出 → 解码 → 置信度筛选 → NMS → 坐标还原 → 结果对象
```

NMS 不参与普通反向传播；Ground Truth 和标签分配不参与推理。Ultralytics 高层 API 返回的 `Results` 已包含框对象，但其字段和后处理行为仍要按固定版本核对。

```python
from ultralytics import YOLO

from pathlib import Path
weights = Path("yolov8n.pt")
if not weights.is_file():
    raise FileNotFoundError("请先准备本地权重；本示例不触发下载")
model = YOLO(str(weights))
results = model.predict(source="example.jpg", conf=0.25, verbose=False)

first = results[0]
print(first.orig_shape)       # 输出形态: (原图高度, 原图宽度)
print(first.boxes.xyxy.shape) # 输出形态: torch.Size([检测数量, 4])
print(first.boxes.conf.shape) # 输出形态: torch.Size([检测数量])
print(first.boxes.cls.shape)  # 输出形态: torch.Size([检测数量])
```

这段代码需要本地权重、图片和兼容版本，本文仅做接口静态核对，不伪造具体检测数量。

> [!question] 理解检查
> 为什么模型的原始 Head 输出数量远多于最终检测框数量？

> [!answer]- 参考答案
> 多尺度的每个位置都产生候选；置信度筛选和 NMS 会删除低分与重复候选。

## 9. 常见误区与故障定位

- 把 YOLOv8 称为“永远最快或最准”：性能取决于模型规模、数据与硬件；
- 把无锚框理解为没有参考点：仍有特征位置和分配规则；
- 把训练损失与 mAP 当成同一指标：目标、尺度与协议不同；
- 直接解析内部张量却不固定版本：内部输出结构可能变化；
- 预训练 COCO 类别直接当成消防业务标签：预训练模型不会凭空认识自定义“烟雾”“安全帽佩戴正确”等语义；
- 视频现场差：检查数据划分是否把同一视频相邻帧泄漏到训练与验证。

> [!question] 理解检查
> 模型能检测 `person`，为什么不能据此断言“人员佩戴了安全帽”？

> [!answer]- 参考答案
> `person` 只证明检测到人。安全帽及佩戴关系需要对应标签、检测/分类模型或关系判断规则。

## 10. 独立实操：从张量职责解释一次预测

选择一张图和固定 YOLOv8 权重，记录：输入尺寸、三个预测尺度、分类通道、回归通道、最终框数量、置信度阈值和 NMS IoU。再选一个最终框，画出“参考位置 → 四边距离 → `xyxy`”的解码示意。

验收标准：不看框架源码也能说明每个张量的职责；涉及具体通道或字段时能指出所依据的模型规模与软件版本。

> [!question] 理解检查
> 独立实操中为什么既要记录 `reg_max`，又要记录最终 `xyxy`？

> [!answer]- 参考答案
> `reg_max` 决定训练头如何表示每条边的离散距离，`xyxy` 是这些分布经 Softmax、期望、锚点和步长解码后的最终几何结果。两者分别描述内部表示与外部输出，不能相互替代。

## 参考资料

- [Ultralytics YOLOv8 Models](https://docs.ultralytics.com/models/yolov8/)
- [Ultralytics Predict Mode](https://docs.ultralytics.com/modes/predict/)
- [Ultralytics Train Mode](https://docs.ultralytics.com/modes/train/)
- [Ultralytics `v8DetectionLoss` Source](https://github.com/ultralytics/ultralytics/blob/main/ultralytics/utils/loss.py)
- [Ultralytics Task-Aligned Assigner Source](https://github.com/ultralytics/ultralytics/blob/main/ultralytics/utils/tal.py)


