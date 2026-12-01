---
title: 框怎样学习与去重：锚框、回归与 NMS
tags: [learning-tree/approved, c-teacher/1.0]
status: published
c_teacher_version: "1.0"
created: 2026-10-14
updated: 2026-10-14
---

# 框怎样学习与去重：锚框、回归与 NMS

按概念查阅：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/00-目标检测基础知识笔记|00-目标检测基础知识笔记]]。


学习位置：前一篇 [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/01-目标检测：从图片到可解释的框|目标检测：从图片到可解释的框]]。下一篇 [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/03-检测评估：从一次匹配到 AP 与业务指标|检测评估：从一次匹配到 AP 与业务指标]]。只在需要时回看；本篇会就地提醒必需概念。

我们继续看走廊里的两辆车。模型刚开始并不知道“车的边缘在哪里”，而学会以后又可能围着同一辆车画出十个相似的框。本篇连接这两个问题：**训练时谁负责学这个目标，推理时哪些框只是重复报告。**

## 1. 先看完整过程，别把三种框混在一起

训练会用到真实框——人标出的答案；锚框是预设的几何参考；预测框是模型实际输出。三者不是同一个东西。首先安排哪些候选负责哪些真实目标，再学习类别与位置；推理时没有真实框，模型只能根据自己产生的候选去重。

```text
training: reference boxes -> assignment with ground truth -> target offsets -> loss -> update
inference: predicted offsets -> decoded boxes -> score filter -> duplicate suppression
```

这里只需知道：框用四个数表示；交并比（Intersection over Union, IoU）是两框交集面积除以并集面积，范围0到1，越大越重叠。它不判断类别。下面训练匹配和推理去重都会用它，但比较的对象不同。

## 2. 参考框只是起点：锚框与形状覆盖

锚框（Anchor Box）是在特征图位置上预先定义的参考框，具有指定尺度（Scale）与长宽比（Aspect Ratio）。锚框式检测器不直接从任意坐标开始预测，而是分类锚框并回归它相对真实框的偏移。
> [!tip] 大白话理解（Plain-language Intuition）
> 锚框像预先准备的不同尺寸纸样：模型先选最接近目标形状的纸样，再说明中心应移动多少、宽高应缩放多少。纸样提供起点，但选错数量和比例也会制造大量无用候选。

### 解决的问题与边界

- 一个位置可放置多个锚框，使其能同时提出不同尺度、比例的候选。
- 相对偏移通常比直接回归绝对像素坐标更易参数化。
- 锚框本身不保证高召回率或快速收敛，效果依赖覆盖率、匹配策略、损失与数据。
- YOLOv1 的网格责任限制不能简单归因于“没有锚框”；其每个网格可预测多个框，但类别预测与包含目标中心的网格绑定，密集相邻目标仍受结构约束。

现在让“纸样”落到四个数。把尺度定义为面积的平方根、比例定义为宽除以高：面积相同的纸样可以又窄又高，也可以又宽又扁。不能只看到“32”就以为宽和高都是32。

```python
from math import sqrt


def anchor_size(scale: float, ratio: float) -> tuple[float, float]:
    if scale <= 0 or ratio <= 0:
        raise ValueError("scale 与 ratio 必须为正数")
    width = scale * sqrt(ratio)
    height = scale / sqrt(ratio)
    return round(width, 2), round(height, 2)


print(anchor_size(32, 1.0))   # 输出: (32.0, 32.0)
print(anchor_size(32, 4.0))   # 输出: (64.0, 16.0)
```

### 人工尺度与长宽比

Faster R-CNN 的经典 RPN 在每个滑动位置组合多个尺度和长宽比。常见教材示例是 3 个尺度乘 3 个比例形成 9 个锚框，但实际配置应依据特征步长、输入尺寸和数据分布。

### 宽高聚类

如果训练图片里大部分目标又窄又高，随手设置的一组正方形参考框可能不合适。聚类是在许多真实框中找出几种代表性宽高，让参考形状更贴近当前数据。这里的 $k$ 表示要选几种代表形状，聚类中心（Centroid）就是每组使用的代表宽高；它不是某个目标在图片中的中心坐标。

YOLOv2 使用训练集真实框宽高执行 $k$-means，并采用：
$$
d(box,centroid)=1-\operatorname{IoU}(box,centroid)
$$
该距离关注形状重叠而非大框主导的欧氏距离。聚类前必须明确宽高是否按输入尺寸归一化，以及不同检测尺度如何分配聚类中心。

### 覆盖率检查

- 统计每个真实框与最佳锚框的最大 IoU。
- 按目标尺寸和长宽比检查低覆盖群体。
- 重新设计输入分辨率、特征步长或锚框，而不是只增加锚框数量。

宽高聚类比较形状时，需要把框放在共同中心；否则位置差会混入本来只想度量的形状差。Faster R-CNN 的区域建议网络（Region Proposal Network, RPN）负责生成待进一步判断的候选区域，这里的九种形状只是经典设置，不是所有检测器的固定要求。

> [!question] 理解检查
> 正方形参考框增加十倍，为什么仍可能学不好很细的杆状目标？

> [!answer]- 参考答案
> 数量不改变形状覆盖，也不能补回特征图丢失的细节；还要检查比例、输入分辨率、步长和匹配质量。更多框也会增加背景样本与计算成本。

## 3. 候选很多，谁来负责这辆车

有了参考框，还缺一张“分工表”。如果一个候选明显覆盖车辆，就让它学习车辆类别和边界；明显在空地，就学习背景；边界模糊的候选可以暂时忽略。这个分工表称为标签分配（Label Assignment），它不是最终检测结果。

标签分配决定每个锚框是正样本（Positive）、负样本（Negative）还是忽略样本（Ignored）。典型静态规则包括：

1. 与某个真实框 IoU 达到正阈值的锚框设为正样本。
2. 一些实现把各真实框的最佳 IoU 锚框也列为正样本候选，尽量避免目标无人负责；若多个真值竞争同一候选，仍须消解冲突，不能无条件保证各有独立候选。
3. 与所有真实框 IoU 低于负阈值的锚框设为背景负样本。
4. 位于两个阈值之间的锚框忽略，不参与部分或全部损失。
教材中常用 `IoU >= 0.5` 作为正样本、`IoU < 0.3` 作为负样本、中间区间忽略的示例；这些数值不是所有检测器的默认契约。
> [!tip] 大白话理解（Plain-language Intuition）
> 标签分配像安排导师：与真实框最合适的候选负责学习它，明显不合适的学习背景，模棱两可的先不处罚。若让太多候选负责同一目标会产生重复和类别不平衡；太少则可能漏掉难例。

### 重要实现差异

- Faster R-CNN RPN、SSD、YOLOv2/v3/v5 的匹配阈值和保证规则不同。
- 现代动态分配器会结合分类分数、IoU、中心先验或任务对齐度，不只使用固定 IoU 阈值。
- 正负样本极不平衡可通过采样、难例挖掘（Hard Negative Mining）或焦点损失（Focal Loss）处理。
- 训练匹配 IoU 阈值与数据集评估 IoU、NMS IoU 是三个不同参数。

把规则缩小到一个候选，才能看见阈值边界。下面接收它与最佳真值的IoU，只演示静态阈值；没有实现每个真值最佳匹配、冲突消解和采样。

```python
def assign_label(iou: float, negative=0.3, positive=0.5) -> str:
    if not 0 <= negative <= positive <= 1:
        raise ValueError("要求 0 <= negative <= positive <= 1")
    if not 0.0 <= iou <= 1.0:
        raise ValueError("IoU 必须位于 [0, 1]")
    if iou >= positive:
        return "positive"
    if iou < negative:
        return "negative"
    return "ignore"


print([assign_label(iou) for iou in (0.72, 0.40, 0.10)])
# 输出: ['positive', 'ignore', 'negative']
```

若同一候选成为多个真值的最佳匹配，还必须按具体算法消解冲突。因此“强制最佳匹配”是一些实现的策略，不是任何数据下都能无条件保证每个真值获得不同候选。

## 4. 已经知道该学谁，怎样把框挪过去

假设参考框中心在(50,50)，宽40、高20；车辆真值中心在(55,47)，宽60、高10。需要学的是“右移5、上移3、宽放大1.5倍、高缩小一半”。中心位移除以参考尺寸，便于不同尺度共用参数；宽高取对数，使放大和缩小对应正负变化。

设锚框中心与尺寸为 $(x_a,y_a,w_a,h_a)$，真实框为 $(x^*,y^*,w^*,h^*)$：
$$
t_x^*=\frac{x^*-x_a}{w_a},\quad t_y^*=\frac{y^*-y_a}{h_a},\quad
t_w^*=\log\frac{w^*}{w_a},\quad t_h^*=\log\frac{h^*}{h_a}
$$
解码预测偏移 $(t_x,t_y,t_w,t_h)$：
$$
x=t_xw_a+x_a,\quad y=t_yh_a+y_a,\quad
w=e^{t_w}w_a,\quad h=e^{t_h}h_a
$$
中心偏移按锚框尺寸归一化，宽高使用对数比例，让放大和缩小具有较对称的数值表达。

星号代表训练答案，未带星号的偏移代表网络预测。编码是把答案转成模型应学习的数；解码则把预测数还原成可画出来的框。指数与对数互为逆操作，但过大的预测值仍可能溢出，所以需要检查有限值和合理范围。

```python
from math import exp, log


def encode_box(anchor, target):
    ax, ay, aw, ah = anchor
    tx, ty, tw, th = target
    if min(aw, ah, tw, th) <= 0:
        raise ValueError("锚框和真实框的宽高必须为正数")
    return (
        (tx - ax) / aw,
        (ty - ay) / ah,
        log(tw / aw),
        log(th / ah),
    )


def decode_box(anchor, offsets):
    ax, ay, aw, ah = anchor
    dx, dy, dw, dh = offsets
    return (
        dx * aw + ax,
        dy * ah + ay,
        exp(dw) * aw,
        exp(dh) * ah,
    )


anchor = (50.0, 50.0, 40.0, 20.0)
target = (55.0, 47.0, 60.0, 10.0)
offsets = encode_box(anchor, target)
restored = decode_box(anchor, offsets)

print(tuple(round(value, 3) for value in offsets))
# 输出: (0.125, -0.15, 0.405, -0.693)
print(tuple(round(value, 1) for value in restored))
# 输出: (55.0, 47.0, 60.0, 10.0)
```

往返恢复失败时，先检查角点/中心、宽高、单位，而不是先多训练几轮。原实现中的宽高检查不等于完整输入验证：生产调用还应拒绝NaN/无穷值，并限制指数解码范围。

### 同一个目的，不同检测器怎样参数化

对于网格偏移 $(c_x,c_y)$、锚框宽高 $(p_w,p_h)$ 和网络输出 $(t_x,t_y,t_w,t_h)$：
$$
b_x=\sigma(t_x)+c_x,\quad b_y=\sigma(t_y)+c_y
$$
$$
b_w=p_we^{t_w},\quad b_h=p_he^{t_h}
$$

- Sigmoid 把中心的网格内偏移限制在 $(0,1)$；最终坐标还需按网格和输入尺寸换算。
- 指数保证宽高为正，但大 $t_w,t_h$ 可能产生数值过大，具体实现会采用初始化、裁剪或不同参数化控制。
- YOLOv5 等实现的宽高解码公式已有变化，不能机械套用上述公式。
> [!warning] 坐标格式边界（Coordinate Contract）
> 编码前必须确认使用 `xyxy`、`xywh`、像素坐标还是归一化坐标，以及右下边界是闭区间还是半开区间。格式混用会造成训练标签和 IoU 全部错误。

这里网格中心偏移是网格单位，宽高与锚框单位一致；必须完成相同的步长换算才能比较。不能把Faster R-CNN的中心偏移公式与YOLO的网格公式各取一半混用。

> [!question] 理解检查
> 网络输出的宽度偏移为0，为什么不代表预测框宽度为0？

> [!answer]- 参考答案
> 在指数解码里，exp(0)=1，因此预测宽度等于参考宽度；网络输出的是相对变化，不是最终像素宽度。

## 5. 不预设宽高，是否就不需要分工

先回顾刚才使用的**锚框方案**有什么收益和代价，再看无锚框方案究竟省去了哪一部分。下面“优点”和“代价”都指锚框，不能把它们误读成无锚框的特性。

### 优点

- 提供尺度和比例先验，可在同一位置预测多个候选。
- 与密集卷积输出自然结合，便于构建多尺度检测头。
- 有成熟的匹配、采样和回归经验。

### 代价

- 锚框数量、尺度、比例和阈值形成额外超参数，换数据集可能需要重新调整。
- 密集锚框产生大量背景样本，并增加分类、内存和后处理负担。
- 锚框覆盖差会降低某些尺寸或长宽比目标的匹配质量。

无锚框检测器可预测中心热图、关键点或特征位置到边界的距离。FCOS 和 Ultralytics YOLOv8 是现代无锚框代表。

- **减少的内容**：不再预设一组锚框宽高，不需要锚框聚类。
- **仍然存在的内容**：特征网格/点、正负区域、尺度分配、标签分配和框解码。
- **取舍**：减少一类超参数，但并未消除所有匹配与尺度设计问题。

无锚框（Anchor-free）的“无”通常指不预设宽高模板，不代表没有位置。比如一个特征点可预测到四条边的距离；仍要告诉它何时负责哪个目标。后面的YOLOv8会沿这条路继续，本篇先把训练责任与推理查重分开。

### 把同一个真值换一种表示

前节真值中心(55,47)、宽60高10，对应角点(25,42,85,52)。选择内部参考点(50,47)，它到左、上、右、下边界的距离为(25,5,35,5)。按(x−l,y−t,x+r,y+b)解码就得到同一个真值。前者从有宽高的参考矩形预测偏移，后者从坐标点预测四边距离，少的是宽高模板，不是位置和监督责任。

这里是手算编码，不是网络预测。内部点才有四个正距离；多个目标包含同一点时仍需按检测器规则分配责任。不能只因一个模型是Anchor-based就宣布密集小目标更强，也不能只因Anchor-free就宣布部署更快；输入分辨率、特征步长、头部、分配、后处理和运行环境都参与结果。

## 6. 同一目标被画了多次：NMS

学会了边界，仍可能出现重复：不同位置都认出了同一辆车。非极大值抑制（Non-Maximum Suppression, NMS）接收同坐标系的预测框、分数，返回应保留的**原索引**；它不参考真实框，不产生新类别，也不会把漏掉的车补回来。

输入为候选框集合 $B$、分数 $S$、重叠阈值 $t$，通常还先应用最低置信度阈值。

1. 按分数从高到低排序。
2. 取最高分框 $M$ 加入结果集合 $D$。
3. 计算 $M$ 与剩余框的 IoU。
4. 抑制满足 $\operatorname{IoU}(M,b)>t$ 的重复框。
5. 对未被抑制的框重复步骤 2–4，直到集合为空或达到最大检测数。

### 伪代码

```text
# Pseudocode: geometric IoU and sorting are abstract operations.
order = sort_indices_by_score(scores, descending=True)
keep = []
while order:
    current = order.pop(0)
    keep.append(current)
    order = [i for i in order if IoU(boxes[current], boxes[i]) <= iou_threshold]
# 结果: keep 为保留的原索引；此处是不可直接运行的英文伪代码。
```

### 六框示例

假设车辆框分数为 $F>E>D>C>B>A$：

- 第一轮保留 $F$；若 $B,D$ 与 $F$ 的 IoU 超过阈值，则抑制 $B,D$。
- 剩余 $A,C,E$ 中保留最高分 $E$，再根据 $E$ 与 $A,C$ 的 IoU 抑制重复框。
- 重复直到没有候选框。
这里的结果取决于具体坐标和阈值，不能仅凭分数顺序确定最终保留集合。


以下最小 NMS 使用已经给出的 IoU 矩阵，突出控制流：每轮保留当前最高分框，再删除与它重叠过高的同类候选。

```python
scores = [0.95, 0.90, 0.60]
iou = [
    [1.00, 0.80, 0.10],
    [0.80, 1.00, 0.15],
    [0.10, 0.15, 1.00],
]

order = sorted(range(len(scores)), key=scores.__getitem__, reverse=True)
kept: list[int] = []
while order:
    best = order.pop(0)
    kept.append(best)
    order = [candidate for candidate in order if iou[best][candidate] <= 0.5]

print(kept)  # 输出: [0, 2]
```

实际工程可使用 `torchvision.ops.nms`。输入框必须为 `xyxy`，Shape 是 `[N,4]`；分数 Shape 是 `[N]`；返回值是按分数降序排列的 `int64` 原索引。

```python
import torch
from torchvision.ops import nms

boxes = torch.tensor(
    [
        [0.0, 0.0, 4.0, 4.0],
        [0.5, 0.0, 4.5, 4.0],  # 与索引 0 高度重叠。
        [10.0, 10.0, 14.0, 14.0],
    ]
)
scores = torch.tensor([0.95, 0.90, 0.60])

keep = nms(boxes, scores, iou_threshold=0.5)
print(keep.tolist())  # 输出: [0, 2]
print(boxes[keep].tolist())
# 输出: [[0.0, 0.0, 4.0, 4.0], [10.0, 10.0, 14.0, 14.0]]
```

若要按类别独立处理，可使用 `batched_nms(boxes, scores, class_ids, iou_threshold)`；其中 `class_ids[i]` 指定第 `i` 个框所属类别，不同 ID 之间不会互相抑制。要做类无关 NMS，则直接调用 `nms` 或让所有类别 ID 相同。

> [!question] 理解检查
> 为什么这个循环删除索引 1，却保留分数更低的索引 2？

> [!answer]- 参考答案
> 索引 1 与最高分框的 IoU 为 0.80，超过阈值，被视为重复；索引 2 的 IoU 只有 0.10，即使分数较低也代表不同位置。

- **按类别 NMS（Class-aware NMS）**：每个类别独立抑制；不同类别的重叠框不会相互删除，适合类别可重叠或分类仍有不确定性的场景。
- **类别无关 NMS（Class-agnostic NMS）**：所有类别共同抑制；可减少同一目标被报成多个类别，但可能误删真实重叠的不同类别目标。
- **多标签预测（Multi-label Prediction）**：同一框可拥有多个类别分数时，展开策略和 NMS 类别规则必须明确。
- 较低 NMS IoU 阈值会更积极地抑制重叠框，减少重复，但可能漏掉拥挤实例。
- 较高阈值保留更多相邻框，提高拥挤场景召回可能性，也可能留下重复检测。
- NMS IoU 阈值与评估 IoU 阈值语义不同；前者比较预测框之间的重复，后者比较预测框与真实框的定位质量。
> [!tip] 大白话理解（Plain-language Intuition）
> 阈值低像严格查重：长得有点像就删；阈值高像宽松查重：只有几乎一样才删。拥挤人群通常需要更谨慎，因为两个真实的人本来就可能高度重叠。

`nms`本身没有最低分数或`max_det`参数，这些由外围流程控制。预筛选后的返回索引指向当前传入子集，取回原候选时须保留映射。按图分别处理；`batched_nms`的类别ID不会自动区分不同图片，合并多图时须另行确保分组隔离。这些接口条件依据[torchvision 0.17文档](https://docs.pytorch.org/vision/0.17/generated/torchvision.ops.batched_nms.html)，不是本机实测。

若分数相同，CPU与GPU实现保留的具体索引可能不同；不要依赖未保证的平分顺序。输入应先过滤非有限分数、非法框；框裁剪到图像范围后还要删除零面积框。torchvision的普通NMS抑制的是IoU严格大于阈值的框。

## 7. 两辆真车挤在一起：软抑制及其代价

- **贪心顺序依赖（Greedy Order Dependence）**：最高分框若定位不佳，仍可能抑制更准确的低分框。
- **硬阈值不连续（Hard Threshold）**：IoU 刚好在阈值两侧的框会得到完全不同结果。
- **拥挤目标误抑制（Crowded-object Suppression）**：两个真实实例高度重叠时，较低分实例可能被当成重复框。
- **分数与定位质量不一致（Score–Localization Misalignment）**：分类高分不一定表示边界框更准确。

问题不在“还有没有别的框”，而在“相似的框是否必然重复”。软非极大值抑制（Soft-NMS）先扣分，不立即判死刑；它给拥挤目标留机会，但没有获得辨认真实实例的额外证据。

Soft-NMS 不在 IoU 超阈值时立即删除框，而是根据它与当前最高分框的重叠程度衰减分数。衰减后低于最低分数阈值的框仍会被移除。

### 线性衰减

$$
s_i\leftarrow
\begin{cases}
s_i,&\operatorname{IoU}(M,b_i)<N_t\\
s_i(1-\operatorname{IoU}(M,b_i)),&\operatorname{IoU}(M,b_i)\ge N_t
\end{cases}
$$

### 高斯衰减

$$
s_i\leftarrow s_i\exp\left(-\frac{\operatorname{IoU}(M,b_i)^2}{\sigma}\right)
$$
高斯形式对所有重叠程度连续降分；$\sigma$ 控制衰减强度。
> [!tip] 大白话理解（Plain-language Intuition）
> 标准 NMS 是“重叠超线就淘汰”，Soft-NMS 是“越像最高分框，扣分越多”。若它确实对应另一个目标，原分数足够高时仍可能留到最后。

### 流程差异

1. 取当前最高分框加入结果。
2. 根据 IoU 更新剩余框分数，而非只删除超阈值框。
3. 因分数已改变，重新选择最高分框。
4. 丢弃低于最低分数阈值的框，并受最大检测数约束。
Soft-NMS 论文表明它可作为不重新训练模型的后处理替换，但收益依赖检测器和数据集，不能保证所有场景均提升。

这里线性示意把等于阈值也列入衰减；其他实现可能用严格大于，复现实验要固定边界。高斯参数sigma必须为正；每轮分数改变后要重新选最大值，而不是拿初始排序一直执行。

```python
from math import exp

score, overlap, sigma = 0.9, 0.8, 0.5
print(round(score * (1 - overlap), 3))  # 输出: 0.18（在线性衰减区间内）
print(round(score * exp(-(overlap ** 2) / sigma), 3))  # 输出: 0.25
# 结果: 分数降低；是否保留还要比较最低分数门槛，不能从这两行断言最终索引。
```

继续用前面的三个同类候选，手工IoU矩阵不变，线性衰减门槛0.5、最低分数0.1，不限制输出数量：

|当前选择|剩余候选发生什么|下一轮|
|---|---|---|
|索引0，分数0.95|索引1从0.90降到0.18；索引2仍为0.60|重排后选择索引2|
|索引2，分数0.60|它与索引1的IoU为0.15，不触发线性衰减，索引1仍为0.18|选择索引1|

最后为[0,2,1]；若最低分数改成0.2，索引1在第一轮降分后就淘汰，最后只有[0,2]。这是手算控制流，不是模型实测。Soft-NMS没有融合坐标，也不能知道索引1究竟是真实邻车还是重复框。高斯版本会对非零重叠继续降分，不能直接套用这张线性表。线性版本在衰减门槛处可能不连续；高斯σ越小，对同一正IoU衰减越强。

- **DIoU-NMS**：同时考虑重叠和中心距离，常用于遮挡或中心分离场景。
- **加权框融合（Weighted Boxes Fusion, WBF）**：按分数融合多个框坐标，常用于模型集成；它不是简单抑制算法。
- **可学习 NMS（Learned NMS）**：用模型学习重复关系，但增加训练与部署复杂度。
- **NMS-free 检测（NMS-free Detection）**：一对一标签分配和端到端集合预测可直接输出非重复结果；并非所有无锚框检测器都天然不需要 NMS。

## 8. 把训练和推理的失败分开检查

- 把锚框坐标和真实框坐标放在不同尺度中计算 IoU。
- 宽高为 0、负数或框坐标越界后未做检查。
- 每个真实框没有任何正样本，训练召回率长期为 0。
- 正样本数极少，却直接对所有背景等权求和，导致背景损失淹没前景。
- 推理时忘记把 Letterbox 填充和缩放逆变换回原图坐标。
- 在 NMS 前裁剪非法框、去除非有限分数，并把坐标映射回同一尺度。
- 明确输入分数是类别概率、目标存在性与类别分数乘积，还是其他质量分数。
- 明确按类别还是类别无关执行，以及是否支持多标签。
- 限制 NMS 前候选数与最终 `max_det`，避免延迟和内存失控。
- 对拥挤、遮挡、小目标和跨类别重叠分别验证阈值。
- 基准测试必须包含解码和 NMS；只报告网络前向耗时会低估端到端延迟。

```text
training failure -> coordinate contract -> positive assignments -> foreground/background balance
inference failure -> decoded boxes -> confidence filter -> class policy -> NMS -> image coordinates
```

**动手验证**：为640×640输入的三个特征层设计两组尺度/比例，统计每个真值最佳IoU、正样本数和无匹配目标；验证编码解码能还原。再用同类重叠、不同类重叠、拥挤目标三组框比较逐类NMS、类无关NMS与线性Soft-NMS，分别记录置信度门槛和重叠门槛。

> [!question] 综合迁移
> 框已准确，却把两辆相邻车只留下一辆，该优先改回归损失、匹配阈值，还是检查推理去重？如果原始候选里本来只有一辆呢？

> [!answer]- 参考答案
> 先比较去重前后结果。原候选有两辆、去重后只剩一辆时检查NMS及类别策略；原候选已漏检时，调NMS不能凭空补框，要查特征、数据、分配与模型能力。

## 9. 深入资料

- [Faster R-CNN](https://arxiv.org/abs/1506.01497)
- [YOLO9000: Better, Faster, Stronger](https://openaccess.thecvf.com/content_cvpr_2017/html/Redmon_YOLO9000_Better_Faster_CVPR_2017_paper.html)
- [FCOS](https://openaccess.thecvf.com/content_ICCV_2019/html/Tian_FCOS_Fully_Convolutional_One-Stage_Object_Detection_ICCV_2019_paper.html)
- [torchvision 检测模型与 AnchorGenerator 示例](https://docs.pytorch.org/vision/stable/models/retinanet.html)
- [Soft-NMS — Improving Object Detection With One Line of Code](https://openaccess.thecvf.com/content_iccv_2017/html/Bodla_Soft-NMS_--_Improving_ICCV_2017_paper.html)
- [Learning Non-Maximum Suppression](https://openaccess.thecvf.com/content_cvpr_2017/html/Hosang_Learning_Non-Maximum_Suppression_CVPR_2017_paper.html)
- [Distance-IoU Loss](https://ojs.aaai.org/index.php/AAAI/article/view/6999)
- [torchvision `nms` 与 `batched_nms`](https://docs.pytorch.org/vision/stable/ops.html)


