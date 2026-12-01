---
title: "激活函数、输出层与损失函数速查表（Activations, Output Layers, and Loss Functions Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - deep-learning/loss
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "PyTorch 2.3–2.14"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# 激活函数、输出层与损失函数速查表（Activations, Output Layers, and Loss Functions Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
损失输入语义必须与任务匹配：二分类 logits、单标签多分类 logits、多标签独立 logits、回归连续值。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行。本页输出为按机制推导的预期，不是本机运行记录。
## 激活函数（Activation Functions）
激活函数引入非线性并影响梯度流。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|ReLU|`nn.ReLU(inplace=False)`|负值变 0，返回同形状 Tensor|
|LeakyReLU|`nn.LeakyReLU(.01)`|负半轴保留小斜率|
|GELU|`nn.GELU(approximate='none')`|平滑门控，Transformer 常用|
|SiLU|`nn.SiLU()`|返回 `x*sigmoid(x)`，现代 CNN 常用|
|Sigmoid|`torch.sigmoid(x)`|映射到 `(0,1)`|
|Tanh|`torch.tanh(x)`|映射到 `(-1,1)`|
|Softmax|`torch.softmax(logits, dim=-1)`|指定轴归一为概率和 1|
|LogSoftmax|`torch.log_softmax(logits, dim=-1)`|返回数值稳定对数概率|

### 参数与边界（Parameters and Boundaries）
- nn.ReLU等写法先构造模块，调用模块(x)才得到输出；torch.sigmoid等函数直接计算。inplace=True会改输入，可能破坏反向所需值。
- Sigmoid/Tanh的开区间是实数数学结论，有限精度可能舍入到端点。Softmax沿类别轴归一化，和约为1；整行都屏蔽成负无穷会使归一化无定义，不能当合法概率。

### 组合示例（Combined Example）
```python
import torch
x=torch.tensor([-1.,0.,1.])
print(torch.relu(x).tolist())
print(torch.softmax(x,dim=0).sum().item())
# 期望输出:
# [0.0, 0.0, 1.0]
# 约1.0（浮点运算允许微小误差）
```
## 分类损失（Classification Losses）
CrossEntropyLoss与BCEWithLogitsLoss直接接logits，不提前重复Softmax/Sigmoid；NLLLoss与KLDivLoss的输入另有对数概率约定。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|单标签多分类|`nn.CrossEntropyLoss(weight=None, ignore_index=-100)`|logits `(N,C,...)` + 整数标签，返回标量默认均值|
|二分类/多标签|`nn.BCEWithLogitsLoss(pos_weight=None)`|稳定组合 sigmoid 与 BCE|
|负对数似然|`nn.NLLLoss()`|输入须为 log-probability|
|KL 散度|`nn.KLDivLoss(reduction='batchmean')`|常接 log-prob 与目标分布|
|标签平滑|`nn.CrossEntropyLoss(label_smoothing=.1)`|软化硬标签|
|焦点损失|`torchvision.ops.sigmoid_focal_loss(inputs, targets, alpha, gamma)`|降低易样本权重（torchvision）|
|类别权重|`weight=torch.tensor([...])`|按类别缩放损失|
|正类权重|`pos_weight=...`|在 BCE 中调整正例项|

### 参数与边界（Parameters and Boundaries）
- CE硬目标为long类型(N,...)，类别在[0,C)或等于ignore_index；概率目标为与logits同形的浮点分布，须自行检查非负与类别和为1。ignore_index仅适用于类别索引目标。
- 未平滑硬标签CE加权mean除以有效目标的类别权重之和；概率目标mean按位置数平均，不能套同一分母。全忽略或分母为0时均值未定义，需显式处理。
- BCEWithLogitsLoss目标为与输入同形的浮点值，通常在[0,1]；pos_weight只调整正项，广播轴必须对应预期类别。它与整体weight不同。
- KLDivLoss输入log Q、目标P时计算KL(P‖Q)；log_target=True时目标改为log P。batchmean对所有元素求和再除首维N，序列输入不会自动变成有效Token均值。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
logits=torch.tensor([[2.,0.,-1.]])
target=torch.tensor([0])
loss=nn.CrossEntropyLoss()(logits,target)
print(round(loss.item(),4))
# 期望输出:
# 0.1698
```
## 回归、分割与序列损失（Regression, Segmentation, and Sequence Losses）
损失的归约方式决定标量含义和有效样本权重。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|均方误差|`nn.MSELoss(reduction='mean')`|返回平方误差均值|
|平均绝对误差|`nn.L1Loss()`|返回绝对误差均值|
|平滑 L1|`nn.SmoothL1Loss(beta=1.0)`|小误差二次、大误差线性|
|Huber|`nn.HuberLoss(delta=1.0)`|返回鲁棒回归损失|
|余弦嵌入|`nn.CosineEmbeddingLoss(margin=0.0)`|比较向量方向|
|CTC|`nn.CTCLoss(blank=0, zero_infinity=False)`|对齐未知序列损失|
|Dice|`1-(2*intersection+eps)/(sum+eps)`|返回重叠损失，分割常用|
|忽略填充|`ignore_index=pad_id`|被忽略标签不贡献交叉熵|

### 参数与边界（Parameters and Boundaries）
- MSE/L1默认mean平均全部输出元素；预测与目标应按任务同形，不能接受意外的跨样本广播。例中误差为−1、2，绝对值均值1.5、平方均值2.5。
- beta>0时SmoothL1(beta)=Huber(delta=beta)/beta；beta=0退化L1。不能把beta和delta换名后认为损失尺度不变。
- CosineEmbeddingLoss目标用+1表示相似、−1表示不相似；CTC输入是(T,N,C)对数概率，另传输入/目标长度，目标不含blank；时间不足以完成含重复标签的对齐可能产生无穷损失，zero_infinity只是置零而非修正数据。
- 表中Dice是软分割示意：intersection=Σ(p*y)，sum=Σp+Σy。须说明对哪些空间/类别轴求和、如何平均与处理空目标，不把不同Dice定义混作同一指标。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
pred=torch.tensor([1.,3.]); y=torch.tensor([2.,1.])
print(nn.L1Loss()(pred,y).item())
print(nn.MSELoss()(pred,y).item())
# 期望输出:
# 1.5
# 2.5
```
## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，排查数据、损失和指标链路；小样本能过拟合不证明全流程正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：按任务设置eval并关闭梯度，统一预处理和输出schema；eval不自动冻结所有随机源。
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
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/00-神经网络学习与训练验证知识笔记|神经网络学习与训练验证知识笔记]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/02-激活函数、输出与损失的选择#4. 先问标签是什么意思，再选损失|03-神经网络损失函数与输出契约（Neural Network Loss Functions and Output Contracts）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/02-激活函数、输出与损失的选择|02-神经网络激活函数（Neural Network Activation Functions）]]
## 官方参考（Official References）
- [PyTorch 文档](https://docs.pytorch.org/docs/stable/)

- [CE目标与归约](https://docs.pytorch.org/docs/2.15/generated/torch.nn.CrossEntropyLoss.html)
- [KL输入方向与batchmean](https://docs.pytorch.org/docs/2.15/generated/torch.nn.KLDivLoss.html)
