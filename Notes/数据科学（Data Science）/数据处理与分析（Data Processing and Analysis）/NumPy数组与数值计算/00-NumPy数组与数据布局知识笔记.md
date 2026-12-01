---
title: NumPy数组与数据布局知识笔记
tags:
  - numpy
  - programming
---
# NumPy数组与数据布局知识笔记

本篇整理 NumPy 数组的数据模型、布局、广播、索引、变形、数值运算、随机状态与保存合同。需要会 Python 变量、列表、切片和函数调用。逐步学习见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/01-一张传感器表怎样变成数组：形状、类型与内存布局|01-一张传感器表怎样变成数组：形状、类型与内存布局]]。以下采用 NumPy 2.x 的常用公开接口；代码中的结果为依据规则推导的预期，不表示在当前机器实测。

## 1. ndarray与列表的职责

NumPy 的多维数组 (N-dimensional Array，`ndarray`) 用形状、数据类型和步幅描述一组规则排列的元素。它适合对大量数值进行相同运算。Python 列表是通用对象容器，可以保存不同类型的对象；数组不是列表的通用替代品。

```python
import numpy as np
values = [1, 2, 3]
a = np.array(values)
print(values * 2)  # 期望输出: [1, 2, 3, 1, 2, 3]
print(a * 2)       # 期望输出: [2 4 6]
```

同样的 `*`，列表执行重复，普通数值数组执行逐元素乘法。数组的向量化 (Vectorization) 表达式把批量运算交给底层实现，通常减少 Python 层循环开销，但不保证所有小规模操作更快，也不保证没有中间数组。

一个数组只有一个 `dtype`，但不能据此断言每个元素一定是普通数字：结构化类型可以包含多个字段，`object` 类型保存 Python 对象引用。普通数值数组的存储与计算优势不能直接推广到对象数组。

## 2. 创建、复制与数据类型

常用调用是 `np.array(data, dtype=None, copy=True, ndmin=0)`；这里仅列相关参数，并非完整签名。`dtype` 指定元素表示方式，`ndmin` 指定最少轴数，输入的嵌套结构决定形状。

```python
import numpy as np
a = np.array([[20, 40, 2], [24, 60, 6]], dtype=np.float32)
row = np.array([20, 40, 2], ndmin=2)
print(a.shape, a.dtype)  # 期望输出: (2, 3) float32
print(row.shape)        # 期望输出: (1, 3)
```

`np.array` 默认复制数据。NumPy 2.x 的 `copy=None` 表示必要时复制；`copy=False` 要求不复制，无法满足会报错，不能把它当作“尽量省内存”。`np.asarray(data)` 常用于转换数组状输入，输入类型与布局合适时可以复用已有存储，因此不能默认把返回值当作隔离副本。[官方 array 文档](https://numpy.org/doc/stable/reference/generated/numpy.array.html)

不规则嵌套列表如 `[[1, 2], [3]]` 不会自动补零成矩形数值表。通常应先决定缺失值、补齐或变长序列策略；显式改成 `dtype=object` 只是换了一种数据模型，并没有补齐缺失位置。

数据类型 (Data Type，`dtype`) 决定表示范围、精度和每元素的字节数。常见固定宽度整数不能像 Python `int` 一样无限增大。浮点数表示近似值；选择 `float32` 可以节省存储，但并不意味着它适合所有精度要求。

```python
import numpy as np
small = np.array([1, 2, 3], dtype=np.int16)
converted = small.astype(np.float32)
print(small.nbytes, converted.nbytes)  # 期望输出: 6 12
print(np.array([1.9, -1.9]).astype(np.int32))  # 期望输出: [ 1 -1]
# 状态变化: astype默认创建转换后的数组；small仍为int16。
```

上面的浮点转整数是向零截断，不是四舍五入；这个结论要求输入有限且转换值落在目标范围内。不能把越界、NaN 或无穷转换当作安全清洗。缩小整数类型可能丢失信息，运算溢出后再扩大类型也不能恢复原数值。

## 3. 形状、轴与业务语义

形状 (Shape) 是各轴长度组成的元组；轴 (Axis) 是数组索引的方向。轴序号从 0 开始，负数从末尾计数。NumPy 只知道轴长度，不知道哪一轴是样本、时间或特征。

对“2 条样本、每条 3 个特征”的数组：

| 属性 | 值 | 解释 |
|---|---|---|
| `shape` | `(2, 3)` | 第0轴有2个位置，第1轴有3个位置 |
| `ndim` | `2` | 两条轴 |
| `size` | `6` | 元素总数，是各轴长度之积 |
| `dtype` | `float32` | 每元素为32位浮点数 |
| `itemsize` | `4` | 一个元素4字节 |
| `nbytes` | `24` | 六个元素的逻辑数据字节数 |

`(3,)` 是一维数组，既不是 `(1, 3)` 的二维行，也不是 `(3, 1)` 的二维列。形状 `()` 是零维数组，含一个元素；`(0, 3)` 是空数组，含零个元素。它们参与索引、归约和广播的规则不同。

沿 `axis` 求均值，是让这一轴的不同位置参与汇总，并在默认情况下消去这一轴。例如 `(32, 10, 128)` 沿 `axis=1` 求均值得到 `(32, 128)`；使用 `keepdims=True` 则得到 `(32, 1, 128)`。这些形状只说明尺寸；若长度 10 代表时间，还须确认平均时间是否符合任务。

```python
import numpy as np
a = np.array([[20., 40., 2.], [24., 60., 6.]])
print(a.mean(axis=0))  # 期望输出: [22. 50.  4.]
print(a.mean(axis=1))  # 期望输出: [20.66666667 30.        ]
# 结果: 前者每个特征一个均值；后者每条样本一个均值。
```

温度、湿度和风速单位不同，第二种平均即使能算也未必有物理意义。形状合法不等于计算目的正确。

## 4. 步幅、连续性与共享数据

步幅 (Stride) 表示沿某条轴前进一步，数据地址变化多少字节。对于新建、按行连续的 `(2, 3)` 的 `float32` 数组，`strides=(12, 4)`：跨一行跳过3个元素，即12字节；跨一列跳4字节。

二维元素相对数组首元素的字节偏移为：

$$\operatorname{offset}(i,j)=i\,s_0+j\,s_1.$$

这里 `s0`、`s1` 是两条轴的步幅。它解释如何找到元素，不负责判断索引是否合法。反向切片可以有负步幅，广播视图可能有零步幅；不能把“步幅”理解为总是正数的相邻元素距离。

视图 (View) 共享数据缓冲区，但可以有不同形状和步幅；副本 (Copy) 拥有复制的数据。二维转置能交换轴而不搬动底层数值：

```python
import numpy as np
a = np.array([[20, 40, 2], [24, 60, 6]], dtype=np.float32)
t = a.T
print(a.shape, a.strides)  # 期望输出: (2, 3) (12, 4)
print(t.shape, t.strides)  # 期望输出: (3, 2) (4, 12)
print(np.shares_memory(a, t))  # 期望输出: True
# 结果: t[1,0]与a[0,1]都是40；t只是改变访问顺序。
```

连续性 (Contiguity) 要说明访问顺序：C顺序最后一轴变化最快，Fortran顺序第一轴变化最快。上述转置不再是C连续，但可以是Fortran连续；不能把“不C连续”直接叫作“完全不连续”。单元素轴和空数组还可能同时满足两种连续性。

`np.ascontiguousarray(a)` 保证返回C连续数组；输入已经满足条件时可以复用，不保证总复制。`reshape` 按指定逻辑顺序重新组织形状，布局允许时返回视图，否则可能复制；它不是转置的同义词。仅需要独立数值副本时可以显式 `.copy()`；对象数组的副本仍可能引用相同的内部 Python 对象。[视图与副本说明](https://numpy.org/doc/stable/user/basics.copies.html)

`nbytes=size*itemsize` 描述逻辑元素的数据量，不等于当前进程新增分配的内存，也不包括数组对象开销。两个视图的 `nbytes` 相加可能重复计算共享数据；小切片还可能保持对较大原缓冲区的引用。

## 5. 按规则生成数组

| 需求 | 关键调用 | 返回值与条件 |
|---|---|---|
| 已知初值 | `np.zeros((2,3))`、`np.ones((2,3))`、`np.full((2,3), 7)` | 新数组；按需要显式指定dtype |
| 稍后完整覆盖 | `np.empty((2,3))` | 数值内容未初始化，不能依赖已有值 |
| 固定整数步长 | `np.arange(1, 8, 2)` | `[1,3,5,7]`，停止值8不包含 |
| 固定数量采样点 | `np.linspace(0, 1, num=5)` | 默认包含两端，得到0、0.25、0.5、0.75、1 |
| 对角线模板 | `np.eye(2, M=3, k=0)` | 二行三列，主对角为1，其余为0 |

`eye` 的参数名是 `N`、`M`，`k` 控制对角线偏移；矩形输出不能称为方阵单位矩阵。[官方 eye 文档](https://numpy.org/doc/stable/reference/generated/numpy.eye.html)

浮点 `arange` 可能受舍入影响，不能把某个十进制步长当作精确端点或数量保证。需求是“0到1共101点”时，用 `linspace(0, 1, num=101)` 更直接。`linspace(..., endpoint=False)` 则不包含终点。

## 6. 广播与配对合同

广播 (Broadcasting) 为逐元素运算确定兼容形状：从末尾对齐，每对维长度必须相等或其中一个为1；缺少的前导轴按1处理。只有长度1的轴扩展到另一方长度，不能一概取两者最大值——长度0和1兼容时结果为0。广播只检查尺寸，不检查业务身份。

对样本×特征的 `(2,3)` 表，`(3,)` 对齐为 `(1,3)`，表示每个特征共享一个偏移；每个样本一个偏移则应为 `(2,1)`。原始 `(2,)` 与 `(2,3)` 不兼容。如果表恰是 `(2,2)`，加 `(2,)` 虽能运行，却仍按列而非按行配对。

```python
import numpy as np
x = np.array([[20., 40., 2.], [24., 60., 6.]])
print((x + np.array([1., 2., 3.])).tolist())
# 期望输出: [[21.0, 42.0, 5.0], [25.0, 62.0, 9.0]]
row_shift = np.array([100., 200.])[:, None]
print((x + row_shift).tolist())
# 期望输出: [[120.0, 140.0, 102.0], [224.0, 260.0, 206.0]]
# 结果: None插入长度1的轴，使row_shift形状为(2,1)。
```

这是配对示例，不表示不同物理单位应使用相同校准量。广播的逻辑扩展不意味着先复制小数组，但新结果及中间表达式仍可能很大。`np.broadcast_shapes` 可检查输出形状；`np.broadcast_to` 返回只读视图，不能把它当可独立改写的平铺副本。[广播规则](https://numpy.org/doc/stable/user/basics.broadcasting.html)

`np.expand_dims(a, axis=-1)` 插入长度1的轴；`np.squeeze(a, axis=-1)` 只删除指定且长度为1的轴，否则报错。不指定轴的 `squeeze()` 会删除所有长度1的轴，样本数为1时可能丢掉样本轴。

## 7. 索引读取与索引赋值

基本索引 (Basic Indexing) 包括整数、切片和省略号；切片得到共享数据的视图，整数索引会移除对应轴，全整数索引可得到数组标量。`x[1,2]` 是一个值；`x[:,1:2]` 保留二维列。负数索引从尾部计数，切片停止位置不包含。

高级索引 (Advanced Indexing) 用整数数组或布尔数组取值，读取结果是副本。整数数组还可重新排序或重复选择；多个整数索引数组先广播并按位置配对，不自动形成笛卡尔积。例如 `x[[0,1],[1,2]]` 取 `x[0,1]` 与 `x[1,2]`，想选择行列子矩阵可用 `x[np.ix_([0,1],[1,2])]`。

```python
import numpy as np
a = np.array([10, 20, 30, 40])
view = a[1:3]
copy = a[[1, 2]]
view[0] = 99
copy[1] = 88
print(a.tolist())     # 期望输出: [10, 99, 30, 40]
print(copy.tolist())  # 期望输出: [20, 88]
a[[1, 2]] = 7
print(a.tolist())     # 期望输出: [10, 7, 7, 40]
# 状态变化: 最后一步是直接向a索引赋值，不是修改先前读取的副本。
```

要隔离基本切片，使用 `a[1:3].copy()`。不能把“高级索引读取副本”缩写成“高级索引从不修改原数组”。重复索引的增量赋值还可能经过临时缓冲：`a[[0,0]] += 1` 不应被当作对第0项可靠累加两次；确需逐次累积时考虑 `np.add.at` 并明确重复身份。[索引文档](https://numpy.org/doc/stable/user/basics.indexing.html)

布尔掩码 (Boolean Mask) 的形状需匹配被筛选的轴；同形二维掩码筛选二维数组时得到一维选中元素，行掩码则保留所选行的列结构。组合条件用带括号的 `&`、`|`、`~`，不用 Python 的 `and`、`or`：

```python
import numpy as np
scores = np.array([58, 72, 91, 64])
keep = (scores >= 60) & (scores < 90)
print(scores[keep].tolist())  # 期望输出: [72, 64]
# 结果: keep为[False,True,False,True]，筛选结果是副本。
```

## 8. 变形、轴交换、拼接与展平

`reshape` 保持元素总数，默认按C逻辑顺序组织元素。最多一个维度可用 `-1` 推断，其余长度须使总数匹配；它可能返回视图，也可能复制。`transpose` 重新排列轴的身份；两者得到同形状不说明元素对应相同。[reshape文档](https://numpy.org/doc/stable/reference/generated/numpy.reshape.html)

```python
import numpy as np
a = np.arange(6).reshape(2, 3)
print(a.reshape(3, 2).tolist())  # 期望输出: [[0, 1], [2, 3], [4, 5]]
print(a.T.tolist())             # 期望输出: [[0, 3], [1, 4], [2, 5]]
```

高维 `.T` 反转全部轴，宜用明确排列。NHWC `(8,20,30,3)` 转NCHW应写 `transpose(0,3,1,2)`，得到 `(8,3,20,30)`；`swapaxes(1,3)` 得到 NCWH `(8,3,30,20)`。宽高恰好相同时尺寸会掩盖这一区别。`swapaxes(i,j)` 只交换指定两轴。

`ravel()` 尽量返回一维视图，否则复制；`flatten()` 总返回一维副本。`ravel()` 不是“只读模式”，共享时改写仍会影响原数组。是否共享用 `np.shares_memory` 判断，不根据方法名猜测。

`concatenate` 沿已有轴接长，除该轴外其他尺寸须相同；`stack` 插入一条新轴，所有输入形状须相同。两份 `(2,3)` 数据沿第0轴分别得到 `(4,3)` 和 `(2,2,3)`：前者合并样本，后者可以保留“批次”身份。默认调用会产生组合后的数组，不是保证无复制的视图。

## 9. 标准化的完整合同

对样本×特征矩阵 $X$，每列分别计算训练集均值 $\mu_j$ 与总体标准差 $\sigma_j$，再按 $Z_{ij}=(X_{ij}-\mu_j)/\sigma_j$ 转换。`mean(axis=0, keepdims=True)` 与 `std(axis=0, keepdims=True)` 返回 `(1,F)`，明确按特征广播。默认标准差 `ddof=0`；使用 `ddof=1` 会改变尺度，不能混用。

```python
import numpy as np
train = np.array([[20.,40.,2.], [22.,50.,4.], [24.,60.,6.]])
mean = train.mean(axis=0, keepdims=True)
scale = train.std(axis=0, keepdims=True)
z = (train - mean) / scale
print(mean.tolist())  # 期望输出: [[22.0, 50.0, 4.0]]
print(z.round(4).tolist())
# 期望输出: [[-1.2247, -1.2247, -1.2247], [0.0, 0.0, 0.0], [1.2247, 1.2247, 1.2247]]
# 结果: z形状(3,3)；各列均值约0、总体标准差约1。
```

该例各列有限、非空且标准差非零。常数列不能除零：可以明确约定把其尺度设为1，训练集该列中心化后为0；也可删除该特征或拒绝输入，但需保留特征合同。浮点近零尺度可能放大误差，阈值应结合单位与用途确定。NaN/无穷、空样本集不能假定由标准化自动修复。

训练、验证和测试使用同一套训练统计量；在验证集重新拟合会改变表示合同，用全量数据拟合又会泄漏信息。保存统计量还应保存字段顺序、单位、缺失策略与版本，不能只有两个数值数组。

## 10. 诊断与阅读入口

沿“输入轴语义→形状兼容→读取还是赋值→存储共享→统计量来源”排查。不要用任意 `reshape`、复制或删除轴来压住错误。

逐步推导见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/02-每个数该和谁计算：广播、索引与标准化|02-每个数该和谁计算：广播、索引与标准化]]。排序与线性求解见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/04-数组怎样保留对应关系：排序与线性求解|04-数组怎样保留对应关系：排序与线性求解]]，随机与持久化见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/05-实验怎样重放：随机状态与数组保存|05-实验怎样重放：随机状态与数组保存]]。

## 11. 逐元素函数与有条件写入

通用函数 (Universal Function，ufunc) 如 `np.sqrt`、`np.exp`、`np.add`，按元素执行运算并支持广播。`out=` 指定写入位置，输出数组的形状和类型须符合该运算要求；`where=` 指定哪些位置参与写入。假位置保留 `out` 原来的值；省略 `out` 时，新分配输出中的假位置可能未初始化，不能当作0或NaN。

```python
import numpy as np
x = np.array([1., -1., 4.])
y = np.full(x.shape, np.nan)
np.sqrt(x, out=y, where=x >= 0)
print(y)  # 期望输出: [ 1. nan  2.]
# 状态变化: y预先填NaN，只有非负位置被覆盖。
```

这是实数平方根合同；负数若要得到复数结果，应显式改变问题和类型，而不是默认丢弃。`np.where(condition, np.sqrt(x), 0)` 不等同于ufunc的掩码计算：函数参数先求值，负数位置仍可能执行平方根并警告。[sqrt参数](https://numpy.org/doc/stable/reference/generated/numpy.sqrt.html)

`np.vectorize` 提供把普通函数用于数组的便利形式，通常仍反复调用Python函数，不是保证加速的编译器。真实数组表达式也需考虑中间结果大小。

## 12. 类型提升、溢出与比较容差

类型提升 (Type Promotion) 决定不同dtype参与运算后的结果类型；NumPy 2.x的Python标量规则与旧版本不同，不应猜测“大数会自动变宽”。固定宽度整数计算可能溢出，扩大类型必须在运算前：

```python
import numpy as np
x = np.array([120], dtype=np.int8)
print(x + np.array([10], dtype=np.int8))  # 期望输出: [-126]
print(x.astype(np.int32) + 10)           # 期望输出: [130]
# 结果: 前者仍用int8，130超出[-128,127]后回绕；事后转换不能恢复130。
```

浮点计算存在舍入，近似数学结果通常按容差比较；这不意味着所有浮点 `==` 都非法，例如检查约定的精确值仍可能需要精确相等。`np.isclose(a,b)` 对有限值使用：

$$|a-b|\leq \mathrm{atol}+\mathrm{rtol}|b|.$$

`atol` 是绝对误差允许值，`rtol` 随参考值b的量级缩放；交换a与b不保证结果相同。近零数据尤其不能无条件套默认绝对容差。`isclose` 返回逐位置真假，`allclose` 汇总为一个真假；两者都可能广播，先检查形状才能证明逐样本对应。[isclose文档](https://numpy.org/doc/stable/reference/generated/numpy.isclose.html)

NaN默认不与NaN视为接近；`equal_nan=True` 只改变比较约定，不代表缺失数据已经正确处理。

## 13. 非有限值与归约

`np.isnan` 检查NaN，`np.isinf` 检查正负无穷，`np.isfinite` 只接纳两者都不是的值。NaN可表示缺失或无效计算，但数组本身不记录产生原因。普通均值会传播NaN；`nanmean` 忽略NaN并改变分母，全NaN切片返回NaN并产生警告，且不会自动忽略无穷。[nanmean文档](https://numpy.org/doc/stable/reference/generated/numpy.nanmean.html)

```python
import numpy as np
x = np.array([80., np.nan, 100.])
print(x.mean())       # 期望输出: nan
print(np.nanmean(x))  # 期望输出: 90.0，即180/2，不是180/3
```

是否允许忽略取决于统计目标；缺失如果与低分相关，忽略后可能产生选择偏差。掩码、插补或拒绝输入都是需要声明的策略，不能用一个函数名代替决策。

归约 (Reduction) 沿指定轴汇总，`axis=None` 通常汇总全部元素，`keepdims=True` 保留被消去轴为长度1。和、均值、最大值、标准差等不共享同一个空输入合同；例如空均值没有可用分母，空最大值没有默认最大元素。

方差常写为 $\sum_i(x_i-\bar{x})^2/(N-\mathrm{ddof})$；`std` 是其平方根。`ddof=0` 给总体描述量，`ddof=1` 是常见样本方差估计的修正，但开平方后的样本标准差不因此严格无偏。要求分母有效，样本数量不足时不能忽略警告。

`median` 取中位数；`quantile` 的q通常在0至1，`percentile`用0至100，有限样本插值方法影响结果。`argmax` 返回索引而非最大值，通常取首次最大位置；省略axis返回展平索引。若包含NaN，先确定缺失策略，不把普通argmax当作忽略NaN的版本。

## 14. 稳定Softmax与适用边界

对有限实数分数 $z_i$，Softmax 为 $p_i=e^{z_i}/\sum_j e^{z_j}$。减去同一个最大值 $m$ 不改变比例：分子分母同除 $e^m$，得到 $p_i=e^{z_i-m}/\sum_j e^{z_j-m}$。指数输入最大为0，避免指数上溢；非常小的概率仍可能下溢为0，不能宣称消除全部误差。

```python
import numpy as np
logits = np.array([[1000.,1001.,1002.], [1.,1.,1.]])
shifted = logits - logits.max(axis=-1, keepdims=True)
weights = np.exp(shifted)
p = weights / weights.sum(axis=-1, keepdims=True)
print(p.round(4).tolist())
# 期望输出: [[0.09, 0.2447, 0.6652], [0.3333, 0.3333, 0.3333]]
# 结果: 保持(2,3)，每个样本的类别概率之和接近1。
```

该核心示例假定类别轴非空、输入有限且范围适合所选浮点类型。`+inf-inf` 或全`-inf`不能由减最大值自动修好；即使输入有限，极端跨度的减法仍可能超出浮点范围。工程上须约束输入、处理掩码与异常，不能用这个示例声称覆盖任意输入。

沿类别轴归约时保留维度，二维输入得到 `(B,1)` 而非 `(B,)`。遗漏后者会右对齐到类别轴：B不等于C时可能报错，B等于C时可能静默按错样本配对。概率和接近1只是必要性质，也要检查每行对应的原分数、范围与形状。逐步解释见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/03-算得出来为什么还会错：类型、缺失值与稳定概率|03-算得出来为什么还会错：类型、缺失值与稳定概率]]。

## 15. 排序、位置与集合

`np.sort(a)` 返回排序副本，`a.sort()` 原地修改且返回None；默认沿末轴排序，不是把所有多维数据展平排序。间接排序 `np.argsort(a)` 返回排列索引，用同一索引重排样本ID、分数和其他字段才能保留身份。

```python
import numpy as np
ids = np.array(['A', 'B', 'C'])
scores = np.array([70., 95., 80.])
order = np.argsort(-scores, kind='stable')
print(order.tolist())       # 期望输出: [1, 2, 0]
print(ids[order].tolist())  # 期望输出: ['B', 'C', 'A']
print(scores[order].tolist()) # 期望输出: [95.0, 80.0, 70.0]
```

此处输入是有限浮点分数，取负数做稳定降序；不能直接推广到无符号整数或最小有符号整数。把稳定升序索引再反转会反转相等组的原顺序；若并列次序重要，明确稳定性和次级排序键。高维索引须沿排序轴使用，例如 `np.take_along_axis`，不能把二维索引直接当一维行号。[argsort](https://numpy.org/doc/stable/reference/generated/numpy.argsort.html)

`np.where(cond,x,y)` 按条件选择值；只传cond时返回各轴坐标数组组成的元组。`flatnonzero` 给展平位置，`argwhere` 给每行一个坐标。位置不是业务ID，排序或过滤后要保持身份映射。

`unique` 默认给排序后的唯一值，可用 `return_counts=True` 返回计数；`intersect1d`、`union1d` 表达集合交并，消去重复，不能保留原频数与行顺序。查已排序的一维数组可用 `searchsorted(a,v,side='left'/'right')` 返回插入位置；它不是“已找到”的保证，需检查位置是否越界以及该处是否等于目标。

## 16. 逐元素乘法、矩阵乘法与求解

`a*b` 是逐元素乘法，使用广播；二维 `a@b` 是矩阵乘法，`(m,k)@(k,n)→(m,n)`，每项为行列内积。高维 `matmul` 对最后两轴做矩阵运算、对前面的批次轴广播；一维有额外升降维规则，不接收普通标量乘法。`dot` 的高维轴规则不同，不凭“都是乘法”互换。

```python
import numpy as np
a = np.array([[1, 2], [3, 4]])
b = np.array([[5, 6], [7, 8]])
print((a * b).tolist()) # 期望输出: [[5, 12], [21, 32]]
print((a @ b).tolist()) # 期望输出: [[19, 22], [43, 50]]
```

线性方程 $Ax=b$ 应直接用 `np.linalg.solve(A,b)`，不先构造 `inv(A)@b`。普通单系统要求A为满秩方阵；b可为长度M向量或 `(M,K)` 多右端项。NumPy 2.x只有b严格一维时才按向量处理，批量系统不能照搬旧版高维b推断规则。非方阵或最小二乘问题用 `np.linalg.lstsq`，不能强行求逆。[solve](https://numpy.org/doc/stable/reference/generated/numpy.linalg.solve.html)

```python
import numpy as np
A = np.array([[2., 1.], [1., 3.]])
b = np.array([5., 6.])
x = np.linalg.solve(A, b)
print(x)  # 期望输出: [1.8 1.4]
print(np.allclose(A @ x, b)) # 期望输出: True；仍须先确认形状与容差。
```

奇异矩阵会报 `LinAlgError`；病态矩阵可能不报错但解对输入扰动敏感。残差小不能单独保证解误差小，需结合条件数、尺度和问题合同。范数衡量向量/矩阵大小；SVD把矩阵分解为U、奇异值和Vh，深层推导保留在既有线性代数正文，不把接口调用当成数学证明。

## 17. 随机数是状态依赖

随机生成器 (Generator) 保存可推进的伪随机状态。`np.random.default_rng(seed)` 创建独立生成器；每次抽样消耗状态，因此只记录seed不足以说明中途从哪一步恢复。NumPy不承诺Generator所有版本、构建与环境都保持同一数值序列；重放要记录版本、位生成器、种子、调用顺序/参数和必要状态。[兼容性政策](https://numpy.org/doc/stable/reference/random/compatibility.html)

| 调用 | 结果与条件 |
|---|---|
| `rng.random((2,3))` | 形状(2,3)，值在[0,1) |
| `rng.normal(loc=0,scale=1,size=3)` | 三个正态样本，scale为非负标准差 |
| `rng.integers(0,10,size=4)` | 四个整数，默认不含上界10 |
| `rng.choice(a,size=2,replace=False)` | 无放回抽样，样本数不能超过总体；概率参数须合法 |
| `rng.shuffle(a,axis=0)` | 原地打乱，不返回打乱后的数组 |
| `rng.permutation(n)` | 返回0至n−1的随机排列，可统一重排关联数组 |

不要分别打乱特征与标签，应复用同一排列。反复在函数内部设全局seed会重置共享状态；传入Generator能暴露依赖。同seed独立生成器会产生相同轨迹，不是独立随机流的保证。安全令牌用 `secrets`，不用NumPy伪随机数。

## 18. 数组保存与数据合同

`.npy` 保存单数组及其形状、dtype；`.npz` 保存多个命名数组，`savez_compressed`另做压缩。`load`读npy返回数组，读npz返回应关闭的 `NpzFile`，可以用with管理。`allow_pickle=False`明确拒绝需要pickle的对象数据；不可信pickle可能执行代码，不因文件后缀看似数值格式而开启它。[load](https://numpy.org/doc/stable/reference/generated/numpy.load.html)

文件存在不表示语义完整。还要记录列名、单位、样本顺序、缺失策略、标准化统计量来源和版本。保存函数可能覆盖同名路径，普通笔记示例采用独立临时目录，真实流程需事先制定覆盖/版本策略。

文本数值可读 `loadtxt`，更复杂的缺失格式可考虑 `genfromtxt`；混合业务表往往更适合Pandas。内存映射使文件数据按访问需要映射到内存，不代表后续运算不产生临时数组。`.npy`可用 `np.load(...,mmap_mode='r')` 只读映射；原始 `np.memmap` 必须另外知道dtype、shape、偏移等布局，不能把npy文件头当原始数值。压缩npz不能作为普通npy那样直接映射数组。

应用推导见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/04-数组怎样保留对应关系：排序与线性求解|04-数组怎样保留对应关系：排序与线性求解]]、[[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/05-实验怎样重放：随机状态与数组保存|05-实验怎样重放：随机状态与数组保存]]。

## 19. 操作查阅

只需查调用、参数和返回值时，使用 [[Notes/01-操作速查/02-数据处理与采集（Data Processing and Collection）/01-NumPy 速查表（NumPy）|NumPy操作速查]]；首次学习按01至05讲义阅读。
