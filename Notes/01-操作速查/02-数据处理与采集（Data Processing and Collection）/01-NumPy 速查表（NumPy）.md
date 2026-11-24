---
title: "NumPy 速查表（NumPy Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - numpy
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "NumPy 2.x；已按 2.5 参考手册核对"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-11-17
verified_at: 2026-09-26
---
# NumPy 速查表（NumPy Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
安装：`python -m pip install numpy`；导入：`import numpy as np`。核心对象 `ndarray` 由形状、数据类型、步幅和底层缓冲区共同定义。
- **安装包（Distribution）**：`numpy`。
- **导入模块（Import Module）**：`numpy`，惯例别名为 `np`。
- **安装命令（Installation）**：`python -m pip install -U numpy`。
- **用途（Purpose）**：多维数组、向量化运算、线性代数、随机采样与数值 I/O。
- **概念与学习**：[[Notes/数据科学（Data Science）/01-编程基础（Programming）/NumPy数组与数值计算/00-NumPy数组与数据布局知识笔记|NumPy知识笔记]]；[[Notes/数据科学（Data Science）/01-编程基础（Programming）/NumPy数组与数值计算/01-一张传感器表怎样变成数组：形状、类型与内存布局|从传感器表开始学习]]。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响的接口与行为，按实际用途决定最小验证范围；本页短输出为预期模式，不代表本机重新运行。
## 创建、类型与形状（Creation, Dtype, and Shape）
先明确 `dtype` 与形状，避免隐式截断和对象数组。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|数组|`np.array(data, dtype=None, copy=True)`|返回 ndarray；默认复制，2.x的copy=False无法免复制时会报错|
|等差序列|`np.arange(start, stop, step)`|返回半开区间数组；浮点步长可能累积误差|
|等分序列|`np.linspace(start, stop, num=50)`|返回固定元素数数组，默认包含 stop|
|全零|`np.zeros(shape, dtype=float)`|返回新数组|
|全一|`np.ones(shape, dtype=float)`|返回新数组|
|未初始化|`np.empty(shape, dtype=float)`|返回未初始化数组，值不可依赖|
|单位矩阵|`np.eye(N, M=None, k=0)`|返回二维对角模板；M为列数，k控制对角偏移|
|改形状|`a.reshape(*shape)`|尽可能返回视图，元素总数必须一致|
|增减维度|`np.expand_dims(a, axis) / np.squeeze(a, axis=None)`|返回视图；指定的压缩轴必须为 1|
|轴交换|`a.transpose(*axes) / np.moveaxis(a, src, dst)`|返回重排视图|

### 参数与边界（Parameters and Boundaries）
- `np.asarray`可能复用输入存储；需要隔离时明确复制。`empty`不是全零初始化。
- `squeeze()`会移除全部长度1轴；要保留单样本轴时指定axis。
- `reshape`不等于轴交换；内存连续性不能证明样本与特征配对正确。

### 组合示例（Combined Example）
```python
import numpy as np
a = np.arange(6, dtype=np.int64).reshape(2, 3)
print(a.shape, a.dtype)
print(a.T)
# 期望输出:
# (2, 3) int64
# [[0 3]
#  [1 4]
#  [2 5]]
```
## 索引、选择与修改（Indexing, Selection, and Mutation）
基本切片读取返回视图，高级索引读取返回副本；直接索引赋值仍修改原数组。整数索引还可能返回标量。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|基础索引|`a[rows, cols]`|返回标量或视图|
|布尔筛选|`a[a > 0]`|同形掩码筛选，返回一维副本；行掩码则保留列结构|
|整数数组索引|`a[np.array([2, 0])]`|返回副本|
|条件选择|`np.where(cond, x, y)`|返回按条件组合的新数组|
|截断|`np.clip(a, min, max)`|返回新数组；out 可原地写入|
|按索引取值|`np.take(a, indices, axis=None)`|返回新数组|
|按条件索引|`np.nonzero(a) / np.argwhere(a)`|返回索引元组或坐标数组|
|唯一值|`np.unique(a, return_counts=True)`|返回唯一值及可选索引、计数|
|排序|`np.sort(a, axis=-1)`|返回排序副本|
|原地排序|`a.sort(axis=-1)`|原地修改，返回 None|
|排列索引|`np.argsort(a, kind="stable")`|返回索引；关联字段复用同一排列|
|有序插入点|`np.searchsorted(a, v, side="left")`|要求a升序；返回位置不等于确认存在|

### 参数与边界（Parameters and Boundaries）
- `part=a[[1,2]]`读出副本；`a[[1,2]]=0`直接写入a。重复索引累加需明确是否用`np.add.at`。
- 数组条件用带括号的`&`、`|`，不是Python的`and`、`or`。
- `argsort`返回位置，不是业务ID；稳定升序结果反转会反转并列组。

### 组合示例（Combined Example）
```python
import numpy as np
a = np.array([3, -1, 3, 5])
print(np.where(a > 0, a, 0))
print(np.unique(a, return_counts=True))
# 期望输出:
# [3 0 3 5]
# (array([-1,  3,  5]), array([1, 2, 1]))
```
## 广播、拼接与拆分（Broadcasting, Joining, and Splitting）
从尾维对齐；维度相等或其中一个为 1 才可广播。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|广播检查|`np.broadcast_shapes(shape1, shape2)`|返回共同形状；不兼容抛 ValueError|
|显式广播|`np.broadcast_to(a, shape)`|返回只读视图|
|纵向拼接|`np.concatenate(arrays, axis=0)`|沿已有轴返回新数组|
|新增轴堆叠|`np.stack(arrays, axis=0)`|沿新轴返回数组；各输入形状必须相同|
|垂直堆叠|`np.vstack(arrays)`|先把一维输入视为行，再沿第0轴拼接|
|水平堆叠|`np.hstack(arrays)`|按第 1 轴或一维横向拼接|
|均匀拆分|`np.split(a, sections, axis=0)`|sections为份数时须整除；也可传切分位置序列；返回子数组视图|
|近似拆分|`np.array_split(a, sections, axis=0)`|返回尽量均匀的数组列表|
|平铺|`a.ravel()`|尽可能返回视图|
|复制平铺|`a.flatten()`|总是返回副本|

### 参数与边界（Parameters and Boundaries）
- 广播只检查尺寸，不检查轴身份；`(B,1)`与`(B,)`可能产生跨样本配对。
- `concatenate`要求除拼接轴外尺寸相同；`stack`要求所有输入同形。
- 广播逻辑扩展不等于复制输入，但最终结果可能很大；`broadcast_to`只读。

### 组合示例（Combined Example）
```python
import numpy as np
x = np.array([[1], [2]])
y = np.array([10, 20, 30])
print(x + y)
# 期望输出:
# [[11 21 31]
#  [12 22 32]]
```
## 统计、缺失值与线性代数（Statistics, Missing Values, and Linear Algebra）
`axis` 指被消去的轴；`keepdims=True` 保留维度便于广播。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|求和与均值|`np.sum(a, axis=None) / np.mean(a, axis=None)`|返回标量或降维数组|
|标准差|`np.std(a, axis=None, ddof=0)`|分母默认N；估计样本方差再开根常用ddof=1，不代表无偏标准差|
|忽略 NaN|`np.nanmean(a, axis=None)`|忽略 NaN；全 NaN 切片产生警告和 NaN|
|最大值索引|`np.argmax(a, axis=None)`|返回首次最大值索引|
|分位数|`np.quantile(a, q, axis=None)`|返回分位数|
|矩阵乘|`a @ b / np.matmul(a, b)`|返回矩阵乘结果，内维必须匹配|
|点积|`np.dot(a, b)`|随维数语义变化；高维优先明确使用 matmul/einsum|
|求解线性方程|`np.linalg.solve(A, b)`|返回解；奇异矩阵抛 LinAlgError|
|SVD|`np.linalg.svd(A, full_matrices=False)`|返回 U、奇异值、Vh|
|范数|`np.linalg.norm(a, ord=None, axis=None)`|返回范数|

### 参数与边界（Parameters and Boundaries）
- `std`分母为N−ddof，样本不足不能忽略；`nanmean`不忽略无穷，全NaN仍返回NaN并警告。
- `solve`要求满秩方阵，2.x只有b严格一维才按向量处理；病态问题可能不报错。
- `allclose`也会广播，先确认形状；容差按单位与量级选择，残差小不是解误差小的充分条件。

### 组合示例（Combined Example）
```python
import numpy as np
a = np.array([[1., 2.], [3., 4.]])
print(a.mean(axis=0))
print(np.linalg.solve(a, np.array([5., 11.])))
# 期望输出:
# [2. 3.]
# [1. 2.]
```
## 随机、保存与性能（Randomness, Persistence, and Performance）
使用 `Generator` 隔离随机状态；向量化前先测量。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|随机生成器|`np.random.default_rng(seed)`|返回 Generator|
|均匀随机|`rng.random(shape)`|返回 [0,1) 浮点数组|
|正态随机|`rng.normal(loc=0, scale=1, size=None)`|返回标量或数组|
|随机整数|`rng.integers(low, high=None, size=None)`|返回整数，high 不包含|
|抽样|`rng.choice(a, size=None, replace=True, p=None)`|返回样本；无放回时 size 不得超总体|
|打乱|`rng.shuffle(a, axis=0)`|原地打乱，返回 None|
|二进制保存|`np.save(path, a)`|写 `.npy`，有外部副作用|
|多数组压缩|`np.savez_compressed(path, **arrays)`|写 `.npz`|
|二进制读取|`np.load(path, allow_pickle=False)`|返回数组或 NpzFile|
|内存映射|`np.memmap(path, dtype=dtype, mode="r", shape=shape)`|按明确原始字节布局返回映射数组；此处显式传shape关键字，避免误占offset位置|

### 参数与边界（Parameters and Boundaries）
- Generator是可推进状态；种子不能单独保证跨版本/并行重放。特征与标签使用同一排列。
- `.npz`读取后关闭NpzFile；不可信输入不启用pickle，保存前确认覆盖策略。
- `.npy`可用`np.load(path,mmap_mode="r",allow_pickle=False)`；压缩npz不可直接按普通npy映射。文件映射不免除中间结果分配。

### 组合示例（Combined Example）
```python
import numpy as np
rng = np.random.default_rng(42)
print(rng.integers(0, 10, size=4))
# 输出模式: 四个0至9的整数；具体序列依赖版本、位生成器和调用顺序。
```
## 数学计算的接口边界（Mathematical Calculation Contracts）

### 方程、范数与分解

- `np.linalg.solve(A,b)`解满秩方阵方程；不要先求整个逆矩阵。非方阵/噪声拟合使用最小二乘问题，不能把残差很小当成解误差很小。
- `np.linalg.norm(X,axis=1,keepdims=True)`对二维样本表逐行计算欧氏长度，保留`(B,1)`以按样本广播；归一化前处理零长度与非有限值。
- `np.linalg.svd(A,full_matrices=False)`：A为`(m,n)`，q=min(m,n)，返回`U(m,q)、s(q,)、Vh(q,n)`。q是形状长度，不一定等于数值秩；实数情况下Vh就是Vᵀ。
- `U[:,:k] @ np.diag(s[:k]) @ Vh[:k,:]`仍得到`(m,n)`近似矩阵。验证重构与误差，不强求奇异向量符号逐位相同。

### 协方差与随机参数

二维数组X若每行是观测、每列是变量，用 `np.cov(X,rowvar=False,ddof=1)`；默认 `rowvar=True` 则把每行当变量。无权重时分母为N−ddof，N须足够；常数变量的相关系数无定义。`ddof=0`采用N归一化，不代表样本自动变成完整总体。[cov参数](https://numpy.org/doc/stable/reference/generated/numpy.cov.html)

`rng.normal(loc=mu,scale=sigma,size=...)`的scale是标准差。指数等待时间若速率r>0，用 `rng.exponential(scale=1/r,size=...)`，scale是平均等待时间；不要直接把每分钟到达次数传作scale。[exponential参数](https://numpy.org/doc/stable/reference/random/generated/numpy.random.Generator.exponential.html)

```python
import numpy as np
rng = np.random.default_rng(42)
waits = rng.exponential(scale=1/3, size=4)
print(waits.shape) # 期望输出: (4,)
# 结果模式: 四个非负等待时间，单位为分钟；总体均值1/3，不保证这四个值均值恰好1/3。
```

### 梯度检查先确认目标

手写中心差分 `(f(x+eps)-f(x-eps))/(2*eps)` 前固定随机状态和输入。它是函数值的数值近似，不是自动微分；不可导点也可能给出看似稳定的数字。比较解析梯度时核对目标是否取sum/mean、参数轴和分支贡献，并结合绝对/相对容差；不要机械把eps越调越小。

概念及推导入口：[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/线性代数与张量运算/00-线性代数与张量运算知识笔记|线性代数]]；[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/微积分与矩阵求导/00-微积分、梯度与矩阵求导知识笔记|微积分与梯度]]；[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/概率与随机变量/00-概率、随机变量与常见分布知识笔记|概率与随机变量]]。

### 标准差、标准误与优化检查

`sample.std(ddof=1)`先用N−1分母计算方差再开根；标准误不是这个值本身。独立同分布且方差有限的均值估计中，用`s / np.sqrt(n)`估计标准误，n须与有效样本一致。缺失、重复用户、聚类和时间相关不能直接拿总行数套用。

例如[10,12,9,11,13]的样本方差2.5、标准差约1.5811、均值标准误约0.7071。`ddof=1`不是给任意统计量自动生成置信区间，临界值还要匹配模型、自由度和方向。完整条件见 [[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/统计估计与假设检验/00-统计估计、置信区间与假设检验知识笔记|00-统计估计、置信区间与假设检验知识笔记]]。

手写更新先固定完整目标及sum/mean、正则系数，再算梯度；若目标为λ‖w‖²，梯度项是2λw，写成λ‖w‖²/2才是λw。核对更新前后目标与状态，不只检查代码能执行；约束边界最优也可能有非零普通梯度。详见 [[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/数值优化与目标函数/00-数值优化与机器学习目标函数知识笔记|00-数值优化与机器学习目标函数知识笔记]]。

## 高频工作模式（Common Workflows）
- **最小闭环（Minimum Loop）**：先用最小输入跑通读取、转换、验证与输出，再替换真实数据。
- **组合优先（Composition First）**：把解析、业务逻辑和 I/O 分层，便于单元测试和复用。
- **可观测性（Observability）**：在边界处记录输入规模、关键参数、耗时和异常，不记录凭据。
- **可复现性（Reproducibility）**：固定随机种子、依赖版本和配置，并保存数据与模型版本。
## 常见错误与排查（Common Errors and Troubleshooting）
- **类型或形状不匹配**：先打印 `type`、`dtype`、`shape`，再检查广播、索引和设备。
- **隐式修改**：链式操作前确认是否原地修改；必要时显式复制并写测试。
- **边界遗漏**：至少覆盖空输入、单元素、重复值、极端值和非法参数。
- **版本漂移**：遇到弃用警告时查询当前官方迁移说明，不长期屏蔽警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/数据科学（Data Science）/01-编程基础（Programming）/NumPy数组与数值计算/00-NumPy数组与数据布局知识笔记|NumPy知识笔记]]：概念、机制、条件与边界。
- [[Notes/数据科学（Data Science）/01-编程基础（Programming）/NumPy数组与数值计算/01-一张传感器表怎样变成数组：形状、类型与内存布局|从传感器表开始学习]]：逐步教学；后续讲义沿广播、数值运算、排序求解、实验重放展开。
- [[Notes/数据科学（Data Science）/04-深度学习（Deep Learning）/神经网络怎样学习/03-用NumPy验证神经网络学习|用NumPy验证神经网络学习]]：独立的神经网络实践。
## 官方参考（Official References）
- [NumPy 参考手册](https://numpy.org/doc/stable/reference/routines.html)

- [NumPy array](https://numpy.org/doc/stable/reference/generated/numpy.array.html)
- [NumPy eye](https://numpy.org/doc/stable/reference/generated/numpy.eye.html)
- [NumPy memmap](https://numpy.org/doc/stable/reference/generated/numpy.memmap.html)
- [随机兼容性](https://numpy.org/doc/stable/reference/random/compatibility.html)
