---
title: 用NumPy验证神经网络学习
status: published
tags:
  - deep-learning/fundamentals
  - learning-tree/published
---
# 用NumPy验证神经网络学习

## 1. 这次自己写出学习循环

我们已经能解释：两个开关不同才亮的XOR规则，单条直线分不开；隐藏层先学一个新表示，输出层再根据它分类。现在不让框架替我们求导，亲手连接**输入→前向缓存→损失→梯度→统一更新→重新预测**。

目标不是写一个更快的框架，而是让训练出错时能找到第一处边界。下面是一个完整小实验：不下载数据、不需要GPU，只依赖NumPy；按顺序把本篇标为主体的代码放入同一Python文件即可运行。保存示例使用临时目录，不覆盖你的模型文件。

网络有一个隐藏层。若把输入入口也计入，就叫“三层BP网络”；真正有可学习参数的是两层仿射变换。这个计数不表示有三层权重。

> [!info] 学习位置
> 先理解[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/01-神经网络怎样学习：从预测到反向传播|前向、反向与更新]]，再了解[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/02-激活函数、输出与损失的选择#5. 一个正确类别：让它在竞争中获得更大概率|互斥分类的输出与损失]]。不熟练矩阵运算也可以先按下面的形状跟随数据。

## 2. 先让一次预测的形状对得上

每行一个样本，批大小为$B$，输入维度$I$，隐藏宽度$H$，类别数$C$。这里权重按“输入×输出”存储，**与PyTorch Linear的存储方向相反**，因此前向不用再转置权重。

|数据或参数|形状|下一步做什么|
|---|---|---|
|$X$|$(B,I)$|与第一层权重相乘|
|$W_1,b_1$|$(I,H),(1,H)$|得到隐藏层加权和$Z_1$|
|$A_1=\tanh(Z_1)$|$(B,H)$|带非线性的隐藏表示|
|$W_2,b_2$|$(H,C),(1,C)$|产生类别分数$Z_2$|
|$P$|$(B,C)$|Softmax概率，每行和为1|
|$Y$|$(B,C)$|独热标签，或每行和为1的软目标|

$$
Z_1=XW_1+b_1,\quad A_1=\tanh(Z_1),\quad Z_2=A_1W_2+b_2.
$$

先不训练，只处理一个容易溢出的输入：三个分数是1000、1001、999。如果直接算指数会很大，但减去同一行最大值，比例不变，指数变成$e^{-1},e^0,e^{-2}$。

```python
import numpy as np

def softmax(logits):
    shifted = logits - logits.max(axis=1, keepdims=True)
    exp_values = np.exp(shifted)
    return exp_values / exp_values.sum(axis=1, keepdims=True)

p = softmax(np.array([[1000., 1001., 999.]]))
print(np.round(p, 3).tolist())  # 输出: [[0.245, 0.665, 0.09]]
print(np.round(p.sum(axis=1), 12).tolist())  # 输出: [1.0]，消除浮点尾差。
```

`axis=1`表示每个样本内部的类别；`keepdims=True`保留列维，让减法按每行正确广播。如果误写成整个批次共同归一化，一个样本的概率就会受其他样本数量和分数影响。

## 3. 概率可以展示，训练损失从分数稳定计算

正确类别概率是0.8时，交叉熵是$-\log0.8\approx0.223144$。已有概率时可用下面的小例子理解公式：

```python
import numpy as np
target = np.array([[0., 1., 0.]])
probability = np.array([[0.1, 0.8, 0.1]])
safe = np.clip(probability, 1e-12, 1.)
print(round(float(-(target * np.log(safe)).sum()), 6))  # 输出: 0.223144
# 这里只展示概率形式；裁剪未触发，不改变本例数值。
```

但实际训练若把非常小的概率硬裁成$10^{-12}$，损失就不再是原来的精确交叉熵，裁剪区域的导数也改变了。不能一边计算裁剪后的损失，一边无条件声称$(P-Y)/B$是它的精确导数。

主体实现直接从Logits计算对数概率。设$S=Z_2-\max(Z_2)$，按行减最大值，则：

$$
\log P_{ic}=S_{ic}-\log\sum_k e^{S_{ik}},\qquad
L=-\frac1B\sum_{i,c}Y_{ic}\log P_{ic}.
$$

这是对数求和指数（Log-sum-exp）的稳定形式。指数不会因为大的正分数溢出，极小概率也不必先变成浮点0再取对数。它不保证任意天文量级输入都能计算；输入和中间结果仍需检查有限值。

这里是互斥多分类，不把输出改成几个独立Sigmoid。Softmax与交叉熵组合才产生本篇的梯度化简；多标签需要换相应损失和标签意义。

## 4. 反向不是猜更新量，而是把每条依赖倒着计算

先问输出分数怎样影响损失。对每行和为1的目标分布：

$$
\Delta_2=\frac{\partial L}{\partial Z_2}=\frac{P-Y}{B}.
$$

这个式子怎么来？单样本损失是$-\sum_cY_cz_c+\log\sum_ke^{z_k}$；第一项对$z_j$求导得到$-Y_j$，第二项得到$P_j$，最后才因批均值除以$B$。所以后面不要再除一次。

隐藏值$A_1$是输出层输入，因而：

$$
dW_2=A_1^{\mathsf T}\Delta_2,\qquad db_2=\sum_i\Delta_{2,i}.
$$

再把误差经旧$W_2$传回隐藏层，乘Tanh的局部导数：

$$
\Delta_1=(\Delta_2W_2^{\mathsf T})\odot(1-A_1^2),\qquad
dW_1=X^{\mathsf T}\Delta_1,\qquad db_1=\sum_i\Delta_{1,i}.
$$

矩阵乘法汇总不同连接的影响；逐元素乘法$\odot$让每个隐藏单元通过自己的导数。偏置求和用`keepdims=True`，让梯度仍是`(1,H)`或`(1,C)`，与参数严格同形。

> [!question] 理解检查
> 如果先更新W2，再用新W2计算隐藏层梯度，会怎样？

> [!answer]- 参考答案
> 隐藏层梯度就不再对应产生当前激活和损失的那组参数。应先计算完整四组梯度，确认形状，再统一更新；算梯度与改参数是两个阶段。

### 把矩阵公式落到两条样本上

在写完整类以前，先把每个中间量算出来。仍然是两层可学习变换，这次只取两个隐藏单元、两个类别。两条输入分别为$[1,0]$和$[0,1]$，标签分别为第0类、第1类；$W_1$先取单位矩阵，$W_2$取$[[1,-1],[-1,1]]$，两个偏置全为0。这组固定数值用于核对一次反向，不是XOR训练结果。

|步骤|第0条样本|第1条样本|
|---|---|---|
|隐藏值A1|[0.761594, 0]|[0, 0.761594]|
|输出分数Z2|[0.761594, −0.761594]|[−0.761594, 0.761594]|
|概率P|[0.821007, 0.178993]|[0.178993, 0.821007]|
|分数梯度Δ2=(P−Y)/2|[−0.089496, 0.089496]|[0.089496, −0.089496]|

第一条样本希望第0类分数上升，所以该分数的梯度为负；沿负梯度更新才会提高它。第二类分数的梯度为正，是要压低竞争者，而不是把两个分数一起提高。

看$W_2$左上角：它连接“隐藏单元0→类别0”。两条样本的贡献分别为$0.761594\times(-0.089496)$与$0\times0.089496$，相加约−0.068160。这就是$A_1^{\mathsf T}\Delta_2$中一个元素的来历。输出偏置由所有样本共享，所以沿样本轴求和：本例两个类别各自的贡献恰好抵消，$db_2$近似为0；这不代表整个网络没有梯度。

继续传回隐藏层，第一条样本的$\Delta_2W_2^{\mathsf T}$约为$[-0.178993,0.178993]$。两个隐藏值不同，Tanh导数也不同：$[1-0.761594^2,1-0^2]\approx[0.419974,1]$，逐位置相乘得到$[-0.075172,0.178993]$。不能拿同一个导数乘整行。

```python
import numpy as np
X = np.array([[1., 0.], [0., 1.]])
Y = np.eye(2)
W1, b1 = np.eye(2), np.zeros((1, 2))
W2, b2 = np.array([[1., -1.], [-1., 1.]]), np.zeros((1, 2))

def evaluate():
    A = np.tanh(X @ W1 + b1)
    scores = A @ W2 + b2
    shifted = scores - scores.max(axis=1, keepdims=True)
    log_p = shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))
    return A, np.exp(log_p), float(-(Y*log_p).sum()/len(X))

A, P, before = evaluate()
delta2 = (P-Y)/len(X)  # 分母只在这里进入一次。
dW2, db2 = A.T @ delta2, delta2.sum(axis=0, keepdims=True)
delta1 = (delta2 @ W2.T)*(1-A*A)  # 使用本次前向的旧W2。
dW1, db1 = X.T @ delta1, delta1.sum(axis=0, keepdims=True)
print(np.round(dW1, 6).tolist())
# 输出: [[-0.075172, 0.178993], [0.178993, -0.075172]]
print(np.round(db1, 6).tolist())  # 输出: [[0.10382, 0.10382]]
# 先算完四组梯度，才统一更新。重新前向观察更新后的损失。
W1, b1, W2, b2 = W1-0.1*dW1, b1-0.1*db1, W2-0.1*dW2, b2-0.1*db2
_, _, after = evaluate()
print(round(before, 6), after < before)  # 输出: 0.197223 True
# 状态变化: 只更新一次固定小网络；不涉及后文分类器对象或随机实验。
```

一次下降只是本例的结果，不足以证明反向实现正确。下面先把同一机制包装成类，再用独立的有限差分核验导数；不能只凭训练曲线下降跳过这一检查。

## 5. 主体实现：让缓存只服务同一次前向

下面的类显式保存前向缓存。`forward(cache=True)`为反向准备状态；`gradients()`只算不改；`step()`统一更新后清缓存。预测不需要缓存，避免把“查看一下预测”误当成新的训练前向。

构造参数`input_size/hidden_size/class_count`决定矩阵大小；`learning_rate`是每次更新的步长，`seed`只控制本对象初始化。权重采用Xavier式方差尺度，适配Tanh作为起点，不保证任何任务都训练成功。

```python
from dataclasses import dataclass
from pathlib import Path
import numpy as np

@dataclass(frozen=True)
class Gradients:
    W1: np.ndarray
    b1: np.ndarray
    W2: np.ndarray
    b2: np.ndarray

class ThreeLayerClassifier:
    names = ('W1', 'b1', 'W2', 'b2')

    def __init__(self, input_size, hidden_size, class_count,
                 learning_rate=0.1, seed=42):
        dimensions = (input_size, hidden_size, class_count)
        if any(not isinstance(n, (int, np.integer)) or isinstance(n, bool) or n <= 0
               for n in dimensions):
            raise ValueError('网络维度必须是正整数')
        if class_count < 2 or not np.isfinite(learning_rate) or learning_rate <= 0:
            raise ValueError('至少两个类别，学习率必须为正有限值')
        rng = np.random.default_rng(seed)
        self.W1 = rng.normal(size=(input_size, hidden_size)) * np.sqrt(2/(input_size+hidden_size))
        self.b1 = np.zeros((1, hidden_size))
        self.W2 = rng.normal(size=(hidden_size, class_count)) * np.sqrt(2/(hidden_size+class_count))
        self.b2 = np.zeros((1, class_count))
        self.learning_rate = float(learning_rate)
        self.cache = {}

    def _compute(self, features):
        X = np.asarray(features, dtype=np.float64)
        if X.ndim != 2 or X.shape[1] != self.W1.shape[0]:
            raise ValueError('features必须是(B,input_size)')
        if X.shape[0] == 0 or not np.isfinite(X).all():
            raise ValueError('features必须非空且有限')
        X = X.copy()  # 防止调用者修改原数组后，缓存输入悄悄变化。
        A1 = np.tanh(X @ self.W1 + self.b1)
        logits = A1 @ self.W2 + self.b2
        if not np.isfinite(logits).all():
            raise FloatingPointError('前向产生非有限分数')
        shifted = logits - logits.max(axis=1, keepdims=True)
        log_p = shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))
        P = np.exp(log_p)
        return {'X': X, 'A1': A1, 'P': P, 'log_p': log_p}

    @staticmethod
    def _targets(target, shape):
        Y = np.asarray(target, dtype=np.float64)
        if Y.shape != shape or not np.isfinite(Y).all() or (Y < 0).any():
            raise ValueError('标签必须与输出同形、非负且有限')
        if not np.allclose(Y.sum(axis=1), 1., rtol=0., atol=1e-8):
            raise ValueError('标签每行必须和为1')
        return Y

    def forward(self, features, *, cache=True):
        if cache:
            self.cache = {}  # 新前向失败时不能继续使用旧批次缓存。
        state = self._compute(features)
        if cache:
            self.cache = state
        return state['P'].copy()  # 外部改预测值也不能污染求导缓存。

    def loss(self, features, target):
        state = self._compute(features)  # 评价不覆盖训练缓存。
        Y = self._targets(target, state['P'].shape)
        return float(-(Y * state['log_p']).sum() / len(Y))

    def cached_loss(self, target):
        if not self.cache:
            raise RuntimeError('先对当前批次forward(cache=True)')
        Y = self._targets(target, self.cache['P'].shape)
        return float(-(Y * self.cache['log_p']).sum() / len(Y))

    def gradients(self, target):
        if not self.cache:
            raise RuntimeError('先对当前批次forward(cache=True)')
        X, A1, P = (self.cache[k] for k in ('X', 'A1', 'P'))
        Y = self._targets(target, P.shape)
        delta2 = (P-Y) / len(X)  # 批均值在这里除一次。
        dW2 = A1.T @ delta2
        db2 = delta2.sum(axis=0, keepdims=True)
        delta1 = (delta2 @ self.W2.T) * (1-A1**2)
        return Gradients(X.T @ delta1, delta1.sum(axis=0, keepdims=True), dW2, db2)

    def step(self, gradients):
        if not self.cache:
            raise RuntimeError('没有有效前向缓存，不能更新')
        proposed = {}
        for name in self.names:
            g = getattr(gradients, name)
            current = getattr(self, name)
            if g.shape != current.shape or not np.isfinite(g).all():
                raise ValueError('梯度形状不匹配或非有限: ' + name)
            value = current - self.learning_rate*g
            if not np.isfinite(value).all():
                raise FloatingPointError('更新产生非有限参数')
            proposed[name] = value
        # 全部检查通过才改对象，避免只更新一半就因错误退出。
        for name, value in proposed.items():
            setattr(self, name, value)
        self.cache = {}

    def predict(self, features):
        return self.forward(features, cache=False).argmax(axis=1)

    def save(self, path):
        path = Path(path)
        if path.suffix != '.npz':
            raise ValueError('请使用.npz扩展名')
        # xb拒绝覆盖已有文件。目录须由调用者提供，不偷偷创建或覆盖。
        with path.open('xb') as stream:
            np.savez(stream, **{n: getattr(self, n) for n in self.names},
                     learning_rate=np.array(self.learning_rate))

    def load_parameters(self, path):
        with np.load(path, allow_pickle=False) as data:
            if set(data.files) != set(self.names) | {'learning_rate'}:
                raise ValueError('参数文件字段不匹配')
            loaded = {}
            for name in self.names:
                value = data[name]
                if value.dtype.kind != 'f' or value.shape != getattr(self, name).shape:
                    raise ValueError('参数类型或形状不匹配: ' + name)
                if not np.isfinite(value).all():
                    raise ValueError('参数包含非有限值')
                loaded[name] = value.astype(np.float64, copy=True)
            rate = data['learning_rate']
            if rate.shape != () or rate.dtype.kind not in 'fi':
                raise ValueError('学习率必须是数值标量')
            rate = float(rate)
            if not np.isfinite(rate) or rate <= 0:
                raise ValueError('学习率必须为正有限值')
        # 文件完整验证后才替换；失败不会留下半新半旧模型。
        for name, value in loaded.items():
            setattr(self, name, value)
        self.learning_rate = rate
        self.cache = {}

# 结果: 定义了分类器及四组梯度容器，尚未启动训练或生成文件。
```

`cache=False`不替换已有训练缓存，但这不意味着可以自由交叉多个训练批次。这个教学类只支持一个待反向批次；请按一次`forward→gradients→step`使用，不传旧梯度、不在中途手动改参数。更复杂的训练器需要显式版本或事务约束。本篇没有把“清缓存”夸大成任意误用都能自动检测。

## 6. 在训练前，先证明导数算对了

有限差分（Finite Difference）把某个参数稍微加一点、减一点，比较两次损失：

$$
\frac{\partial L}{\partial\theta}\approx
\frac{L(\theta+\varepsilon)-L(\theta-\varepsilon)}{2\varepsilon}.
$$

它慢，所以不拿来正式训练；却能独立检查解析反向的转置、符号、分母和路径。用float64与小批次，$\varepsilon$既不能太大产生截断误差，也不能太小淹没在舍入中。

```python
def check_one_parameter(model, features, target, name, index, epsilon=1e-5):
    if name not in model.names or not np.isfinite(epsilon) or epsilon <= 0:
        raise ValueError('参数名或epsilon非法')
    model.forward(features)
    analytic = float(getattr(model.gradients(target), name)[index])
    parameter = getattr(model, name)
    original = float(parameter[index])
    try:
        parameter[index] = original + epsilon
        plus = model.loss(features, target)
        parameter[index] = original - epsilon
        minus = model.loss(features, target)
    finally:
        parameter[index] = original  # 即使评价异常，也恢复扰动的参数。
        model.cache = {}             # 下次训练必须重新前向。
    numeric = (plus-minus)/(2*epsilon)
    absolute = abs(analytic-numeric)
    relative = absolute/max(1e-12, abs(analytic)+abs(numeric))
    return absolute, relative

tiny_x = np.array([[0.2, -0.4], [0.7, 0.1]])
tiny_y = np.eye(2)[[0, 1]]
tiny = ThreeLayerClassifier(2, 3, 2, seed=0)
absolute, relative = check_one_parameter(tiny, tiny_x, tiny_y, 'W1', (0, 0))
print(relative < 1e-6)  # 期望输出: True（浮点末位可能随平台变化）。
# 状态变化: 临时扰动已恢复，缓存为空，没有执行训练更新。
```

接近零的导数可能相对误差不好看，须同时看绝对误差。一个参数通过也不能证明所有参数正确；可遍历四组参数的全部索引，检查这个小网络的每一个导数。若失败，先查损失与输出组合、批平均次数、旧权重、偏置求和轴和Tanh导数，不要先用改学习率掩盖。

## 7. 真正训练：尾批不丢，统计不偷换

现在每个批次都执行一次完整事务。每轮（Epoch）打乱数据，让固定顺序不主导更新；同一个索引同时打乱特征与标签。

```python
def train(model, features, target, *, epochs=1000, batch_size=32, seed=42):
    features = np.asarray(features, dtype=np.float64)
    target = np.asarray(target, dtype=np.float64)
    if features.ndim != 2 or target.ndim != 2 or len(features) != len(target) or not len(features):
        raise ValueError('特征标签必须是同样本数的非空二维数组')
    if any(not isinstance(n, (int, np.integer)) or isinstance(n, bool) or n <= 0
           for n in (epochs, batch_size)):
        raise ValueError('epochs和batch_size必须为正整数')
    model.loss(features, target)  # 更新前验证整个数据，避免中途才发现坏标签。
    rng = np.random.default_rng(seed)
    history = []
    for _ in range(epochs):
        order = rng.permutation(len(features))
        total = 0.0
        for start in range(0, len(features), batch_size):
            indices = order[start:start+batch_size]
            X, Y = features[indices], target[indices]
            model.forward(X)
            batch_loss = model.cached_loss(Y)
            gradient = model.gradients(Y)
            model.step(gradient)
            total += batch_loss*len(indices)
        history.append(total/len(features))
    return history
# 结果: 定义训练入口，返回每轮在线训练损失；尚未调用。
```

100个样本、批量32时，起点0、32、64、96得到32、32、32、4个样本，最后4个不会丢。如果先用`100//32`只循环3批，就漏掉尾批。统计也按真实样本数加权，不能让4个样本的批均值与32个样本同权。

不过，各批损失是在**不断更新的不同参数时刻**测得的，记录的是本轮在线训练过程平均，不是轮末固定模型在全训练集上的损失。需要后者时，另调用一次`model.loss(all_x, all_y)`。

![[Attachments/Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/03-用NumPy验证神经网络学习/03-用NumPy验证神经网络学习-20260328152547520.png]]

*历史训练日志示例，仅说明轮次与损失记录的阅读方式；不是本篇XOR代码的运行结果，也不能据它验证收敛。*

## 8. 完整XOR实验：先分数据，再学缩放参数

这里把两个开关扩成二维连续坐标：两个坐标符号不同记为1，相同记为0。它仍是XOR型非线性分界，不需要下载数据。

为了只有NumPy也能运行，下面显式按每类划分约20%测试数据，然后只用训练集学习均值与标准差。它与scikit-learn的分层划分表达同一实验意图，但**不承诺相同随机种子得到同一批样本**。

```python
def make_xor(sample_count=1000, seed=7):
    if not isinstance(sample_count, int) or sample_count < 4:
        raise ValueError('sample_count至少为4')
    rng = np.random.default_rng(seed)
    X = rng.normal(size=(sample_count, 2))
    labels = ((X[:, 0] > 0) != (X[:, 1] > 0)).astype(int)
    return X, labels

def split_and_scale(X, labels, test_fraction=0.2, seed=42):
    if not 0 < test_fraction < 1:
        raise ValueError('test_fraction必须在0和1之间')
    rng = np.random.default_rng(seed)
    train_indices, test_indices = [], []
    for label in np.unique(labels):
        indices = rng.permutation(np.flatnonzero(labels == label))
        if len(indices) < 2:
            raise ValueError('每类至少两个样本才能分别进入训练/测试')
        count = min(len(indices)-1, max(1, int(round(len(indices)*test_fraction))))
        test_indices.extend(indices[:count])
        train_indices.extend(indices[count:])
    train_indices = rng.permutation(train_indices)
    test_indices = rng.permutation(test_indices)
    raw_train, raw_test = X[train_indices], X[test_indices]
    mean = raw_train.mean(axis=0, keepdims=True)
    scale = raw_train.std(axis=0, keepdims=True)
    scale = np.where(scale == 0, 1., scale)
    return ((raw_train-mean)/scale, (raw_test-mean)/scale,
            labels[train_indices], labels[test_indices], mean, scale)

X, labels = make_xor()
x_train, x_test, y_train, y_test, mean, scale = split_and_scale(X, labels)
train_target = np.eye(2)[y_train]
network = ThreeLayerClassifier(2, 8, 2, learning_rate=0.1, seed=42)
history = train(network, x_train, train_target, epochs=1000, batch_size=32)
accuracy = float(np.mean(network.predict(x_test) == y_test))
print('online loss:', round(history[0], 4), round(history[-1], 4))
print('fixed final train loss:', round(network.loss(x_train, train_target), 4))
print('test accuracy:', round(accuracy, 3))
# 输出模式: 末轮损失应明显低于首轮，测试准确率应显著高于0.5。
# 这些是实验验收条件，不保证任意初始化、学习率、数据都收敛。
```

如果已有scikit-learn，也可以用其成熟接口替换划分/标准化部分，而不改网络：

```python
# 可选替代段，不要与上面的训练入口重复执行；需要已安装scikit-learn。
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
x_train, x_test, y_train, y_test = train_test_split(
    X, labels, test_size=0.2, random_state=42, stratify=labels)
scaler = StandardScaler()
x_train = scaler.fit_transform(x_train)
x_test = scaler.transform(x_test)
# 结果: 训练/测试类别比例大致保留；缩放状态只由训练集拟合。
# 后续仍需np.eye(2)[y_train]、创建模型和train；此段本身没有训练。
```

高测试准确率只证明这个低维合成任务学得较好，不证明业务适用性。真实项目还要验证集、调参边界、数据版本、独立测试与分布变化检查；不能看过测试结果反复选模型后，还称它为未参与选择的独立测试。

> [!question] 理解检查
> 先对所有X算均值和标准差，再划分训练测试，计算更方便，为什么不这样做？

> [!answer]- 参考答案
> 测试分布参与了预处理状态学习。即使没有用测试标签，也越过了数据隔离边界；应先划分，训练统计量只拟合训练集，测试仅复用。

## 9. 保存与加载：数值恢复不等于完整实验恢复

主体使用`.npz`保存四组参数与学习率，并以`allow_pickle=False`读取。加载前逐项验证字段、类型、形状、有限值，全部成功才替换对象；已有路径保存会报错而非覆盖。

```python
from tempfile import TemporaryDirectory
from pathlib import Path
with TemporaryDirectory(prefix='numpy-bp-demo-') as folder:
    path = Path(folder)/'weights.npz'
    network.save(path)
    restored = ThreeLayerClassifier(2, 8, 2, seed=99)
    restored.load_parameters(path)
    before = network.forward(x_test, cache=False)
    after = restored.forward(x_test, cache=False)
    print(np.allclose(before, after))  # 期望输出: True
# 副作用: 临时目录生成参数文件，退出with后由临时目录管理器清理。
# 此示例只操作系统临时文件，不清理Vault笔记或已有模型。
```

这次比较使用相同的已缩放`x_test`，所以证明参数恢复一致。真正部署还要保存`mean/scale`或scaler、类别映射、输入列顺序和数据类型；仅有权重不够。若要精确断点续训，还要训练轮次、随机生成器状态、样本顺序和优化器状态等，本例文件不是完整续训检查点。

遇到问题按最早失败处排查：输入非有限值→前向数值→标签含义→损失定义→解析梯度→更新顺序→泛化。比如下面先拦住坏输入，不等训练产生一串NaN：

```python
bad = np.array([[1., np.nan]])
try:
    network.forward(bad)
except ValueError as error:
    print(error)  # 输出: features必须非空且有限
# 状态变化: 本次缓存为空；不能拿失败前的旧缓存继续反向。
```

## 10. 回到PyTorch时，哪些东西只是交给了框架

|这里手写的职责|框架中的常见对应|
|---|---|
|四组权重与偏置|Linear中的Parameter（注意存储方向）|
|前向缓存与依赖|自动微分图保存的中间状态|
|gradients计算导数|loss.backward()|
|step统一改参数|optimizer.step()|
|本例每次新建梯度容器|框架通常需要zero_grad清理累积的.grad|
|数值参数保存|state_dict；仍需另管预处理与实验状态|

框架减少记账，不会修复错误任务语义。错误广播、错误标签或提前更新，仍可能得到一套能执行但并非你想训练的程序。

> [!question] 综合迁移
> 训练损失下降，但梯度检查失败，是否可以认为“最后能学就行”？

> [!answer]- 参考答案
> 不可以。某些错误方向也可能在局部偶然改善损失，却不再是声称实现的算法。先固定小数据和参数，查清公式、归约与缓存对应关系，再讨论收敛效果。

> [!question] 综合迁移
> 参数加载后相同测试数组预测一致，但在线输入预测完全变了，下一项应检查什么？

> [!answer]- 参考答案
> 检查在线是否复用了训练的缩放状态、特征列顺序、类型和类别映射。相同权重不保证输入表达相同，不能只继续重复加载权重。

## 参考资料

- [NumPy数组与线性代数](https://numpy.org/doc/stable/reference/)
- [NumPy savez](https://numpy.org/doc/stable/reference/generated/numpy.savez.html)
- [scikit-learn分层划分接口](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.train_test_split.html)
- [PyTorch自动微分入门](https://docs.pytorch.org/tutorials/beginner/basics/autogradqs_tutorial.html)

## 双层阅读入口

> [!info] 概念整理入口
> [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/00-神经网络学习与训练验证知识笔记|神经网络学习与训练验证知识笔记]]按概念整理本知识线；本讲保留具体推导与执行过程。
