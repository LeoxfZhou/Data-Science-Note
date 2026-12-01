---
title: 谁负责最后一次释放：RAII、移动与智能指针
tags: [cpp, programming, teaching]
version_scope: C++20
---
# 谁负责最后一次释放：RAII、移动与智能指针

## 先让一个拥有者接住资源

上篇的指针和视图回答“怎样借用”，这次先回答“谁负责把对象留到该留的时候，并在结束时释放”。从一个独占拥有者开始：

```cpp
#include <iostream>
#include <memory>
#include <utility>
int main() {
    auto owner = std::make_unique<int>(42);
    int* observer = owner.get();
    auto next = std::move(owner);
    std::cout << std::boolalpha << static_cast<bool>(owner) << '\n';
    std::cout << *observer << '\n';
    next.reset();
    // 此后 observer 悬空，不能再解引用。
}
// 期望输出：false，然后42。reset销毁对象，不会把observer自动置空。
```

|时刻|负责释放者|对象是否还活着|observer能否读取|
|---|---|---|---|
|创建后|owner|是|能|
|移动后|next|是，仍是原对象|能|
|next.reset后|无|否|不能|

移动的是责任，不是在这里重建一个整数；借用是否有效取决于目标对象，而不是某个拥有者变量是否为空。接下来把存储期、清理路径和共享责任展开。示例输出为推导预期，不是本轮实际运行；包含文件操作的例子也不在此执行。

## 0. 这篇笔记解决什么问题（Learning Contract）

C++ 内存管理的核心不是“记得写 `delete`”，而是让每项资源都有明确所有者，并让释放动作跟随对象生命周期自动发生。内存只是资源的一种；文件、锁、网络连接和 GPU 句柄也遵循相同原则。

学完后，你应该能够：

- 区分作用域、生命周期、存储期和链接属性；
- 解释自动、静态、线程与动态存储期；
- 说明 RAII 为什么能覆盖正常返回、提前返回与异常路径；
- 按语义选择值、容器、`std::unique_ptr`、`std::shared_ptr` 与 `std::weak_ptr`；
- 理解裸 `new/delete` 的配对规则，但不把它们作为默认设计；
- 判断复制、移动、析构和异常安全之间的关系；
- 识别泄漏、重复释放、释放后使用、越界和所有权环；
- 使用编译器警告与 Sanitizer 验证内存边界。

前置知识：作用域、函数、指针、引用、容器和对象生命周期。

> [!question] 理解检查
> 为什么“程序退出时操作系统会回收内存”不能替代资源管理？

> [!answer]- 参考答案
> 长期运行程序会持续累积泄漏；对象析构还可能负责刷新文件、释放锁、关闭连接和提交状态，这些资源不能等到进程退出才处理。

## 1. 四个容易混淆的概念（Scope, Lifetime, Storage Duration, Linkage）

### 1.1 作用域（Scope）

作用域回答“这个名字在源代码的哪里可见”。离开代码块后，局部变量名不可再使用。

### 1.2 生命周期（Lifetime）

生命周期回答“该对象从何时开始存在，到何时可以合法访问”。名字不可见和对象已销毁不是完全同一件事；对象可通过引用跨函数访问，只要拥有者仍然存活。

### 1.3 存储期（Storage Duration）

存储期描述承载对象的存储至少持续多久。C++ 主要区分：

- 自动存储期（Automatic Storage Duration）；
- 静态存储期（Static Storage Duration）；
- 线程存储期（Thread Storage Duration）；
- 动态存储期（Dynamic Storage Duration）。

### 1.4 链接属性（Linkage）

链接属性回答“不同作用域或翻译单元中的声明是否表示同一个实体”。它影响跨文件组织，不直接等于对象活多久。

```cpp
#include <iostream>

int global_count{}; // 静态存储期，通常具有外部链接。

void visit() {
    int local_count{};        // 自动存储期，每次调用重新创建。
    static int total_visits{}; // 静态存储期，名字只在函数中可见。

    ++local_count;
    ++total_visits;
    ++global_count;

    std::cout << local_count << ' '
              << total_visits << ' '
              << global_count << '\n';
}

int main() {
    visit();
    visit();
}

// 输出:
// 1 1 1
// 1 2 2
```

`local_count` 每次调用都是新对象；`total_visits` 只初始化一次并跨调用保存状态；`global_count` 也贯穿程序，但可见范围更广。

> [!question] 理解检查
> 局部静态变量为什么同时具有“局部作用域”和“静态存储期”？

> [!answer]- 参考答案
> 名字只在声明所在函数或代码块内可见，但承载对象的存储持续到程序结束；可见范围与存活时长是两个维度。

## 2. 存储期与常见实现模型（Storage Duration）

### 2.1 自动存储期

普通局部变量通常具有自动存储期：执行进入定义点时创建，离开代码块时按逆序销毁。

```cpp
void process() {
    std::string first{"first"};
    std::string second{"second"};
} // second 先析构，first 后析构。
// 结果：需<string>；函数返回时second先析构，first后析构，本段只定义。
```

实现通常把调用帧相关数据放在调用栈上，但优化器可把变量放进寄存器、消除对象或改变布局。语言契约是“自动存储期”，不是“这个对象一定占用某个物理栈地址”。

### 2.2 静态存储期

命名空间作用域变量、静态数据成员和局部 `static` 对象通常具有静态存储期。局部静态对象的动态初始化在控制流首次到达时进行；常量初始化等可能更早完成。自C++11起，并发进入时会等待初始化完成；初始化抛异常后，下次可重新尝试。该保证不保护初始化之后的可变状态访问，前面的计数例子仍不能无锁并发累加。

```cpp
const std::string& application_name() {
    static const std::string name{"data-tool"};
    return name;
}
// 结果：需<string>；返回静态name的借用，正常运行期间跨调用有效，本段未调用。
```

不同翻译单元中动态初始化的静态对象，其先后顺序可能难以依赖，形成静态初始化顺序问题。函数内局部静态、常量初始化和减少全局可变状态可降低风险。

### 2.3 线程存储期

`thread_local` 对象在线程存续期间存在，每个线程通常有自己的实例：

```cpp
thread_local int request_depth{};
// 结果：每个线程有独立的request_depth初值0；不是线程间共享计数。
```

它不是线程间共享计数器。线程池中线程会处理多个任务，因此线程局部状态必须在任务边界正确重置，不能把“一个线程”误当成“一个请求”。

### 2.4 动态存储期

动态存储由显式分配或管理它的库对象控制，生命周期不必跟某个局部作用域一致。常见拥有者包括 `std::vector`、`std::string` 和智能指针。拥有者对象本身仍可能是自动或静态存储期；它管理的动态缓冲与拥有者是两层对象。string还可能采用短字符串优化，不能仅凭类型名断言一定分配动态字符缓冲。

“动态存储”等同于日常所说的“堆”只是常见近似；标准并不要求分配器实现必须直接调用操作系统堆。

|存储期|常见创建方式|结束时机|典型风险|
|---|---|---|---|
|自动|普通局部对象|离开作用域|返回其地址造成悬空|
|静态|命名空间对象、局部 `static`|程序结束|初始化顺序、隐藏共享状态|
|线程|`thread_local`|线程结束|跨任务残留状态|
|动态|容器、智能指针、`new`|拥有者释放或显式释放|泄漏、重复释放、所有权不清|

> [!question] 理解检查
> 为什么不能通过变量声明在函数内部，就断言它一定分配在机器栈内存中？

> [!answer]- 参考答案
> 语言只规定作用域、生命周期和存储期；编译器可把值放入寄存器、优化掉或使用其他布局，物理位置属于实现细节。

## 3. RAII：让资源跟随对象生命周期（Resource Acquisition Is Initialization）

RAII 的做法是：构造函数取得资源，对象保持不变量，析构函数释放资源。局部拥有对象离开作用域时自动析构，所以正常离块、提前return与实际发生的异常栈展开共享清理逻辑。进程强制结束、abort、terminate及不做局部栈展开的退出方式不在这个保证内。

```text
进入作用域
  ↓ 构造拥有者并取得资源
执行业务逻辑
  ├─ 正常走到末尾
  ├─ 提前 return
  └─ 抛出异常并展开调用栈
  ↓
局部对象按逆序析构
  ↓
资源释放
```

标准库已经提供大量 RAII 类型：

- `std::string` 管理字符存储；
- `std::vector` 管理动态数组；
- `std::unique_ptr` 管理独占动态对象；
- `std::shared_ptr` 管理共享所有权；
- 文件流管理文件句柄；
- `std::lock_guard` 管理互斥锁。

```cpp
#include <fstream>
#include <stdexcept>
#include <string>

void write_report(const std::string& path) {
    std::ofstream output{path};
    if (!output) {
        throw std::runtime_error{"cannot open output file"};
    }

    output << "status=ready\n";
} // 无论正常返回还是异常展开，ofstream 都会析构并关闭文件。
// 结果：调用会打开并可能覆盖path文件，写status=ready；打不开抛异常。本段未调用，不代表写入或持久化成功。
```

“自动释放”不代表可以忽略业务错误。文件关闭时的延迟写入失败可能需要显式 `flush()`、状态检查或更严格的持久化协议；RAII 解决资源释放路径，不自动解决所有外部系统语义。

> [!question] 理解检查
> RAII 为什么比在函数最后手写一组 `close()`/`delete` 更可靠？

> [!answer]- 参考答案
> 函数可能提前返回或发生异常展开；RAII把清理绑定到已构造局部对象的析构，这些路径共享释放动作，而不是依赖每个分支都记得跳到手工清理代码。

构造函数失败也要分层看：整个对象没有构造成功，不会调用其自身析构；已经完成构造的成员和基类会清理。因此先取得的资源应由RAII成员持有，不能依赖未来整个对象的析构回收裸资源。

## 4. 所有权优先级：值与容器排在智能指针之前（Ownership Hierarchy）

创建资源时按以下顺序思考：

1. 能否直接保存为值对象？
2. 多个同类元素能否由标准容器拥有？
3. 是否确实需要对象地址稳定、运行时多态或跨作用域独占拥有？
4. 是否真的有多个独立所有者？

```cpp
struct Job {
    std::string name;            // 值成员拥有文本。
    std::vector<int> samples;    // 容器拥有动态元素。
};
// 结果：需<string>/<vector>，定义拥有成员的Job，不写自定义清理。
```

这个设计不需要显式析构、复制构造或移动构造；成员已经正确管理自己。它体现零法则（Rule of Zero）：若成员类型能管理资源，业务类型不应手写资源管理特殊成员。

### 4.1 值语义的优势

- 所有权随对象结构自然嵌套；
- 复制意味着复制独立值，移动意味着转移状态；
- 生命周期由作用域和容器控制；
- 测试和异常路径更简单；
- 不需要空指针检查，除非业务本身允许缺失。

> [!question] 理解检查
> 一个对象只需要保存动态数量的整数时，为什么 `std::vector<int>` 通常比 `std::unique_ptr<int[]>` 更合适？

> [!answer]- 参考答案
> `vector` 同时管理所有权、元素数量、容量、迭代和复制/移动语义；数组智能指针主要只有所有权，长度和大部分容器操作仍需另行维护。

## 5. 裸 `new` 与 `delete`：理解配对，不作为默认接口（Raw Allocation）

### 5.1 单对象分配

```cpp
int* number{new int{42}};
// 使用 *number
delete number;
number = nullptr;
// 状态变化：若分配成功，创建42→delete释放→本指针置空，其他别名不变。
```

普通 `new T{...}` 完成两步：取得足够存储，然后在其中构造 `T`。`delete` 先调用析构函数，再释放对应存储。

### 5.2 数组分配

```cpp
int* values{new int[3]{1, 2, 3}};
delete[] values;
values = nullptr;
// 状态变化：分配三个整数后用delete[]释放，再置空该指针；不得错配。
```

配对必须一致：

|创建|释放|
|---|---|
|`new T`|`delete pointer`|
|`new T[n]`|`delete[] pointer`|

错配、重复释放、释放非 `new` 地址和释放后使用都会产生未定义行为。把一个别名指针设成 `nullptr` 也不会自动更新其他别名，所以“释放后置空”只能减少该变量再次误用，不能修复所有借用关系。

### 5.3 分配失败

普通 `new` 失败时抛出 `std::bad_alloc`；`new (std::nothrow)` 在分配失败时以nullptr表示；构造函数自身仍可抛异常，不等于整个new表达式永不抛。多数应用不应在每个分配点机械捕获 `bad_alloc` 后继续，因为系统可能已无法可靠完成任务。应在能降级、释放缓存、终止请求或记录故障的边界处理。

### 5.4 为什么避免直接写裸分配

```cpp
void bad_process() {
    int* value{new int{42}};
    might_throw();
    delete value; // might_throw 抛异常时不会执行。
}
// 状态变化：若分配成功，创建42→delete释放→本指针置空，其他别名不变。
```

只要分配与释放之间出现多个返回、异常或所有权转移，手工配对就脆弱。创建后立即交给 RAII 拥有者，或直接使用工厂函数。

> [!question] 理解检查
> `delete pointer; pointer = nullptr;` 为什么不能保证其他指向同一对象的指针安全？

> [!answer]- 参考答案
> 置空只修改这个指针变量；其他别名仍保存旧地址，并已经成为悬空指针。

## 6. `std::unique_ptr`：一个明确所有者（Exclusive Ownership）

`std::unique_ptr<T>` 表示独占所有权：同一时刻只有一个智能指针负责销毁对象。它不可复制，但可移动。

```cpp
#include <iostream>
#include <memory>
#include <string>
#include <utility>

struct Worker {
    std::string name;
};

int main() {
    auto owner = std::make_unique<Worker>(Worker{"Ada"});
    std::cout << owner->name << '\n';

    auto next_owner = std::move(owner);
    std::cout << std::boolalpha << static_cast<bool>(owner) << '\n';
    std::cout << next_owner->name << '\n';
}

// 输出:
// Ada
// false
// Ada
```

移动后，原unique_ptr为空。许多标准库类型移后仅保证有效但状态未指定，自定义类型须查自身合同；不要把unique_ptr空状态或标准库的保证泛化到所有类型。

### 6.1 为什么用 `make_unique`

```cpp
auto item = std::make_unique<Worker>(Worker{"Grace"});
// 结果：沿用Worker、memory定义，item独占Grace对象，离块或reset时负责释放。
```

它把分配与构造组合在一个表达式中，减少裸指针暴露，也更易读。需要自定义删除器或与旧 C API 交互时，才可能直接从已取得的资源构造 `unique_ptr`。

### 6.2 参数与返回契约

先分清三个常见调用：get()只借用地址；reset()释放旧对象并改为空或接管新对象；release()返回地址并放弃所有权，但不释放，调用者必须接住责任。不要忽略release的结果，也不要reset(get())。从get()拿到的地址不能再交给另一个独立拥有者，否则可能重复释放。


|接口形式|含义|
|---|---|
|`std::unique_ptr<T> make()`|创建并把独占所有权返回调用者|
|`void consume(std::unique_ptr<T>)`|调用者显式移动，所有权转入函数|
|`void inspect(const T&)`|只借用必有对象，不参与所有权|
|`void inspect(const T*)`|只借用可缺失对象，不参与所有权|
|`T* owner.get()`|取得临时非拥有指针，不得 `delete`|

不要为了“统一写智能指针”而让只读函数接收 `const std::unique_ptr<T>&`；这会把函数绑定到所有权包装，而它真正只需要 `T`。

> [!question] 理解检查
> 为什么 `consume(std::unique_ptr<Task>)` 的调用通常要写 `consume(std::move(task))`？

> [!answer]- 参考答案
> `unique_ptr` 不可复制；显式移动表明调用者同意转移独占所有权，调用后原指针不再拥有对象。

## 7. `std::shared_ptr` 与 `std::weak_ptr`：共享所有权和观察（Shared Ownership）

`std::shared_ptr<T>` 让多个拥有者通过控制块共同维护对象；最后一个强所有者销毁时，对象被销毁。

```cpp
#include <iostream>
#include <memory>

int main() {
    auto first = std::make_shared<int>(42);
    auto second = first;

    std::cout << *second << '\n';
    std::cout << first.use_count() << '\n';

    second.reset();
    std::cout << first.use_count() << '\n';
}

// 输出:
// 42
// 2
// 1
```

引用计数本身有时间、空间和同步成本，而且只能回答“有多少强所有者”，不能说明业务上谁应该负责对象。若所有权其实是唯一的，优先 `unique_ptr` 或值对象。

### 7.1 循环所有权

两个对象若互相保存 `shared_ptr`，引用计数永远不归零：

```text
Parent --shared_ptr--> Child
Parent <--shared_ptr-- Child
```

其中一条非拥有反向关系应使用 `std::weak_ptr`。弱指针不增加强引用计数，访问前通过 `lock()` 临时取得 `shared_ptr`：

```cpp
if (const std::shared_ptr<Node> parent = weak_parent.lock()) {
    // parent 在这个代码块内保持对象存活。
}
// 结果：假定Node与weak_parent已定义；lock成功则块内保持存活，失败则跳过。
```

### 7.2 `weak_ptr` 不是普通裸指针

它与共享控制块相连，能判断对象是否过期，并以线程安全的控制块操作取得临时强所有权。它仍不能解决业务层竞态：对象内部状态的并发访问需要自己的同步策略。

> [!question] 理解检查
> 为什么把所有裸指针机械替换为 `shared_ptr` 不是安全设计？

> [!answer]- 参考答案
> 它会模糊真实所有者、增加引用计数成本，并可能制造所有权环；非拥有关系应使用引用、指针、视图或 `weak_ptr`，独占关系应使用值或 `unique_ptr`。

### 7.3 共享计数不是同步协议

不要从同一个裸指针分别构造两个shared_ptr；它们建立不同控制块，不会自动共享计数，可能重复释放。应复制已有shared_ptr以共享同一责任。

不同shared_ptr实例可协调同一控制块的计数，但这不允许无同步地修改同一个shared_ptr变量，也不保护所指对象内部数据。use_count只是观察，不能用来证明并发独占。weak_ptr的expired检查和之后使用之间可能有变化，直接lock并检查得到的句柄。

最后一个强拥有者释放对象后，weak_ptr还可能保留控制块；对象寿命与控制块寿命不应混淆。

## 8. 移动语义：转移资源状态（Move Semantics）

复制与移动由具体类型定义：string/vector的值复制通常得到独立数据，shared_ptr复制则共享资源。移动旨在转移状态，许多标准库类型移后仍有效但值未指定，自定义类型须明确可析构、赋值等合同。

```cpp
#include <iostream>
#include <string>
#include <utility>
#include <vector>

int main() {
    std::vector<std::string> source{"a", "b"};
    std::vector<std::string> destination{std::move(source)};

    std::cout << destination.size() << '\n';
    std::cout << std::boolalpha << source.empty() << '\n';
}

// 第一行确定输出: 2
// 第二行不应写成跨实现的固定契约：移动后的 source 有效但状态未指定。
```

`std::move` 本身不移动任何数据，它只是把表达式转换成可选择移动操作的值类别。是否真正转移由目标类型的构造/赋值实现决定。

### 8.1 五个特殊成员与零法则

资源拥有类可能涉及：

1. 析构函数；
2. 复制构造函数；
3. 复制赋值运算符；
4. 移动构造函数；
5. 移动赋值运算符。

若必须直接管理底层资源，需要整体考虑这些操作，称为五法则（Rule of Five）。但最佳默认是零法则：让 `string`、`vector`、`unique_ptr` 等成员处理资源，业务类不手写五个函数。

声明自定义析构函数可能影响编译器隐式生成移动操作；不要只写一半资源语义。可用 `= default` 或 `= delete` 明确允许与禁止。

> [!question] 理解检查
> `std::move(source)` 为什么不能保证 `source` 一定变成空容器？

> [!answer]- 参考答案
> 先分清两步：`std::move(source)` 本身只是把表达式转换为可参与移动重载的形式，不搬数据、不清空 source；后续构造或赋值才可能真正移动。移动后状态由具体类型契约决定：许多标准库类型只保证有效但状态未指定，不能无条件读取成“空”；自定义类型也要查自己的移动实现。

## 9. 自定义 RAII：管理非内存资源（Custom Resource Owner）

如果 C API 返回必须由特定函数释放的句柄，可把释放规则写入自定义删除器：

```cpp
#include <cstdio>
#include <memory>
#include <stdexcept>

struct FileCloser {
    void operator()(std::FILE* file) const noexcept {
        if (file != nullptr) {
            std::fclose(file);
        }
    }
};

using FileHandle = std::unique_ptr<std::FILE, FileCloser>;

FileHandle open_file(const char* path, const char* mode) {
    FileHandle file{std::fopen(path, mode)};
    if (!file) {
        throw std::runtime_error{"cannot open file"};
    }
    return file;
}
// 结果：定义文件工厂及删除器；open_file成功返回拥有句柄，失败抛异常。未打开实际文件。
```

输入是路径和模式，输出是独占拥有文件句柄的对象。返回值移动所有权；正常离块和异常栈展开时由拥有者调用FileCloser；强制终止不在保证内。删除器声明noexcept并遵守不抛清理合同。这里忽略fclose返回值，只演示释放责任，不证明数据可靠写入；需要报告关闭错误时，应设计显式关闭/检查接口。path和mode必须为有效C字符串，打开模式可能覆盖文件，不盲目执行。

自定义 RAII 类型应维护不变量：成功构造后对象始终表示一个可安全释放的资源，或明确表示空状态。不要让调用者同时拥有裸句柄并猜测谁负责关闭。

> [!question] 理解检查
> 为什么析构函数或删除器通常不应该抛异常？

> [!answer]- 参考答案
> 栈展开期间若已有异常传播，析构再抛异常会导致 `std::terminate`；清理函数应尽量不失败或把错误通过日志、显式关闭接口等其他通道处理。

## 10. 异常安全：资源安全不等于状态正确（Exception Safety）

常见保证层级：

- 不抛异常保证（No-throw Guarantee）：操作承诺不抛；noexcept不等于编译器替你修复错误，异常逃逸将terminate；
- 强保证（Strong Guarantee）：失败时程序状态保持操作前状态；
- 基本保证（Basic Guarantee）：失败时对象仍有效、资源不泄漏，但值可能改变；
- 无保证：失败后连不变量也不可靠。

RAII 首先帮助达到“资源不泄漏”，但业务对象是否回滚取决于更新顺序。

```cpp
void replace_values(std::vector<int>& target, std::vector<int> replacement) {
    // replacement 已在调用边界构造完成。
    target.swap(replacement); // 对常见标准分配器配置是 noexcept。
}
// 状态变化：需<vector>；replacement准备成功后交换，旧target内容由replacement释放；默认分配器的vector<int>适用。
```

先构造完整新状态，再以不抛操作提交，是“先准备、后提交”的事务式思路。实际保证还要核对使用类型的 `noexcept` 契约、分配器与操作组合。

移动构造标记 `noexcept` 可能让标准容器在扩容时优先移动而非复制，从而维护异常保证；但只有实现确实不抛时才能标记。

> [!question] 理解检查
> 使用 `unique_ptr` 后，为什么函数仍可能违反强异常保证？

> [!answer]- 参考答案
> 智能指针保证资源会释放，但函数可能已经部分修改多个业务字段后才失败；这些状态是否回滚是独立问题。

## 11. 常见内存错误与验证工具（Memory Failures）

### 11.1 错误类别

|错误|发生了什么|常见症状|
|---|---|---|
|内存泄漏|失去最后一个所有者但未释放资源|内存持续增长|
|释放后使用|对象已销毁仍通过旧地址访问|偶发崩溃、数据破坏|
|重复释放|同一分配被释放两次|分配器报错或未定义行为|
|错配释放|`new[]` 配 `delete` 等|析构不完整、内存破坏|
|越界访问|读写不属于对象的元素|静默破坏、崩溃、安全漏洞|
|未初始化读取|读取不确定值|结果随构建和运行变化|
|共享所有权环|强引用计数永远不为零|对象不析构|
|数据竞争|线程无同步地冲突访问|未定义行为、难复现错误|

“堆耗尽”是分配资源不足；“堆缓冲区溢出”是对动态存储越界写。二者不是同一问题。

### 11.2 验证层级

编译时先开启严格警告：

```bash
c++ -std=c++20 -Wall -Wextra -Wpedantic -Wconversion -Wsign-conversion main.cpp
# 结果：尝试构建并输出诊断；输出文件与名称依工具平台，未在本篇实际执行。
```

开发与测试构建可使用：

```bash
c++ -std=c++20 -g -fsanitize=address,undefined \
  -fno-omit-frame-pointer main.cpp -o app
# 结果：支持相应运行库时生成带检测插桩的app；必须实际运行相关路径才产生运行检查。
```

- AddressSanitizer 常用于发现越界、释放后使用、重复释放和部分泄漏；
- UndefinedBehaviorSanitizer 检查多类未定义行为；
- ThreadSanitizer 用于数据竞争，通常不要与 AddressSanitizer 混在同一构建中；
- 静态分析、单元测试、模糊测试和代码审查补充不同边界。

Sanitizer 未报错只说明这次执行覆盖到的路径未触发它能检测的问题，不是程序无缺陷证明。

> [!question] 理解检查
> 为什么开启 AddressSanitizer 后跑通一个正常输入，仍不能宣称内存安全验证完成？

> [!answer]- 参考答案
> 工具只能检测实际执行到的路径和它支持的错误类别；边界输入、异常路径、并发路径和未覆盖分支仍可能有问题。

## 12. 综合实操：独占任务队列与共享配置（Integrated Practice）

### 12.1 任务契约

构建一个顺序执行的任务所有权示例，不是线程池或异步调度器，展示三种不同关系：

- `std::vector<std::unique_ptr<Task>>` 独占拥有每个任务；
- 每个任务共享只读配置，使用 `std::shared_ptr<const Config>`；
- 观察者只查看配置是否仍存在，使用 `std::weak_ptr<const Config>`；
- 处理完成后容器清空，任务自动析构，无裸 `delete`。

```cpp
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>
#include <stdexcept>

struct Config {
    std::string prefix;
};

class Task {
public:
    Task(std::string name, std::shared_ptr<const Config> config)
        : name_{std::move(name)}, config_{std::move(config)} {
        if (!config_) throw std::invalid_argument{"missing config"};
    }

    void run() const {
        std::cout << config_->prefix << name_ << '\n';
    }

private:
    std::string name_;
    std::shared_ptr<const Config> config_;
};

int main() {
    auto config = std::make_shared<const Config>(Config{"run:"});
    std::weak_ptr<const Config> observer{config};

    std::vector<std::unique_ptr<Task>> tasks;
    tasks.push_back(std::make_unique<Task>("extract", config));
    tasks.push_back(std::make_unique<Task>("load", config));

    for (const auto& task : tasks) {
        task->run();
    }

    std::cout << "config owners=" << config.use_count() << '\n';

    tasks.clear(); // 两个 unique_ptr 析构任务，任务释放各自的共享所有权。
    config.reset();

    std::cout << std::boolalpha
              << "config expired=" << observer.expired() << '\n';
}

// 输出:
// run:extract
// run:load
// config owners=3
// config expired=true
```

构造函数拒绝空config，成功创建的Task才可在run中解引用。以下计数只针对本例单线程、无额外副本的确定位置；不能把它当并发协议。

### 12.2 执行流与所有权图

```text
config(shared_ptr) ─────────────┐
                               │ 3 个强所有者
Task extract ─ shared_ptr ─────┤
Task load    ─ shared_ptr ─────┘

tasks(vector)
  ├─ unique_ptr → Task extract
  └─ unique_ptr → Task load

observer(weak_ptr) - - -观察控制块，不增加强计数
```

执行状态：

1. `config` 创建配置，强计数为 1；
2. 两个任务各复制一个 `shared_ptr`，强计数为 3；
3. `tasks.clear()` 依次销毁 `unique_ptr` 及任务，强计数回到 1；
4. `config.reset()` 释放最后一个强所有者，配置销毁；
5. `observer.expired()` 为 `true`。

### 12.3 为什么没有让任务共享所有权

任务队列是任务唯一拥有者，所以 `unique_ptr` 足够。配置确实被多个任务与主流程共同拥有，才使用 `shared_ptr`。观察者不应延长配置生命周期，因此使用 `weak_ptr`。

如果配置实际上保证比所有任务都活得久，也可让任务保存 `const Config&` 或非拥有指针，从而避免共享计数；但这个生命周期约束必须由系统结构可靠保证。

> [!question] 理解检查
> 为什么 `tasks.clear()` 后配置没有立即销毁？

> [!answer]- 参考答案
> 两个任务的共享所有权已经释放，但局部变量 `config` 仍是一个强所有者；直到 `config.reset()` 后强计数才归零。

## 13. 设计检查表（Ownership Checklist）

创建或审查资源接口时逐项回答：

1. 资源的唯一或共享所有者是谁？
2. 借用者的生命周期是否严格短于拥有者？
3. 资源能否直接成为值成员或标准容器成员？
4. 若用 `unique_ptr`，所有权在哪个调用点移动？
5. 若用 `shared_ptr`，多个拥有者是否真实存在，是否可能成环？
6. 异常、提前返回和部分构造时谁负责清理？
7. 复制表示复制资源、共享资源，还是禁止复制？
8. 移动后源对象允许哪些操作？
9. 析构和删除器是否不抛异常？
10. 哪些指针、引用、迭代器或视图会因容器操作失效？
11. 外部输入能否触发超大分配、整数溢出或过深递归？
12. 哪些结论来自静态检查、文档或实际运行？需要Sanitizer时是否覆盖了相关失败路径，而非仅编译加参？

> [!question] 理解检查
> 如果团队无法一句话说明某个 `shared_ptr` 的多个独立所有者是谁，最可能说明什么？

> [!answer]- 参考答案
> 所有权模型尚未澄清，`shared_ptr` 可能只是用来回避生命周期设计；应重新寻找唯一拥有者与明确的非拥有关系。

## 14. 结论与继续学习（Summary）

内存管理可以压缩为五条主线：

1. 作用域、生命周期、存储期和链接属性不能互相替代；
2. RAII把取得与释放绑定到对象，使正常离块和异常展开共享清理逻辑；
3. 首选值与容器，其次独占所有权，最后才考虑真实的共享所有权；
4. 裸指针通常表达借用，裸 `new/delete` 是需要隔离的底层机制；
5. 资源释放、业务状态回滚和并发安全是三个不同问题，必须分别验证。

后续类与多态专题会继续解释：为什么基类析构、对象切片和多态所有权会直接影响资源安全。

> [!question] 理解检查
> 一个类同时拥有内存缓冲区、文件句柄和互斥锁时，最稳妥的第一步是什么？

> [!answer]- 参考答案
> 先为每项资源选择或封装独立 RAII 成员，让成员各自负责释放；再让类依赖成员的逆序析构，尽量遵循零法则而不是手写集中清理。

## 参考资料（References）

- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++存储期与资源所有权/00-C++存储期与资源所有权知识笔记|按概念查阅存储期与所有权]]
- [C++工作草案：块变量初始化](https://eel.is/c++draft/stmt.dcl)
- [C++工作草案：构造失败及栈展开](https://eel.is/c++draft/except.ctor)
- [C++工作草案：shared_ptr](https://eel.is/c++draft/util.smartptr.shared)
- [C++工作草案：unique_ptr修改操作](https://eel.is/c++draft/unique.ptr.single.modifiers)

本篇按C++20核对既有机制，不引入草案新增接口；未声称本轮编译运行、文件写入或Sanitizer验证。
