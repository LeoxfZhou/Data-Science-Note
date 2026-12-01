---
title: "Python 语法、函数与面向对象速查表（Python Syntax, Functions, and OOP Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - python/fundamentals
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11–3.14；以 Python 3 当前稳定文档为准"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# Python 语法、函数与面向对象速查表（Python Syntax, Functions, and OOP Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
`python --version` 确认解释器；常用入口为脚本、模块 `python -m package.module` 与交互式解释器。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后按受影响接口核对文档，重要疑点再做最小验证；本页以查用为目标，不要求逐块运行。
## 变量、表达式与控制流（Variables, Expressions, and Control Flow）
覆盖赋值、条件、循环与模式匹配等日常语法。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|查看类型|`type(obj)`|返回对象类型，不修改对象|
|检查类型|`isinstance(obj, (int, float))`|返回布尔值|
|多变量赋值|`a, b = b, a`|交换绑定关系|
|条件表达式|`x if condition else y`|返回被选中的表达式值|
|范围迭代|`range(start, stop, step)`|返回惰性 range 对象，stop 不包含|
|带索引迭代|`enumerate(items, start=0)`|返回索引和值的迭代器|
|并行迭代|`zip(a, b, strict=True)`|返回惰性元组迭代器；迭代到长度不一致处才抛ValueError，创建对象时不一定报错|
|模式匹配|`match value: ...`|执行第一个匹配的 case，不产生返回值|
|循环跳过|`continue`|跳过本轮剩余语句|
|循环退出|`break`|退出最内层循环|
|循环正常结束|`for ... else: ...`|未触发 break 时执行 else|

### 参数与边界（Parameters and Boundaries）
- 赋值改变名称绑定，不自动复制对象；可变对象的多个名称可能指向同一对象。
- range的step不能为0；zip默认截到最短输入，strict检查只有消费到不匹配位置才发生。循环else要求正常耗尽，不是遇到异常也执行。

### 组合示例（Combined Example）
```python
values = [3, 1, 2]
labels = ["c", "a", "b"]
pairs = sorted(zip(values, labels, strict=True))
print(pairs)
# 期望输出:
# [(1, 'a'), (2, 'b'), (3, 'c')]
```
## 字符串与格式化（Strings and Formatting）
字符串（String）不可变；切片和替换返回结果字符串而不修改原值，不保证结果对象身份一定不同。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|清理两端字符|`text.strip(chars=None)`|返回新字符串|
|拆分|`text.split(sep=None, maxsplit=-1)`|返回字符串列表|
|拼接|`sep.join(parts)`|返回拼接后的字符串|
|替换|`text.replace(old, new, count=-1)`|返回新字符串|
|查找|`text.find(sub)`|返回首个索引，未找到为 -1|
|强制查找|`text.index(sub)`|返回索引，未找到抛 ValueError|
|前后缀判断|`text.startswith(prefix) / text.endswith(suffix)`|返回布尔值|
|大小写归一|`text.casefold()`|返回适合无大小写比较的新字符串|
|格式化|`f'{value:.2f}'`|返回格式化字符串|
|编码|`text.encode('utf-8')`|返回 bytes|
|解码|`raw.decode('utf-8')`|返回 str|

### 参数与边界（Parameters and Boundaries）
- strip(chars)按字符集合剥离两端，不是删除完整前后缀；精确前缀可用removeprefix。
- split(None)合并空白，指定分隔符时保留相应空字段；join要求字符串元素，解码需明确编码与错误策略。

### 组合示例（Combined Example）
```python
raw = "  Alice,92.5  "
name, score = raw.strip().split(",")
print(f"{name}: {float(score):.1f}")
# 期望输出:
# Alice: 92.5
```
## 函数与参数（Functions and Parameters）
函数是可调用对象；参数定义接口，返回值承载结果。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|定义函数|`def fn(a, b=0): ...`|创建函数对象|
|仅限位置参数|`def fn(a, /, b): ...`|斜杠前参数不能按关键字传入|
|仅限关键字参数|`def fn(*, mode='mean'): ...`|星号后参数必须按关键字传入|
|可变位置参数|`def fn(*args): ...`|args 为元组|
|可变关键字参数|`def fn(**kwargs): ...`|kwargs 为字典|
|返回多个值|`return a, b`|返回二元组|
|匿名函数|`lambda x: x * 2`|返回函数对象；适合短表达式|
|函数注解|`def fn(x: int) -> str: ...`|写入 __annotations__，运行时默认不强制|
|文档字符串|`fn.__doc__`|返回文档字符串或 None|
|局部闭包|`nonlocal name`|修改最近外层函数作用域绑定|

### 参数与边界（Parameters and Boundaries）
- 默认参数在定义函数时求值；独立可变状态通常用None默认值并在函数内创建。
- 类型注解不自动做运行时验证；例子中的均值要求非空输入。保留具体异常与原因，避免吞掉错误。

### 组合示例（Combined Example）
```python
def summarize(values: list[float], *, digits: int = 1) -> tuple[int, float]:
    # 前置：非空数值列表；空列表在下面除法处抛ZeroDivisionError。
    return len(values), round(sum(values) / len(values), digits)

print(summarize([1, 2, 6], digits=2))
# 期望输出:
# (3, 3.0)
```
## 推导式、生成器与迭代协议（Comprehensions, Generators, and Iteration）
推导式适合构造容器；生成器按需产生值以控制内存。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|列表推导式|`[f(x) for x in xs if pred(x)]`|返回新列表|
|集合推导式|`{f(x) for x in xs}`|返回去重后的集合|
|字典推导式|`{k: f(v) for k, v in items}`|返回新字典|
|生成器表达式|`(f(x) for x in xs)`|返回惰性生成器|
|取得下一项|`next(iterator, default)`|返回下一项；耗尽时返回 default 或抛 StopIteration|
|创建迭代器|`iter(iterable)`|返回迭代器|
|生成值|`yield value`|暂停函数并返回一个值|
|委托生成|`yield from iterable`|逐项转发子迭代器|
|任一满足|`any(iterable)`|短路返回布尔值|
|全部满足|`all(iterable)`|短路返回布尔值；空输入为 True|

### 参数与边界（Parameters and Boundaries）
- 生成器通常只能消费一遍；list(generator)会一次收集全部结果，不能据此保证低内存。
- any/all可能提前停止，未消费部分的副作用不一定发生；空输入any为False、all为True。

### 组合示例（Combined Example）
```python
squares = (x * x for x in range(6) if x % 2 == 0)
print(list(squares))
# 期望输出:
# [0, 4, 16]
```
## 类、数据类与协议（Classes, Dataclasses, and Protocols）
用类封装状态和行为；优先清晰组合，谨慎使用深继承。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|定义类|`class Model: ...`|创建类对象；`Model()`才请求创建实例|
|初始化|`def __init__(self, ...): ...`|初始化实例状态；必须返回None，否则构造调用抛TypeError|
|对象表示|`def __repr__(self): ...`|返回调试字符串|
|属性访问器|`@property`|把无参方法暴露为只读或可控属性|
|类方法|`@classmethod`|首参为类，常用于替代构造器|
|静态方法|`@staticmethod`|不自动绑定实例或类|
|数据类|`@dataclass`|生成初始化、比较和表示等方法|
|冻结字段赋值|`@dataclass(frozen=True)`|普通字段赋值受限；内部列表等成员仍可能可变|
|抽象接口|`class P(Protocol): ...`|支持结构化静态类型检查|
|资源管理|`def __enter__ / __exit__`|支持 with 上下文管理|

### 参数与边界（Parameters and Boundaries）
- dataclass不默认校验字段类型；frozen阻止普通属性赋值，不递归冻结成员。
- Protocol主要服务静态结构检查，不等于运行时业务验证；共享类属性与实例属性须区分。

### 组合示例（Combined Example）
```python
from dataclasses import dataclass
@dataclass(frozen=True)
class Sample:
    name: str
    score: float

s = Sample("A", 0.95)
print(s.name, s.score)
# 期望输出:
# A 0.95
```
## 异常、上下文与模块（Exceptions, Contexts, and Modules）
异常表示无法按契约完成操作；捕获时应尽量具体。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|主动抛出|`raise ValueError('message')`|中断当前流程并携带异常|
|异常捕获|`try: ... except ValueError as exc: ...`|处理指定异常|
|退出时清理|`finally: ...`|正常或异常退出通常执行；强制终止进程不保证执行|
|异常链|`raise DomainError(...) from exc`|保留直接原因|
|断言|`assert condition, message`|失败抛 AssertionError；优化模式可移除|
|文件上下文|`with open(path, encoding='utf-8') as f`|离开块时关闭文件|
|自定义上下文|`@contextmanager`|把单生成器函数包装为上下文管理器|
|导入模块|`import package.module as alias`|绑定模块对象|
|脚本入口|`if __name__ == '__main__':`|作为主程序运行时进入，包括脚本或`python -m`|
|动态属性检查|`getattr(obj, name, default)`|返回属性或默认值|

### 参数与边界（Parameters and Boundaries）
- assert可能被优化模式移除，不用于外部输入或权限校验；在边界显式抛合适异常。
- finally不应以return覆盖原结果或异常；资源退出也可能失败，进程强制终止不保证清理。导入会执行尚未加载模块的顶层代码。

### 组合示例（Combined Example）
```python
def parse_positive(text: str) -> int:
    value = int(text)
    if value <= 0:
        raise ValueError("must be positive")
    return value

for raw in ["3", "0"]:
    try:
        print(parse_positive(raw))
    except ValueError as exc:
        print(type(exc).__name__)
# 期望输出:
# 3
# ValueError
```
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
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|对象、数据与资源]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|对象协议与组合设计]]
- [[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/01-换一台机器仍能运行：文件、Git与GPU环境#4. 路径对了，还要确认谁在执行 Python|Python环境与重建]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/00-Python数据表达与控制流知识笔记|Python数据表达与控制流]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python函数、资源与状态]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期|异常与资源生命周期]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python对象、数据与资源知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|Python对象协议与组合设计知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/文本模式与正则表达式/00-文本模式与正则表达式知识笔记|文本模式与正则表达式知识笔记]]
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与HTTP可靠通信知识笔记]]
## 官方参考（Official References）
- [Python 3 文档](https://docs.python.org/3/)
