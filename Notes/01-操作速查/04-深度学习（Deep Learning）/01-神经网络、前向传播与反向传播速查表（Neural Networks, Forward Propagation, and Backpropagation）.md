---
title: "神经网络、前向传播与反向传播速查表（Neural Networks, Forward Propagation, and Backpropagation Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - deep-learning/fundamentals
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "PyTorch 2.3–2.14；数学原理与框架无关"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# 神经网络、前向传播与反向传播速查表（Neural Networks, Forward Propagation, and Backpropagation Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
输入通常按 `(batch, features)`；先理解计算图、链式法则与梯度累积，再使用自动微分。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行。本页输出为按机制推导的预期，不是本机运行记录。
## 2. TensorFlow 与 Keras 包（TensorFlow and Keras Packages）
### 2.1 TensorFlow（TensorFlow）
- **安装包（Distribution）**：`tensorflow`。
- **导入模块（Import Module）**：`tensorflow`，惯例别名为 `tf`。
- **安装命令（Installation）**：`python -m pip install -U tensorflow`；GPU 支持方式随平台变化，安装前核对 TensorFlow 官方平台矩阵。
- **用途（Purpose）**：张量运算、自动微分、数据流水线、模型训练和部署。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/03-从上下文预测学到词向量|文本向量表示与 Word2Vec]] 中的 TensorFlow/Keras 对照。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|张量|`tf.constant(data, dtype=...)`|返回不可变 Tensor|
|变量|`tf.Variable(value)`|返回可原地赋值的状态变量|
|梯度带|`with tf.GradientTape() as tape:`|记录被监视操作以便求梯度|
|求梯度|`tape.gradient(loss, variables)`|返回梯度列表或 `None`|
|数据集|`tf.data.Dataset.from_tensor_slices(data)`|返回惰性数据集|

```python
import tensorflow as tf

x = tf.Variable(3.0)
with tf.GradientTape() as tape:
    y = x ** 2
print(tape.gradient(y, x).numpy())  # 输出: 6.0
```
### 2.2 Keras（Keras）
- **安装包（Distribution）**：独立多后端使用 `keras`；TensorFlow 集成通常随 `tensorflow` 提供 `tf.keras`。
- **导入模块（Import Module）**：`keras` 或 `tensorflow.keras`，同一项目避免混用来源不一致的对象。
- **安装命令（Installation）**：`python -m pip install -U keras`，或直接安装匹配的 `tensorflow`。
- **用途（Purpose）**：声明层、模型、损失、指标、优化器与高层训练循环。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/02-从固定摘要到按需读取的序列生成|Seq2Seq 与注意力机制]] 中的 Keras 实现对照。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|顺序模型|`keras.Sequential(layers)`|返回按顺序连接的模型|
|编译|`model.compile(optimizer=..., loss=..., metrics=...)`|原地配置训练步骤|
|训练|`model.fit(x, y, epochs=..., validation_data=...)`|更新权重并返回 History|
|评估|`model.evaluate(x, y, return_dict=True)`|返回损失与指标|
|预测|`model.predict(x)`|返回 NumPy 预测数组|

```python
import keras

model = keras.Sequential([keras.layers.Input((2,)), keras.layers.Dense(1)])
print(model.output_shape)  # 输出: (None, 1)
```
- **后端边界（Backend Boundary）**：独立 Keras 3 可以选择 TensorFlow、JAX 或 PyTorch 后端；保存格式、算子可用性和设备行为必须按实际后端验证。
## 张量与线性层（Tensors and Linear Layers）
线性层执行 `Y=XWᵀ+b`；大白话：每个输出都是输入特征的加权和再加偏置。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建张量|`torch.tensor(data, dtype=torch.float32)`|返回 Tensor|
|随机张量|`torch.randn(*shape, generator=g)`|返回正态随机 Tensor|
|线性层|`nn.Linear(in_features, out_features, bias=True)`|返回可训练模块|
|前向调用|`layer(x)`|输入`(*, in_features)`，返回`(*, out_features)`，保留前导轴|
|参数枚举|`model.parameters()`|返回参数迭代器|
|命名参数|`model.named_parameters()`|返回名称与 Parameter 迭代器|
|参数量|`sum(p.numel() for p in model.parameters())`|返回整数|
|权重初始化|`nn.init.xavier_uniform_(layer.weight)`|原地修改权重并返回 Tensor|

### 参数与边界（Parameters and Boundaries）
- Linear只变换最后的特征轴，输入最后一维必须等于in_features；权重形状为(out_features,in_features)，偏置为(out_features)。输入与参数需具有兼容类型、设备。
- 本例3输入、2输出，共3×2+2=8个参数。初始化原地改权重，不能在恢复训练后无意重新初始化。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
torch.manual_seed(0)
layer=nn.Linear(3,2)
y=layer(torch.ones(4,3))
print(tuple(y.shape), sum(p.numel() for p in layer.parameters()))
# 期望输出:
# (4, 2) 8
```
## 计算图与反向传播（Graph and Backpropagation）
反向传播按链式法则从损失向叶参数传播；直观地说：求每个参数微小变化会怎样影响损失；梯度是局部敏感度，不是把错误金额分账。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|记录梯度|`torch.tensor(..., requires_grad=True)`|返回需梯度 Tensor|
|反向传播|`loss.backward()`|把梯度累加到叶张量 `.grad`|
|读取梯度|`parameter.grad`|返回 Tensor 或 None|
|清空梯度|`optimizer.zero_grad(set_to_none=True)`|将已有梯度设为None；False才置零|
|局部关闭梯度|`with torch.no_grad():`|块内普通运算不记录反向图|
|推理模式|`with torch.inference_mode():`|更强的推理优化与限制|
|分离求导图|`tensor.detach()`|返回与图分离且共享存储的 Tensor|
|向量雅可比积|`torch.autograd.grad(outputs, inputs)`|返回所求梯度元组|

### 参数与边界（Parameters and Boundaries）
- backward默认累加需要梯度的叶张量.grad，不自动清零或更新；非叶中间量需retain_grad才保留.grad。重复使用已释放的同一计算图与重新前向是两回事。
- 非标量outputs调用autograd.grad时通常须传入同形grad_outputs指定上游权重，返回向量—雅可比积，不是完整雅可比；结果默认不累加进inputs.grad。
- detach共享存储，原地改分离张量可能影响原张量；取单元素Python数值用item()，它不保留求导链。no_grad不自动设置eval；inference_mode创建的张量有更强使用限制。

### 组合示例（Combined Example）
```python
import torch
x=torch.tensor(3.,requires_grad=True)
y=x**2+2*x
y.backward()
print(y.item(), x.grad.item())
# 期望输出:
# 15.0 8.0
```
## 训练闭环与诊断（Training Loop and Diagnostics）
标准闭环是清梯度、前向、损失、反向、更新；梯度默认累积。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|训练模式|`model.train()`|设置训练态并返回 self|
|评估模式|`model.eval()`|设置评估态并返回 self|
|前向|`pred=model(x)`|返回预测 Tensor|
|计算损失|`loss=criterion(pred,y)`|返回标量或未归约的逐位置/元素损失，依接口与reduction而定|
|反向|`loss.backward()`|累积梯度|
|更新|`optimizer.step()`|按梯度原地更新参数|
|梯度裁剪|`clip_grad_norm_(model.parameters(), max_norm)`|原地裁剪并返回裁剪前总范数|
|异常检测|`torch.autograd.detect_anomaly()`|定位反向 NaN 或错误，速度较慢|

### 参数与边界（Parameters and Boundaries）
- model.train()/eval()控制Dropout、BatchNorm等模块，不等于开启/关闭自动微分；评估通常另配no_grad或inference_mode。
- 本例预测与标签均为(2,1)，MSE默认对两元素取均值；若标签变成(2,)，可能错误广播为(2,2)。先确认配对，再反向。
- optimizer只更新它持有且满足更新条件的参数；有.grad不证明已更新。裁剪放在反向之后、更新之前；AMP还需先反缩放。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
x=torch.tensor([[1.],[2.]]); y=2*x
m=nn.Linear(1,1); opt=torch.optim.SGD(m.parameters(),lr=.1)
opt.zero_grad(); loss=nn.MSELoss()(m(x),y); loss.backward(); opt.step()
print(loss.ndim, all(p.grad is not None for p in m.parameters()))
# 期望输出:
# 0 True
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
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/01-神经网络怎样学习：从预测到反向传播|01-人工神经网络与前向传播（Artificial Neural Networks and Forward Propagation）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/02-激活函数、输出与损失的选择#4. 先问标签是什么意思，再选损失|03-神经网络损失函数与输出契约（Neural Network Loss Functions and Output Contracts）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/01-神经网络怎样学习：从预测到反向传播#5. 怎样知道该改谁：沿计算过程传回梯度|04-反向传播与链式法则（Backpropagation and the Chain Rule）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/优化器与学习率调度|01-梯度下降、优化器与学习率调度（Gradient Descent, Optimizers, and Learning-rate Scheduling）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/02-激活函数、输出与损失的选择|02-神经网络激活函数（Neural Network Activation Functions）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/02-自动微分与模型状态|06-PyTorch 自动微分与神经网络组件（PyTorch Autograd and Neural Network Components）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/04-参数初始化与梯度流|02-神经网络参数初始化与梯度流（Neural Network Initialization and Gradient Flow）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/01-从循环状态到门控记忆与字符生成|01-循环神经网络、词嵌入与文本生成（RNN, Word Embedding, and Text Generation）]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/03-用NumPy验证神经网络学习|基于 NumPy 的三层 BP 神经网络]]
## 官方参考（Official References）
- [TensorFlow 安装文档](https://www.tensorflow.org/install)
- [Keras 文档](https://keras.io/)
- [PyTorch 文档](https://docs.pytorch.org/docs/stable/)
- [PyTorch Autograd](https://docs.pytorch.org/docs/stable/autograd)
