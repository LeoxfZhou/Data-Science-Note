# 替换行为而不改流程：组合、继承与MRO

假设同一段任务流程既要把结果留在内存，也可能换成输出到控制台。问题不是怎样写更多子类，而是怎样让流程依赖“需要的动作”，避免写死实现。先走通通知器这一小链，再解释继承与协议分别负责什么。

以下代码是按所述输入推导的教学结果，不表示逐段在本机实测。基础语法按Python 3.9+；示例不训练模型、不发送通知。对象内部约定不等于安全隔离，类型注解也不会自动校验输入。

- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|Python对象协议与组合设计知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/01-对象怎样维护状态：构造、属性与协议|对象怎样维护状态：构造、属性与协议]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/02-替换行为而不改流程：组合、继承与MRO|替换行为而不改流程：组合、继承与MRO]]

## 1. 先让任务通过通知器记录一条消息

### 这一步要解决的问题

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

## 2. 逐次看谁持有什么、谁执行什么

|动作|对象关系或状态变化|
|---|---|
|创建 `MemoryNotifier()`|新实例持有独立的空列表|
|创建 `TrainingJob(notifier)`|任务保存同一个通知器的引用，没有复制通知器|
|`finish(0.91)`|格式化消息，然后调用已注入对象的send|
|`send`完成|该通知器列表多一条消息，业务类没有直接操作列表|

这叫组合 (Composition)：任务拥有一个通知组件。协议 (Protocol) 表达“必须有怎样的send能力”，不是自动检查消息是否真的送达。两个任务若刻意注入同一个通知器，会共享消息集合；若要独立历史，应各自创建通知器。这里的MemoryNotifier只记录字符串，不发送外部消息。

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

## 4. 继承表达 is-a，组合表达 has-a（Inheritance vs. Composition）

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
> ![[Attachments/Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/02-替换行为而不改流程：组合、继承与MRO/02-替换行为而不改流程：组合、继承与MRO-20261117112441000.png]]
>
> **阅读顺序**：创建 `Student` 实例 → 实例没有单独定义所需方法时沿 `Student → Person → object` 查找 → 找到 `Person.eat` 后绑定到该学生实例。
>
> **截图边界**：图中 `self.class_name = 'AI23期'` 创建的是实例属性，不是类属性；如果希望所有实例共享，应在类体中定义。图片只用于理解单继承查找，不展示多重继承的 MRO。

## 5. 方法重写、`super()` 与初始化顺序（Overriding and super）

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

## 6. 抽象基类（Abstract Base Class）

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

## 7. 鸭子类型与 `Protocol`（Duck Typing and Protocol）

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

## 8. 多重继承与方法解析顺序（Multiple Inheritance and MRO）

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

## 9. `isinstance`、`issubclass` 与精确类型（Type Relationship Checks）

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

## 10. 综合示例：可替换的训练回调（Integrated Example）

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

## 11. 常见误区与设计检查（Misconceptions and Design Checks）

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

## 12. 沿着MRO看一次协作初始化

上面的 `Record(Named, Tagged)` 的实际顺序是 `Record → Named → Tagged → Root → object`。传入 `name='sample', tag='train'` 后：

|执行位置|消费的参数|交给下一层的参数|
|---|---|---|
|`Named.__init__`|name，保存到self.name|tag|
|`Tagged.__init__`|tag，保存到self.tag|空字典|
|`Root.__init__`|验证没有遗留参数|不给object传额外参数|

`Named` 源码里直接父类是Root，但在这个实例的MRO中，`super()` 下一站是Tagged。直接写 `Root.__init__` 会跳过Tagged；某一层不继续调用，也会截断协作链。顺序矛盾时Python可以在类定义时拒绝构造MRO，不能简单理解为永远从左到右深度优先。

## 13. 接口存在、签名兼容与行为正确是三件事

ABC检查抽象方法是否已实现，不会完整验证覆盖方法的参数与业务语义；方法内抛 `NotImplementedError` 则通常等到调用才失败。注册为虚拟子类不会把ABC的方法注入对象，也不改变该类MRO。

`Protocol` 描述静态结构，使用它不自动运行类型检查器。`@runtime_checkable` 的检查有限，不能据此证明参数签名、返回类型或正确行为；Python 3.12改变了其属性查找方式并冻结协议成员集合，动态添属性的技巧不能假定跨版本一致。

`Trainer.run()` 的例子在通知回调前已递增轮次。如果回调抛异常，轮次不会自动回退，历史结果也未必写入；该教学循环没有持久化、补偿、去重、重试或早停信号协议。它只演示依赖注入与状态次序。真正需要恢复训练时，必须另外设计“计算完成”“通知成功”“检查点持久化”分别表示什么。
## 14. 换一个条件检查理解

> [!question] 同一个通知器传给两个任务，是否违背“每个数据类实例有独立列表”？

> [!answer]- 答案
> 不违背。这里只有一个通知器实例，两个任务共享它；default_factory保证不同通知器实例的默认列表独立，不负责复制传入的依赖。

> [!question] 回调发生异常后再调用Trainer.run，会不会自动补发丢失的那次通知？

> [!answer]- 答案
> 不会。当前轮次已递增，例子没有通知重试记录或补偿协议。把接口换成Protocol不会自动提供事务保证。

## 官方参考

- [数据模型与属性协议](https://docs.python.org/3/reference/datamodel.html)
- [ABC抽象基类](https://docs.python.org/3/library/abc.html)
- [Protocol与有限运行时检查](https://docs.python.org/3/library/typing.html#typing.runtime_checkable)
