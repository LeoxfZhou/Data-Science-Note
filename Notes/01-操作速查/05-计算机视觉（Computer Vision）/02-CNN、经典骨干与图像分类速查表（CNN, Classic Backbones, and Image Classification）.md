---
title: "CNN、经典骨干与图像分类速查表（CNN, Classic Backbones, and Image Classification Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - computer-vision/classification
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "PyTorch/torchvision 配套稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# CNN、经典骨干与图像分类速查表（CNN, Classic Backbones, and Image Classification Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
图像分类输出通常 `(N,C)`；迁移学习时输入归一化必须匹配预训练权重元数据。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行。下列输出是机制推导的预期，不是本机运行记录。
## 卷积模块与形状（Convolution Modules and Shapes）
卷积核共享权重提取局部模式；大白话：同一小滤镜滑过整张图寻找相同特征。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|二维卷积|`nn.Conv2d(Cin,Cout,kernel_size,stride=1,padding=0)`|返回 `(N,Cout,Hout,Wout)`|
|深度卷积|`nn.Conv2d(C,C,k,groups=C)`|每通道独立卷积|
|池化|`nn.MaxPool2d(kernel_size,stride=None)`|返回下采样 Tensor|
|自适应池化|`nn.AdaptiveAvgPool2d((1,1))`|返回固定空间形状|
|批归一|`nn.BatchNorm2d(C)`|返回同形状 Tensor并维护运行统计|
|Dropout2d|`nn.Dropout2d(p=.5)`|训练时随机置零通道|
|展平|`torch.flatten(x,1)`|保留批次轴并返回二维 Tensor|
|感受野|`由 kernel/stride/dilation 层层累积`|决定输出位置可见输入范围|

### 参数与边界（Parameters and Boundaries）
- nn模块写法先构造对象，调用module(x)才产生表中张量。这里采用NCHW：批量、通道、高、宽；图像HWC需交换轴，不能用reshape假装换轴。
- 单个空间轴输出为floor((L+2p−d(k−1)−1)/s+1)，有效核跨度为d(k−1)+1。本例k=3、p=1、d=s=1，所以32保持32。groups必须整除输入与输出通道；groups=C且输出C是深度卷积倍率1的情况。
- BatchNorm默认训练时更新运行统计，eval使用它；不追踪统计时评估也用批统计。理论感受野是可能依赖范围，不代表每个位置实际影响相同。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
x=torch.randn(2,3,32,32)
y=nn.Conv2d(3,16,3,padding=1)(x)
z=nn.AdaptiveAvgPool2d(1)(y)
print(tuple(y.shape),tuple(z.shape))
# 期望输出:
# (2, 16, 32, 32) (2, 16, 1, 1)
```
## 经典骨干与迁移学习（Backbones and Transfer Learning）
选型考虑精度、参数量、延迟、显存与部署算子支持。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|LeNet/AlexNet|`经典浅层/早期深 CNN`|教学和历史基线|
|VGG|`重复 3x3 卷积`|结构简单但参数和计算大|
|ResNet|`resnet18(weights='DEFAULT')`|残差连接改善深层优化|
|DenseNet|`densenet121(weights='DEFAULT')`|密集特征复用|
|MobileNetV3|`mobilenet_v3_small(weights='DEFAULT')`|移动端轻量骨干|
|EfficientNet|`efficientnet_b0(weights='DEFAULT')`|复合缩放网络|
|ConvNeXt|`convnext_tiny(weights='DEFAULT')`|现代卷积骨干|
|替换分类头|`model.fc=nn.Linear(in_features,num_classes)`|原地替换 ResNet 头|
|冻结骨干|`for p in backbone.parameters(): p.requires_grad=False`|停止骨干梯度|
|权重变换|`weights.transforms()`|返回匹配预训练权重的预处理|

### 参数与边界（Parameters and Boundaries）
- 表中骨干构造函数来自torchvision.models；DEFAULT权重可能下载，固定权重枚举和配套transforms才能固定预处理/类别合同。例中weights=None不下载且随机初始化，形状正确不证明分类能力。
- fc是ResNet的头名称，不是所有模型的通用字段。替换头后再建立优化器或补入新参数；requires_grad=False不自动停止BN运行统计更新，冻结参数与eval须分别选择。

### 组合示例（Combined Example）
```python
from torchvision.models import resnet18
m=resnet18(weights=None)
print(m.fc.in_features, m.fc.out_features)
# 期望输出:
# 512 1000
```
## 训练、评估与解释（Training, Evaluation, and Explainability）
分类准确率需结合类别分布、Top-k、混淆矩阵和校准。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|交叉熵|`nn.CrossEntropyLoss()`|接 `(N,C)` logits 和 `(N,)` 标签|
|预测类别|`logits.argmax(1)`|返回 `(N,)` 索引|
|Top-k|`logits.topk(k,dim=1)`|返回值与类别索引|
|设置评估态|`model.eval()`|切换BN/Dropout等行为，不关闭求导|
|混合精度|`torch.autocast('cuda')`|返回自动精度上下文|
|标签平滑|`CrossEntropyLoss(label_smoothing=.1)`|返回平滑损失|
|Mixup/CutMix|`v2.MixUp(num_classes=C)` / `v2.CutMix(num_classes=C)`|构造批量变换，调用后得到混合图像和软标签|
|Grad-CAM|`目标梯度加权最后卷积特征`|返回类别关注热图|
|测试时增强|`对多个确定性变换预测取平均`|返回集成概率|

### 参数与边界（Parameters and Boundaries）
- Top-k要求k不超过类别数；选中概率之和通常小于1。本例exp(4)+exp(2)占总和约0.9580，而不是Top-2准确率；准确率还需真值。
- model.eval()作用于整个模型，不是只冻结BN，也不禁止参数求导；Grad-CAM反而需要目标分数对特征的梯度，不能放进no_grad。热图反映局部敏感性，不是因果证明。
- v2.MixUp/CutMix处理批量并产生软标签，须匹配损失；测试时增强明确平均概率还是logits，两者一般不同。

### 组合示例（Combined Example）
```python
import torch
logits=torch.tensor([[1.,4.,2.]])
values,idx=logits.softmax(1).topk(2,1)
print(idx.tolist(),round(values.sum().item(),4))
# 期望输出:
# [[1, 2]] 0.9580
```
## ViT 分类数据流（Vision Transformer Classification）

ViT 是与CNN不同的图像分类骨干。本节放在分类速查表中便于比较，不表示ViT属于CNN。设输入为`(B,C,H,W)`，块边长P整除高宽，则N=(H/P)×(W/P)。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|非重叠块投影|`nn.Conv2d(C, D, kernel_size=P, stride=P)`|声明可学习投影；调用后得到`(B,D,H/P,W/P)`|
|网格转序列|`features.flatten(2).transpose(1, 2)`|得到`(B,N,D)`，只改变轴组织|
|插入CLS|`torch.cat([cls.expand(B,-1,-1), tokens], dim=1)`|得到`(B,N+1,D)`；随后加同长度位置表示|
|批量优先注意力|`nn.MultiheadAttention(D, heads, batch_first=True)`|输入`(B,N+1,D)`；D需能被heads整除|
|读取分类表示|`encoded[:, 0]`|得到`(B,D)`；再经分类头输出`(B,K)` logits|

```python
height, width, patch = 224, 224, 16
n = (height // patch) * (width // patch)
print(n, n + 1)  # 输出: 196 197；第二个数包含CLS。
larger_n = ((height * 2) // patch) * ((width * 2) // patch)
print(larger_n)  # 输出: 784
print(round(((larger_n + 1) / (n + 1)) ** 2, 2))  # 输出: 15.88，分数关系数量比。
# 结果不表示总运行时间必然增长15.88倍；MLP、投影、实现和硬件也有影响。
```

改变分辨率须检查位置网格及模型输入约束；改变P还会改变投影权重形状。预训练权重需配套预处理；随机模型只能验证形状，不能证明分类能力。完整CPU例子：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/视觉Transformer/01-从图像分块到ViT分类|ViT分块、编码与分类]]。

## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，排查数据、损失和指标链路；小样本能过拟合不证明全流程正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：按任务设置eval并关闭梯度，统一预处理和输出schema；eval不自动关闭所有随机源。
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
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN局部特征与分类/00-CNN分类与特征知识笔记|对应知识笔记与讲义入口]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN局部特征与分类/02-CIFAR-10分类训练与推理实践|CIFAR-10 图像分类实践]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN骨干结构与取舍/02-深层网络怎样保留与复用信息|05-ResNet 残差学习与快捷连接（ResNet Residual Learning and Shortcut Connections）]]
## 官方参考（Official References）
- [PyTorch 文档](https://docs.pytorch.org/docs/stable/)

- [卷积形状与分组条件](https://docs.pytorch.org/docs/2.15/generated/torch.nn.Conv2d.html)
