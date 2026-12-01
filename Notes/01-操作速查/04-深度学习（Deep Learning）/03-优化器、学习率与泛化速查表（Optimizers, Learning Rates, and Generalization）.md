---
title: "优化器、学习率与泛化速查表（Optimizers, Learning Rates, and Generalization Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - deep-learning/optimization
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "PyTorch 2.3–2.14"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# 优化器、学习率与泛化速查表（Optimizers, Learning Rates, and Generalization Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
优化器状态应随模型 checkpoint 保存；学习率策略的调用时机要与批次或 epoch 契约一致。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行。本页输出为按机制推导的预期，不是本机运行记录。
## 优化器（Optimizers）
优化器把梯度转成参数更新；大白话：决定沿哪个方向、迈多大步。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|SGD|`torch.optim.SGD(params, lr, momentum=0, weight_decay=0)`|返回优化器|
|Adam|`torch.optim.Adam(params, lr=1e-3, betas=(.9,.999))`|维护一二阶矩估计|
|AdamW|`torch.optim.AdamW(params, lr=1e-3, weight_decay=.01)`|解耦权重衰减|
|RMSprop|`torch.optim.RMSprop(params, lr=.01, alpha=.99)`|按平方梯度缩放|
|参数组|`AdamW([{'params': backbone,'lr':1e-4}, ...])`|不同组使用不同超参数|
|更新|`optimizer.step()`|原地更新参数和优化器状态|
|清梯度|`optimizer.zero_grad(set_to_none=True)`|清除累计梯度|
|状态字典|`optimizer.state_dict()`|返回可序列化状态|

### 参数与边界（Parameters and Boundaries）
- zero_grad(set_to_none=True)把已有梯度清为None，False把已有梯度置零。常见优化器跳过grad为None的参数；零梯度时动量或权重衰减仍可能使参数改变，两者不等价。
- 参数组必须引用实际训练参数；重新绑定模型参数后旧优化器未必跟随。state_dict需及时序列化或独立复制，单独保留返回对象不保证冻结当前状态；恢复同时核对参数组与学习率。

### 组合示例（Combined Example）
```python
import torch
w=torch.tensor([1.],requires_grad=True)
opt=torch.optim.SGD([w],lr=.1)
(w**2).sum().backward(); opt.step(); opt.zero_grad(set_to_none=True)
print(round(w.item(),2), w.grad)
# 期望输出:
# 0.8 None
```
## 学习率调度（Learning-rate Scheduling）
过大震荡、过小收敛慢；预热可稳定训练早期。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|阶梯衰减|`StepLR(opt, step_size, gamma=.1)`|每固定 epoch 缩放学习率|
|多节点衰减|`MultiStepLR(opt, milestones, gamma=.1)`|指定 epoch 衰减|
|余弦退火|`CosineAnnealingLR(opt, T_max, eta_min=0)`|余弦降低学习率|
|平台衰减|`ReduceLROnPlateau(opt, mode='min', patience=10)`|指标停滞时降低；step(metric)|
|一次循环|`OneCycleLR(opt, max_lr, total_steps=...)`|按优化器更新步定义的先升后降策略|
|函数 Lambda|`LambdaLR(opt, lr_lambda=fn)`|按函数缩放基准学习率|
|顺序调度|`SequentialLR(opt, schedulers, milestones)`|串联预热和主策略|
|当前学习率|`scheduler.get_last_lr()`|返回参数组学习率列表|

### 参数与边界（Parameters and Boundaries）
- StepLR等按scheduler.step调用次数前进；每epoch调用时才对应epoch。OneCycle通常按实际优化器更新调用，梯度累积的Micro Step不是一次参数更新。
- 通常先optimizer.step再scheduler.step；ReduceLROnPlateau则在得到约定验证指标后step(metric)。AMP跳过更新时，不应让按更新步定义的调度提前。
- T_max与milestones的单位跟随调用频率；余弦在约定退火区间下降，超过区间不保证单调降低。LambdaLR取决于fn，不必是线性函数。

### 组合示例（Combined Example）
```python
import torch
w=torch.tensor([1.],requires_grad=True); opt=torch.optim.SGD([w],lr=.1)
s=torch.optim.lr_scheduler.StepLR(opt,step_size=1,gamma=.5)
# 这里只演示学习率状态；未反向，w.grad为None，SGD不改变w。
opt.step(); s.step(); print(s.get_last_lr())
# 期望输出:
# [0.05]
```
## 泛化、正则与稳定性（Generalization and Stability）
泛化来自数据、归纳偏置和验证，而非单一技巧。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|权重衰减|`AdamW(..., weight_decay=.01)`|更新时收缩参数|
|Dropout|`nn.Dropout(p=.5)`|训练时随机置零，eval 时恒等|
|BatchNorm|`nn.BatchNorm1d(C)`|默认追踪运行统计：训练更新、eval使用；不追踪时两态均用批统计|
|LayerNorm|`nn.LayerNorm(normalized_shape)`|按样本末尾维归一化|
|早停|`验证指标连续 patience 轮不改善`|触发停止；恢复最佳权重需另外实现|
|数据增强|`随机裁剪、翻转、颜色扰动`|改变训练输入分布|
|混合精度|`torch.autocast(device_type=...)`|按算子选择适宜计算精度的上下文|
|梯度缩放|`torch.amp.GradScaler(...)`|降低 float16 下溢风险|
|梯度裁剪|`clip_grad_norm_(params,max_norm)`|限制爆炸梯度|
|EMA|`参数指数移动平均`|得到更平滑的评估权重|

### 参数与边界（Parameters and Boundaries）
- Dropout训练时对保留值按1/(1-p)缩放（p<1），eval时恒等；eval不会关闭所有外部随机源。BatchNorm默认追踪运行统计，track_running_stats=False时评估也用批统计；小批有效统计量过少可能无法训练。
- autocast按算子选择计算类型，不把所有张量统一改成低精度；GradScaler先反缩放再裁剪，非有限梯度可能使更新跳过，不能据调用次数推断成功更新次数。
- 早停是控制逻辑，不自动恢复权重；独立保存最佳参数和buffer，停止后显式加载。增强应保持任务标签语义，EMA也需明确何时更新和评估。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
x=torch.ones(4)
d=nn.Dropout(p=.5); d.eval()
print(torch.equal(d(x),x))
# 期望输出:
# True
```
## 高频工作模式（Common Workflows）

- AMP 累积窗口保持同一个 Scale，窗口结束才 unscale、裁剪、step、update；避免将还原后的梯度与新缩放梯度混加。尾批按有效样本/Token 数核对权重，成功更新步与 Micro Step 分开计数。详见 [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/02-训练系统验证：从梯度等价到DeepSpeed恢复#2. 加入AMP，检查的是顺序而不只是能否运行|累积顺序与算例]]。
- DeepSpeed 默认托管累积时每个 Micro Step 调 engine.step，不额外手动更新；ZeRO 检查点所有 Rank 协同保存/恢复，ZeRO-3 恢复前重新初始化 Engine。Adapter/完整权重文件不替代完整训练状态。详见 [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/训练内存与分布式执行/02-训练系统验证：从梯度等价到DeepSpeed恢复#6. 保存权重和恢复训练不是同一件事|检查点边界]]。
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
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/优化器与学习率调度|01-梯度下降、优化器与学习率调度（Gradient Descent, Optimizers, and Learning-rate Scheduling）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/04-参数初始化与梯度流|02-神经网络参数初始化与梯度流（Neural Network Initialization and Gradient Flow）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/06-泛化诊断与正则化|03-模型欠拟合、过拟合与泛化（Model Underfitting, Overfitting, and Generalization）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/05-归一化层与运行状态|04-批归一化与常见归一化方法（Batch Normalization and Common Normalization Methods）]]
## 官方参考（Official References）
- [PyTorch 文档](https://docs.pytorch.org/docs/stable/)

- [BatchNorm运行统计条件](https://docs.pytorch.org/docs/2.15/generated/torch.nn.BatchNorm1d.html)
