# Python对象协议与组合设计知识笔记

以下代码是按所述输入推导的教学结果，不表示逐段在本机实测。基础语法按Python 3.9+；示例不训练模型、不发送通知。对象内部约定不等于安全隔离，类型注解也不会自动校验输入。

- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|Python对象协议与组合设计知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/01-对象怎样维护状态：构造、属性与协议|对象怎样维护状态：构造、属性与协议]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/02-替换行为而不改流程：组合、继承与MRO|替换行为而不改流程：组合、继承与MRO]]

## 1. 学习目标：类是在管理什么（Learning Goals）

面向对象编程（Object-Oriented Programming, OOP）不是“把函数缩进到 `class` 里面”。它真正解决的是：当一组数据必须共同满足某些规则，并且会随着操作发生状态变化时，如何把状态、行为和约束放进一个清晰边界。

```text
输入参数
   ↓ 构造对象并验证初始状态
实例状态（Instance State）
   ↓ 方法执行
检查不变量 → 改变状态 → 返回结果或抛出异常
   ↓
对象继续处于可解释、可使用的状态
```

学完后，你应该能够：

- 判断一个问题适合函数、数据类还是普通类；
- 解释类对象、实例对象、属性和绑定方法之间的关系；
- 跟踪 `__new__`、`__init__` 与方法调用中的对象传递；
- 区分类属性与实例属性，避免共享可变状态；
- 使用实例方法、类方法、静态方法和 `property`；
- 理解 `dataclass`、魔术方法、`__dict__` 与 `__slots__`；
- 根据“is-a”与“has-a”选择继承或组合；
- 理解抽象基类、协议、鸭子类型、多重继承和 MRO。

## 2. 什么时候使用类，什么时候不用（Choosing a Class）

可以先问四个问题：

1. 是否存在需要跨多次操作保存的状态？
2. 多个操作是否共同维护同一组不变量（Invariant）？
3. 是否需要创建多个彼此独立、结构相同的实体？
4. 这个实体是否有清晰生命周期，例如“创建 → 运行 → 完成”？

若答案大多为“是”，类通常能改善边界：

```python
class TrainingRun:
    """保存一次训练任务的配置和进度状态。"""

    def __init__(self, model_name: str, epochs: int) -> None:
        if epochs <= 0:
            raise ValueError("epochs 必须大于 0")

        self.model_name = model_name
        self.epochs = epochs
        self.current_epoch = 0

    def advance(self) -> None:
        """完成一个 epoch，并阻止状态越过训练终点。"""
        if self.current_epoch >= self.epochs:
            raise RuntimeError("训练已经结束")
        self.current_epoch += 1

    @property
    def progress(self) -> float:
        """根据内部状态计算进度，调用者不需要重复公式。"""
        return self.current_epoch / self.epochs


run = TrainingRun("resnet18", epochs=10)
run.advance()
print(run.current_epoch)  # 输出: 1
print(run.progress)       # 输出: 0.1
```

下列情况通常先用函数：

- 输入经过一次转换就返回输出；
- 没有跨调用保存的状态；
- 只有一个简单数据结构，不需要行为或约束；
- 创建类只会增加 `self`、构造器和转发方法。

> [!tip] 大白话理解（Plain-language Intuition）
> 函数像一次性的加工步骤；对象像带有仪表盘和操作按钮的设备。设备需要记住当前状态，按钮还要防止状态进入不合法区域。

类比的边界是：函数也可以通过闭包或显式参数处理状态，对象也能设计成不可变值。选择依据是边界是否更清晰，不是语法能不能做到。

## 3. 从面向过程到对象边界（From Procedure to Object Boundary）

用学生与老师的状态和行为可以对比两种组织方式。面向过程写法把姓名、年龄、人数和动作分散在变量与函数中；对象写法则把每个人的状态和行为聚合起来。

但“把所有共同动作都塞进一个巨大 `Person` 父类”也不是唯一答案。先辨认变化轴：

|共同部分|变化部分|可能的建模方式|
|---|---|---|
|姓名、年龄|年级或部门|基类 + 子类，或组合不同资料对象|
|吃饭、睡觉|学习、工作|普通方法、策略对象或独立服务|
|人数统计|统计口径|类方法、仓储对象或外部统计函数|

一个精简版本如下：

```python
class Person:
    def __init__(self, name: str, age: int) -> None:
        if age < 0:
            raise ValueError("age 不能为负数")
        self.name = name
        self.age = age

    def introduce(self) -> str:
        return f"我是{self.name}，今年{self.age}岁"


class Student(Person):
    count = 0

    def __init__(self, name: str, age: int, grade: str) -> None:
        # 先让父类建立共同状态，再设置学生专属状态。
        super().__init__(name, age)
        self.grade = grade
        type(self).count += 1

    def introduce(self) -> str:
        return f"{super().introduce()}，目前读{self.grade}"


student = Student("张三", 18, "高三")
print(student.introduce())  # 输出: 我是张三，今年18岁，目前读高三
print(Student.count)        # 输出: 1
```

## 4. 类定义、类对象与实例对象（Class and Instance Objects）

执行 `class` 语句时，Python 会执行类体、建立类命名空间，最后创建类对象并把它绑定到类名。调用类对象会触发实例创建流程。

```python
class Dataset:
    default_split = "train"  # 类属性：通过类对象共享。

    def __init__(self, name: str, split: str = "") -> None:
        self.name = name      # 实例属性：每个实例独立保存。
        self.split = split or self.default_split


train_set = Dataset("cats")
test_set = Dataset("cats", "test")

print(Dataset.default_split)  # 输出: train
print(train_set.name)         # 输出: cats
print(train_set.split)        # 输出: train
print(test_set.split)         # 输出: test
print(type(train_set) is Dataset)  # 输出: True
```

- `Dataset` 是类对象（Class Object），本身也是运行时对象；
- `Dataset(...)` 创建实例对象（Instance Object）；
- `Dataset.default_split` 从类命名空间取属性；
- `train_set.name` 优先从实例状态取属性；
- 所有用户类最终都继承自 `object`，通常不需要显式写出。

> [!example]- 图 1：构造参数如何进入实例属性（Constructor Arguments to Instance Attributes）
> ![[Attachments/Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记/00-Python对象协议与组合设计知识笔记-20261117112441000.png]]
>
> **阅读顺序**：调用 `Student(name=..., age=...)` → 实参进入 `__init__` 的形参 `name`、`age` → 赋值给 `self.name`、`self.age` → 后续通过实例读取或由实例方法使用。
>
> **截图边界**：编辑器显示的 `name:`、`age:` 是参数提示（Inlay Hint），不是源码的一部分；图中将 `self.name`、`self.age` 称为“名词”，更严格的说法是实例属性。

## 5. 方法绑定与 `self`（Method Binding and self）

`self` 不是关键字，只是实例方法第一个参数的约定名称。访问 `instance.method` 时，Python 会把类中的函数与实例绑定成方法对象；调用时实例被自动作为第一个参数传入。

```python
class Counter:
    def __init__(self) -> None:
        self.value = 0

    def increment(self, amount: int = 1) -> int:
        self.value += amount
        return self.value


counter = Counter()

# 两种调用在这里等价：第二种显式把实例传给类中的函数。
print(counter.increment(2))          # 输出: 2
print(Counter.increment(counter, 3)) # 输出: 5

bound_method = counter.increment
print(bound_method.__self__ is counter)  # 输出: True
```

数据状态变化顺序为：找到绑定方法 → 自动准备 `self` → 检查/使用参数 → 修改 `self.value` → 返回新值。

## 6. `__new__`、`__init__` 与实例化顺序（Object Creation and Initialization）

更严格的实例化主线是：

1. 调用类对象；
2. `__new__(cls, ...)` 创建并返回实例；
3. 若返回的是该类的实例，再调用 `__init__(self, ...)` 初始化它；
4. 把初始化后的实例返回给调用者。

`__new__` 负责创建对象，`__init__` 负责初始化已创建对象。`__init__` 必须返回 `None`，不能返回另一个实例。

```python
class TracedObject:
    def __new__(cls, value: int):
        print("1. __new__: 创建实例")
        instance = super().__new__(cls)
        return instance

    def __init__(self, value: int) -> None:
        print("2. __init__: 初始化状态")
        self.value = value


item = TracedObject(7)
print(f"3. 调用者拿到 value={item.value}")

# 期望输出:
# 1. __new__: 创建实例
# 2. __init__: 初始化状态
# 3. 调用者拿到 value=7
```

绝大多数业务类只需要实现 `__init__`。通常在不可变类型子类化、缓存实例或改变创建机制时，才需要重写 `__new__`。

一个重要风险是：不要在基类 `__init__` 中调用可能被子类重写、且依赖子类尚未初始化状态的方法。此时动态分派可能过早进入子类实现。

## 7. 类属性、实例属性与共享可变状态（Class vs. Instance Attributes）

类属性适合真正共享的常量或类级状态；实例属性保存每个对象自己的数据。属性查找时，实例自己的同名属性通常会遮蔽类属性。

```python
class Sample:
    source = "default"  # 所有实例最初都能通过类看到它。

    def __init__(self, value: float) -> None:
        self.value = value


first = Sample(1.0)
second = Sample(2.0)
first.source = "camera-a"  # 新建实例属性，不会改写 Sample.source。

print(first.source)   # 输出: camera-a
print(second.source)  # 输出: default
print(Sample.source)  # 输出: default
```

最常见的错误是把每个实例的数据放进可变类属性：

```python
class BadDataset:
    samples: list[str] = []  # 同一个列表会被所有实例共享。

    def add(self, name: str) -> None:
        self.samples.append(name)


first = BadDataset()
second = BadDataset()
first.add("a.jpg")
print(second.samples)  # 输出: ['a.jpg']：出现数据串扰
```

正确做法是在 `__init__` 中为每个实例创建列表：

```python
class Dataset:
    def __init__(self) -> None:
        self.samples: list[str] = []


first = Dataset()
second = Dataset()
first.samples.append("a.jpg")
print(first.samples)   # 输出: ['a.jpg']
print(second.samples)  # 输出: []
```

## 8. 实例方法、类方法与静态方法（Method Types）

三种方法的区别不在装饰器长相，而在它们需要哪一层状态：

|方法|自动接收|适合用途|
|---|---|---|
|实例方法|`self`|读取或改变具体实例状态|
|类方法|`cls`|备用构造器、操作类级状态，并兼容子类|
|静态方法|无自动对象|与类概念紧密相关但不依赖实例或类状态的工具|

```python
class ModelConfig:
    created_count = 0

    def __init__(self, name: str, learning_rate: float) -> None:
        if not self.is_valid_rate(learning_rate):
            raise ValueError("learning_rate 必须位于 0 和 1 之间")
        self.name = name
        self.learning_rate = learning_rate
        type(self).created_count += 1

    def describe(self) -> str:
        return f"{self.name}: lr={self.learning_rate}"

    @classmethod
    def from_dict(cls, data: dict[str, object]) -> "ModelConfig":
        # 使用 cls 而不是写死 ModelConfig，使子类也能复用构造器。
        return cls(str(data["name"]), float(data["learning_rate"]))

    @staticmethod
    def is_valid_rate(value: float) -> bool:
        return 0.0 < value < 1.0


config = ModelConfig.from_dict({"name": "cnn", "learning_rate": 0.01})
print(config.describe())          # 输出: cnn: lr=0.01
print(ModelConfig.created_count)  # 输出: 1
```

如果静态方法与类的领域概念并不紧密，模块级函数通常更简单，不需要为了“看起来面向对象”强行放进类。

## 9. 属性接口、`property` 与封装（Properties and Encapsulation）

Python 的封装主要依赖接口与约定：

- `name`：公开接口；
- `_name`：非公开实现细节的约定；
- `__name`：触发名称改写（Name Mangling），减少子类意外覆盖；
- `property`：保留属性式访问，同时集中验证或计算逻辑。

```python
import math


class OptimizerConfig:
    def __init__(self, learning_rate: float) -> None:
        # 初始化也走 setter，保证只有一份验证规则。
        self.learning_rate = learning_rate

    @property
    def learning_rate(self) -> float:
        return self._learning_rate

    @learning_rate.setter
    def learning_rate(self, value: float) -> None:
        if not math.isfinite(value) or value <= 0:
            raise ValueError("learning_rate 必须是有限正数")
        self._learning_rate = float(value)


config = OptimizerConfig(0.01)
config.learning_rate = 0.02
print(config.learning_rate)  # 输出: 0.02

try:
    config.learning_rate = 0
except ValueError as error:
    print(str(error))  # 输出: learning_rate 必须是有限正数
```

双下划线不是安全边界：类体中的 `__token` 会被改写为类似 `_ClassName__token` 的名称，外部仍可能访问。它主要避免子类意外与基类内部名称冲突，不应用于保存秘密。

属性已经足够时，不要机械编写 Java 风格 `get_x()` / `set_x()`；当未来需要验证时，可以把公开属性平滑升级为 `property`。

## 10. 动态属性、`getattr` 与 `__dict__`（Dynamic Attributes）

普通实例通常有 `__dict__` 保存实例属性，所以可以动态增加、修改或删除绑定：

```python
class Sample:
    def __init__(self, value: float) -> None:
        self.value = value


sample = Sample(1.0)
setattr(sample, "label", "cat")

print(sample.__dict__)                 # 输出: {'value': 1.0, 'label': 'cat'}
print(getattr(sample, "label"))        # 输出: cat
print(getattr(sample, "missing", None))  # 输出: None
print(hasattr(sample, "value"))        # 输出: True

delattr(sample, "label")
print(hasattr(sample, "label"))        # 输出: False
```

相关内建函数：

|函数|作用|边界|
|---|---|---|
|`getattr(obj, name[, default])`|按字符串取属性|属性访问可能触发 `property` 或自定义逻辑|
|`setattr(obj, name, value)`|按字符串设置属性|可能绕过调用方本应遵守的语义边界|
|`delattr(obj, name)`|按字符串删除属性|删除必要状态会让对象失效|
|`hasattr(obj, name)`|判断访问属性是否成功|内部会尝试访问并处理 `AttributeError`|

动态属性适合序列化框架等明确场景，但业务对象若允许任意拼错字段，就会把错误拖到很晚才暴露。

## 11. `__slots__` 的作用与边界（Slots）

`__slots__` 声明实例预期使用的属性槽位，通常会阻止普通实例自动获得 `__dict__`，并可能降低大量小对象的内存占用。

```python
class Point:
    __slots__ = ("x", "y")

    def __init__(self, x: float, y: float) -> None:
        self.x = x
        self.y = y


point = Point(1.0, 2.0)
print(point.x, point.y)  # 输出: 1.0 2.0

try:
    point.label = "origin"
except AttributeError as error:
    print(type(error).__name__)  # 输出: AttributeError
```

不要把 `__slots__` 当作“更安全的类”。它会影响继承、弱引用、序列化和动态属性；是否节省内存还应基于真实对象数量与测量结果决定。

## 12. 数据类 `dataclass`（Data Classes）

对象主要承担“带名称的字段集合”时，`@dataclass` 可以自动生成 `__init__`、`__repr__`、`__eq__` 等样板方法。它不会替你决定业务不变量。

```python
from dataclasses import dataclass


@dataclass(frozen=True)
class ImageSize:
    width: int
    height: int

    def __post_init__(self) -> None:
        if self.width <= 0 or self.height <= 0:
            raise ValueError("图像尺寸必须为正数")

    @property
    def area(self) -> int:
        return self.width * self.height


size = ImageSize(640, 480)
print(size)       # 输出: ImageSize(width=640, height=480)
print(size.area)  # 输出: 307200
```

`frozen=True` 会阻止普通字段重新赋值，但不是深度不可变：字段若指向可变列表，列表内容仍可能变化；底层机制也不是安全隔离。

可变默认值应使用 `field(default_factory=...)`，让每个实例得到新对象：

```python
from dataclasses import dataclass, field


@dataclass
class Batch:
    samples: list[str] = field(default_factory=list)


first = Batch()
second = Batch()
first.samples.append("a.jpg")
print(second.samples)  # 输出: []
```

## 13. 魔术方法与 Python 协议（Special Methods and Protocols）

双下划线开头和结尾的特殊方法（Special Method，也常称 Magic Method）让对象参与 Python 语法和协议。通常由解释器或内建函数间接调用，不应随意发明不存在的双下划线名称。

```python
class Batch:
    def __init__(self, samples: list[str]) -> None:
        self.samples = list(samples)

    def __len__(self) -> int:
        return len(self.samples)

    def __iter__(self):
        return iter(self.samples)

    def __repr__(self) -> str:
        return f"Batch(size={len(self)})"


batch = Batch(["a.jpg", "b.jpg"])
print(len(batch))       # 输出: 2：间接使用 __len__
print(list(batch))      # 输出: ['a.jpg', 'b.jpg']：使用 __iter__
print(repr(batch))      # 输出: Batch(size=2)：使用 __repr__
```

实现协议时要满足语义契约，而不只是“让代码能跑”。例如 `__len__` 应返回非负整数；`__repr__` 应适合调试；`__eq__` 与 `__hash__` 的关系会影响集合和字典行为。

## 14. 继承表达 is-a，组合表达 has-a（Inheritance vs. Composition）

继承（Inheritance）适合稳定的“是一个（is-a）”关系：子类能替代父类，并遵守父类接口契约。组合（Composition）表达“拥有一个（has-a）”：对象把工作委托给可替换组件。

```python
class Predictor:
    def predict(self, features: list[float]) -> float:
        raise NotImplementedError


class SumPredictor(Predictor):
    def predict(self, features: list[float]) -> float:
        return sum(features)


class PredictionService:
    def __init__(self, predictor: Predictor) -> None:
        # 服务拥有预测器；测试时可以注入另一实现。
        self.predictor = predictor

    def handle(self, features: list[float]) -> dict[str, float]:
        return {"prediction": self.predictor.predict(features)}


service = PredictionService(SumPredictor())
print(service.handle([1.0, 2.0, 3.0]))  # 输出: {'prediction': 6.0}
```

优先考虑组合的常见原因：组件可替换、测试更容易、依赖更显式，也不会形成很深的继承层次。继承不是代码复用工具的同义词；如果关系不满足替代原则，复用几行代码也不值得建立父子关系。

> [!example]- 图 2：基础继承中的属性与方法查找（Basic Inheritance Lookup）
> ![[Attachments/Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记/00-Python对象协议与组合设计知识笔记-20261117112441001.png]]
>
> **阅读顺序**：创建 `Student` 实例 → 实例没有单独定义所需方法时沿 `Student → Person → object` 查找 → 找到 `Person.eat` 后绑定到该学生实例。
>
> **截图边界**：图中 `self.class_name = 'AI23期'` 创建的是实例属性，不是类属性；如果希望所有实例共享，应在类体中定义。图片只用于理解单继承查找，不展示多重继承的 MRO。

## 15. 方法重写、`super()` 与初始化顺序（Overriding and super）

子类可以重写父类方法。`super()` 返回一个代理，使查找从当前类在 MRO 中的下一个位置继续，而不是把某个固定父类名写死。

```python
class Person:
    def __init__(self, name: str) -> None:
        self.name = name

    def introduce(self) -> str:
        return f"我是{self.name}"


class Teacher(Person):
    def __init__(self, name: str, department: str) -> None:
        # 先建立父类要求的 name 不变量，再建立子类状态。
        super().__init__(name)
        self.department = department

    def introduce(self) -> str:
        # 扩展父类行为，而不是复制父类字符串格式。
        return f"{super().introduce()}，在{self.department}任职"


teacher = Teacher("老赵", "教学部")
print(teacher.introduce())  # 输出: 我是老赵，在教学部任职
```

初始化先后要由依赖决定：若子类字段验证依赖父类已经建立的状态，应先调用 `super().__init__()`；若父类初始化会调用可重写方法，设计本身可能需要调整，避免访问尚未建立的子类字段。

## 16. 抽象基类（Abstract Base Class）

抽象基类（Abstract Base Class, ABC）适合需要运行时强制子类提供某些接口的框架边界。未实现全部抽象方法的类仍可定义，但不能实例化。

```python
from abc import ABC, abstractmethod


class Predictor(ABC):
    @abstractmethod
    def predict(self, features: list[float]) -> float:
        """根据输入特征返回预测结果。"""


class SumPredictor(Predictor):
    def predict(self, features: list[float]) -> float:
        return sum(features)


model = SumPredictor()
print(model.predict([1.0, 2.0]))  # 输出: 3.0

try:
    Predictor()
except TypeError as error:
    print(type(error).__name__)  # 输出: TypeError
```

ABC 能表达名义上的运行时继承契约，但小项目不应为了形式创建一层层只有一个方法的抽象类。先确认是否真的需要共享实现、注册机制或运行时实例化限制。

## 17. 鸭子类型与 `Protocol`（Duck Typing and Protocol）

鸭子类型（Duck Typing）关注对象是否提供所需行为，而不是是否继承某个指定父类。`Protocol` 可以把这种结构要求表达给静态类型检查器。

```python
from typing import Protocol


class SupportsPredict(Protocol):
    def predict(self, features: list[float]) -> float:
        ...


class MeanModel:
    # 没有继承 SupportsPredict，但结构满足协议。
    def predict(self, features: list[float]) -> float:
        return sum(features) / len(features)


def evaluate(model: SupportsPredict, features: list[float]) -> float:
    return model.predict(features)


print(evaluate(MeanModel(), [2.0, 4.0]))  # 输出: 3.0
```

默认 `Protocol` 主要服务静态类型检查，普通运行时不会自动逐项验证对象。需要在运行时使用 `isinstance()` 检查协议时，还要理解 `@runtime_checkable` 的能力边界：它主要检查属性是否存在，不会完整验证签名和类型。

## 18. 多重继承与方法解析顺序（Multiple Inheritance and MRO）

多重继承中，Python 按方法解析顺序（Method Resolution Order, MRO）查找属性。MRO 是一条满足局部优先级、单调性等约束的线性顺序；不能简单概括为“永远深度优先、从左到右”。

```python
class A:
    def describe(self) -> str:
        return "A"


class B(A):
    pass


class C(A):
    def describe(self) -> str:
        return "C"


class D(B, C):
    pass


print([item.__name__ for item in D.mro()])
# 输出: ['D', 'B', 'C', 'A', 'object']
print(D().describe())  # 输出: C
```

协作式多重继承要求链条上的类都使用 `super()`，并尽量保持兼容签名：

```python
class Root:
    def __init__(self, **kwargs: object) -> None:
        if kwargs:
            raise TypeError(f"未消费的参数: {sorted(kwargs)}")
        super().__init__()


class Named(Root):
    def __init__(self, *, name: str, **kwargs: object) -> None:
        self.name = name
        super().__init__(**kwargs)


class Tagged(Root):
    def __init__(self, *, tag: str, **kwargs: object) -> None:
        self.tag = tag
        super().__init__(**kwargs)


class Record(Named, Tagged):
    pass


record = Record(name="sample", tag="train")
print(record.name, record.tag)  # 输出: sample train
print([item.__name__ for item in Record.mro()])
# 输出: ['Record', 'Named', 'Tagged', 'Root', 'object']
```

业务代码通常优先组合；多重继承更适合职责小、状态少、协作规则清晰的混入类（Mixin）或框架设计。

## 19. `isinstance`、`issubclass` 与精确类型（Type Relationship Checks）

`isinstance(obj, Class)` 会考虑继承关系；`type(obj) is Class` 只匹配精确类型。`issubclass(Sub, Base)` 检查类关系，并且类被视为自己的子类。

```python
class Animal:
    pass


class Cat(Animal):
    pass


cat = Cat()
print(isinstance(cat, Cat))          # 输出: True
print(isinstance(cat, Animal))       # 输出: True
print(type(cat) is Cat)              # 输出: True
print(type(cat) is Animal)           # 输出: False
print(issubclass(Cat, Animal))        # 输出: True
print(issubclass(Animal, Animal))     # 输出: True
print(isinstance(cat, (str, Animal))) # 输出: True
```

当代码希望接受子类、ABC 或注册的虚拟子类时，通常使用 `isinstance()`。只有协议明确要求拒绝所有子类时，才考虑精确 `type(...) is ...`；过度检查具体类型会破坏鸭子类型和可扩展性。

## 20. 综合示例：可替换的训练回调（Integrated Example）

下面用一个小型训练循环串起状态、不变量、协议、组合、数据类和方法调用顺序：

```python
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class EpochResult:
    epoch: int
    loss: float


class Callback(Protocol):
    def on_epoch_end(self, result: EpochResult) -> None:
        ...


class History:
    def __init__(self) -> None:
        self.results: list[EpochResult] = []

    def on_epoch_end(self, result: EpochResult) -> None:
        # History 自己维护“只追加已完成结果”的状态。
        self.results.append(result)


class Trainer:
    def __init__(self, epochs: int, callback: Callback) -> None:
        if epochs <= 0:
            raise ValueError("epochs 必须大于 0")
        self.epochs = epochs
        self.callback = callback
        self.current_epoch = 0

    def run(self) -> None:
        while self.current_epoch < self.epochs:
            # 第一步推进训练器状态；epoch 从 1 开始对外展示。
            self.current_epoch += 1
            # 第二步产生本轮不可变结果；这里只用确定公式模拟 loss。
            result = EpochResult(
                epoch=self.current_epoch,
                loss=1.0 / self.current_epoch,
            )
            # 第三步通知组合进来的回调，不要求它继承某个父类。
            self.callback.on_epoch_end(result)


history = History()
trainer = Trainer(epochs=3, callback=history)
trainer.run()

print([item.epoch for item in history.results])  # 输出: [1, 2, 3]
print(history.results[-1].loss)                  # 输出: 0.3333333333333333
```

这个设计中：

- `Trainer` 保存并推进训练生命周期状态；
- `EpochResult` 是创建后不应普通改写的值对象；
- `History` 保存结果集合；
- `Callback` 只描述需要的行为；
- `Trainer` 通过组合接收回调，不依赖具体 `History` 类。

## 21. 常见误区与设计检查（Misconceptions and Design Checks）

|误区|更准确的结论|
|---|---|
|“OOP 一定比面向过程高级”|它们是组织方式；问题边界决定选择|
|“所有函数都应该放进类”|无状态转换通常保留模块级函数|
|“`__init__` 创建对象”|对象通常由 `__new__` 创建，`__init__` 初始化|
|“双下划线就是私有和安全”|它只做名称改写，避免偶然冲突|
|“类属性适合保存默认列表”|可变类属性会被实例共享，应建立实例状态或工厂|
|“继承就是为了复用代码”|继承首先表达可替代的 is-a 契约|
|“`super()` 固定调用父类”|它沿 MRO 从当前位置继续查找|
|“`Protocol` 会自动做运行时校验”|它默认主要服务静态类型检查|
|“`__slots__` 让对象更安全”|它主要影响属性存储和内存布局|
|“`frozen=True` 保证深度不可变”|它阻止普通字段赋值，不冻结字段内部对象|

设计一个类前，检查：

1. 它负责维护什么状态？
2. 哪些不变量必须由自己保证？
3. 哪些操作会改变状态，失败后状态是否仍可解释？
4. 对外接口是否泄露了内部表示？
5. 关系真的是 is-a，还是更适合 has-a？
6. 测试时能否替换外部依赖？
7. 类层次是否因为几行复用而变得过深？

## 22. 独立练习：用协议注入可替换通知器（Independent Practice）

### 练习目标

任务完成后需要发送通知，但业务对象不应该写死邮件、短信或控制台。使用协议描述最小能力，再通过组合注入具体实现。

```python
from dataclasses import dataclass, field
from typing import Protocol


class Notifier(Protocol):
    def send(self, message: str) -> None:
        """发送一条消息。"""


@dataclass
class MemoryNotifier:
    messages: list[str] = field(default_factory=list)

    def send(self, message: str) -> None:
        self.messages.append(message)
        # 状态变化: 新消息被追加到当前实例自己的 messages。


class TrainingJob:
    def __init__(self, notifier: Notifier) -> None:
        self._notifier = notifier

    def finish(self, metric: float) -> None:
        # 业务对象只依赖 send() 契约，不负责创建具体通知渠道。
        self._notifier.send(f"training finished: metric={metric:.2f}")


notifier = MemoryNotifier()
job = TrainingJob(notifier)
job.finish(0.91)
print(notifier.messages)
# 输出: ['training finished: metric=0.91']
```

再实现一个 `ConsoleNotifier`。`TrainingJob` 不应修改；如果替换通知器还要改业务类，说明依赖边界没有真正抽离。

## 23. 属性查找和存储的三个容易遗漏的条件

普通实例属性通常遮蔽同名类属性，但这不是所有属性的完整查找规则：`property` 等数据描述符会优先于实例字典。描述符 (Descriptor) 是通过 `__get__`、`__set__` 等方法参与属性访问的对象；因此 `obj.rate = x` 可能执行验证逻辑，而不是直接在字典中写入同名键。`setattr` 同样遵循属性协议，并不天然绕过 setter。`hasattr` 会尝试取属性并处理 `AttributeError`，不能当作没有副作用的字段清点。

`__slots__` 的限制依赖继承结构：基类已经提供 `__dict__` 时，子类写 slots 不会抹掉它；无 slots 的子类也通常重新获得实例字典。需要弱引用时还要考虑 `__weakref__`。slots 限制存储布局，不能验证数值、保证不可变或保密；不以没有测量的示例声称节省了固定比例内存。

公开字段允许直接修改时，构造时验证不代表对象以后永远有效。`TrainingRun` 的例子假定调用方遵守接口，不直接篡改 `epochs/current_epoch`；若必须集中控制后续赋值，应提供属性验证或更窄的方法接口。`OptimizerConfig` 的 setter 拒绝非有限值和非正数，但仍假定输入是可接受的数值类型；解析任意外部字符串属于另一个入口职责。

## 24. 特殊方法不能只看名字相似

`len(obj)` 等隐式调用通常在类型上查找特殊方法，不会因给单个实例随便绑定 `obj.__len__` 就改变语言行为。`__iter__` 应返回迭代器；迭代器的 `__next__` 在结束时抛出 `StopIteration`。`__repr__` 返回适合诊断的字符串，不自动构成可逆序列化协议。

相等与哈希也有配对约束：相等对象必须具有相同哈希，但哈希相同不意味着相等。用作字典键时，参与哈希与相等判断的状态不能在使用期间任意变化。自定义 `__eq__` 而没有提供合适哈希，通常会使实例不可哈希；不能为了让集合接受对象而随便恢复按身份的哈希。`frozen=True` 的数据类也可能包含不可哈希列表，冻结赋值不等于所有字段都可哈希。

## 25. 接口存在、签名兼容与行为正确是三件事

ABC检查抽象方法是否已实现，不会完整验证覆盖方法的参数与业务语义；方法内抛 `NotImplementedError` 则通常等到调用才失败。注册为虚拟子类不会把ABC的方法注入对象，也不改变该类MRO。

`Protocol` 描述静态结构，使用它不自动运行类型检查器。`@runtime_checkable` 的检查有限，不能据此证明参数签名、返回类型或正确行为；Python 3.12改变了其属性查找方式并冻结协议成员集合，动态添属性的技巧不能假定跨版本一致。

`Trainer.run()` 的例子在通知回调前已递增轮次。如果回调抛异常，轮次不会自动回退，历史结果也未必写入；该教学循环没有持久化、补偿、去重、重试或早停信号协议。它只演示依赖注入与状态次序。真正需要恢复训练时，必须另外设计“计算完成”“通知成功”“检查点持久化”分别表示什么。

## 26. 参考资料（References）

- [Python 官方教程：Classes](https://docs.python.org/3/tutorial/classes.html)
- [Python 语言参考：Data model](https://docs.python.org/3/reference/datamodel.html)
- [Python 标准库：dataclasses](https://docs.python.org/3/library/dataclasses.html)
- [Python 标准库：abc](https://docs.python.org/3/library/abc.html)
- [Python 标准库：typing.Protocol](https://docs.python.org/3/library/typing.html#typing.Protocol)

