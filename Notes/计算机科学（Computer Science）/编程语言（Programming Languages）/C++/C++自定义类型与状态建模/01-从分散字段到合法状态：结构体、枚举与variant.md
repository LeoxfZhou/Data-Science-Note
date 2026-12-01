---
title: 从分散字段到合法状态：结构体、枚举与variant
tags: [cpp, programming, teaching]
version_scope: C++20；variant自C++17可用
---
# 从分散字段到合法状态：结构体、枚举与variant

## 先把一名学生作为一个整体交出去

假设要把 Alice 的编号 7、姓名和成绩 95.5 交给另一个函数。三个分散变量本身没有告诉编译器“这三个值属于同一人”；分别放入容器时更容易发生下标错位。先把它们装进同一个对象：

```cpp
#include <iostream>
#include <string>
struct StudentRecord {
    int id{};
    std::string name;
    double score{};
};
int main() {
    StudentRecord student{7, "Alice", 95.5};
    std::cout << student.name << ": " << student.score << '\n';
}
// 期望输出：Alice: 95.5。
```

|阶段|现在得到什么|解决的问题|
|---|---|---|
|定义 StudentRecord|有三个成员的一种类型|规定一条学生记录包含什么|
|初始化 student|一条具体记录|把这位学生的值放在一起|
|读取 name、score|Alice 与 95.5|按同一对象访问，不再靠独立下标配对|

但它仍允许 `student.score=-10`。所以“放在一起”只是第一步：接下来讨论合法值、互斥状态，以及怎样让结果和状态不再互相矛盾。各段代码独立展示不同设计；没有 main 的片段须放进相应上下文，不是可以直接拼接的一整个源文件。输出均为教学预期，未声明本轮实测。

## 0. 这篇笔记解决什么问题（Learning Contract）

基本类型只能表达单个数字、字符或真假值。真实程序还需要表达“一个学生”“订单状态”“一个值可能是整数或文本”等业务概念。自定义类型的目标不是把字段堆在一起，而是让**合法状态、操作和边界在类型中可见**。

学完后，你应该能够：

- 用 `struct` 把相关字段和简单行为组织为一个值；
- 用 `enum class` 表示有限且互斥的命名状态；
- 解释 `struct` 与 `class` 的真实语言差异；
- 区分裸 `union` 的活动成员规则与 `std::variant` 的类型安全访问；
- 使用 `using` 为复杂类型或领域单位建立可读别名；
- 判断何时公开数据字段，何时应通过类维护不变量。

> [!question] 理解检查
> 为什么把 `name`、`id`、`score` 分别放进三个容器，通常不如定义一个 `Student` 类型？

> [!answer]- 参考答案
> 三个容器必须靠索引保持同步，容易出现长度或对应关系错位；`Student` 把同一实体的字段绑定成一个值，函数和容器都可直接按学生操作。

## 1. `struct`：把相关状态组成一个值（Product Type）

### 1.1 定义与初始化

```cpp
#include <iostream>
#include <string>

struct Student {
    int id{};
    std::string name;
    double score{};
};

int main() {
    Student alice{2026001, "Alice", 95.5};
    std::cout << alice.id << ' ' << alice.name << ' ' << alice.score << '\n';
}

// 输出: 2026001 Alice 95.5
```

`Student` 是类型，`alice` 是对象，`id/name/score` 是数据成员。聚合初始化按声明顺序提供值；字段较多时，顺序变化可能造成维护风险，应考虑构造函数、命名工厂或 C++20 指定初始化器。

### 1.2 默认成员初始化器

```cpp
struct Job {
    int retries{0};
    bool enabled{true};
    std::string label{"unnamed"};
};

Job job{}; // retries=0, enabled=true, label="unnamed"
// 结果：job.retries=0，enabled=true，label="unnamed"；沿用 <string>。
```

默认值让 `Job{}` 立即处于定义良好的状态。若某字段没有合理默认值，不要编造哨兵；要求调用方明确提供，或用构造函数/`std::optional` 表达缺失。

### 1.3 C++20 指定初始化器

```cpp
Student bob{
    .id = 2026002,
    .name = "Bob",
    .score = 88.0,
};
// 结果：沿用 Student 定义初始化 Bob，id=2026002，score=88.0。
```

字段必须按声明顺序出现，且类型仍需满足聚合条件。指定初始化提高可读性，但不是随意乱序的命名参数系统。

### 1.4 成员函数

```cpp
struct Rectangle {
    double width{};
    double height{};

    [[nodiscard]] double area() const {
        return width * height;
    }
};

Rectangle rectangle{3.0, 4.0};
std::cout << rectangle.area() << '\n'; // 输出: 12
```

- `const` 成员函数承诺不通过 `this` 修改对象的普通成员；
- `nodiscard` 属性鼓励编译器在结果被丢弃时诊断，不是运行时强制检查；
- 公开字段仍允许调用者写入负宽度，因此该类型没有维护“宽高非负”不变量。

> [!question] 理解检查
> `Rectangle::area() const` 中的末尾 `const` 约束谁？

> [!answer]- 参考答案
> 它约束成员函数中的当前对象 `*this`，表示该函数不能通过普通方式修改对象的非 `mutable` 数据成员，因此也可对 `const Rectangle` 调用。

## 2. `struct` 与 `class`：默认权限不同（Struct vs Class）

在 C++ 中，二者都能拥有字段、构造函数、成员函数、模板、继承和多态。语言层面的核心默认差异：

|关键字|成员默认访问权限|默认继承权限|
|---|---|---|
|`struct`|`public`|`public`|
|`class`|`private`|`private`|

常见风格：

- `struct`：简单数据载体、配置、返回值、没有复杂不变量的值对象；
- `class`：隐藏表示，通过接口维护资源所有权或业务不变量。

下面的分数类型应阻止外部写入非法值，更适合类：

```cpp
#include <stdexcept>

class Score {
public:
    explicit Score(const int value) : value_{value} {
        if (value < 0 || value > 100) {
            throw std::out_of_range{"score must be in [0, 100]"};
        }
    }

    [[nodiscard]] int value() const noexcept {
        return value_;
    }

private:
    int value_;
};
// 结果：定义维护 [0,100] 不变量的类型；Score{85} 成功，Score{101} 抛 out_of_range，本块未调用。
```

`explicit` 防止一个整数在不显眼的位置自动变成 `Score`；构造函数验证后，所有成功创建的对象都满足范围不变量。

> [!question] 理解检查
> 为什么不能只根据“有成员函数”判断应该使用 `class`？

> [!answer]- 参考答案
> `struct` 同样可以有成员函数；选择主要看是否需要隐藏表示和维护不变量，而不是有没有行为。

## 3. 值语义与比较（Value Semantics）

可复制的结构体对象默认按成员规则复制；不可复制成员可能使默认复制被删除。复制后两个对象各自拥有自己的 `std::string` 内容；修改一个不会修改另一个。

```cpp
#include <iostream>
#include <string>

struct Point {
    int x{};
    int y{};

    bool operator==(const Point&) const = default;
};

int main() {
    Point first{2, 3};
    Point second = first;
    second.x = 9;

    std::cout << first.x << ' ' << second.x << '\n';
    std::cout << std::boolalpha << (first == Point{2, 3}) << '\n';
}

// 输出:
// 2 9
// true
```

C++20 可让编译器按成员生成相等比较。若成员包含指针，默认复制和比较可能只处理地址而非所指资源，必须先明确所有权和语义。

> [!question] 理解检查
> 为什么含裸指针的 `struct` 不能自动被视为“安全值类型”？

> [!answer]- 参考答案
> 默认复制只复制地址，多个对象可能指向同一资源；谁拥有、谁释放以及比较地址还是内容都不明确，容易悬空、重复释放或产生意外共享。

## 4. `enum class`：有限状态集合（Sum of Named States）

### 4.1 为什么不用魔法数字

```cpp
enum class TaskState {
    queued,
    running,
    succeeded,
    failed,
};

TaskState state{TaskState::queued};
// 结果：定义强枚举，state 初始为 queued；不执行状态机验证。
```

`enum class` 的枚举项位于类型作用域中，不会把 `queued` 等名字泄漏到外围，也不会隐式转换为整数。它比普通 `enum` 更能防止不同枚举相互混用。

### 4.2 指定底层类型与外部协议

```cpp
#include <cstdint>

enum class MessageKind : std::uint8_t {
    request = 1,
    response = 2,
    error = 3,
};
// 结果：定义底层为 uint8_t 的消息种类；没有解析任何外部输入。
```

固定底层类型适合明确的二进制协议，但序列化时仍要规定字节序、未知值、版本兼容和验证；不能把对象内存直接写入文件就假设跨平台协议成立。

### 4.3 `switch` 穷举状态

```cpp
#include <string_view>

std::string_view to_string(const TaskState state) {
    switch (state) {
        case TaskState::queued:
            return "queued";
        case TaskState::running:
            return "running";
        case TaskState::succeeded:
            return "succeeded";
        case TaskState::failed:
            return "failed";
    }
    return "unknown"; // 防御无效底层值或编译器控制流要求
}
// 结果：定义强枚举，state 初始为 queued；不执行状态机验证。
```

在内部穷举 `switch` 中省略 `default` 有时能让编译器在新增枚举项后提示未处理分支；但外部输入仍必须验证未知整数。

```cpp
#include <iostream>
#include <type_traits>

const auto raw = static_cast<std::underlying_type_t<TaskState>>(TaskState::running);
std::cout << raw << '\n'; // 输出: 1
```

> [!question] 理解检查
> `enum class` 为什么比普通 `enum` 更适合表示多个不相关的状态集合？

> [!answer]- 参考答案
> 枚举项受类型作用域保护，且不会隐式转为整数；`TaskState::running` 不会与另一个枚举的 `running` 冲突或被意外比较。

## 5. `union`：多个表示共享一块存储（Active Member）

```cpp
union NumericValue {
    int integer;
    double real;
};

NumericValue value{.integer = 42}; // 当前活动成员是 integer
value.real = 3.5;                  // 活动成员切换为 real
// 状态变化：活动成员由 integer 切为 real；此后不能按普通类型双关读取 integer。
```

同一时刻通常只有一个成员是活动成员。写入 `real` 后再读取 `integer` 不能作为可移植类型双关技巧。联合体大小至少能容纳最大成员，还会受对齐影响，不能只写成“严格等于最大成员大小”。

裸 `union` 的主要困难：

- 程序员必须另外记录当前活动类型；
- 对含非平凡构造/析构的成员，生命周期管理更复杂；
- 读取错误成员可能产生未定义行为；
- 它更适合底层受控实现，而不是普通业务数据首选。

如果确实需要查看对象的位表示，应使用标准允许的方法，如 C++20 `std::bit_cast`（满足尺寸与可平凡复制条件）或复制到字节数组，而不是读取非活动联合体成员。

> [!question] 理解检查
> 为什么给 `union` 再配一个枚举标签仍需谨慎？

> [!answer]- 参考答案
> 枚举和活动成员是两份独立状态，代码可能只更新其一而失配；所有构造、赋值、移动、异常和析构路径都必须保持同步。

## 6. `std::variant`：类型安全的候选值（Tagged Union）

`std::variant<Ts...>` 同时保存候选类型列表和当前索引，并负责成员生命周期。正常持有值时激活一种候选；访问错误有明确接口行为，不允许随意读取另一成员。类型切换赋值或 emplacement 抛异常时，它可能失去活动值：`valueless_by_exception()` 为 true，`index()` 为 `std::variant_npos`，此时 `get` 和 `visit` 抛 `std::bad_variant_access`。这不是业务上的“未开始”状态。

```cpp
#include <iostream>
#include <string>
#include <type_traits>
#include <variant>

using FieldValue = std::variant<int, double, std::string>;

int main() {
    FieldValue value{42};
    std::cout << std::get<int>(value) << '\n';

    value = std::string{"ready"};
    std::cout << std::get<std::string>(value) << '\n';
    std::cout << value.index() << '\n';
}

// 输出:
// 42
// ready
// 2
```

### 6.1 查询与安全访问

```cpp
if (const auto* text = std::get_if<std::string>(&value)) {
    std::cout << text->size() << '\n'; // 输出: 5
}
```

`std::get<T>` 类型不匹配或无值时抛 `std::bad_variant_access`；`std::get_if<T>` 不匹配或无值时返回空指针，必须判空后解引用。`std::holds_alternative<T>(value)` 可直接查询是否激活 T；按类型访问要求 T 在候选列表中恰好出现一次，重复类型须考虑按索引访问。此片段沿用前面 main 内已经变为 string 的 value，应放在同一作用域内。

### 6.2 使用 `std::visit` 处理所有类型

```cpp
#include <iostream>
#include <string>
#include <variant>

using FieldValue = std::variant<int, double, std::string>;

struct Printer {
    void operator()(const int value) const { std::cout << "int=" << value << '\n'; }
    void operator()(const double value) const { std::cout << "double=" << value << '\n'; }
    void operator()(const std::string& value) const {
        std::cout << "string=" << value << '\n';
    }
    // 精确候选优先匹配：禁止新增类型靠隐式转换悄悄进入旧分支。
    template<class T> void operator()(const T&) const = delete;
};

int main() {
    FieldValue value{3.5};
    std::visit(Printer{}, value);
}

// 输出: double=3.5
```

访问器（Visitor）是接收候选值的可调用对象。std::visit 要求每个候选的调用成立，普通形式各分支还须具有相同返回类型和值类别。但“可调用”允许隐式转换：没有上面的删除模板时，新增 bool 可能转成 int 而不报错。这里额外删除未列出的精确类型调用，才让遗漏候选触发编译诊断；不能把这个加强检查误认为所有 Visitor 的默认保证。

> [!question] 理解检查
> `std::variant` 比 `union` 多保存了什么关键状态？

> [!answer]- 参考答案
> 它记录当前激活的候选索引（或异常无值状态），并据此管理生命周期和验证访问，避免调用者另行维护容易失配的标签。

## 7. `using`：给类型起领域名称（Type Alias）

```cpp
#include <cstdint>
#include <vector>

using UserId = std::uint64_t;
using Scores = std::vector<double>;
// 结果：UserId 是 uint64_t 别名，Scores 是 vector<double> 别名，没有建立新强类型。
```

别名提高可读性并简化复杂类型，但不会创建新的强类型：`UserId` 与 `std::uint64_t` 仍可互相赋值。如果必须阻止“用户 ID 与订单 ID”混用，应定义包装 `struct`：

```cpp
struct UserId {
    std::uint64_t value{};

    bool operator==(const UserId&) const = default;
};

struct OrderId {
    std::uint64_t value{};

    bool operator==(const OrderId&) const = default;
};
// 结果：定义两个不同的包装类型，不能直接互相赋值；此方案替代前面的同名别名。
```

这里的包装 UserId 与前面的 using UserId 是替代方案，不能在同一作用域重复定义。此时两个类型即使底层值相同，也不能无意互换；非零或范围等业务条件仍须另外验证。

> [!question] 理解检查
> 为什么 `using Meters = double;` 不能阻止把秒数传给要求米数的函数？

> [!answer]- 参考答案
> 类型别名只是同一类型的另一个名字；编译器仍把两者视为 `double`。需要包装类型才能建立编译期单位边界。

## 8. 组合类型表达业务状态（Modeling States）

下面先组合结构体、强枚举与互斥的成功／失败结果，观察“能存下数据”还缺少哪一层约束：

```cpp
#include <iostream>
#include <string>
#include <type_traits>
#include <variant>

enum class TaskState {
    queued,
    running,
    succeeded,
    failed,
};

struct Success {
    int processed_items{};
};

struct Failure {
    std::string message;
};

using TaskResult = std::variant<Success, Failure>;

struct Task {
    int id{};
    TaskState state{TaskState::queued};
    TaskResult result{Success{0}};
};

int main() {
    Task task{
        .id = 7,
        .state = TaskState::failed,
        .result = Failure{"input file is missing"},
    };

    std::visit(
        [](const auto& result) {
            using Result = std::decay_t<decltype(result)>;
            if constexpr (std::is_same_v<Result, Success>) {
                std::cout << "processed=" << result.processed_items << '\n';
            } else {
                std::cout << "error=" << result.message << '\n';
            }
        },
        task.result
    );
}

// 输出: error=input file is missing
```

这仍允许 `state=succeeded` 与 `result=Failure` 的矛盾组合；默认 queued 配 Success{0} 也没有区分“尚未运行”和“成功处理零项”。问题在于两个字段可以各改各的。

|写法|可表达的组合|隐患|
|---|---|---|
|state 与 result 分开|四种标签 × 两种结果候选|包含 succeeded + Failure 等矛盾|
|一个完整状态 variant|Queued / Running / Success / Failure|表示层不再有独立标签与结果失配|

### 8.1 让状态和数据成为同一个选择

下面是独立程序，替代上面的 Task 设计，不与它放在同一作用域重复定义：

```cpp
#include <iostream>
#include <string>
#include <variant>
struct Queued {};
struct Running {};
struct Success { int processed_items{}; };
struct Failure { std::string message; };
using TaskStatus = std::variant<Queued, Running, Success, Failure>;
struct Task { int id{}; TaskStatus status{Queued{}}; };
int main() {
    Task task{7, Queued{}};
    task.status = Running{};
    task.status = Failure{"input file is missing"};
    if (const auto* error = std::get_if<Failure>(&task.status)) {
        std::cout << "error=" << error->message << '\n';
    }
}
// 期望输出：error=input file is missing。
// 状态变化：同一 status 从排队变为运行再变为失败；没有独立成功标签可留下。
```

这种设计消除的是标签和结果之间的矛盾，不保证任务真的运行过，也不禁止 Queued 直接变 Success；若需校验转移顺序，应隐藏状态，通过受控接口操作。Success 的计数非负、Failure 的消息非空也不是 variant 自动保证的条件。含抛异常成员的赋值仍需考虑无值状态。

> [!question] 理解检查
> 为什么“枚举状态 + 独立结果字段”仍可能产生非法状态？

> [!answer]- 参考答案
> 两个字段可以分别赋值，编译器不会自动保证 `failed` 必须配 `Failure`；把每种状态及其数据放进同一个 `variant` 能在类型层绑定它们。

## 9. 选择规则与失败边界（Decision Guide）

|需求|优先选择|原因|
|---|---|---|
|一组字段同时存在|`struct`|表达实体或值的组成部分|
|隐藏表示并维护不变量|`class`|通过私有状态和接口控制修改|
|有限互斥命名状态|`enum class`|作用域和类型安全|
|多个候选值中仅一个存在|`std::variant`|记录活动类型并管理生命周期|
|底层受控共享存储|`union`|需手工维护活动成员，普通代码慎用|
|缩短复杂类型名称|`using`|提高可读性，不创建新强类型|
|防止相同底层类型混用|包装 `struct/class`|建立独立编译期类型|

高频失败：

- 聚合字段顺序变化导致初始化含义错位；
- 公开字段破坏范围不变量；
- 把外部整数直接 `static_cast` 为枚举而不验证；
- 读取非活动 `union` 成员；
- `std::get<T>` 没确认当前候选；
- 把类型别名误当强类型；
- 默认复制含所有权裸指针的结构体。

> [!question] 理解检查
> 从不可信 JSON 读到整数 `99`，为什么不能直接认为它是合法 `TaskState`？

> [!answer]- 参考答案
> 枚举的底层类型还能表示枚举项之外的值；外部输入必须显式检查允许集合，转换语法不会自动验证业务枚举范围。

## 10. 独立实操：类型安全配置值（Independent Practice）

实现一个配置解析结果：值可以是 `bool`、`std::int64_t`、`double` 或 `std::string`；解析错误必须包含字段名与原因。

要求：

1. 使用 `std::variant` 表达成功值；
2. 使用独立 `ParseError` 结构表达失败；
3. 最外层结果不得同时拥有成功值和错误；
4. `std::visit` 输出值类型和值；
5. 用删除兜底模板或穷尽类型分支明确禁止隐式兜底，使新增未覆盖候选产生编译期提醒；
6. 测试合法整数、合法字符串与非法布尔文本。

> [!success]- 验收条件
> 自行实践时在 C++20 严格警告下检查（本篇未声明已完成该实现和运行）；三条测试均有确定输出；没有读取非活动成员；错误路径保留字段名；代码能解释为什么 `variant` 比“类型码 + union”更难失配。

> [!question] 理解检查
> 如何让“成功值”和“解析错误”不能同时存在？

> [!answer]- 参考答案
> 把它们设计成同一个外层 `std::variant<ConfigValue, ParseError>` 的互斥候选，而不是两个可独立赋值的字段。

## 11. 本篇总结（Summary）

1. `struct` 把同时存在的字段组成一个值；默认公开不代表应该公开所有状态。
2. `class` 与 `struct` 能力相同，主要默认权限不同；是否维护不变量是常见选择依据。
3. `enum class` 表达有限命名状态，避免名称泄漏和隐式整数转换。
4. `union` 共享存储但要求手工维护活动成员；`std::variant` 是普通业务代码更安全的候选值容器。
5. `using` 只是别名；包装类型才能防止语义不同的同底层值混用。
6. 最好的类型设计让非法状态尽量无法构造，而不是等运行后再检查。

> [!question] 理解检查
> 选择自定义类型时最重要的问题是什么？

> [!answer]- 参考答案
> 先问哪些状态必须同时存在、哪些状态必须互斥、哪些不变量始终成立，再选择 `struct/class`、`enum class` 或 `variant` 把规则编码进类型。

## 依据与概念入口

- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++自定义类型与状态建模/00-C++自定义类型与状态建模知识笔记|按概念查阅类型与状态建模]]
- [C++工作草案：variant 值状态](https://eel.is/c++draft/variant.status)
- [C++工作草案：visit 调用约束](https://eel.is/c++draft/variant.visit)

按 C++20 教学，草案引用仅核对既有机制，不引入新版本接口。没有声明本轮编译运行；配置解析练习仍是读者任务，不伪装成已实现项目。
