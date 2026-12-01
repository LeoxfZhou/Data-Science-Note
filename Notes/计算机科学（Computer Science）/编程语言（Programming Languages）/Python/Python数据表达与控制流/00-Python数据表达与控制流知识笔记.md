# Python数据表达与控制流知识笔记

本专题覆盖Python源码表达、数据类型、常用容器、运算和控制流程。示例按Python 3.10+阅读，`zip(strict=True)`和`match`软关键字要求3.10+。输出是按给定条件推导的预期，不表示逐块实测；交互输入与随机示例只说明结果模式。

- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/00-Python数据表达与控制流知识笔记|Python数据表达与控制流知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/01-从分数字符串到统计结果：表达式与控制流|从分数字符串到统计结果：表达式与控制流]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/02-同一份数据怎样表示：数字、文本与容器|同一份数据怎样表示：数字、文本与容器]]

## 1. 学习目标与阅读路线（Learning Goals and Roadmap）

本专题及所链接的函数专题共同覆盖以下阅读目标：

- 解释变量、对象、类型、值与对象标识之间的关系；
- 区分可变对象（Mutable Object）与不可变对象（Immutable Object）；
- 根据任务选择 `str`、`list`、`tuple`、`dict` 或 `set`；
- 正确使用索引、切片、运算符、条件、循环和推导式；
- 编写参数清晰、返回值明确、能够处理边界输入的函数；
- 解释可迭代对象、迭代器、生成器、命名空间、闭包和装饰器的执行过程；
- 识别覆盖内置名称、可变默认参数、滥用 `is`、深层三元表达式等常见问题。

示例主要面向 Python 3.10 及以上版本；标有版本要求的语法需要结合实际解释器确认。

Python 是由 Guido van Rossum 发起的高级语言（High-level Language）项目。机器语言、汇编语言与高级语言描述的是不同抽象层级：CPU 最终执行机器指令，汇编以符号表达接近机器的操作，高级语言则让程序员以更强的抽象组织问题；它们不是简单的“旧语言被新语言完全淘汰”关系。

Tim Peters 编写的 Python 之禅（Zen of Python）强调可读、明确和保持简单。首次执行 `import this` 会打印完整文本；这是标准库彩蛋，也同时演示了模块首次导入可能产生输出副作用。

这些原则是设计取向，不是语法规则。真实工程仍要结合性能、兼容性和团队约定，不能把“简单”误解成拒绝必要的抽象。

## 2. 从源码到对象：程序最先发生什么（From Source Code to Objects）

### 2.1 源码编码、关键字与标识符（Encoding, Keywords, and Identifiers）

Python 3 源文件默认使用 UTF-8 编码（Encoding）。只有文件确实使用其他编码时，才需要在第一行，或紧跟 Shebang 的第二行，声明源码编码：

```text
# -*- coding: cp1252 -*-
```

这是源码首行声明的文本示意，不能只改声明而保持文件字节编码不变；本说明文字不代表一个已按cp1252编码的文件。

声明必须与文件实际保存编码一致，否则解释器可能无法正确解码源码。Python 允许非 ASCII 标识符，但团队项目通常优先使用清晰英文名称，减少输入法、字体和跨语言协作问题。

关键字（Keyword）会随 Python 版本演进，不要长期维护一份可能过时的手写列表。让当前解释器告诉你答案：

```python
import keyword

print(keyword.iskeyword("class"))       # 输出: True
print(keyword.issoftkeyword("match"))   # 输出: True
print("yield" in keyword.kwlist)        # 输出: True
```

- `keyword.kwlist`：当前解释器的普通关键字；
- `keyword.softkwlist`：只在特定语法位置具有特殊含义的软关键字（Soft Keyword）；
- `keyword.iskeyword()`、`keyword.issoftkeyword()`：判断给定字符串是否属于对应类别。

标识符（Identifier）的硬性规则：

- 可以包含字母、数字和下划线，但不能以数字开头；
- 区分大小写；
- 不能使用普通关键字；
- Unicode 标识符还需要满足 Python 的标识符规范。

常用命名约定：

| 对象 | 推荐形式 | 示例 |
|---|---|---|
| 变量、函数、模块 | `snake_case` | `batch_size` |
| 类 | `PascalCase` | `DataLoader` |
| 常量 | `UPPER_SNAKE_CASE` | `MAX_RETRIES` |
| 内部实现 | 单下划线开头 | `_cache` |

不要覆盖内置名称：

```python
# list = [1, 2, 3]  # 之后再调用 list() 会失败。
numbers = [1, 2, 3]
# 结果: numbers == [1, 2, 3]，并且内置 list() 没有被同名变量遮蔽。
```

### 2.2 缩进、注释与多行表达式（Indentation, Comments, and Multiline Expressions）

Python 用缩进表示代码块。通常每层使用 4 个空格，并避免混用 Tab 与空格：

```python
temperature = 28

if temperature > 30:
    print("炎热")
elif temperature >= 20:
    print("舒适")
else:
    print("偏冷")

# 期望输出:
# 舒适
```

缩进不是排版装饰，而是语法的一部分。层级错误可能产生两种结果：

- 缩进不符合语法，抛出 `IndentationError`；
- 语法仍合法，但语句进入了错误代码块，形成更隐蔽的逻辑错误。

注释以 `#` 开头。三引号创建的是字符串字面量，不等同于“多行注释”：

```python
def calculate_total(prices):
    """计算价格序列之和。"""
    # sum() 逐项累加可迭代对象。
    return sum(prices)

print(calculate_total([10.0, 20.0, 5.5]))  # 输出: 35.5
```

函数、类或模块开头未赋值的三引号字符串会成为文档字符串（Docstring），可通过 `help()` 或 `__doc__` 读取。其他位置孤立的三引号字符串只是一个被求值后丢弃的字符串表达式，不应把它当作正式注释机制。

`pass` 是一条真正会被解析和执行、但不产生业务效果的空语句，适合在语法要求必须有语句而实现尚未填写时临时占位：

```python
def planned_feature():
    pass

print(planned_feature())  # 输出: None；pass 不会自动实现任何行为。
```

它与注释不同：只有注释的代码块仍然是空代码块，会触发 `IndentationError`；加入 `pass` 后语法才完整。正式实现完成后应移除无意义的 `pass`，避免让读者误以为这里刻意忽略了逻辑。

长表达式优先在括号、方括号或花括号内隐式换行：

```python
# 简化表达式片段：先由调用方提供三个费用变量。
total = (
    first_price
    + second_price
    + shipping_fee
)

options = [
    "cpu",
    "cuda",
    "mps",
]

# 结果: total 等于三个费用变量之和；options == ["cpu", "cuda", "mps"]。
```

行尾反斜杠也能显式续行，但容易被尾随空格或后续编辑破坏，通常不推荐。

### 2.3 变量、对象、绑定与生命周期（Variables, Objects, Binding, and Lifetime）

先记住最重要的一句话：

> Python 变量更像贴在对象上的名称标签，不是预先固定类型的储物盒。

Python 中的对象具有三个核心属性：

- **对象标识（Identity）**：对象创建后保持不变；
- **类型（Type）**：决定对象支持哪些操作；
- **值（Value）**：对象承载的数据；可变对象的值可以改变。

赋值语句建立“名称到对象”的绑定：

```python
left = [1, 2]
right = left
right.append(3)

print(left)           # 输出: [1, 2, 3]
print(left is right)  # 输出: True
```

执行顺序是：

1. `[1, 2]` 创建列表对象；
2. `left` 绑定到该对象；
3. `right = left` 让 `right` 绑定到同一对象；
4. `append()` 修改共享对象；
5. 两个名称都能观察到变化。

`id(obj)` 返回表示对象标识的整数。CPython 通常把它实现为对象内存地址，但“`id()` 就是内存地址”不是所有 Python 实现都必须遵守的语言保证。判断两个名称是否引用同一对象，直接使用 `is`。

`==` 与 `is` 的职责不同：

```python
first = [1, 2]
second = [1, 2]
alias = first

print(first == second)  # 输出: True：值相等。
print(first is second)  # 输出: False：不是同一对象。
print(first is alias)   # 输出: True：同一对象。
```

- `==`：比较值是否相等；
- `is`：比较对象标识；
- 判断缺失值使用 `value is None`，不要写 `value == None`。

对象何时释放由 Python 实现的内存管理和垃圾回收策略决定。CPython 使用引用计数并辅以循环垃圾回收，但代码不应依赖对象在某个精确时刻销毁；文件、锁、连接等资源应通过上下文管理器显式管理。

### 2.4 可变性、重新绑定与复制（Mutability, Rebinding, and Copying）

常见不可变对象包括 `int`、`float`、`bool`、`complex`、`str`、`tuple` 和 `frozenset`；常见可变对象包括 `list`、`dict`、`set` 以及多数自定义实例。

不可变表示“对象自身的值不能改变”，不表示绑定它的变量永远不变：

```python
a = 789
b = a
a = 345

print(b)  # 输出: 789
```

`a = 345` 创建或取得另一个整数对象，然后让名称 `a` 改绑过去；它没有把原来的整数对象 `789` 改成 `345`。

需要独立容器时应明确复制：

```python
original = [1, 2, 3]
copied = original.copy()  # 浅复制（Shallow Copy）。
copied.append(4)

print(original)  # 输出: [1, 2, 3]
print(copied)    # 输出: [1, 2, 3, 4]
```

浅复制只复制最外层容器，内部对象仍然共享：

```python
original = [[1], [2]]
copied = original.copy()
copied[0].append(99)

print(original)  # 输出: [[1, 99], [2]]
```

确实需要递归复制嵌套结构时可以使用 `copy.deepcopy()`，但深复制可能昂贵，也可能复制本不该复制的对象。先确认数据结构和所有权设计是否清楚。

### 2.5 输入、输出与显式类型转换（Input, Output, and Explicit Conversion）

`print()` 的常用接口：

```python
values = [10, 20, 30]
print(*values, sep=" ", end="\n")
# 输出: 10 20 30
```

- `values`：任意数量的待输出对象；
- `sep`：多个对象之间的分隔符；
- `end`：输出末尾内容，默认换行。

```python
print("loss", 0.42)                    # 输出: loss 0.42
print("2026", "09", "11", sep="-")    # 输出: 2026-09-11
print("loading", end="...")               # 输出: loading...（暂不换行）
print("done")                           # 输出: done；接在上一行未换行输出后，合起来是loading...done
```

`input(prompt)` 会暂停当前控制台程序，读取一行输入并返回字符串。即使用户输入 `20`，结果仍是 `"20"`：

```python
raw_age = input("请输入年龄：")

try:
    age = int(raw_age)
except ValueError:
    print("请输入整数")
else:
    print(f"明年你就 {age + 1} 岁了")

# 输出模式: 不同输入分别走成功或异常分支。
# 输入 20  -> 输出: 明年你就 21 岁了
# 输入 abc -> 输出: 请输入整数
```

这里为什么先保留 `raw_age`？

1. `input()` 只负责采集文本；
2. `int()` 负责把文本解释为整数；
3. 转换可能失败，所以用 `try`/`except` 处理 `ValueError`；
4. 只有转换成功，后续算术才有意义。

类型提示（Type Hint）能帮助文档、IDE 和静态检查器理解预期类型，但通常不会在运行时自动拦截错误实参。

## 3. 数据类型：为任务选择正确的容器（Choosing Data Types）

### 3.1 类型总览与真值判断（Type Overview and Truth Testing）

| 类型 | 示例 | 关键特点 |
|---|---|---|
| `int` | `42` | 任意精度整数，只受可用内存限制 |
| `float` | `3.14` | 二进制浮点数，存在表示误差 |
| `bool` | `True` | `int` 的子类，但语义上表示真假 |
| `complex` | `3 + 4j` | 复数 |
| `str` | `"hello"` | 不可变 Unicode 文本序列 |
| `list` | `[1, 2]` | 有序、可变序列 |
| `tuple` | `(1, 2)` | 有序、不可变序列 |
| `dict` | `{"name": "Ada"}` | 保持插入顺序的键值映射 |
| `set` | `{1, 2}` | 无重复元素、无位置索引 |
| `None` | `None` | 表示没有值或缺失结果 |

条件判断会调用对象的真值测试。常见假值包括：

- `False`、`None`；
- 数值零：`0`、`0.0`、`0j`；
- 空字符串和空容器：`""`、`[]`、`()`、`{}`、`set()`；
- 自定义对象也可以通过 `__bool__()` 或 `__len__()` 定义真值。

```python
items = []

if not items:
    print("没有数据")

# 输出: 没有数据
```

注意：`"0"`、`"False"` 和 `" "` 都是非空字符串，因此为真。

几个最基础的类型观察与转换接口：

```python
print(type(42))        # 输出: <class 'int'>
print(str(1234))       # 输出: 1234
print(bool(""))        # 输出: False
print(bool("False"))   # 输出: True
```

`type(object)` 返回对象的类型；`str(object)` 创建面向人类阅读的字符串表示；`bool(object)` 按真值规则转换。类型转换不是“更换原对象类型”，而是根据输入创建或取得另一个类型的结果对象。

### 3.2 数字、转换与浮点边界（Numbers, Conversion, and Floating-point Boundaries）

**整数与浮点数**

```python
print(int())       # 输出: 0
print(int(3.99))   # 输出: 3：向零截断，不是四舍五入。
print(int(-3.99))  # 输出: -3
print(int("12"))   # 输出: 12

print(float())        # 输出: 0.0
print(float("12.1"))  # 输出: 12.1
```

`int("12.1")` 会抛出 `ValueError`，因为字符串不是合法整数字面形式。需要先解析小数时，应明确接受精度与舍入语义，例如 `int(float(text))` 仍然只是向零截断。

浮点数使用有限位二进制表示，许多十进制小数不能精确存储：

```python
import math

print(0.1 + 0.2 == 0.3)                 # 输出: False
print(math.isclose(0.1 + 0.2, 0.3))     # 输出: True
```

金额等需要精确十进制语义的场景通常考虑 `decimal.Decimal`，而不是依赖二进制浮点近似。

**布尔与复数**

`bool` 是 `int` 的子类，所以 `True + 1 == 2`，但业务代码不应利用这种关系代替清晰的真假判断。

```python
print(complex())          # 输出: 0j
print(complex(3.2, 4))    # 输出: (3.2+4j)
print(complex("3.2+4j"))  # 输出: (3.2+4j)
print(1j * 1j)            # 输出: (-1+0j)
```

虚数单位必须写出系数，例如 `1j`；单独的 `j` 只会被当作变量名。
当 `complex()` 的第一个参数是完整复数字符串时，不能再提供第二个虚部参数；字符串内部的实部与虚部符号两侧也不能随意插入空格。

**实数数学工具**

```python
import math

print(math.ceil(4.1))                       # 输出: 5
print(math.floor(4.9))                      # 输出: 4
print(math.sqrt(81))                        # 输出: 9.0
print(math.log(100, 10))                    # 输出: 2.0
print(math.isclose(math.sin(math.radians(30)), 0.5))  # 输出: True
print(math.hypot(3, 4))                     # 输出: 5.0
```

- `ceil()` 向正无穷取整，`floor()` 向负无穷取整；
- 三角函数通常以弧度为输入；
- `math` 面向实数，复数数学函数使用 `cmath`。

常用数学接口可以按“输入是什么、输出什么”归纳如下：

| 接口 | 核心语义 | 关键边界 |
|---|---|---|
| `abs(x)` / `math.fabs(x)` | 求绝对值；后者固定返回浮点数 | `abs()` 还能委托给对象的 `__abs__()` |
| `round(x, ndigits=None)` | 按给定位数舍入 | 精确中点按“舍入到偶数”处理，但二进制浮点近似会影响肉眼看到的十进制结果 |
| `math.exp(x)` | 计算 $e^x$ | 很大的输入可能抛出 `OverflowError` |
| `math.log(x, base)` / `math.log10(x)` | 计算指定底数或以 10 为底的对数 | 实数输入必须位于函数定义域内 |
| `math.sin(x)` / `math.cos(x)` / `math.tan(x)` | 计算三角函数 | `x` 使用弧度，不是角度 |
| `math.radians(x)` / `math.degrees(x)` | 在角度与弧度之间转换 | 只做单位转换，不替代三角函数 |
| `math.pi` / `math.e` | 圆周率与自然常数的浮点近似 | 是有限精度近似值 |

例如 `round(math.pi, 5)` 得到 `3.14159`。如果任务需要复数域的指数、对数或三角函数，应使用 `cmath`；不能把 `math` 在实数域外抛出的错误解释为数学上“没有复数结果”。

### 3.3 伪随机与安全随机（Pseudorandomness and Secure Randomness）

`random` 是确定性的伪随机数生成器（Pseudorandom Number Generator），适合模拟、抽样和测试，不适合密码、令牌或安全验证码。安全随机值使用 `secrets`。

```python
import random

rng = random.Random(42)  # 独立实例，避免修改模块级随机状态。
colors = ["red", "green", "blue", "yellow"]

even_number = rng.randrange(0, 10, 2)
dice = rng.randint(1, 6)          # 两端都包含。
one_color = rng.choice(colors)
two_colors = rng.sample(colors, k=2)  # 无放回抽样。
rng.shuffle(colors)                   # 原地修改，返回 None。

# 结果模式: even_number 属于 {0,2,4,6,8}；dice 在1至6之间；one_color 来自colors。
# 结果模式: two_colors 是从四个不同颜色中无放回选出的两个。
# 状态变化: shuffle原地重排colors，返回None；具体序列受版本与调用顺序影响。
```

常用边界：

- `random.random()` 返回 `0.0 <= x < 1.0`；
- `randrange(start, stop, step)` 不包含 `stop`；
- `randint(a, b)` 包含两个端点；
- `choice([])` 抛出 `IndexError`；
- `sample(population, k)` 在 `k` 超出总体长度时抛出 `ValueError`；
- `uniform(a, b)` 返回两个边界之间的浮点数，端点是否出现会受浮点舍入影响；
- 固定种子便于复现实验，但不要把不同 Python 版本间的完整随机序列当作永久协议。

```python
import secrets

token = secrets.token_urlsafe(32)
# 结果: token 是随机 URL-safe 字符串；每次运行内容不同，不能预先写死。
```

### 3.4 字符串、转义与格式化（Strings, Escapes, and Formatting）

字符串（String）是不可变 Unicode 文本序列。Python 没有独立的 `char` 类型，单个字符仍是长度为 1 的字符串。

```python
single = 'hello'
double = "hello"
multiline = """第一行
第二行"""
# 结果: single == double == "hello"；multiline == "第一行\n第二行"。
```

常用转义：

| 写法 | 含义 |
|---|---|
| `\\` | 一个反斜杠 |
| `\'`、`\"` | 引号 |
| `\n` | 换行 |
| `\t` | 水平制表符 |

原始字符串（Raw String）会保留大多数反斜杠，适合正则表达式和 Windows 路径：

```python
pattern = r"\d+\.\d+"
windows_path = r"C:\data\input.txt"
# 结果: pattern 保留正则反斜杠；windows_path == "C:\\data\\input.txt"。
```

“Raw” 不代表完全没有词法规则：引号仍需正确闭合，原始字符串也不能以奇数个反斜杠结尾。

现代代码优先使用 f-string：

```python
name = "Ada"
score = 0.9567

message = f"{name} 的分数是 {score:.2%}"
print(message)  # 输出: Ada 的分数是 95.67%
```

仍会遇到的旧式方案：

```python
print("姓名：%s，年龄：%d" % ("旺财", 2))
print("姓名：{name}，年龄：{age}".format(name="旺财", age=2))

# 期望输出:
# 姓名：旺财，年龄：2
# 姓名：旺财，年龄：2
```

选择 f-string 的主要原因是表达式与结果位置靠近、可读性高，而不是把“性能最快”当作所有场景下的绝对结论。

### 3.5 字符串清洗、拆分、连接与查找（String Processing）

先看一个数据清洗场景：

```python
text = "  Python,NumPy,Pandas  "

cleaned = text.strip()
parts = cleaned.split(",")
joined = " | ".join(parts)

print(cleaned)  # 输出: Python,NumPy,Pandas
print(parts)    # 输出: ['Python', 'NumPy', 'Pandas']
print(joined)   # 输出: Python | NumPy | Pandas
```

执行顺序不能随意交换：

1. `strip()` 去除整个输入两端的空白；
2. `split()` 把一段文本变成多个字段；
3. `join()` 再按目标格式连接字符串字段。

常用方法：

| 方法 | 行为 | 找不到或失败时 |
|---|---|---|
| `strip(chars=None)` | 移除两端字符；`chars` 是字符集合，不是固定前后缀 | 返回新字符串 |
| `split(sep=None, maxsplit=-1)` | 拆分并返回列表 | 不修改原字符串 |
| `join(iterable)` | 连接字符串元素 | 非字符串元素抛出 `TypeError` |
| `replace(old, new, count=-1)` | 替换子串 | 返回新字符串 |
| `find(sub)` / `rfind(sub)` | 返回位置 | 找不到返回 `-1` |
| `index(sub)` / `rindex(sub)` | 返回位置 | 找不到抛出 `ValueError` |
| `count(sub)` | 统计非重叠出现次数 | 返回整数 |
| `startswith()` / `endswith()` | 检查前缀或后缀 | 返回布尔值 |

`strip("abc")` 会持续移除两端出现的 `a`、`b`、`c` 中任意字符；如果要移除一个确定前缀，使用 `removeprefix()`。

字符类别判断要看需求：

- `isdecimal()`：最严格地面向十进制数字字符；
- `isdigit()`：还接受一些其他数字字符；
- 两者都不会把 `"-12"` 或 `"1.2"` 当作完整数值字符串。

大小写相关方法 `lower()`、`upper()`、`capitalize()`、`title()`、`swapcase()` 都返回新字符串。需要做更强的 Unicode 无大小写比较时可考虑 `casefold()`。

只判断子串是否存在时优先写：

```python
if "error" in message:
    ...
# 结果: message 包含 "error" 时进入分支；省略号只占位，不执行实际处理。
```

这样不会把 `find()` 返回的 `-1` 与合法的负索引概念混在一起。

### 3.6 列表：可变序列与切片赋值（Lists and Slice Assignment）

列表（List）是有序、可变的对象序列，元素可以是任意对象：

```python
values = [567, "hello", 78.9, False]
values[2] = 9.87
# 状态变化: values == [567, "hello", 9.87, False]。
```

单个索引赋值替换一个位置；切片赋值能替换、插入或删除一段：

```python
items = [0, 1, 2, 3, 4]

items[2:3] = [7, 8, 9]
print(items)  # 输出: [0, 1, 7, 8, 9, 3, 4]

items[2:5] = []
print(items)  # 输出: [0, 1, 3, 4]

items[2:2] = ["a", "b"]
print(items)  # 输出: [0, 1, 'a', 'b', 3, 4]
```

当切片步长为 `1` 时，左右元素数量可以不同，列表会伸缩；当步长不是 `1` 时，右侧元素数量必须与选中位置数量相等：

```python
items = [0, 1, 2, 3, 4, 5]
items[::2] = ["a", "b", "c"]

try:
    items[::2] = [10, 20]
except ValueError as error:
    print(type(error).__name__, error)

# 期望输出:
# ValueError attempt to assign sequence of size 2 to extended slice of size 3
```

右侧必须是可迭代对象。`items[1:2] = [99]` 合法，而 `items[1:2] = 99` 会抛出 `TypeError`。

### 3.7 列表方法、排序与复制（List Methods, Sorting, and Copying）

| 方法 | 作用 | 返回值 |
|---|---|---|
| `append(x)` | 末尾加入一个对象 | `None` |
| `extend(iterable)` | 逐个加入可迭代对象中的元素 | `None` |
| `insert(i, x)` | 在位置前插入 | `None` |
| `remove(x)` | 删除第一个等于 `x` 的元素 | `None`；找不到抛出 `ValueError` |
| `pop(i=-1)` | 删除并返回一个元素 | 被删除元素；空列表抛出 `IndexError` |
| `clear()` | 删除全部元素 | `None` |
| `index(x)` | 返回第一个匹配位置 | 整数；找不到抛出 `ValueError` |
| `count(x)` | 统计出现次数 | 整数 |
| `sort()` | 原地排序 | `None` |
| `reverse()` | 原地反转 | `None` |
| `copy()` | 浅复制 | 新列表 |

`append()` 与 `extend()` 的区别：

```python
items = [1, 2]
items.append([3, 4])  # 状态变化: [1, 2, [3, 4]]
items.extend([5, 6])  # 状态变化: [1, 2, [3, 4], 5, 6]
```

`list.sort()` 修改原列表，`sorted(iterable)` 返回新列表：

```python
numbers = [1, 2, -5, -3]

ascending = sorted(numbers)                   # 结果: [-5, -3, 1, 2]
by_magnitude = sorted(numbers, key=abs)        # 结果: [1, 2, -3, -5]
descending = sorted(numbers, reverse=True)    # 结果: [2, 1, -3, -5]

numbers.sort(key=abs)  # 状态变化: numbers == [1, 2, -3, -5]
```

`key` 函数会先对每个元素计算排序依据，再根据依据排序。它不是把原数据替换成 `key` 的结果。

Python 排序是稳定排序（Stable Sort）：当两个元素的排序键相等时，它们保持原有相对顺序。这使“先按次要条件排序、再按主要条件稳定排序”成为可行策略；通常也可以直接返回元组键：

```python
records = [
    {"name": "B", "score": 0.9},
    {"name": "C", "score": 0.9},
    {"name": "A", "score": 0.8},
]

ordered = sorted(
    records,
    key=lambda record: (-record["score"], record["name"]),
)
# 结果: ordered 的姓名顺序为 ["B", "C", "A"]；同分时再按 name 升序。
```

不同类型之间不一定支持大小比较，例如 `[None, "hello", 10]` 不能直接排序。复数也没有自然的 `<` 顺序，需要自己提供 `key`。

`reverse()` 原地反转；`items[::-1]` 返回反向浅副本。列表适合作为栈：末尾 `append()` 和 `pop()`。频繁从头部弹出的队列应使用 `collections.deque`，避免列表元素整体搬移。

### 3.8 元组与解包（Tuples and Unpacking）

元组（Tuple）是有序、不可变序列。真正创建元组的是逗号，括号主要用于分组：

```python
empty = ()
single = (1,)
point = 3, 4
x, y = point
# 结果: empty == ()，single == (1,)，point == (3, 4)，x == 3，y == 4。
```

“元组不可变”指元组保存的对象引用序列不能改变，不代表其内部对象一定不可变：

```python
record = ([1, 2], "active")
record[0].append(3)

print(record)  # 输出: ([1, 2, 3], 'active')
```

扩展解包可以吸收中间元素：

```python
first, *middle, last = [1, 2, 3, 4]

print(first)   # 输出: 1
print(middle)  # 输出: [2, 3]
print(last)    # 输出: 4
```

解包目标数量不匹配时会抛出 `ValueError`。元组只有 `count()` 与 `index()` 两个常用查找方法。

### 3.9 字典：键值映射与缺失策略（Dictionaries and Missing-key Strategies）

字典（Dictionary）把可哈希键（Hashable Key）映射到值，并保持插入顺序：

```python
metrics = {"loss": 0.42, "accuracy": 0.91}
metrics["f1"] = 0.88
metrics["loss"] = 0.35
# 状态变化: metrics == {"loss": 0.35, "accuracy": 0.91, "f1": 0.88}。
```

键必须可哈希，不是简单地“必须不可变”。字符串、数字以及只包含可哈希元素的元组通常可以作为键；列表或包含列表的元组不可以。

读取策略要表达业务含义：

```python
loss = metrics["loss"]           # 键必须存在；缺失时抛出 KeyError。
auc = metrics.get("auc", 0.0)    # 缺失属于正常情况，返回默认值。
# 结果: loss == 0.35，auc == 0.0。
```

常用修改方法：

```python
config = {"epochs": 10}
config.update({"epochs": 20, "device": "cpu"})

device = config.setdefault("device", "cpu")
epochs = config.pop("epochs")
# 状态变化: config == {"device": "cpu"}，device == "cpu"，epochs == 20。
```

- `get()` 只读取；
- `setdefault()` 在键不存在时会写入默认值；
- `pop()` 删除并返回值；
- `popitem()` 按后进先出顺序删除并返回一个键值对，空字典会抛出 `KeyError`；
- `del mapping[key]` 删除指定键，`clear()` 清空字典；
- 对已有键赋值会替换旧值，不会创建重复键。

`keys()`、`values()`、`items()` 返回动态视图（View），会反映字典后续变化。遍历键值对：

```python
for name, value in metrics.items():
    print(name, value)

# 期望输出:
# loss 0.35
# accuracy 0.91
# f1 0.88
```

成员判断 `key in mapping` 检查的是键，不是值。

### 3.10 集合：去重、成员判断与集合运算（Sets）

集合（Set）保存不重复的可哈希元素，适合去重和成员判断：

```python
train_ids = {1, 2, 3}
test_ids = {3, 4}

print(train_ids & test_ids)  # 输出: {3}；交集
print(train_ids | test_ids)  # 输出: {1, 2, 3, 4}；并集
print(train_ids - test_ids)  # 输出: {1, 2}；只在 train_ids 中
print(train_ids ^ test_ids)  # 输出: {1, 2, 4}；只在一边的元素
```

空集合必须写成 `set()`；`{}` 创建的是空字典。

```python
seen = {1, 2}
seen.add(3)
seen.update([3, 4, 5])

seen.discard(99)     # 不存在也不报错。
# seen.remove(99)    # 不存在时抛出 KeyError。
# 状态变化: seen == {1, 2, 3, 4, 5}；discard(99) 不改变集合。
```

`pop()` 任意移除并返回一个元素，不能把它理解为随机抽样；空集合调用会抛出 `KeyError`。`clear()` 清空集合。交集、并集、差集和对称差集也分别有 `intersection()`、`union()`、`difference()`、`symmetric_difference()` 方法形式。

集合没有位置索引，不要依赖打印或遍历顺序。若输出必须稳定，可先 `sorted()`，前提是元素之间可比较。

### 3.11 索引、切片与 `del`（Indexing, Slicing, and `del`）

索引读取一个位置：

```python
word = "python"

print(word[0])   # 输出: p
print(word[-1])  # 输出: n
```

越界索引会抛出 `IndexError`。切片使用左闭右开规则：

```python
# 语法示意：sequence和三个边界变量需由调用场景提供。
sequence[start:stop:step]
# 结果: 得到从 start 到 stop（不含 stop）、每隔 step 个元素组成的新切片。
```

```python
print(word[1:4])   # 输出: yth
print(word[::-1])  # 输出: nohtyp
print(word[:])     # 输出: python
```

- `start` 包含，`stop` 不包含；
- 正步长通常从左向右，负步长从右向左；
- 步长不能为 `0`；
- 切片边界超出范围通常会被截断，不像单个索引那样报错；
- `list` 切片得到新列表，`str` 切片得到新字符串，但“索引一定降维、切片一定保维”不是 Python 所有自定义序列的通用语言保证。

`del` 删除的是目标绑定或委托给对象删除元素：

```python
items = ["a", "b", "c", "d"]

del items[1]
del items[1:3]

temporary = 10
del temporary
# print(temporary)  # NameError
# 状态变化: items == ['a']；temporary 名称已被删除，若取消最后一行注释会抛出 NameError。
```

`del name` 解除名称绑定，不等于保证对象立刻释放；如果还有其他引用，对象仍然存在。

## 4. 表达式：Python 怎样计算一个结果（Expressions and Operators）

### 4.1 算术、取整与序列运算（Arithmetic and Sequence Operations）

| 运算符 | 含义 | 示例 |
|---|---|---|
| `+` | 加法或序列拼接 | `2 + 3`、`"a" + "b"` |
| `-` | 减法 | `5 - 2` |
| `*` | 乘法或序列重复 | `3 * 4`、`"ab" * 2` |
| `/` | 真除法 | `5 / 2 == 2.5` |
| `//` | 向下取整除法 | `5 // 2 == 2` |
| `%` | 取模 | `5 % 2 == 1` |
| `**` | 幂 | `2 ** 3 == 8` |

负数最容易暴露 `//` 不是“简单截断”：

```python
print(-5 // 2)  # 输出: -3
print(-5 % 2)   # 输出: 1
```

Python 保持：

```text
整数a、非零整数b：a == (a // b) * b + (a % b)
```

上述商余恒等式按整数说明；浮点除法和取模还受舍入影响。序列拼接和重复返回新结果：

```python
print("hello " + "world")
print([1, 2] + [3, 4])
print((1, 2) * 3)

# 期望输出:
# hello world
# [1, 2, 3, 4]
# (1, 2, 1, 2, 1, 2)
```

### 4.2 比较、成员与身份（Comparison, Membership, and Identity）

本节内建标量比较得到布尔值，并支持链式写法；自定义类型或数组可以有不同返回合同：

```python
age = 20
print(18 <= age < 65)  # 输出: True
```

成员运算：

```python
labels = {"cat", "dog"}
print("cat" in labels)
print("bird" not in labels)

config = {"device": "cpu"}
print("device" in config)

# 期望输出:
# True
# True
# True；字典的 in 运算检查键，而不是值。
```

身份运算：

```python
value = None
print(value is None)
# 输出: True
```

不要用整数缓存或编译器常量折叠现象推导业务逻辑。某些环境里两个相等整数可能恰好共享对象，也可能不共享；数值比较始终使用 `==`。

序列之间通常采用字典序比较：从第一个不同元素决定结果。无法建立顺序的异构对象可能抛出 `TypeError`。

### 4.3 赋值、增强赋值与多目标绑定（Assignment and Augmented Assignment）

普通赋值先计算右侧，再把结果绑定到左侧目标：

```python
total = price + shipping
# 结果: total 等于 price 与 shipping 的和；需先由上文提供这两个操作数。
```

增强赋值不是普通赋值的纯文本缩写。它只计算左侧目标一次，并在类型支持时尝试原地操作：

```python
items = [1, 2]
alias = items
items += [3]

print(alias)  # 输出: [1, 2, 3]：list.__iadd__ 通常原地扩展。
```

不可变对象不能原地改变：

```python
text = "hello"
original = text
text += " world"

print(original)  # 输出: hello
print(text)      # 输出: hello world
```

多目标赋值让多个名称绑定到同一结果对象：

```python
a = b = []
b.append(1)

print(a)  # 输出: [1]
```

需要独立列表时分别创建：

```python
a = []
b = []
# 结果: a == b 为 True，但 a is b 为 False；两次求值创建了两个列表对象。
```

序列解包赋值则把不同元素分别绑定给目标：

```python
x, y = (3, 4)
# 结果: x == 3，y == 4。
```

### 4.4 逻辑运算与短路求值（Logical Operators and Short-circuit Evaluation）

优先级为 `not` > `and` > `or`。`and` 和 `or` 返回最后实际求值的对象，不保证返回 `bool`：

```python
configured_name = ""
display_name = configured_name or "untitled"
print(display_name)  # 输出: untitled
```

短路（Short-circuiting）意味着右侧可能根本不执行：

```python
user = None
is_admin = user is not None and user.role == "admin"

denominator = 0
result = denominator != 0 and 10 / denominator
# 结果: is_admin is False，result is False；短路求值避免访问 None 属性和除以 0。
```

- `A and B`：如果 `A` 为假，直接返回 `A`；
- `A or B`：如果 `A` 为真，直接返回 `A`；
- `not A`：始终返回布尔值。

`all()` 与 `any()`：

```python
print(all([True, 1, "x"]))  # 输出: True
print(any([0, "", None]))   # 输出: False
print(all([]))              # 输出: True
print(any([]))              # 输出: False
```

空可迭代对象上的结果分别是逻辑“全称命题”的真和“存在命题”的假。

### 4.5 运算符优先级与可读性（Operator Precedence and Readability）

常见优先级从高到低可以先记住这条主线：

1. 括号、下标、属性访问和调用；
2. `**`；
3. 一元 `+`、`-`、`~`；
4. `*`、`@`、`/`、`//`、`%`；
5. `+`、`-`；
6. 移位与按位运算；
7. 比较、成员与身份；
8. `not`；
9. `and`；
10. `or`；
11. 条件表达式；
12. `lambda`。

赋值语句不应机械塞进普通表达式优先级表。赋值表达式 `:=` 也有专门语法限制。

最稳妥的工程规则不是背完整表，而是：

```python
if (is_ready and has_data) or force:
    ...
# 结果: 仅当“已就绪且有数据”或 force 为真时进入分支；省略号表示待实现操作。
```

括号能把意图直接交给读者，也能减少维护时误解。

## 5. 控制流程：决定哪些语句何时执行（Control Flow）

### 5.1 条件语句与条件表达式（Conditional Statements and Expressions）

`if`、`elif`、`else` 从上到下判断，只执行第一个成立分支：

```python
score = 85

if score >= 90:
    level = "优秀"
elif score >= 60:
    level = "及格"
else:
    level = "需要复习"
# 结果: level == "及格"。
```

为什么高门槛要放在前面？如果先写 `score >= 60`，那么 `95` 会提前进入“及格”分支，后面的“优秀”永远没有机会判断。

条件表达式适合简单二选一：

```python
age = 20
status = "成年" if age >= 18 else "未成年"  # 结果: "成年"
```

不要用多层嵌套条件表达式表达评分逻辑。它虽然可能合法，却把分支结构压成难读的一行；多个分支应使用 `if`/`elif`/`else`。

用户输入参与判断时先验证转换：

```python
raw_score = input("请输入分数：")

try:
    score = float(raw_score)
except ValueError:
    print("分数必须是数字")
else:
    if not 0 <= score <= 100:
        print("分数必须位于 0 到 100")
    elif score >= 90:
        print("优秀")
    elif score >= 60:
        print("及格")
    else:
        print("需要复习")

# 输出模式: 不同输入分别进入成绩区间或错误分支。
# 输入 95  -> 输出: 优秀
# 输入 70  -> 输出: 及格
# 输入 abc -> 输出: 分数必须是数字
```

### 5.2 `while`、`break`、`continue` 与循环 `else`（While Loops）

`while` 在条件为真时重复执行：

```python
count = 0

while count < 3:
    print(count)
    count += 1

# 期望输出:
# 0
# 1
# 2
# 状态变化: 循环结束后 count == 3。
```

写 `while` 时必须同时看三件事：

1. 初始状态是什么；
2. 继续条件是什么；
3. 哪条语句让状态接近终止条件。

缺少第三项很容易形成无限循环。

`break` 立即终止最近一层循环；`continue` 跳过当前轮剩余语句，进入下一轮：

```python
for value in range(1, 6):
    if value == 3:
        continue
    if value == 5:
        break
    print(value)

# 期望输出:
# 1
# 2
# 4
```

循环 `else` 在for正常耗尽或while条件变假时执行；break会跳过它，return或异常离开循环也不会自动执行它：

```python
target = 7

for value in [1, 3, 7, 9]:
    if value == target:
        print("found")
        break
else:
    print("not found")

# 期望输出: found
```

它最适合表达“循环搜索完仍未找到”，而不是普通的条件分支。

### 5.3 `for`、`range()`、`enumerate()` 与 `zip()`（Iteration Tools）

`for` 遍历的是可迭代对象提供的元素，不是自动按数字下标循环：

```python
for character in "hello":
    print(character)

for item in ["apple", "banana"]:
    print(item)

# 期望输出:
# h
# e
# l
# l
# o
# apple
# banana
```

需要整数序列时使用 `range(start, stop, step)`，其中 `stop` 不包含：

```python
for number in range(1, 5):
    print(number)  # 输出: 1, 2, 3, 4
```

同时需要位置和值时使用 `enumerate()`：

```python
for index, value in enumerate([10, 20, 30], start=1):
    print(index, value)

# 期望输出:
# 1 10
# 2 20
# 3 30
```

并行遍历多个可迭代对象时使用 `zip()`：

```python
names = ["A", "B"]
scores = [0.8, 0.9]

for name, score in zip(names, scores, strict=True):
    print(name, score)

# 期望输出:
# A 0.8
# B 0.9
```

默认 `zip()` 在最短输入耗尽时停止，可能静默丢掉较长输入的尾部。Python 3.10+ 的 `strict=True` 会在长度不一致时抛出 `ValueError`，适合长度本应一致的数据。

嵌套循环的总执行次数通常是各层次数的乘积，应警惕数据规模扩大后的成本。

### 5.4 推导式与生成器表达式（Comprehensions and Generator Expressions）

列表推导式把“遍历、筛选、转换”压缩成一个表达式：

```python
squares = [
    number**2
    for number in range(10)
    if number % 2 == 0
]
# 结果: squares == [0, 4, 16, 36, 64]。
```

它等价于：

```python
squares = []

for number in range(10):
    if number % 2 == 0:
        squares.append(number**2)
# 结果: squares == [0, 4, 16, 36, 64]，与上面的列表推导式等价。
```

字典与集合推导式：

```python
name_lengths = {name: len(name) for name in ["numpy", "pandas"]}
unique_lengths = {len(name) for name in ["a", "bb", "cc"]}
# 结果: name_lengths == {"numpy": 5, "pandas": 6}，unique_lengths == {1, 2}。
```

多个 `for` 子句按从左到右的嵌套顺序执行：

```python
pairs = [
    (left, right)
    for left in [1, 2]
    for right in ["a", "b"]
]
# 结果: pairs == [(1, "a"), (1, "b"), (2, "a"), (2, "b")]。
```

如果推导式包含多层条件、副作用或难以一眼看懂的逻辑，改用普通循环。

生成器表达式使用圆括号并按需产生元素：

```python
total = sum(number**2 for number in range(1_000_000))
# 结果: total == 333332833333500000；生成器逐项供给 sum()，不先创建百万元素列表。
```

它避免先把一百万个平方值全部放进列表，但通常只能顺序消费一次。

## 6. 函数调用是数据链的连接处

`def` 建立函数对象，调用时把实参对象绑定到形参名字，函数体按控制流执行，`return`交回结果并结束该次调用。没有显式返回值时得到None。函数不会自动复制列表；修改传入列表会影响调用者，只重新绑定局部名字则不会。

```python
def mean(values):
    if not values:
        raise ValueError("需要非空数值列表")
    return sum(values) / len(values)

print(mean([88.0, 92.5, 76.0]))
# 输出: 85.5
```

`values` 在这里约定是已验证的非空数值列表；注解或函数名不替代输入检查。参数种类、默认值、闭包和装饰器深入见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记#4. 函数、参数与返回合同|00-Python对象、数据与资源知识笔记]]，它们不改变本篇的“输入→运算→状态→结果”主线。
## 7. 综合示例：从文本输入到统计结果（Integrated Example）

下面把前面知识串成一条真实数据流。任务是接收逗号分隔的分数字符串，清洗、验证并计算统计信息：

```python
def parse_scores(raw_text: str) -> list[float]:
    """把逗号分隔文本转换为非空分数列表。"""
    fields = [field.strip() for field in raw_text.split(",")]

    if not fields or all(field == "" for field in fields):
        raise ValueError("至少需要一个分数")

    scores: list[float] = []

    for index, field in enumerate(fields, start=1):
        if field == "":
            raise ValueError(f"第 {index} 项为空")

        try:
            score = float(field)
        except ValueError as error:
            raise ValueError(f"第 {index} 项不是数字：{field!r}") from error

        if not 0 <= score <= 100:
            raise ValueError(f"第 {index} 项超出 0 到 100：{score}")

        scores.append(score)

    return scores


def summarize_scores(scores: list[float]) -> dict[str, float]:
    """计算最小值、最大值和平均值。"""
    if not scores:
        raise ValueError("scores 不能为空")

    return {
        "min": min(scores),
        "max": max(scores),
        "mean": sum(scores) / len(scores),
    }


raw_scores = "88, 92.5, 76"

try:
    scores = parse_scores(raw_scores)
    summary = summarize_scores(scores)
except ValueError as error:
    print(f"输入错误：{error}")
else:
    for name, value in summary.items():
        print(f"{name}: {value:.2f}")

# 期望输出:
# min: 76.00
# max: 92.50
# mean: 85.50
```

按执行顺序看：

1. `split()` 把一段文本切成字段；
2. 推导式和 `strip()` 清除每个字段两端空白；
3. `enumerate()` 同时提供人类可读的字段序号；
4. `float()` 完成可能失败的转换；
5. 条件语句检查业务范围；
6. 列表逐步保存已经验证的分数；
7. 第二个函数只接收干净数据，专注统计；
8. `try`/`except` 处理预期输入错误，`else` 只在全部成功后输出。

这个拆分的关键不是“函数越多越好”，而是把文本解析与数值统计分离。这样统计函数不需要理解逗号、空格或错误文本，职责更清晰，也更容易测试。

## 8. 独立练习：把文本记录变成分组统计（Independent Practice）

### 8.1 练习目标

输入若干条 `姓名,组别,分数` 文本，先验证字段，再按组计算平均分。练习重点不是把逻辑塞进一条推导式，而是明确每一步的输入、失败边界和输出。

```python
from collections import defaultdict


def summarize_by_group(lines: list[str]) -> dict[str, float]:
    grouped_scores: dict[str, list[float]] = defaultdict(list)

    for line_number, line in enumerate(lines, start=1):
        fields = [field.strip() for field in line.split(",")]
        if len(fields) != 3:
            raise ValueError(f"第 {line_number} 行字段数不是 3")

        name, group, score_text = fields
        if not name or not group:
            raise ValueError(f"第 {line_number} 行姓名或组别为空")

        score = float(score_text)
        if not 0 <= score <= 100:
            raise ValueError(f"第 {line_number} 行分数越界")
        grouped_scores[group].append(score)

    return {
        group: round(sum(scores) / len(scores), 2)
        for group, scores in sorted(grouped_scores.items())
    }


records = [
    "Alice, A, 80",
    "Bob, B, 90",
    "Cathy, A, 100",
]
print(summarize_by_group(records))
# 输出: {'A': 90.0, 'B': 90.0}
```

继续补三个测试：空姓名、非数字分数和 `101`。它们都应该在进入统计之前失败，避免无效数据污染聚合状态。

## 9. 操作顺序还需要检查的条件

- `math.isclose` 的结果取决于相对与绝对容差；比较接近零的量时尤其要选择有意义的绝对容差。十进制金额可从文本建立Decimal，不能先经过float再声称恢复原始精确值。
- `-2**2` 按 `-(2**2)` 得到-4，而 `2**-2`得到0.25；幂与一元运算在两侧的关系不能被一个粗略优先级列表替代。使用括号表达意图。
- `all(test(x) for x in data)`可以在消费时短路；`all([test(x) for x in data])`的列表构造已经先执行所有test调用。返回值一样不意味着副作用或内存相同。
- `range`表示整数序列，不预先建出全部列表；步长不能为零。`zip(strict=True)`是惰性检查，不会在创建时预先验证所有长度；它报错前可能已经产出若干对，不能把它当事务回滚。
- 循环中修改字典或集合大小可能报错；边遍历列表边删元素可能跳过未处理项。需要筛选时建立新结果，或在明确快照上遍历。
- 元组固定引用序列，不递归冻结成员。列表乘法也重复引用：`rows = [[]] * 2`的两个位置指向同一列表；需要独立行时用推导式逐次创建。
- `split()`无参数时合并连续空白、去掉首尾空白结果；显式分隔符`split(',')`保留空字段。这里的简化记录格式不允许带逗号的引号字段，真实CSV应使用csv解析器。
- `summarize_scores`假定输入已经由解析层验证；独立调用它并不会自动检查每个数是否在0至100。`float('nan')`可以转换成功，但`not 0 <= score <= 100`会拒绝它；成功转换与业务合法是两层检查。

## 10. 官方参考

- [内建类型与容器](https://docs.python.org/3/library/stdtypes.html)
- [表达式与求值顺序](https://docs.python.org/3/reference/expressions.html)
- [内建函数](https://docs.python.org/3/library/functions.html)
- [控制流程教程](https://docs.python.org/3/tutorial/controlflow.html)
