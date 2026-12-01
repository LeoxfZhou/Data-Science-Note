---
title: Python对象、数据与资源知识笔记
note_role: knowledge_note
scope: 对象与函数、记录与模块、流式数据、异常与资源
version_scope: 普通示例Python3.9及以上；异常组示例需要3.11及以上
---
# Python对象、数据与资源知识笔记

本篇按概念整理Python程序怎样保存状态、传递数据和处理失败，可独立阅读。目标是能解释文本记录从内存对象到文件处理的合同，不是列出全部标准库API。

首次学习建议顺序：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/02-名字、对象与函数怎样共享状态|02-名字、对象与函数怎样共享状态]] → [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作|03-记录、模块与流式数据怎样协作]] → [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期|01-异常与资源生命周期]]。文件01保留既有异常专题路径；日常查阅从本篇对应概念进入即可。

## 1. 程序、名字与对象

**解释器 (Interpreter)** 执行Python程序，源码、解释器环境、编辑器与当前工作目录是不同对象。同一个`.py`文件可由不同解释器启动；遇到导入问题先确认`sys.executable`，而不是仅看版本号。Python源码默认UTF-8，缩进划分代码块；缩进合法也可能把语句放进错误的分支。`#`是注释，函数或类开头的字符串可以成为可读取的文档字符串。

**对象 (Object)** 具有身份、类型和值。类型决定支持的操作；名字通过**绑定 (Binding)** 引用对象。`b = a`通常只是多一条绑定，不自动复制a引用的数据。**重新绑定 (Rebinding)** 改变名字指向谁，**原地修改 (Mutation)** 改变既有对象的状态。

```python
a = ["退款"]
b = a
b.append("配送")
print(a)       # 输出: ['退款', '配送']
b = ["订单"]
print(a, b)    # 输出: ['退款', '配送'] ['订单']
print(a is b)  # 输出: False
```

`is`检查身份，`==`按类型的相等规则比较内容；相等列表可能是独立对象。判断None用`is None`，数值与文本内容比较用`==`。`id()`是身份整数，不能把具体实现里的地址或小整数缓存当业务合同。

列表、字典、集合可变；整数、字符串不可变。`+=`可能是原地操作，也可能产生新对象后改绑；例如列表扩展会影响别名，字符串拼接不会修改旧字符串。`del name`只解除当前名字，其他引用仍可让对象存活；内存回收不能替代文件和连接的显式清理。

推导与对象关系图：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/02-名字、对象与函数怎样共享状态#2. 少写一个方括号，为什么原数据也变了|02-名字、对象与函数怎样共享状态]]。

## 2. 容器、真值与数据表达

容器选择首先取决于数据关系：

| 类型 | 表达什么 | 关键条件 |
|---|---|---|
| `list` | 有顺序、可增删的记录序列 | 切片是浅复制，append原地修改并返回None |
| `tuple` | 位置固定的字段组合 | 固定的是引用序列，内部列表仍可变 |
| `dict` | 字段名或业务键到值的映射 | 键可哈希，插入顺序不等于按键排序 |
| `set` | 成员关系和去重 | 元素可哈希，不提供稳定的位置索引 |
| `str` | Unicode文本 | 不可变；清洗方法返回新字符串 |
| `None` | 明确约定的缺失或无结果状态 | 不等于空字符串、零或空列表 |

**可哈希 (Hashable)** 要求对象存续期间哈希稳定，相等对象具有相同哈希；哈希相同仍可能是冲突。包含列表的元组不能作字典键；自定义对象带可变属性不一定不可哈希，关键看其相等与哈希合同。不要修改参与键相等/哈希的状态后还期待旧查找可靠。

字典`mapping[key]`在键缺失时抛KeyError，适合必填字段；`get(key, default)`只在缺失时返回默认值，不写入；`setdefault`可能写入；`pop`移除并返回值。`in mapping`检查键，`keys/values/items`是随字典变化的视图。对可变容器遍历期间改大小需谨慎，宜明确构建新结果或遍历快照。

列表`append(x)`加入一个对象，`extend(xs)`逐项加入；`sort()`原地排序并返回None，`sorted()`返回新列表。排序的`key`只决定比较依据，不替换原元素；相同排序键保持原相对顺序。索引越界报错，普通切片边界可截断；左闭右开，步长不可为零。连续切片赋值可伸缩，非1步长的扩展切片必须逐位置等量替换。

**真值测试 (Truth Testing)** 将None、数值零、空容器等视为假；`"False"`是非空字符串，仍为真。`and/or`短路并返回实际求值的操作数，不保证返回bool。`value or default`会同时替换所有假值，不能代替“只在None时使用默认值”。

```python
values = ["a", "b", "c", "d"]
del values[1]    # 状态变化: ['a', 'c', 'd']
del values[1:3]
print(values)    # 输出: ['a']
print(bool("False"), "" or "默认")  # 输出: True 默认
```

数字文本必须按合同转换：`int("1")`得到整数，`int("1.2")`失败；`bool`是`int`的子类，编号等合同可能须排除布尔值。二进制浮点有表示误差，近似比较须明确容差；金额可用整数最小单位或明确的十进制表示。`strip(chars)`将参数视为两端可移除的字符集合，不是固定前后缀；`split`和`join`也不替代CSV解析器。

## 3. 复制与共享边界

**浅复制 (Shallow Copy)** 新建外层容器，内部仍引用原成员；**深复制 (Deep Copy)** 递归处理对象图，通常隔离更多嵌套数据，但不代表复制所有外部资源或取消所有共享。

```python
from copy import deepcopy
source = {"id": 1, "tags": []}
shallow = source.copy()
deep = deepcopy(source)
shallow["tags"].append("已检查")
print(source["tags"], deep["tags"])  # 输出: ['已检查'] []
print(shallow is source)             # 输出: False
print(shallow["tags"] is source["tags"])  # 输出: True
```

独立外层可以修改自己的字段绑定，却不能隔离共享子列表的原地修改。只需要隔离tags时，可显式复制该字段而不是盲目深复制整条记录。深复制可能成本高，对象还可定制复制行为；文件、连接等应按资源合同管理。共享有时正是需求，例如同一个缓存或统计状态，不能把“全部复制”当通用修复。

完整过程：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/02-名字、对象与函数怎样共享状态#3. 有了嵌套记录，复制到哪里才够|02-名字、对象与函数怎样共享状态]]。

## 4. 函数、参数与返回合同

**函数 (Function)** 是可调用对象，定义建立函数对象，调用才执行函数体。**形参 (Parameter)** 是定义中的名字，**实参 (Argument)** 是调用时传入的对象。调用为形参建立局部绑定，不自动复制实参，常称**对象共享传递 (Call by Sharing)**。

函数内改共享列表，调用者可见；只给局部参数重新赋值，不会改绑调用者名字。`return`结束当前函数并交回结果；无显式结果返回None。多个返回值通常是一个元组，再由调用方解包。

参数规则：`/`前仅位置，普通参数可位置或关键字，`*`后仅关键字；`*args`收集额外位置参数为元组，`**kwargs`收集额外关键字参数为字典。调用时`*iterable`、`**mapping`分别展开，关键字映射的键要符合参数名规则；重复赋值或缺少必需参数会失败。

```python
def combine(first, /, second=2, *, prefix="结果"):
    return f"{prefix}:{first + second}"
print(combine(1, second=3, prefix="合计"))  # 输出: 合计:4

def add(a, b, c):
    return a + b + c
print(add(*[1, 2, 3]))                 # 输出: 6
print(add(**{"a": 1, "b": 2, "c": 3}))  # 输出: 6
```

默认值在执行def时求值一次。`def collect(x, items=[])`中省略items的调用会重复使用那一个列表；需要每次独立时，用None作哨兵并在函数体创建列表。不能用`items = items or []`代替，因为那会换掉调用者显式传入的空列表。

**类型提示 (Type Hint)** 主要服务静态检查和阅读，默认不执行运行时校验。函数合同还要说明接受范围、是否修改输入、如何表达失败及资源归谁管理，不能只写参数类型。

调用与默认值时间线：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/02-名字、对象与函数怎样共享状态#4. 把清洗装进函数，输入会不会被复制|02-名字、对象与函数怎样共享状态]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/02-名字、对象与函数怎样共享状态#5. 为什么第二次调用看见了第一次的数据|02-名字、对象与函数怎样共享状态]]。


### 参数展开仍要遵守目标函数的签名

```python
def add(x, y, z):
    return x + y + z

print(add(*[1, 2, 3]))
print(add(**{"x": 1, "y": 2, "z": 3}))
# 期望输出:
# 6
# 6
```

星号展开改变的是实参的提供方式，不是打印内容。第一行相当于`add(1, 2, 3)`，第二行相当于`add(x=1, y=2, z=3)`，二者计算并返回6。函数调用的`**`键必须是字符串；能否接受某个键由签名及`**kwargs`决定，不宜简单说每个键都必须是合法源码标识符。

普通位置实参不能写在显式关键字实参之后，但`*iterable`展开有专门语法规则，例如`add(z=3, *[1, 2])`仍可按签名提供x、y。不要把这个例外当作推荐排版；通常按位置、展开、关键字的清晰顺序书写。重复提供同一参数，例如`add(1, x=2, y=3, z=4)`，会抛出TypeError，函数体尚未开始。

## 5. 作用域、闭包与装饰器

**命名空间 (Namespace)** 是名字到对象的映射，**作用域 (Scope)** 规定名字可见范围。普通嵌套函数常按LEGB查找：当前局部、外层函数、模块全局、内置名称。函数内存在赋值时，相应名字通常被认定为局部；先读未绑定的局部名字会出现UnboundLocalError。

**闭包 (Closure)** 让内部函数保留访问外层函数绑定的能力；外层返回后，仍被引用的必要状态可继续使用。它不冻结全部值、不复制全部外层变量；函数也不必等外层返回后才算闭包。读取模块全局变量与捕获外层函数绑定不同。

```python
def counter_factory():
    count = 0
    def increment():
        nonlocal count
        count += 1
        return count
    def reset():
        nonlocal count
        count = 0
    return increment, reset

counter, reset = counter_factory()
print(counter(), counter())  # 输出: 1 2
reset()
print(counter())             # 输出: 1，共享的count被重置后再加1。
callbacks = [lambda: i for i in range(3)]
fixed = [lambda value=i: value for i in range(3)]
print([f() for f in callbacks])  # 输出: [2, 2, 2]
print([f() for f in fixed])      # 输出: [0, 1, 2]
```

`nonlocal`用于重新绑定最近的已有外层非全局名字；`global`指定模块全局名字。原地append外层列表不需要重新绑定该名字。二者都不提供并发同步。

**迟绑定 (Late Binding)** 意味着回调执行时读取共享变量当时的值；循环创建函数不会自动保存每轮快照。默认参数可在定义时保存当时的对象，但可变默认值仍是引用。长期持有闭包可能留住大对象，是否泄漏要看状态是否仍有业务用途及谁持有引用。

**装饰器 (Decorator)** 接收被装饰对象并返回替代对象。常见函数包装等价于`f = decorate(f)`；`@outer`叠在`@inner`之上时，应用顺序为`outer(inner(f))`。普通逐层调用的包装器运行时先进入外层，但装饰器具体行为仍由实现决定。

包装器用`*args/**kwargs`转发，返回原结果，按合同保留或转换异常。漏return会让结果变None；只打印异常可能把失败隐藏。`functools.wraps`保留名字、文档等元信息及`__wrapped__`，不负责修复业务合同。完整示例见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/02-名字、对象与函数怎样共享状态#7. 多个处理函数都要记录调用，怎样包一层|02-名字、对象与函数怎样共享状态]]。

### 包装器的计时范围

`time.perf_counter()`适合用两次读数之差测经过时间，包含等待时间，不等于CPU实际工作时间；起点数值本身不是日期。计时前先确定“完成”的含义：

|被包装的调用|直接调用得到什么|要观察的完成边界|
|---|---|---|
|普通同步函数|返回值，或抛出异常|调用返回或异常传播|
|普通`async def`协程函数|协程对象，函数体尚未因此运行|异步包装器中`await func(...)`结束|
|生成器函数|生成器对象，尚未开始取值|消费到耗尽，或明确记录提前终止|

因此在`result = func(...)`前后计时只覆盖这次调用；它不会自动等待协程，也不会自动消费生成器。对生成器围绕整个消费循环计时，会连同消费者处理、等待和暂停一起计入；若只累计每次取下一项的时间，测的又是另一种指标。不能为“测完整耗时”直接改成`list(...)`而破坏流式内存合同。计时放在`finally`可记录正常返回和异常退出，但日志应叫“结束/经过时间”，不能一律叫“成功”；计时或日志本身也不应掩盖原异常。

依据：[经过时间时钟](https://docs.python.org/3/library/time.html#time.perf_counter)、[协程的调用与等待](https://docs.python.org/3/library/asyncio-task.html#coroutines)。

## 6. 类、数据建模与校验

**类 (Class)** 定义一类对象的状态和行为，**实例 (Instance)** 保存具体实体状态。实例方法访问实例时绑定它，`obj.method(x)`通常将obj作为self交给类中的函数。`self`是惯例名称；`__new__`创建实例，`__init__`初始化已创建实例并应返回None。

类属性适合真正共享的数据；每个对象的可变状态宜在初始化中创建实例属性。把`tags=[]`放类体，会让未遮蔽该属性的实例共享一个列表。实例普通赋值建立自己的属性，不一定修改类上同名属性；property等属性协议可以改变访问行为。

**数据类 (Data Class)** 适合字段记录，自动生成初始化、展示和比较等样板方法；它不会根据类型注解自动校验输入。可变默认值使用工厂，验证放明确入口或`__post_init__`：

```python
from dataclasses import dataclass, field

@dataclass
class Document:
    id: int
    text: str
    tags: list[str] = field(default_factory=list)
    def __post_init__(self):
        if type(self.id) is not int or self.id <= 0:
            raise ValueError("id必须是正整数")
        if not isinstance(self.text, str) or not self.text.strip():
            raise ValueError("text必须是非空字符串")

first = Document(1, "退款政策")
second = Document(2, "配送政策")
first.tags.append("已检查")
print(second.tags)  # 输出: []
try:
    Document(True, "退款政策")
except ValueError as error:
    print(error)  # 输出: id必须是正整数
```

`frozen=True`限制普通字段赋值，不是深度不可变或安全隔离。`property`可集中计算或验证属性；单下划线是内部约定，双下划线名称改写减少意外覆盖，都不是保密机制。

实例方法接收self，类方法接收cls（适合备用构造器），静态方法不自动接收二者。`__len__`、`__iter__`等特殊方法让对象参与语言协议，必须满足非负长度、有效迭代器等合同，不是任意取一个双下划线名字即可。

继承应满足“子类能替代父类”，组合是持有可替换组件。`super()`按方法解析顺序继续查找，不简单等同于写死某个父类。数据处理函数无需状态时，普通函数常更清晰。`isinstance`考虑继承，精确type检查只在合同确实拒绝子类时使用。Protocol主要表达静态结构要求，ABC可限制未实现抽象接口的类实例化；两者都不替代输入内容和权限验证。

外部输入可由明确解析层或Pydantic等工具校验；类型转换是否允许要声明。整数编号合格，不代表记录属于当前用户。具体记录变化见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作#1. 先约定一条可用记录|03-记录、模块与流式数据怎样协作]]及[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作#2. 字段多起来以后，类替我们保存什么|03-记录、模块与流式数据怎样协作]]。

## 7. 模块、包与执行入口

**模块 (Module)** 是可导入的代码单元，普通py文件只是常见实现；**导入包 (Import Package)** 提供层级模块名，常规包通常有`__init__.py`，命名空间包可没有；**发行包 (Distribution Package)** 是安装与版本管理的项目，安装名可不同于导入名。

普通导入先检查`sys.modules`缓存，未命中时查找、创建模块、执行顶层代码，再绑定调用方名字。`import json`绑定模块，`from json import loads`绑定它的属性；不是复制另一文件的文本。普通重复导入通常复用模块，reload会再执行代码，但其他地方保存的旧引用不自动更新，不能当完整状态重置。

模块顶层应避免启动服务或长任务。`if __name__ == "__main__":`只保护它下面的入口代码，其他顶层语句导入时仍可能执行。`__all__`控制星号导入的公开表面，不是访问权限控制；显式导入更容易辨认来源。

包内相对导入依赖包上下文；`python -m 包.模块`与直接执行包内文件不同。导入失败依次核对解释器、安装/导入名、模块实际文件、搜索路径、同名遮蔽和包结构。不要用个人绝对路径追加sys.path掩盖问题。可运行入口示例见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作#8. 代码放进模块，为什么导入会执行东西|03-记录、模块与流式数据怎样协作]]。



普通模块首次加载可以拆成：检查`sys.modules`缓存 → 由查找器找到**模块规格 (Module Spec)** → 加载器准备模块对象 → 执行模块顶层代码 → 在导入方绑定名称。模块规格描述由谁、从哪里加载，不是模块源码本身。模块通常在执行顶层代码之前就登记到缓存，因此循环导入可能看见尚未初始化完整的模块，而不是等全部定义完成才看见它。命中缓存时通常不用重新执行以上加载步骤；自定义导入器与内建模块的细节不必等同普通.py文件。

这也解释了为什么“找到文件”还不等于“导入成功”：执行模块代码时仍可能因内部依赖或顶层异常失败。显式导入及别名便于追踪绑定，通常按标准库、第三方、本地模块组织；不要用星号导入掩盖名称来源。

### 名称绑定与模块状态要分开追踪

下面是两个文件的教学示意，不会在笔记阅读时创建文件。将它们放在同一可导入目录，并在一个新进程运行app.py，才能得到所述输出。

```python
# counter_state.py
print("加载模块")
count = 0
__all__ = ["count"]
# 状态变化: 首次加载执行print并建立count；__all__约定星号导入表面，不限制显式访问。
```

```python
# app.py，需要上面的counter_state.py
import counter_state as state
from counter_state import count
import counter_state as again

state.count += 1
print(state is again)
print(state.count, count)
# 期望输出（新进程首次运行）:
# 加载模块
# True
# 1 0
```

|名称|绑定对象|递增后的读取|
|---|---|---|
|state、again|同一个模块对象|两者读取模块count都是1|
|app中的count|导入时取得的整数0|仍为0|

`from ... import count`不是一个会实时跟随模块属性的别名窗口。若取得的对象是列表，原地修改仍可能通过共享引用被看见；这里的整数递增重新绑定模块属性，所以本地count不跟着改变。

`sys.modules`以完整模块名缓存对象。删除缓存项不销毁其他引用持有的对象，后续导入可能导致新旧状态并存。`importlib.reload(module)`重新执行模块代码并返回模块对象，通常保留模块字典；新代码没重新定义的旧名字可能留下，外部旧绑定和已有类实例不会自动升级，副作用也可能再次发生。它不是重置整套应用。模块自定义导入行为还可能使返回对象不同，应接住返回值，而不是把对象身份不变当普遍合同。

`__all__`是名称字符串列表，约定星号导入表面；普通模块未设置时通常排除下划线名字。包未声明时不会因星号导入就自动扫描全部子模块。普通显式导入与别名通常更利于定位来源，`__all__`和下划线均不提供访问控制。


### 查找模块与查找文件是两条不同路径

安装名可以是`scikit-learn`，导入名却是`sklearn`；发行包与导入包不要混为一谈。常规包的`__init__.py`在导入时也会执行，命名空间包则可能由多处目录共同组成。给包的初始化文件加上大量子模块导入，会把它们的副作用和依赖同时带进来。

`src`只是项目布局名称，不会自动进入sys.path；应把项目安装进正确解释器环境。`python -m my_project.model`按模块身份启动，使包内`from .data import ...`拥有包上下文；直接执行内部文件不保证这一点。安装和模块入口的完整骨架见[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/02-从脚本到可接手项目：分层、配置与运行合同#6. 从职责走到目录与启动，而不是把目录当作实现|02-从脚本到可接手项目：分层、配置与运行合同]]。

导入失败先看`sys.executable`、实际模块路径（普通文件模块可看`__file__`）、sys.path与同名遮蔽；内建模块或命名空间包不一定有普通文件路径。错误也可能来自目标模块内部的另一个依赖，不能看到ModuleNotFoundError就认定顶层包没安装。

找到模块不等于找到数据：`Path('data/input.csv')`仍按当前工作目录解析。包入口、解释器、安装位置与数据根目录应分别核对，不用临时追加私人绝对路径掩盖四种不同问题。

依据：[Python导入系统](https://docs.python.org/3/reference/import.html)、[reload的边界](https://docs.python.org/3/library/importlib.html#importlib.reload)。本例按语言规则推导，未启动独立进程或重新加载实际项目模块。

## 8. 路径、文件状态与写入边界

**相对路径 (Relative Path)** 按进程当前工作目录解释，未必相对脚本；**绝对路径 (Absolute Path)** 明确根起点。`Path.cwd()`查看工作目录，普通模块可用`Path(__file__).resolve().parent`定位自身，但Notebook不一定有__file__。

`Path`的`/`表达路径组合，name/stem/suffix提供末级名称等；exists不证明能读、类型正确或权限合格。用户输入含绝对路径、父目录或符号链接时可能逃出预期根目录；校验应在受保护操作之前，字符串startswith不能证明目录从属，检查后使用前的竞态也须按威胁模型处理。

文本模式在字节与字符串间编码/解码；二进制模式操作bytes，图片和模型文件不能随便解码。模式`r`读取、`w`截断写、`a`追加、`x`只创建新文件；`+`增加读写能力，不取消主模式的截断/追加含义。文本指定编码，CSV还需要newline约定。

文件对象保存打开状态和当前位置。read/readline会推进位置，readlines会收集剩余行；writelines不会自动添加换行。文本tell返回用于恢复位置的值，不普遍等于字符数；seek受文本流规则限制。close后继续读取通常失败。

with负责作用域退出，不能防错误路径或误覆盖。关键写入可先在目标同文件系统写完临时文件，再原子替换目标；跨文件系统替换可能失败。flush只把Python缓冲交给操作系统，严格持久化还涉及fsync、目录同步与存储条件。单文件替换不等于多文件事务；原子性、持久性、权限与并发冲突必须分别考虑。

真实临时文件例子：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作#6. 换成真实文件，谁负责关门|03-记录、模块与流式数据怎样协作]]。


### 文件位置怎样随读取变化

```python
from io import StringIO

with StringIO("hello\nworld") as stream:
    print(repr(stream.read(5)))
    print(repr(stream.readline()))
    print(repr(stream.read()))
    print(repr(stream.read()))
    stream.seek(0)
    print(repr(stream.readline()))
print(stream.closed)
# 期望输出:
# 'hello'
# '\n'
# 'world'
# ''
# 'hello\n'
# True
```

|动作|之前位置|读出的内容|之后位置（本StringIO例子）|
|---|---:|---|---:|
|read(5)|0|hello|5|
|readline()|5|换行符|6|
|read()|6|world|11|
|再次read()|11|空字符串，表示已到末尾|11|
|seek(0)后readline()|0|hello及其换行|6|

`repr`让换行以转义形式显示，避免把输出中的空白误判为没读到东西。这里StringIO的位置可直观看作字符位置，但磁盘文本流的tell值可能是编码与换行状态的定位标记，不能普遍当作字符数或UTF-8字节偏移。可靠的文本定位通常使用seek(0)，或把先前tell得到的标记传回seek；不要任意对标记加减。

read(size)在文本流按字符、二进制流按字节读取；readlines收集剩余行，文件迭代通常逐行供给。write返回字符数或字节数，不等于持久化证明；writelines不会替各项补换行。关闭之后再读写通常抛ValueError，with退出时也可能遇到刷新/关闭失败，不能把“请求清理”写成任意环境下必定成功。


### 路径操作分别改变什么

|操作|得到什么或改变什么|前提与边界|
|---|---|---|
|`Path.cwd()`|当前工作目录|不等于模块目录|
|`p.name / p.stem / p.suffix / p.suffixes`|末级名、主名、末后缀、后缀列表|后缀不证明真实文件格式|
|`p.iterdir()`|当前目录条目的迭代器|不保证排序，可能遇到权限或并发变化|
|`p.glob('*.csv')`|按模式匹配条目|此模式不递归；glob也能使用含子目录或双星号的模式|
|`p.rglob('*.csv')`|递归寻找匹配项|符号链接遍历规则需看版本和参数；匹配名不保证是普通文件|
|`p.mkdir(parents=True, exist_ok=True)`|创建目录和缺失父目录|目标已是文件或权限不足仍会失败|
|`p.read_text(encoding='utf-8')`|解码完整文件为str|会把全文放进内存，解码可失败|
|`p.read_bytes()`|完整bytes|不应无条件用于巨大文件|
|`p.write_text(...) / p.write_bytes(...)`|写入并返回数量|会覆盖既有文件；不是只因存在就拒绝|

路径组合可用`root / 'data' / 'input.csv'`；不能把它视为安全拼接，因为右侧绝对路径或父目录仍需验证。模块位置可用普通文件模块的`__file__`定位，Notebook不保证存在。`exists`只是当前观测，不能代替打开时处理类型、权限和竞态。

旧代码中的os.getcwd/listdir/makedirs分别可对应cwd/iterdir/mkdir；basename、dirname、splitext和join分别对应name、parent、stem/suffix及路径组合，但不要忽略返回类型、空路径和平台语义差异。`shutil.copy2`复制文件并尽力保留元数据，不保证复制所有权限或平台信息；`shutil.move`可能跨文件系统退化为复制后删除，不能当成原子替换。这里只解释API，不对真实目录执行移动或清理。

文本I/O在磁盘字节与str间编码解码，二进制I/O保持bytes。`'第一行\n第二行\n'`包含8个字符，但UTF-8字节数不是8。模型、图片等应保持二进制；大文件复制可使用`shutil.copyfileobj`或合适的复制API，避免一次read_bytes收集全文。TemporaryDirectory可以约束教学副作用，但其自动清理不适用于Vault资料的废纸篓生命周期。


### 原子替换与持久化不是同一保证

**原子替换 (Atomic Replacement)** 关注目标名字切换时不暴露“只写一半的新文件”；**持久性 (Durability)** 关注崩溃或断电后数据是否仍能恢复。对支持原子替换的文件系统，成功替换让新打开该路径的读者取得新文件；已经打开旧文件的读者可能继续读旧对象，并不会自动切换到新内容。

写入关键配置时，不要先用`w`截断正式目标。先完成编码，在目标目录创建独立临时文件，写完并关闭，再替换目标。下面是基本调用方式，不是完整的持久化或并发事务实现。

```python
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile


def replace_json(target: Path, data: object) -> None:
    # 教学约定：父目录已存在且可信，允许替换目标；不提供并发更新合并。
    target = target.absolute()
    # 先编码：不可序列化或非有限数值会在创建临时文件之前失败。
    text = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=target.parent,
        prefix="." + target.name + ".", suffix=".tmp", delete=False,
    ) as stream:
        temporary = Path(stream.name)
        stream.write(text)
        stream.flush()  # Python缓冲 → 操作系统；本例没有请求fsync。
    # 先关闭再替换，避免依赖平台对打开中的临时文件的不同处理。
    os.replace(temporary, target)
    # 状态变化：成功后target指向完整新文件，temporary原路径不再存在。

# 结果：仅定义函数，没有实际写文件。
# 若在独立练习目录调用replace_json(Path("config.json"), {"ready": True})，
# 成功后json.loads(Path("config.json").read_text(encoding="utf-8"))为{'ready': True}。
# 写入、关闭或替换失败会抛异常；已创建的临时文件可能保留，不能视作成功。
```

本例明确省略失败临时文件的自动清理，以保留失败现场，也避免用清理异常盖住原始错误。生产工具应记录本次创建的精确路径并按保留策略清理，不能扫描删除所有`.tmp`；Vault中的资料清理仍必须遵守废纸篓规则。临时文件可能含敏感内容，需限制目录访问和保留期限。本函数没有被实际调用验证。

`NamedTemporaryFile`在指定目录创建独立名字，`delete=False`使关闭后仍能替换；它解决共用临时名的问题，不锁住最终目标。两个写入者分别替换同一个目标，仍可能后写覆盖先写；“读取旧值→修改→替换”也可能丢失更新，需要锁、版本冲突检测或事务存储等另外的协调机制。

`os.replace`允许覆盖已有目标，前提是权限、类型和文件系统支持；跨文件系统可能失败。同目录临时文件有利于满足同文件系统要求，但不能保证替换一定成功。新路径对应的是临时文件的元数据，旧目标的权限、所有者或其他属性不会自动完整继承；确需保留时应在替换前按平台策略处理。父目录必须可信，目标路径验证和并发路径替换风险不能靠随机名字解决。

|要求|对应动作|尚未保证什么|
|---|---|---|
|不因编码失败破坏旧目标|先json.dumps，再创建临时文件|内存占用随全文大小增长|
|不让两个写入者共用临时文件|安全创建独立临时名|最终目标仍可能相互覆盖|
|不暴露半份新目标|同文件系统支持的原子替换|多文件一致性、并发读改写隔离|
|Python缓冲已提交给操作系统|flush，关闭也会尝试刷新|断电持久性|
|请求文件数据同步|flush后按需os.fsync(stream.fileno())|目标目录项的持久性和所有存储设备的保证|
|要求崩溃后名称切换也可恢复|按平台/文件系统设计目录同步与恢复协议|不是统一跨平台调用即可证明|

更严格流程通常要在替换前同步临时文件，并在替换后处理目标目录的同步；目录同步能力和失败语义需按平台确认。不能在替换后的同步失败时声称“旧目标一定没变”，此时新文件可能已可见。具体接口见[os.replace](https://docs.python.org/3/library/os.html#os.replace)与[临时文件](https://docs.python.org/3/library/tempfile.html#tempfile.NamedTemporaryFile)。


### 路径从属检查与打开时的边界

先验证目标再打开，可以阻止已知越界访问；但路径验证不是授权系统，也不是锁。下面展示可信、无恶意并发目录中的读取前检查。

```python
from pathlib import Path


def csv_path_under(root: Path, relative_name: str) -> Path:
    # 前提：数据目录可信，没有不可信进程并发替换目录或符号链接。
    base = root.resolve(strict=True)
    if not base.is_dir():
        raise ValueError("数据根目录必须是目录")
    name = Path(relative_name)
    if name.is_absolute() or name.drive or name.root:
        raise ValueError("只接受相对路径")
    candidate = (base / name).resolve(strict=True)
    if not candidate.is_relative_to(base):  # Python 3.9+
        raise ValueError("文件超出数据目录")
    if candidate.suffix.lower() != ".csv" or not candidate.is_file():
        raise ValueError("需要现有的CSV文件")
    return candidate

# 结果：定义路径验证函数，尚未调用或打开数据文件。
# 假设可信根目录为/data且/data/scores.csv存在，输入scores.csv返回该完整路径。
# 越界路径被拒绝；不存在的路径会在strict=True解析时抛FileNotFoundError。
```

`is_relative_to`自身只比较路径结构，不访问磁盘，也不会替你解析`..`；因此这里先resolve。`strict=True`要求解析路径存在，适合读取已有文件，不能照搬成创建新目标的流程。这里主动拒绝绝对路径，是本函数的输入合同；仅检查解析后的从属关系，也可以接受根目录内的绝对路径，但那是另一种合同。路径不负责解码URL或压缩包文件名，上游若有解码/规范化步骤，必须在确定最终路径之前完成。

**检查后使用竞态 (Time-of-check to time-of-use, TOCTOU)** 指检查与实际使用之间对象发生变化。例如检查时`/data/incoming`是普通目录，打开前被另一进程换成指向外部的符号链接，即使此前resolve结果在/data内，随后按名字open也可能访问另一对象。`is_file`和`exists`同样只是当时观测。可信目录权限、基于目录句柄的相对打开及平台的链接限制等需要按威胁模型设计；单独加一次resolve或“不跟随末级链接”不能证明整条父路径安全。

后缀检查只是输入约定，不能证明文件内容是CSV，也不验证大小、字段、授权或读取权限。Windows驱动器、根路径和保留名称等按运行平台处理，不能把POSIX字符串规则当跨平台安全解析器。打开与读取仍可能因权限、文件消失或解码失败而抛异常，不能捕获后伪装成空数据。依据：[pathlib路径关系](https://docs.python.org/3/library/pathlib.html#pathlib.PurePath.is_relative_to)。

## 9. JSON、JSONL、CSV与记录合同

**JSON (JavaScript Object Notation)** 描述一个结构化值；**JSON Lines (JSONL)** 每物理行一个JSON值；**CSV (Comma-Separated Values)** 描述带引号/分隔/换行规则的表格。文件后缀不会自动把字节变成字典。

| 格式 | 读取动作 | 常见失败边界 |
|---|---|---|
| JSON | `json.load(file)`或`loads(text)` | 语法成功后还须检查顶层类型和字段 |
| JSONL | 对每行`loads`，按业务决定停止或隔离坏行 | null也是合法值；空行不是JSON记录；单行可能过大 |
| CSV | `csv.DictReader`等解析器 | 默认字段为字符串，带引号字段可含逗号/换行 |

JSON的dump/load针对文件对象，dumps/loads针对字符串。元组通常读回列表，自定义对象需转换；默认解析器可能接受扩展数值、重复键保留后者，严格合同须另行限制。JSONL写回每条独立dumps再补换行，不用indent拆散一条记录；正文内部换行应由JSON转义。CSV不能直接split逗号，真实文件通常用newline=""打开，字段转换和空值约定由业务负责。

处理链应明确：字节解码 → 格式解析 → 字段校验 → 按规则转换 → 产出或隔离 → 下游使用。清洗保留来源/版本等额外信息，不默认删内部换行；保留编号不等于已去重，字段合格不等于来源可信或访问获授权。

```python
import json
record = {"id": 1, "text": "第一行\n第二行"}
line = json.dumps(record, ensure_ascii=False) + "\n"
print(len(line.splitlines()))  # 输出: 1
print(json.loads(line)["text"] == record["text"])  # 输出: True
```

带坏行、正整数编号和额外字段保留的完整实现见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作#4. 多条记录怎样逐行进入程序|03-记录、模块与流式数据怎样协作]]。其合同是隔离格式/字段错误继续，但读取和解码错误不会被伪装为普通坏记录。


### CSV记录编号、物理行号与字段合同

带引号的字段可以包含换行。一条记录跨两行时，enumerate(reader, start=2)只是在数记录并加一，并没有计算源文件行号。诊断应分别保存逻辑记录序号和解析器已读取的物理行位置。

```python
import csv
import math
from io import StringIO


def read_scores(stream):
    reader = csv.DictReader(stream, strict=True)
    # 本例明确只收这两个表头，避免重复列名或缺列被字典映射隐藏。
    if reader.fieldnames != ["name", "score"]:
        raise ValueError("表头必须按顺序为name,score")
    result = []
    for record_number, row in enumerate(reader, start=1):
        location = f"记录{record_number}（截至物理行{reader.line_num}）"
        if None in row or row["name"] is None or row["score"] is None:
            raise ValueError(location + ": 列数不匹配")
        name = row["name"].strip()
        try:
            score = float(row["score"])
        except ValueError as error:
            raise ValueError(location + ": score不是数值") from error
        if not name or not math.isfinite(score) or not 0 <= score <= 1:
            raise ValueError(location + ": 需要非空姓名和0到1的有限分数")
        result.append({"name": name, "score": score})
    return result

source = 'name,score\n"Ada\nLovelace",0.9\nLin,0.8\n'
with StringIO(source, newline="") as stream:
    print(read_scores(stream))
# 期望输出（按CSV解析规则推导，非运行记录）:
# [{'name': 'Ada\nLovelace', 'score': 0.9}, {'name': 'Lin', 'score': 0.8}]
```

`DictReader`默认将字段读成字符串；多出的字段放在默认键None下，缺失字段默认填None，所以例子在float之前检查列数。先检查精确表头也会拒绝重复列名；这是一份刻意严格的成绩合同，不是所有CSV必须遵守的格式。姓名内部换行保留，strip只去两端空白。`float('nan')`可以成功，所以“能转浮点”还不等于有限的合法成绩。

`strict=True`使解析器对某些坏格式抛`csv.Error`，不替代业务字段校验。此例遇错即停，不返回已经积累的部分结果；文件I/O、解码错误和csv.Error直接传播。结果列表占用与记录数相关的内存，大文件可另设计逐条消费与失败隔离合同，不能一面承诺全批成功一面提前公开部分记录。

物理行号来自按行提供文本的文件或StringIO；若自定义迭代器把多行塞成一个元素，不能照抄这种定位含义。`reader.line_num`表示截至当前读取的源行数，不是当前记录起始行；空白行和跨行字段会使记录序号与物理行号继续分离。依据：[CSV行号定义](https://docs.python.org/3/library/csv.html#csv.csvreader.line_num)。


### 写出CSV时由谁决定列和引号

`DictWriter`需要显式列顺序，`writeheader()`写表头，`writerows()`依次写记录。不能把字典直接转成字符串，也不能手动用逗号拼字段；否则姓名或正文中的逗号、引号、换行会破坏列边界。

```python
import csv
from io import StringIO

with StringIO(newline="") as output:
    writer = csv.DictWriter(output, fieldnames=["name", "score"])
    writer.writeheader()
    writer.writerows([{"name": "Ada, Jr.", "score": 0.9}])
    output.seek(0)
    print(next(csv.DictReader(output)))
# 期望输出（按API规则推导）: {'name': 'Ada, Jr.', 'score': '0.9'}
```

写出时，解析器所需的引号由writer处理；读回时逗号仍属于姓名，分数则成为字符串。默认情况下，额外字典键会触发ValueError，缺少列会使用restval（默认空字符串）；如选择extrasaction='ignore'会丢弃额外字段，不能当无损保存。None通常写为空字段，不会自动与原来的空字符串区分；需要保留空值语义时先约定编码。真实文件同样使用newline=""及明确编码，打开模式仍由调用者负责。

## 10. 迭代、生成器与流式内存

**可迭代对象 (Iterable)** 能提供迭代器；**迭代器 (Iterator)** 保存遍历进度，iter(iterator)返回自身，next取得下一项，耗尽以StopIteration结束。列表可提供新的迭代器，同一个已耗尽迭代器不会自行复位。for完成取迭代器、取值和识别结束。

迭代器不必读取一个预先存在的容器，也可以在`__next__()`里计算下一项。比如仅保存计数i和上限n，每次取值返回i²再令i加1，到n时抛StopIteration；这是一种按需计算的自定义迭代器，不含yield。惰性描述何时计算，不是生成器独占的能力；迭代器也可能包装已全部载入的数据，不能只看协议就判断内存占用。

**生成器 (Generator)** 是通过yield等机制实现的迭代器：调用生成器函数先创建对象，开始迭代才进入函数体；yield交出值并保存执行位置、局部状态，下一次再继续。因此函数体里的参数校验也可能推迟到第一次取值。

```python
def words():
    print("开始取值")
    yield "退款"
    yield "配送"

stream = words()
print("已创建")
print(next(stream))
print(list(stream))
print(next(stream, "结束"))
# 期望输出:
# 已创建
# 开始取值
# 退款
# ['配送']
# 结束
```

next(iterator, default)在耗尽时返回默认值。生成器表达式按需计算逐项结果，但最外层可迭代表达式的求值发生在创建时；列表推导式立即收集完整列表。send可把值送入暂停的yield表达式，首次启动只接受None或next；close请求结束。生成器内部不应主动raise StopIteration模拟正常结束，使用return结束。

**流式处理 (Streaming)** 避免预收集所有中间结果，但内存取决于上游输入、单条大小、生成器状态与下游缓冲。list(generator)、无限累积错误或预读全文件都会增加峰值。break不保证任意迭代器资源已经关闭；让外层with包住整个消费过程，或显式约定关闭职责。异步生成器需async for等异步协议，普通yield不保证网络即时交付。

完整执行状态见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/03-记录、模块与流式数据怎样协作#5. 为什么第二遍遍历没有数据|03-记录、模块与流式数据怎样协作]]。


### 向暂停点送值，以及明确结束它

`send(value)`恢复生成器，把value作为当前暂停的`yield`表达式的结果，再执行到下一个yield或结束。它返回下一次交出的值，不是简单把输入原样返回。刚创建的生成器还没有接收值的位置，只能用next或send(None)启动；首个非None发送会抛TypeError。

```python
def accumulator():
    total = 0
    try:
        while True:
            value = yield total
            if value is None:
                return total
            total += value
    finally:
        print("结束累积")

generator = accumulator()
print(next(generator))
print(generator.send(5))
print(generator.send(3))
generator.close()
# 期望输出:
# 0
# 5
# 8
# 结束累积
# 状态变化: close之后生成器已关闭，再next会抛StopIteration。
```

`return total`结束生成器，返回值通过本次恢复调用抛出的`StopIteration.value`传出；for会把它当作结束，不会自动将这个返回值当成最后一条记录。这里用None作为结束信号，因此启动之后调用next（等价于发送None）也会走结束分支。哨兵选择必须属于接口契约。

`close()`在暂停点引入GeneratorExit，使已进入的try/finally获得清理机会；不是把函数从头再跑一遍，也不回滚已发生的写入。未启动生成器的close不会先执行函数体来进入finally。若生成器在关闭处理时仍yield，会引发RuntimeError；其他清理异常也可能向外传播。不要把close简单理解为永远成功且没有异常。它的返回值存在版本差异，本例不依赖该返回值。


### 逐批产出仍然需要明确输入合同

```python
def read_batches(items, batch_size):
    if batch_size <= 0:
        raise ValueError("batch_size必须大于0")
    for start in range(0, len(items), batch_size):
        yield items[start:start + batch_size]

print(list(read_batches([1, 2, 3, 4, 5], 2)))
# 输出: [[1, 2], [3, 4], [5]]
```

本例要求items支持len与切片，batch_size是正整数；它不是接收任意无穷迭代器的通用分批器。最后一批可以不足两项。参数检查在首次迭代时发生，切片为列表时每批得到新的外层列表，但内部可变成员仍可能共享；最后的list仅为展示全部结果，会把所有批次收集进内存。

## 11. 异常、原因链与诊断责任

**异常 (Exception)** 表示操作无法按正常合同完成；未处理时沿调用链传播，不会自动撤回此前副作用。**回溯 (Traceback)** 给出调用位置，最后类型/消息说明失败方式；先定位失败操作，再追踪坏输入来源，不要只在报错行吞异常。必要时用调试器看栈与局部变量，交互断点不放无人值守批处理。

语法错误通常在解析阶段发生；运行中的导入、compile/eval/exec也可触发SyntaxError，不是绝对不可捕获。常见类型分工：TypeError为类型/操作不支持，ValueError为值或格式不合要求，KeyError/IndexError为键/位置缺失，AttributeError为属性缺失，OSError涵盖文件系统问题，UnicodeDecodeError为文本解码失败。ModuleNotFoundError还可能来自环境或遮蔽，不能一律等同未安装。

普通业务异常通常继承Exception；KeyboardInterrupt和SystemExit属于更上层BaseException，裸except捕获范围更大，可能拦住退出。先具体子类再一般父类；当前层只能在知道安全恢复、需要转换领域含义或负责最终报告时处理，否则让错误传播。

| 结构 | 负责什么 |
|---|---|
| try | 可能失败的最小操作；异常后跳过其剩余语句 |
| except | 第一个匹配类型的处理器；捕获不等于已经修复 |
| else | try正常走完后的操作；return等提前离开不会执行它 |
| finally | 离开结构时的清理；不宜用return改写结果或吞错 |

except或else里的新异常不会被同一个try前面的处理器重新捕获。finally中的跳出控制流可能覆盖返回或抑制异常；CPython3.14对跳出finally的return/break/continue发出SyntaxWarning，其他实现可更严格，不能概括为“finally内部所有循环break都禁止”。[版本规则](https://peps.python.org/pep-0765/)

**异常链 (Exception Chaining)** 保留领域错误与底层原因：

```python
import json
class RecordError(ValueError):
    pass

def parse_record(text):
    try:
        return json.loads(text)
    except json.JSONDecodeError as error:
        raise RecordError("记录不是合法JSON") from error

try:
    parse_record("{broken}")
except RecordError as error:
    print(type(error.__cause__).__name__)  # 输出: JSONDecodeError
```

`raise ... from error`显式设置原因；处理异常时再抛另一异常通常留下隐式上下文；`from None`抑制默认展示，不抹掉全部历史。裸raise重抛正在处理的异常，无活动异常时失败。自定义异常用于稳定的恢复分类，可带行号等结构字段，别要求上层解析错误消息。通用解析函数不自行退出进程，退出由CLI等边界决定。

日志通常在掌握请求/业务上下文的边界记录一次。logger.exception或error(..., exc_info=True)可带当前回溯；不要层层重复打印，也不要向外暴露令牌、完整隐私内容或内部堆栈。流程展开见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期#5. 上层想听懂失败，底层原因又不能丢|01-异常与资源生命周期]]。

## 12. 资源、断言、警告与多个失败

**上下文管理器 (Context Manager)** 用enter/exit协议管理作用域。进入成功后，退出调用`__exit__`；块内异常会传给它，返回真值可抑制异常。文件上下文通常只关闭文件，不吞掉解析失败。enter本身失败时，该对象的exit不会替它清理进入过程中取得的资源。

`contextlib.contextmanager`把恰好yield一次的生成器包装为上下文管理器：yield前进入，with块运行，随后恢复清理。仅捕获打印而不重抛可能意外抑制失败。强制终止、断电或清理本身失败超出正常控制流保证，with也不自动回滚外部副作用。

```python
from contextlib import contextmanager
from io import StringIO

@contextmanager
def text_source(text):
    stream = StringIO(text)
    try:
        yield stream
    finally:
        stream.close()

try:
    with text_source("many") as stream:
        int(stream.read())
except ValueError:
    print(stream.closed)  # 输出: True，清理后原失败仍传播。
```

**断言 (Assertion)** 检查开发者认为应成立的内部不变量，python -O可移除assert；必要计算、权限和外部输入校验不能藏在其中。输入错误用显式raise，并注意bool、NaN/无穷及边界；转换成功不代表值满足业务范围。

**警告 (Warning)** 表示仍可能继续但有风险或迁移要求。warnings.warn的过滤器可隐藏、重复显示或升级为异常；它不能替代授权失败。stacklevel可将位置指向调用方，catch_warnings可限定过滤作用域。

**异常组 (Exception Group)** 用一个结构保留多个错误，避免只留下最后一个；可来自批处理，不一定实际并发。Python3.11起支持ExceptionGroup和except*：

```python
# 需要Python3.11及以上；固定错误列表，不启动并发任务。
try:
    raise ExceptionGroup("导入失败", [ValueError("格式"), OSError("读取")])
except* ValueError as group:
    print("格式", len(group.exceptions))
except* OSError as group:
    print("读取", len(group.exceptions))
# 期望输出:
# 格式 1
# 读取 1
```

普通except匹配整次异常并选择一个处理器，except*处理匹配子组，可触发多个处理器；未匹配部分继续传播，子组可能嵌套，不能把exceptions长度当所有叶子数。同一个try不能混用except和except*。ExceptionGroup包含Exception；BaseExceptionGroup可容纳更一般的BaseException，仍不可为了方便吞掉退出/取消。TaskGroup还涉及取消其他任务，不保证每个任务都运行到失败。

资源与多失败的完整例子：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期#4. 文件已经打开了：清理不等于吞掉异常|01-异常与资源生命周期]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期#7. 一次操作里有多个失败：保留异常组|01-异常与资源生命周期]]。

## 13. 排错时先找哪一层

| 现象 | 先核对 |
|---|---|
| 修改副本却影响原数据 | 外层与内层身份、原地修改位置、复制深度 |
| 第二次调用出现旧数据 | 默认值创建时点、可变类属性、闭包或缓存持有者 |
| 回调都使用最后一个参数 | 是否共享循环绑定、是否需要定义时固定值 |
| 函数结果变None | 是否执行return、包装器是否转交结果 |
| 类型注解正确但数据不合格 | 有没有实际校验、是否允许转换、业务/权限条件 |
| 再遍历没有结果 | 迭代器位置和上游可重读性 |
| 文件读取失败或内容被清空 | 工作目录、路径、模式、编码和第一次副作用 |
| JSON可解析但处理失败 | 顶层类型、字段合同、后续去重/权限 |
| 异常“消失”却继续出错 | 宽泛捕获、finally返回、exit或contextmanager是否抑制 |
| with退出仍有错误 | 清理不等于业务成功，检查原始原因链及清理自身失败 |

这张表用于恢复检查顺序，不替代前文机制。对一条记录至少能说明输入对象、允许变化、输出、失败位置和资源责任，才算掌握本篇知识线。

## 深入入口与范围

本篇覆盖Python对象、函数、记录、模块、文件流、异常和资源的核心链。完整环境构建/测试见[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/02-从脚本到可接手项目：分层、配置与运行合同|02-从脚本到可接手项目：分层、配置与运行合同]]；并发收尾见[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾|01-Python并发：任务、共享状态与收尾]]。

完整语法仍见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/00-Python数据表达与控制流知识笔记]]；对象协议、动态属性与组合继承见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|00-Python对象协议与组合设计知识笔记]]；正则见[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/文本模式与正则表达式/00-文本模式与正则表达式知识笔记|00-文本模式与正则表达式知识笔记]]。这些是深入入口，不是读懂本篇的额外前提。

官方依据：[作用域](https://docs.python.org/3/reference/executionmodel.html)、[复制](https://docs.python.org/3/library/copy.html)、[数据类](https://docs.python.org/3.9/library/dataclasses.html)、[JSON](https://docs.python.org/3.9/library/json.html)、[CSV](https://docs.python.org/3.9/library/csv.html)、[with协议](https://docs.python.org/3.13/reference/compound_stmts.html#the-with-statement)、[异常与原因链](https://docs.python.org/3.13/library/exceptions.html)。

生成器方法依据：[Python生成器表达式与恢复规则](https://docs.python.org/3/reference/expressions.html#yield-expressions)。本节新增输出按状态推导，未声明逐块运行。
