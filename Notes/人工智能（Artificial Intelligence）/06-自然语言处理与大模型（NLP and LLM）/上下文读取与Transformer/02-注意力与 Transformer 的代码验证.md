---
title: 注意力与 Transformer 的代码验证
status: approved
created: 2026-10-13
version_scope: Python 3.9+；PyTorch 2.9 文档契约
official_docs_checked_at: 2026-10-13
---
# 注意力与 Transformer 的代码验证

按概念查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/00-序列状态与Transformer知识笔记|序列状态与Transformer知识笔记]]。本篇按问题逐步展开，知识笔记独立整理同一基础知识线。

我们已经知道，“它”读取上下文，不是把“鹦鹉”复制过来，而是先计算各来源的读取比例，再汇总来源内容。现在把同一次读取交给程序：**如何证明代码算的是我们刚才理解的机制，而不只是输出了一个形状正确的张量？**

本篇从一条查询（Query）开始，先核对具体数字，再增加批次、多个查询和掩码，最后交给 PyTorch 模块。这样一旦结果不对，你知道是哪一步增加的条件出了问题。

> [!info] 学习位置
> 必要前置：能读 Python 列表与函数，知道点积产生匹配分数、Softmax 把一行分数变成读取比例。张量各轴在本篇当场解释，不要求先精通 PyTorch。
> 本篇负责实现与验证，不重新推导完整注意力理论。原理深入可读 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力#2. “它”需要上下文：从读取份额走到注意力|本批注意力原理]]。

## 1. 先让代码复现同一次读取

仍用三个来源的教学坐标。查询（Query，Q）`q=[sqrt(2),0]` 与三个键（Key，K）匹配，缩放后分数为 `[0,2,0]`，因此第二个来源获得较多份额。三个值（Value，V）向量是实际汇总的内容；这些小坐标只为手算，不代表真实模型某维固定表示“鹦鹉”。

我们先不引入可学习投影、多头或反向传播，只实现已经投影好的向量之间的读取。函数 `read_context` 接收：

- `query`：一个非空数值列表，长度为查询宽度。
- `keys`：每个来源的 Key，行宽与查询相同。
- `values`：与 Key 一一对应的 Value；所有行等宽，但宽度可以不同于 Key。
- `allowed`：可选布尔列表，`True` 表示本教学函数允许读取；省略时允许全部来源。

返回两个列表：来源权重 `weights` 和读取结果 `output`。输出长度跟随 Value 的宽度，不跟随来源数量。

```python
from math import exp, sqrt, isfinite


def read_context(query, keys, values, allowed=None):
    # 先检查合同，避免 zip 自动截断把尺寸错误悄悄变成错误结果。
    if not query or not keys or len(keys) != len(values):
        raise ValueError("需要非空查询，以及一一对应的 keys/values")
    if any(len(key) != len(query) for key in keys):
        raise ValueError("每个 key 必须与 query 同宽")
    value_width = len(values[0])
    if value_width == 0 or any(len(value) != value_width for value in values):
        raise ValueError("所有 value 必须具有相同的非零宽度")
    if allowed is None:
        allowed = [True] * len(keys)
    if len(allowed) != len(keys) or any(type(x) is not bool for x in allowed):
        raise ValueError("allowed 必须为与来源等长的布尔列表")
    if not any(allowed):
        raise ValueError("至少需要一个可读取来源")
    if not all(isfinite(x) for row in [query, *keys, *values] for x in row):
        raise ValueError("教学输入必须为有限数值")

    # 第一步：每个 key 产生一个匹配分数；sqrt(d_k) 控制分数尺度。
    scores = [
        sum(q * k for q, k in zip(query, key)) / sqrt(len(query))
        for key in keys
    ]
    if not all(isfinite(score) for score in scores):
        raise ValueError("点积溢出，请检查输入尺度")

    # 第二步：只在可见来源中做稳定 Softmax。
    # 分数统一减去最大值，使指数不大于1；相当于各指数除以同一个数，比例不变。
    largest = max(score for score, keep in zip(scores, allowed) if keep)
    masses = [
        exp(score - largest) if keep else 0.0
        for score, keep in zip(scores, allowed)
    ]
    total = sum(masses)
    weights = [mass / total for mass in masses]

    # 第三步：同一组位置权重，分别汇总每个 Value 特征。
    output = [
        sum(weight * value[j] for weight, value in zip(weights, values))
        for j in range(value_width)
    ]
    return weights, output


q = [sqrt(2), 0.0]
keys = [[0.0, 1.0], [2.0, 0.0], [0.0, -1.0]]
values = [[1.0, 0.0], [0.0, 2.0], [1.0, 1.0]]
weights, output = read_context(q, keys, values)
print([round(x, 4) for x in weights])  # 期望输出: [0.1065, 0.787, 0.1065]
print([round(x, 4) for x in output])   # 期望输出: [0.213, 1.6805]

# 只改变可见性：第二个来源被禁止后，其他来源重新分配全部份额。
weights, output = read_context(q, keys, values, [True, False, True])
print(weights)  # 期望输出: [0.5, 0.0, 0.5]
print(output)   # 期望输出: [1.0, 0.5]
assert abs(sum(weights) - 1.0) < 1e-12
# 结果: 成功完成一次读取及屏蔽后的重新归一化；没有训练模型参数。
```

这里屏蔽不是“算完后把第二项改成零”。如果保留原来的两个 `0.1065`，剩下的比例之和只有约 `0.213`，已经不是在允许来源之间重新分配全部份额。

再看第三步为什么有两层循环：外层 `j` 选择输出的第几个特征，内层按来源位置配对权重与 Value。例如第0维是 `w0*v0[0] + w1*v1[0] + w2*v2[0]`；第1维换用各来源的第1个数，但复用同一组来源权重。这样才能得到一条二维摘要，而不是把三个来源各保留一条输出。入口的尺寸检查也因此很重要：`zip` 遇到长度不一致会按短的一边停止，不会自动替我们报错。

### 没有可读来源时，先报错而不是假装读到了零

如果所有来源都被屏蔽，就不存在有效的归一化集合。工程系统可以约定“返回零并携带无证据状态”，但必须是显式业务协议；本例选择拒绝输入。以下接上面的函数运行，核对错误是被主动识别的。

```python
# 依赖上一代码块定义的 read_context、q、keys、values。
cases = [
    ("空来源", lambda: read_context(q, [], [])),
    ("键宽不一致", lambda: read_context(q, [[1.0]], [[2.0]])),
    ("值宽不一致", lambda: read_context(q, keys, [[1.0], [2.0, 3.0], [4.0]])),
    ("全部被遮挡", lambda: read_context(q, keys, values, [False] * 3)),
]
for name, run in cases:
    try:
        run()
    except ValueError:
        print(name + ": 已拒绝")
    else:
        raise AssertionError(name + " 本应失败")
# 期望输出:
# 空来源: 已拒绝
# 键宽不一致: 已拒绝
# 值宽不一致: 已拒绝
# 全部被遮挡: 已拒绝
```

> [!question] 理解检查
> 先算Softmax，再把填充位置的权重改为0，能直接汇总吗？

> [!answer]- 展开答案
> 这改变了总份额，通常不等价于在有效来源上做 Softmax。应在归一化前屏蔽。若有意实现后置屏蔽，则还需正确重新归一化并处理全遮挡；没有必要在本例增加这种绕路。


## 2. 从一条查询增加到一批目标位置

翻译时，目标有多少个查询位置，就需要多少次读取。源句长度和目标句长度通常不同，不要为了让矩阵看起来方正就把它们混为一谈。

先定义轴：`B` 是批次中的句子数，`T` 是目标查询数，`S` 是源位置数，`D` 是 Query/Key 宽度，`D_VALUE` 是 Value 宽度。匹配结果必须给每个查询保留 `S` 个分数，因此是 `(B,T,S)`；汇总后仍有 `T` 个查询结果，但每个结果改成 `D_VALUE` 维。

`torch.bmm` 是批量矩阵乘法（Batch Matrix Multiplication）：两个三维张量的第 0 轴一一配对，不能自动广播不同批次。下面把前面的循环变成两次矩阵乘法：第一次找权重，第二次读内容。

```python
import math
import torch

B, T, S, D, D_VALUE = 2, 3, 4, 8, 6
queries = torch.randn(B, T, D)
keys = torch.randn(B, S, D)
values = torch.randn(B, S, D_VALUE)
source_allowed = torch.tensor([
    [True, True, True, False],
    [True, True, False, False],
])  # 每个句子哪些来源有效；这里 True 是允许。
assert source_allowed.any(dim=-1).all()  # 每个句子至少有一个有效来源。

# 只交换源位置轴和特征轴；不要用多维 .T 把所有轴反转。
scores = torch.bmm(queries, keys.transpose(1, 2)) / math.sqrt(D)
blocked = ~source_allowed[:, None, :]  # (B,1,S)，广播给该句的每个查询。
masked_scores = scores.masked_fill(blocked, float("-inf"))
# masked_fill 返回新张量；原地修改版本才叫 masked_fill_。
weights = torch.softmax(masked_scores, dim=-1)  # 沿来源 S 分配份额。
context = torch.bmm(weights, values)

print(tuple(scores.shape))   # 期望输出: (2, 3, 4)
print(tuple(weights.shape))  # 期望输出: (2, 3, 4)
print(tuple(context.shape))  # 期望输出: (2, 3, 6)
print(torch.count_nonzero(weights.masked_select(blocked.expand_as(weights))).item())
# 期望输出: 0
print(torch.allclose(weights.sum(-1), torch.ones(B, T)))  # 期望输出: True
# 结果: 两条源序列各被三个查询读取；随机数值不固定，尺寸和遮挡性质固定。
```

如果把 Softmax 写成 `dim=1`，就变成“同一来源在几个查询之间分配份额”。代码可能照样运行，但已经不是每个查询独立选择来源了。这类语义错误比尺寸报错更需要用小例子和断言发现。

## 3. 拆头和合头：尺寸对了，位置也对吗

手写时，通常同时处理一个批次（Batch）的多个序列。让 $B$ 表示序列数量，$h$ 表示头数：

|步骤|形状|此时每条轴的含义|
|---|---|---|
|投影后的 Query|$(B,T,h d_k)$|批次、查询位置、所有头的特征|
|拆头并交换轴|$(B,h,T,d_k)$|批次、头、查询位置、头内特征|
|Key|$(B,h,S,d_k)$|批次、头、键位置、头内特征|
|只转置 Key 末两轴|$(B,h,d_k,S)$|准备沿特征轴做点积|
|分数和权重|$(B,h,T,S)$|每个头的查询位置与键位置配对|
|汇总 Value|$(B,h,T,d_v)$|每头、每个查询一条摘要|
|交换回来再合并头|$(B,T,h d_v)$|同一查询的所有头特征放在一起|
|输出投影|$(B,T,d_{\mathrm{model}})$|交给后续层的表示|

为什么合并前还要交换一次轴？因为 `(B,h,T,d_v)` 先按头排列，直接改成 `(B,T,h*d_v)` 可能把不同位置的值接在一起。**尺寸能改成功，不代表同一个位置的数据仍在一起。**

下面只演示拆头与还原，不重复实现整个注意力。输入被视作已经投影后的 Query；连续整数只用于追踪元素位置，没有模型语义。

```python
import numpy as np

batch_size, length, heads, head_dim = 1, 3, 2, 2
projected = np.arange(12).reshape(batch_size, length, heads * head_dim)
# 结果: 三个位置分别是 [0,1,2,3]、[4,5,6,7]、[8,9,10,11]。

split = projected.reshape(batch_size, length, heads, head_dim)
query = split.transpose(0, 2, 1, 3)  # 结果: (1, 2, 3, 2)，头轴移到位置轴之前。
print(query[0, 0].tolist())  # 输出: [[0, 1], [4, 5], [8, 9]]

# 这里仅借用同一数组检查自注意力的轴，不宣称真实 Q 与 K 相等。
key = query.copy()
scores = query @ key.swapaxes(-1, -2)
print(scores.shape)  # 输出: (1, 2, 3, 3)，最后两轴是查询位置和键位置。

restored = query.transpose(0, 2, 1, 3).reshape(batch_size, length, -1)
print(np.array_equal(restored, projected))  # 输出: True

wrong = query.reshape(batch_size, length, -1)  # 故意错误: 只改形状，没有先交换轴。
print(wrong[0, 0].tolist())  # 输出: [0, 1, 4, 5]，混进了第二个位置的数。
print(restored[0, 0].tolist())  # 输出: [0, 1, 2, 3]，正确恢复第一个位置。
```

`transpose(0,2,1,3)` 按指定顺序重新排列四条轴；`swapaxes(-1,-2)` 只交换最后两条轴。NumPy 多维数组的 `.T` 会反转全部轴，不能不加判断地代替后者。以上行为可对照 [NumPy transpose](https://numpy.org/doc/stable/reference/generated/numpy.transpose.html) 与 [reshape](https://numpy.org/doc/stable/reference/generated/numpy.reshape.html) 文档。

交叉注意力或者带缓存的解码中，查询长度与键长度可以不同。此时正确的分数表是 `T×S`，不是一定 `T×T`；“每个查询要比较多少个键”比背一个方阵形状更可靠。接下来第4～5节会把这些轴交给PyTorch，并检查两个入口对掩码的不同约定。

## 4. 交给框架之前，先认清两个入口

缩放点积注意力（Scaled Dot-Product Attention，SDPA）函数 `scaled_dot_product_attention`接收**已经投影并按头整理好的** Q/K/V，只做读取核心；多头注意力（Multi-Head Attention，MHA）模块 `nn.MultiheadAttention` 接收模块输入，还负责可学习的投影、多头组织和输出投影。二者不是可以随便互换的同义名称。

因此，想核对手算时先用 SDPA；想训练带投影参数的多头模块时再用 MHA。随机初始化的 MHA 不会自动复现我们人工指定的 Q/K/V 数字。

### SDPA：沿用刚才的数字，只替换计算引擎

这里用 `(B,H,T,D)` 表示 Query，`H` 是头数；Key 为 `(B,H,S,D)`，Value 为 `(B,H,S,D_VALUE)`。返回 `(B,H,T,D_VALUE)`，**不额外返回权重**。

|参数|输入与常用设置|对结果的影响|
|---|---|---|
|`query/key/value`|同设备、兼容浮点类型；本例一批一头|提供已投影的匹配与内容向量|
|`attn_mask`|默认 `None`；布尔数组可广播到分数形状|SDPA 的 `True` 表示允许；浮点 mask 是分数加项|
|`dropout_p`|默认 `0.0`，本例保持 0|非零即执行随机丢弃，评估调用必须明确传 0|
|`is_causal`|默认 `False`|为常规方阵构建下三角可见性；本例不与显式 mask 同传|
|`scale`|默认 `None`，采用 `1/sqrt(D)`|手动修改会改变分数尺度，不是调整 Value|

这些接口边界按 [PyTorch 2.9 SDPA 文档](https://docs.pytorch.org/docs/2.9/generated/torch.nn.functional.scaled_dot_product_attention.html) 核对。非方阵因果对齐、GQA 等进阶行为不在本例中隐式启用；尤其带缓存时不能把 `is_causal=True` 当作任意长度的正确对齐方案。

```python
import math
import torch
import torch.nn.functional as F

q = torch.tensor([[[[math.sqrt(2.0), 0.0]]]], dtype=torch.float64)
k = torch.tensor([[[[0.0, 1.0], [2.0, 0.0], [0.0, -1.0]]]], dtype=torch.float64)
v = torch.tensor([[[[1.0, 0.0], [0.0, 2.0], [1.0, 1.0]]]], dtype=torch.float64)
# 输入尺寸分别是 (1,1,1,2)、(1,1,3,2)、(1,1,3,2)。
z = F.scaled_dot_product_attention(q, k, v, dropout_p=0.0)
print([round(x, 4) for x in z.flatten().tolist()])  # 期望输出: [0.213, 1.6805]

allowed = torch.tensor([[True, False, True]])  # (T,S)，允许首尾两个来源。
z_masked = F.scaled_dot_product_attention(q, k, v, attn_mask=allowed, dropout_p=0.0)
print(z_masked.flatten().tolist())  # 期望输出: [1.0, 0.5]
assert torch.allclose(z_masked, torch.tensor([[[[1.0, 0.5]]]], dtype=torch.float64))
# 结果: 与纯 Python 的同一读取合同一致；没有新增训练参数。
```

注意 `.eval()` 是模块的状态切换，而 SDPA 是函数。自己封装模块时应传 `dropout_p=(p if self.training else 0.0)`；仅把外层模块设为评估，不会自动改掉你传给函数的非零概率。不同设备和计算内核的浮点舍入可有差异，比较结果用容差，不要求所有后端逐位相同。

## 5. 让多头模块接管投影，再检查掩码

MHA 会学习“怎样生成 Query/Key/Value”。调用 `attention(x,x,x)` 只表示三者的输入来源相同，不表示投影后的 Q、K、V 相等。

采用 `batch_first=True` 时，query 是 `(B,T,embed_dim)`，key 是 `(B,S,kdim)`，value 是 `(B,S,vdim)`。默认 `kdim`、`vdim` 等于 `embed_dim`。三个输入应与模块参数的设备和数据类型兼容。

|参数|含义与常用值|返回或状态|
|---|---|---|
|`embed_dim`、`num_heads`|总宽度与头数；例如 16、4，必须整除|每头宽度 4，最终输出仍宽 16|
|`batch_first`|默认 False；本篇设 True|三维布局使用 `(B,L,E)`，不是 `(L,B,E)`|
|`dropout`|构造器默认 0.0|训练时作用于注意力权重；`.eval()` 关闭此随机行为|
|`need_weights`|调用时默认 True|False 返回的第二项为 None，适合只需要输出时|
|`average_attn_weights`|默认 True|True 返回平均权重 `(B,T,S)`；False 返回 `(B,H,T,S)`|
|`attn_mask`|`(T,S)` 或 `(B*H,T,S)`|布尔 True 禁止读取；浮点值加到分数|
|`key_padding_mask`|批量输入时 `(B,S)`|True 忽略对应来源列；与上一个 mask 同用时类型应匹配|

输出是 `(output, weights)`，`output` 为 `(B,T,embed_dim)`。`is_causal` 在 MHA 中还承担因果 mask 提示职责，不应把错误的 mask 宣称为因果；本篇显式构造 mask，避免依赖版本特定的提示路径。接口依据：[MHA 文档](https://docs.pytorch.org/docs/2.9/generated/torch.nn.MultiheadAttention.html)。

```python
import torch
from torch import nn

B, L, E, H = 2, 5, 16, 4
x = torch.randn(B, L, E)
attention = nn.MultiheadAttention(E, H, dropout=0.0, batch_first=True)
attention.eval()  # 随机参数仍未训练；eval 不会让权重自动具有语言意义。
with torch.no_grad():
    output, weights = attention(x, x, x, need_weights=True, average_attn_weights=False)
print(tuple(output.shape))   # 期望输出: (2, 5, 16)
print(tuple(weights.shape))  # 期望输出: (2, 4, 5, 5)

# MHA 中 True 是禁止：右上角代表每个查询的未来位置。
future_blocked = torch.ones(L, L, dtype=torch.bool).triu(diagonal=1)
with torch.no_grad():
    _, causal_weights = attention(
        x, x, x, attn_mask=future_blocked,
        need_weights=True, average_attn_weights=False,
    )
print(torch.count_nonzero(causal_weights.triu(diagonal=1)).item())  # 期望输出: 0
print(torch.allclose(causal_weights.sum(-1), torch.ones(B, H, L)))  # 期望输出: True
# 结果: 未来位置不能贡献内容；检查的是合同，不是一个训练好的翻译器。
```

### 同一个布尔表，为什么会在另一个 API 中反过来？

掩码（Mask）本质是可见性约束，但布尔值没有统一的库间含义。MHA 的 True 是“要屏蔽”，SDPA 的 True 是“参与计算”。只能在确认两边形状也兼容后，用 `~mask` 转换语义。

```python
import torch

blocked = torch.ones(4, 4, dtype=torch.bool).triu(1)
allowed = ~blocked
print(blocked.int().tolist())
print(allowed.int().tolist())
# 期望输出:
# [[0, 1, 1, 1], [0, 0, 1, 1], [0, 0, 0, 1], [0, 0, 0, 0]]
# [[1, 0, 0, 0], [1, 1, 0, 0], [1, 1, 1, 0], [1, 1, 1, 1]]
# 结果: 两张表表达同一条“允许当前位置及左侧”规则，但分别适配不同 API。
```

Padding Mask 只限制来源列，不保证 padding 对应的查询输出为零，也不自动忽略损失里的 padding 标签。因果 Mask 也不能补救标签没有右移：输入已包含答案时，即使遮住右侧，当前位置仍可能泄漏。

> [!question] 理解检查
> MHA的未来屏蔽表原样交给SDPA，会发生什么？

> [!answer]- 展开答案
> True 从“禁止”变成“允许”，可见性被反转，甚至某些行没有可读来源。先转换语义并检查形状，再用小表和权重/输出断言确认；不能只看函数没有报错。


### 因果限制与填充限制怎样一起生效

前面分别看了因果表与填充列，现在把两条规则合起来。假设一条目标输入补齐后为 `<bos> Lin <pad> <pad>`，有效长度为2；这只是展示可见性，不代表它已经组成完整翻译标签。查询和来源都占4个位置。

某个来源必须同时满足“不是填充”和“不在当前查询的未来”，才允许参与读取。允许规则取交集；若使用“禁止”的布尔表示，则任一原因成立就禁止。对这条右侧填充的样本，逐行推导为：

|查询位置|因果规则允许的来源|排除填充后实际允许的来源|允许表这一行|
|---|---|---|---|
|0：`<bos>`|0|0|`[1,0,0,0]`|
|1：`Lin`|0、1|0、1|`[1,1,0,0]`|
|2：`<pad>`|0、1、2|0、1|`[1,1,0,0]`|
|3：`<pad>`|0、1、2、3|0、1|`[1,1,0,0]`|

后两行揭示一个重要边界：屏蔽填充**来源列**后，填充位置仍可能作为查询读到真实内容，所以输出不保证为零。应在损失、池化或输出消费处另外排除无效查询，不能把“模型产生了输出”当成该位置有真实标签。

下面把同一张表写成PyTorch的布尔运算；结果是依上述表格推导的期望值，不是训练输出。这里只生成规则表，不调用注意力模型：

```python
import torch

source_allowed = torch.tensor([[True, True, False, False]])  # (B,S)=(1,4)
causal_allowed = torch.ones(4, 4, dtype=torch.bool).tril()    # (T,S)=(4,4)
# 批次限制扩为(B,1,1,S)，因果表扩为(1,1,T,S)，中间的1留给头轴。
allowed = source_allowed[:, None, None, :] & causal_allowed[None, None, :, :]
print(tuple(allowed.shape))  # 期望输出: (1, 1, 4, 4)，可供SDPA广播到各头。
print(allowed[0, 0].int().tolist())
# 期望输出: [[1,0,0,0], [1,1,0,0], [1,1,0,0], [1,1,0,0]]
# 结果: 每个查询只允许同时满足两条规则的来源；这里尚未计算Q/K/V或输出。
```

这是SDPA接受的允许语义。若用MHA，可分别传 `attn_mask=~causal_allowed` 和 `key_padding_mask=~source_allowed`，二者均为布尔禁止语义，形状分别为 `(T,S)` 与 `(B,S)`；不把上面的四维合并表直接塞入MHA的 `attn_mask`。接口约定见上面的官方文档链接。

合并后还要检查每行是否有可读来源。比如左侧填充 `<pad> <pad> <bos> Lin` 的最早查询，既不能读取填充，又不能读取未来，便可能全遮挡。仅把这样的输出在最后乘0不能保证消除中途的无效数值。可选择适合任务的填充组织、只计算有效查询，或为无效查询定义专门且可验证的处理；不能把真正有效查询的空来源问题偷偷改成允许读取未来。本表只演示右侧填充且首位置有效的情形。

### 两条短句并排保存，为什么不能直接当一条长句

现在有两份互不相关的训练样本A与B，有效长度分别为3、2。各自补到长度3，需存6个位置，其中1个是Padding；紧凑放为[A0,A1,A2,B0,B1]则是5个有效位置。这里只说明位置数，未把它直接换算成GPU节省比例。

问题随之出现：普通长度5的因果表会允许B0读到A0、A1、A2。我们原本要求两份样本独立，所以要保留下面的关系；1表示允许，行是查询、列是来源。

|查询\来源|A0|A1|A2|B0|B1|
|---|---:|---:|---:|---:|---:|
|A0|1|0|0|0|0|
|A1|1|1|0|0|0|
|A2|1|1|1|0|0|
|B0|0|0|0|1|0|
|B1|0|0|0|1|1|

前3×3与后2×2各有自己的下三角，这就是这里的块对角因果关系。EOS是输入内容，不会自动把左边所有样本遮住；只用全1的有效位置数组，也无法区别A和B。

不过真正执行时不一定存这25个格子。累计长度[0,3,5]表示第一段从0到3之前、第二段从3到5之前；在支持该表示的内核中，再加“每段只能向左读”的规则，就可在计算块时判断是否合法。这个数组不是概率、Token ID或可直接替代任意框架Mask的通用参数。[版本化接口依据](https://raw.githubusercontent.com/Dao-AILab/flash-attention/v2.7.4.post1/flash_attn/flash_attn_interface.py)

下面用普通Python展开同一张小表，只验证规则，不调用注意力或测量显存：

```python
segment = [0, 0, 0, 1, 1]
allowed = [[int(segment[i] == segment[j] and j <= i)
            for j in range(5)] for i in range(5)]
print(allowed)
# 期望输出: [[1,0,0,0,0], [1,1,0,0,0], [1,1,1,0,0],
#            [0,0,0,1,0], [0,0,0,1,1]]
# 结果: 同段且不在未来才允许读取；此小表显式占二维空间，不是省显存内核。
```

位置与监督还要跟上。独立序列的位置可按各自模型合同安排为[0,1,2,0,1]，但这不会自动创建上面的Mask。若标签直接全局移位，A2会被要求预测B0，这跨越了独立样本边界；应排除此预测，并按原模板保留每段的BOS/EOS、回答监督与结束位置。将A2的输出排除损失，也不等于限制B0读取A，所以两处都要检查。

一维紧凑表示依赖关系有结构。假设某查询只允许读位置0与2，单个起止区间[0,3)还会多允许位置1；需要更丰富的区间、索引或块描述，不能声称“二维Mask都可以改成一维”。FlashAttention也不等于任意Mask、任意硬件都支持同一快速路径，须核对具体版本与接口。

最后区分省了什么：打包省补位，分块精确注意力省大矩阵的存储与读写，重计算少保存激活，低精度减少部分张量字节，并行把工作分给多设备。只把5×5表遮成块对角而仍用普通稠密算子，未必减少成对计算。验收时应对照分开计算与打包计算的可见性、有效标签、位置和输出；若比较含Dropout或不同浮点累加顺序的实现，不要求未经解释的逐位相等。本节没有运行GPU内核或训练模型。

## 6. 一个编码器层还接管什么

注意力完成位置间读取，但一个编码器块（Encoder Block）还需要逐位置前馈网络（Position-wise Feed-Forward Network，FFN）加工特征；残差连接保留输入的直接通路，层归一化整理当前位置内部的特征尺度。`nn.TransformerEncoderLayer` 把这些组合起来；它不是 Tokenizer、Embedding 层、位置编码器，也不是最终词表预测头。

输入已经是 `(B,L,d_model)` 的浮点表示，输出保持同形状。`d_model` 和 `nhead` 决定注意力宽度与头数；`dim_feedforward` 是 FFN 中间宽度（默认 2048）；`activation` 默认 ReLU，可选 GELU；`norm_first=False` 默认采用后归一化，True 改为前归一化；`dropout` 默认 0.1。这里显式给出小规模配置，免得以为默认 FFN 总是四倍宽。参考 [EncoderLayer 文档](https://docs.pytorch.org/docs/2.9/generated/torch.nn.TransformerEncoderLayer.html)。

```python
import torch
from torch import nn

layer = nn.TransformerEncoderLayer(
    d_model=16, nhead=4, dim_feedforward=64,
    dropout=0.0, activation="relu", batch_first=True, norm_first=False,
)
layer.eval()
x = torch.randn(2, 5, 16)  # 假设上游已完成内容与位置表示。
with torch.no_grad():
    y = layer(x)
print(tuple(y.shape))  # 期望输出: (2, 5, 16)
# 结果: 完成一个 Encoder Block，不会直接输出词表概率。
```

为什么一再检查形状？因为残差要把子层结果加回输入，宽度必须对齐。但形状相同仍不证明语义正确：把批次轴当成序列轴，有时尺寸也合法，却让不同句子之间错误交换信息。

## 7. 从报错与热力图定位第一处问题

调试时不要第一步就随意 `reshape`。先问“这条轴到底表示什么”，再按发生错误的顺序看合同。

|现象|第一检查点|为什么|
|---|---|---|
|矩阵乘法或多头尺寸报错|`batch_first`、Q/K 宽度、头数整除、T/S 是否混淆|错误可能发生在匹配前，不是模型不会学习|
|结果含 NaN/Inf|输入是否有限、是否整行全遮挡、分数尺度与精度|空可见集合与指数溢出不能靠换模型修复|
|训练损失异常低，生成失败|目标右移和因果 Mask|训练可能看到了本该预测的答案|
|注意力行和不为 1|是否启用训练 Dropout、图是不是跨头聚合|丢弃后的权重不一定保留严格行和|
|模型越深训练越不稳|初始化、学习率、梯度与 Pre/Post-Norm|不是仅凭 Mask 正确就排除训练问题|

低精度下随便填一个极大负数还可能发生类型溢出；应使用接口支持的布尔 mask 或匹配 dtype 的加性 mask，并对每行有效性做明确检查。不同后端对全遮挡行的处理可能不同，不把某次返回零或 NaN 当成可移植业务协议。交叉熵损失通常接收 logits，不要为了“看起来像概率”重复 Softmax。

注意力热力图把权重画成颜色。读图前先确认层、头、查询轴、来源轴；cross-attention 的横轴通常为源 Token，纵轴为目标查询。颜色最亮表示本次读取比例最高，**不等于该词是输出的因果解释**。

逐项检查：

1. Padding 列和被禁止的未来列是否为零；
2. 关闭 Dropout 后，每个有效查询的权重是否约和为 1；
3. `<eos>` 附近是否出现异常扩散；
4. 重复生成时是否长期锁定同一来源；
5. 图中是单头还是平均结果，平均是否掩盖各头差异。

翻译中调序、多词对应和虚词都会让亮区偏离对角线，不能仅凭“不够对角”判错。重复锁定也是诊断线索，不是原因证明；还需结合输入、解码状态和干预对照。

![[Attachments/Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/02-注意力与 Transformer 的代码验证/02-注意力与 Transformer 的代码验证-20260813120000078.png]]

*图 1：注意力权重的连线与颜色示意，并非本篇代码的运行输出。上、下两排词与颜色展示某次读取的关联；读这类图需先核对查询、来源和聚合方式，不能据此把相关性直接认作因果解释。*

## 8. 改一个条件，让实现证明同一机制

### 题一：把 Value 从 2 维改为 6 维，Query 和 Key 也必须改吗？

> [!answer]- 展开答案
> 对本篇纯读取函数与 bmm/SDPA 核心，不必。匹配要求 Q/K 同宽；V 只需与 K 的来源数量对应、各行等宽，输出变成 6 维。MHA 的输入 V 宽度由构造器 `vdim` 约定，最终还投影回 `embed_dim`，不能把核心运算的自由度直接套到未配置的模块。

### 独立任务：让两种实现证明同一条读取规则

用第 1、4 节的相同 Q/K/V，依次测试全部允许、禁止第二个来源、只允许第二个来源。前两项结果已经给出；第三项请先预测再运行。随后把所有位置屏蔽，确认自己的封装显式拒绝输入，而不是依赖某个后端的偶然返回值。

> [!answer]- 验收条件
> 只允许第二个来源时，权重应为 `[0,1,0]`，输出应为该来源的 Value `[0,2]`。纯 Python 与 SDPA 在容差内一致；每个非空可见集合的读取权重归一化，全遮挡由封装统一拒绝。能解释这四种情况，才证明你检查了机制，而不只是复制了 API。

### 独立估算：先预测，再用主篇计数函数核对

使用主篇单块估算的假设，取B=1、T=8、d=4；把T改成16后，哪些项翻倍，哪些四倍？这不是实测运行时间。

> [!answer]- 展开答案
> 参数始终192。T=8时线性项3072、注意力项1024，共4096 FLOPs；T=16时分别6144和4096，共10240。关键是解释每项来自哪次运算，不是只背总公式。

## 9. 实现深入与验证边界

本文代码是教学示例，期望输出依据计算或合同给出。PyTorch API 按 2.9 版本文档核对；本篇不声称已完成所有设备、内核和版本的运行验证，实际批次验证范围见批次说明。

- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Transformer实现与训练生成/01-把注意力接成可组合的编码器|从零实现投影、分头与组件]]。
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Transformer实现与训练生成/02-把编码器和解码器接成训练与生成|模块组装、训练与生成执行流]]。
- [PyTorch bmm：三维批量矩阵相乘的合同](https://docs.pytorch.org/docs/2.9/generated/torch.bmm.html)。
