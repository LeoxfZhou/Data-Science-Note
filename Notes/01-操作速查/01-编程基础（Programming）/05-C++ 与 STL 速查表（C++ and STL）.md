---
title: "C++ 与 STL 速查表（C++ and STL Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - cpp/stl
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "C++17–C++23；编译器支持情况以 cppreference 与实现文档为准"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# C++ 与 STL 速查表（C++ and STL Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
典型编译：`c++ -std=c++20 -Wall -Wextra -Wpedantic main.cpp -o app`（Clang/GCC 风格）。`-g` 提供调试信息；支持相应运行库时可用 Sanitizer 检查执行路径上的部分问题，两者都不证明程序正确。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级工具后核对受影响接口，必要时用最小例子验证；本页示例输出为预期，不意味着已在本机逐项执行。
## 编译、输入与状态检查（Build, Input, and State Checks）

|想检查什么|关键调用或命令|条件与结果|
|---|---|---|
|只预处理|`c++ -std=c++20 -E main.cpp -o main.ii`|不生成可执行文件|
|只到目标文件|`c++ -std=c++20 -c main.cpp -o main.o`|仍经过前置阶段，不链接|
|链接多个目标|`c++ main.o math.o -o app`|匹配符号；头文件搜索路径不替代链接输入|
|CMake 单配置|`cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug`|需要已有工具链；配置成功不等于构建成功|
|CMake 构建|`cmake --build build`|多配置生成器加 `--config Debug`，程序位置依生成器与输出设置|
|查询整数范围|`std::numeric_limits<int>::min()` / `max()`|需 `<limits>`；不能把本机位宽当标准保证|
|浮点除法|`static_cast<double>(sum) / count`|先保证 count 非零；先做整数除法再转换会丢失小数|
|提取整数|`if (std::cin >> value)`|成功后再查业务范围；允许整数前缀，不是完整行验证|
|读取失败分类|`bad()`、`eof()`、`fail()`|状态位可并存；仅eofbit可仍bool为true，末尾数字溢出也可同时fail/eof，不能以eof单独判成功|
|恢复普通格式失败|`clear()` 后 `ignore(max, '\n')`|max 可用 numeric_limits<streamsize>::max()；EOF 不应无限清除重试|
|按成员指定初始化|`Student{.id=7, .name="Alice", .score=95.5}`|C++20 聚合，次序仍须符合成员声明|
|查询候选|`std::holds_alternative<T>(value)`|需 `<variant>`；T 在候选列表中恰好出现一次|
|尝试访问候选|`std::get_if<T>(&value)`|失败返回空指针，先判空；get<T> 失败则抛异常|
|查询异常无值|`value.valueless_by_exception()`|无值不等于业务缺省状态；无值时 visit 抛 bad_variant_access|

`std::visit` 检查每个候选能否调用访问器，但允许隐式转换；需要新增类型强制补分支时，应显式限制兜底，不能假定总会自动报错。`enum class` 不自动验证外部整数属于命名项；`using` 不建立新的强类型。

概念与完整推导：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++工具链与构建/00-C++工具链与构建知识笔记|00-C++工具链与构建知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++基础类型与控制流/00-C++基础类型与控制流知识笔记|00-C++基础类型与控制流知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++自定义类型与状态建模/00-C++自定义类型与状态建模知识笔记|00-C++自定义类型与状态建模知识笔记]]

## 值、引用、指针与生命周期（Values, References, Pointers, and Lifetime）
C++ 资源安全依赖作用域与 RAII（Resource Acquisition Is Initialization）。

|功能（Operation）|实际写法（C++ Usage）|返回值与状态变化|
|---|---|---|
|常量引用|`const T& ref = value;`|不复制且不可经 ref 修改；被引用对象必须存活|
|允许从对象移动|`T moved = std::move(value);`|move 本身是转换，随后可能移动也可能复制；源对象状态由实际类型操作的契约决定|
|独占所有权|`std::make_unique<T>(args...)`|返回 unique_ptr<T>|
|共享所有权|`std::make_shared<T>(args...)`|创建对象及共享所有权句柄；复制句柄才增加同一对象的强引用计数|
|弱引用|`std::weak_ptr<T>(shared)`|不增加强引用计数|
|判空|`ptr == nullptr`|返回 bool|
|多态向下转换|`dynamic_cast<Derived*>(base)`|需有效多态基类指针及适用继承关系；不匹配返回 nullptr，不验证悬空指针|
|自动局部对象清理|`正常离块或异常展开`|析构已构造的自动局部对象；不泛指 static、裸指针所指资源或异常终止|

### 参数与边界（Parameters and Boundaries）
- **借用**：非空不代表存活；查拥有者、容器失效规则和范围，生命周期延长只适用于特定引用绑定场景。
- **释放**：new/delete 与 new[]/delete[] 必须配对；get() 不转移所有权，不能再次交给独立拥有者。
- **异常**：RAII覆盖正常离块和实际异常展开，不保证强制终止的清理；资源释放不等于业务回滚。

### 组合示例（Combined Example）
```cpp
#include <iostream>
#include <memory>
int main() {
  auto p = std::make_unique<int>(7);
  std::cout << *p << "\n";  // 期望输出: 7
}
```
## 借用视图、回调与所有权（Views, Callbacks, and Ownership）

|想做什么|写法|条件与结果|
|---|---|---|
|借用连续整数|`std::span<const int> view{data};`|C++20，需span；只读元素、不保活；data须满足连续序列条件|
|取连续子段|`view.subspan(offset, count)`|不复制元素；offset与count须在范围内，C++20不保证异常兜底|
|辨别两层const|`const std::span<int>` 与 `std::span<const int>`|前者视图对象const但元素可写，后者元素只读|
|取文本片段|`text.substr(pos, count)`|text为string_view时返回借用，pos越界抛out_of_range；不保证空字符终止|
|将视图交给C接口|`owned.c_str()`|先从有效视图复制为string owned；拥有者须持续存活，内嵌空字符仍影响C字符串语义|
|取得观察地址|`owner.get()`|unique_ptr继续拥有，调用者不delete|
|释放独占对象|`owner.reset()`|调用删除器后为空；旧借用失效，不等于只是改变量|
|移交裸资源|`auto raw = owner.release();`|owner变空但对象未销毁；接收方必须承担释放责任|
|临时保持共享对象|`if (auto hold = weak.lock())`|成功得到强拥有者，失败为空；不先靠expired检查保证之后可用|
|观察强计数|`shared.use_count()`|不是并发独占证明，不用于替代同步|
|保存阈值副本|`[threshold](int x){ return x > threshold; }`|闭包保存创建时的阈值；按值捕获指针/视图仍只保存借用|
|读取外部阈值|`[&threshold](int x){ return x > threshold; }`|目标须比每次调用活得久，引用捕获不保活|
|保存异构回调|`std::function<int(int)> operation;`|C++20目标须可复制；默认构造为空，调用抛bad_function_call|
|按值模板回调|`template<class F> void run(F fn)`|左值传入需要复制；移动专用回调需右值或不同借用接口；这里是声明骨架|

- `std::move` 本身不搬运数据；unique_ptr有移后为空的明确合同，不能泛化到任意类型。
- shared_ptr不同实例协调控制块，不保护对象内部状态，也不允许同一句柄变量无同步并发修改。从同一裸指针分别新建控制块可能重复释放。
- 局部static的初始化并发保护不覆盖后续可变状态；thread_local也不是每个任务独立。
- inline影响定义规则，不保证优化展开；默认实参按调用点声明补入。递归除终止条件外，还要有严格进展、深度和数值上限。

概念与完整例子：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++指针引用与借用视图/00-C++指针引用与借用视图知识笔记|00-C++指针引用与借用视图知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++函数回调与递归/00-C++函数回调与递归知识笔记|00-C++函数回调与递归知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++存储期与资源所有权/00-C++存储期与资源所有权知识笔记|00-C++存储期与资源所有权知识笔记]]

## 类接口、文件提交与泛型边界（Classes, Files, and Generic Contracts）

以下按C++20使用；代码形式为关键声明或调用，不是可直接拼接的完整程序。

|想做什么|关键写法|条件与结果|
|---|---|---|
|阻止意外构造转换|`explicit UserId(int)`|仍可显式UserId{3}；合法值检查由构造实现负责|
|检查虚函数覆盖|`int apply(int) const override`|须与基类虚函数匹配；签名不符编译报错|
|经基类拥有对象|`virtual ~Base() = default;`|普通基类delete/default_delete方案需匹配虚析构；智能指针不自动弥补|
|保留多态借用|`const Base& value`|对象须存活；按值Base参数可能切片，抽象Base不能按值实例化|
|表达移动专用对象|`Type(const Type&) = delete;`|同时决定初始构造、移动与移后状态；声明复制/移动后不默认还有隐式默认构造|
|确认文件关联|`in.is_open()`|只查是否打开，不能证明后续读写成功|
|追加文件|`std::ofstream out(path, std::ios::app)`|每次写定位末尾；ate只初始定位且不防截断，追加不等于整条日志原子写|
|严格整数token|`std::from_chars(first, last, value)`|需charconv；同时查ec和ptr==last，整数不跳空白、不接受前导+|
|还原带空格姓名|`in >> std::quoted(name)`|需iomanip；没有开头引号会退回普通提取，格式要求引号时先验证|
|检查写入完成|`out.flush();` / `out.close();`|每阶段查状态；析构释放不等于错误报告，flush不等于断电持久|
|恢复后定位|`in.clear(); in.seekg(0, std::ios::beg);`|clear不修复输入；seekg会清eofbit但已有failbit仍须处理，定位后再查状态|
|提交临时文件|`std::filesystem::rename(tmp, target)`|可替换某些现有目标，不是原子拒绝覆盖；处理并发、文件系统和持久化条件|
|限制模板能力|`template<std::integral T>`|需concepts；约束类型，不证明算术无溢出或业务正确|
|保留转发类别|`std::forward<T>(value)`|需utility，配合推导的未加cv T&&；命名value本身为左值，forward不延长寿命|
|推导调用结果|`std::invoke_result_t<F&, Ref>`|需type_traits；先确保对应调用有效，结果可能是引用/代理/void|
|存回调结果对象|`std::remove_cvref_t<Result>`|去顶层const和引用，不自动把指针/string_view/代理变成深拷贝|
|选择编译期分支|`if constexpr (condition)`|条件须为相应常量表达式；不是掩盖任意语法错误的工具|

格式读取宜先明确分隔符、数量与范围，成功读到最后并不等于全部数据有效。模板“能调用”也不等于回调无副作用或结果独立拥有底层数据。

概念与完整示例：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++类与运行时多态/00-C++类与运行时多态知识笔记|00-C++类与运行时多态知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++文件流与持久化/00-C++文件流与持久化知识笔记|00-C++文件流与持久化知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++模板与泛型接口/00-C++模板与泛型接口知识笔记|00-C++模板与泛型接口知识笔记]]

## 顺序容器（Sequence Containers）
根据随机访问、两端操作、迭代器稳定性和内存连续性选择容器。

|功能（Operation）|实际写法（C++ Usage）|返回值与状态变化|
|---|---|---|
|动态数组|`std::vector<T> v;`|创建连续存储容器；vector<bool>是代理元素特殊化|
|尾部追加|`v.push_back(value)`|原地追加；扩容可能使迭代器和引用失效|
|原位构造|`v.emplace_back(args...)`|原地构造元素，返回引用（C++17+）|
|边界检查|`v.at(i)`|返回引用；越界抛 std::out_of_range|
|无检查索引|`v[i]`|返回引用；越界为未定义行为|
|预留容量|`v.reserve(n)`|容量至少n、大小不变；不能索引尚未存在的元素，重分配使旧借用失效|
|双端队列|`std::deque<T> d;`|支持两端常数时间插入删除|
|双向链表|`std::list<T> l;`|节点式存储；不支持随机访问|
|固定数组|`std::array<T, N> a;`|内嵌固定长度元素；存储期由 array 对象本身决定，不保证在栈上|
|字符串|`std::string s;`|拥有字符序列，可修改|

### 参数与边界（Parameters and Boundaries）
- **元素存在性**：先查size，不用capacity代替元素数量；空容器不能front/back/pop。
- **失效**：vector重分配全部失效；无重分配插入点及之后失效，旧end也要重取。deque两端插入使迭代器失效但保留旧元素引用。
- **成本**：list已知位置插删快，不代表寻找位置快；splice还要求分配器和重载前提符合。

### 组合示例（Combined Example）
```cpp
#include <iostream>
#include <vector>
int main() {
  std::vector<int> v{3, 1};
  v.push_back(2);
  for (int x : v) std::cout << x << " ";  // 期望输出: 3 1 2
}
```
## 关联容器与哈希容器（Associative Containers）
有序容器通常是平衡树；无序容器基于哈希并依赖良好哈希函数。

|功能（Operation）|实际写法（C++ Usage）|返回值与状态变化|
|---|---|---|
|有序映射|`std::map<K, V> m;`|键有序且唯一|
|哈希映射|`std::unordered_map<K, V> m;`|键唯一，平均常数时间查找|
|有序集合|`std::set<T> s;`|值有序且唯一|
|哈希集合|`std::unordered_set<T> s;`|值唯一，无稳定顺序|
|安全查找|`m.find(key)`|返回迭代器；未找到为 m.end()|
|存在判断|`m.contains(key)`|返回 bool（C++20）|
|插入|`m.emplace(key, value)`|返回迭代器与是否插入|
|索引访问|`m[key]`|返回值引用；缺键时插入默认值|
|不插入访问|`m.at(key)`|返回引用；缺键抛 out_of_range|
|删除键|`m.erase(key)`|返回删除数量|

### 参数与边界（Parameters and Boundaries）
- **键合同**：有序容器按比较器等价判键，哈希容器要求等价键同哈希；不在容器内随意改变键身份。
- **状态变化**：operator[]缺键即插入；try_emplace不构造重复键的mapped对象，但实参表达式仍先求值。
- **借用**：unordered rehash使迭代器失效，未删除元素引用/指针保持；不依赖遍历顺序输出快照。

### 组合示例（Combined Example）
```cpp
#include <iostream>
#include <unordered_map>
#include <string>
int main() {
  std::unordered_map<std::string, int> counts;
  ++counts["a"]; ++counts["a"];
  std::cout << counts.at("a") << "\n";  // 期望输出: 2
}
```
## 算法、迭代器与范围（Algorithms, Iterators, and Ranges）
STL 算法通过迭代器或范围操作容器，注意半开区间 `[first, last)`。

|功能（Operation）|实际写法（C++ Usage）|返回值与状态变化|
|---|---|---|
|排序|`std::sort(v.begin(), v.end())`|原地排序，返回 void|
|稳定排序|`std::stable_sort(...)`|比较器等价元素保持原顺序，不一定按operator==判断|
|查找|`std::find(first, last, value)`|返回迭代器或 last|
|二分下界|`std::lower_bound(first, last, value)`|默认less下首个不小于目标；要求对目标满足相应分区，同规则排序是通用充分条件|
|计数|`std::count_if(first, last, pred)`|返回满足条件的元素数量|
|转换|`std::transform(first, last, out, fn)`|需已存在可写元素或插入迭代器；返回推进后的out，back_inserter不是可读结果位置|
|归约|`std::accumulate(first, last, init)`|初值决定累加器类型；double数据配0仍逐步转int，按需用0.0|
|删除惯用法|`v.erase(std::remove(v.begin(), v.end(), value), v.end())`|真正移除并缩短 `vector`|
|范围视图|`v \| std::views::filter(pred)`|返回惰性视图（C++20）|
|最值|`std::minmax_element(first, last)`|返回最小和最大元素迭代器组成的 pair|

### 参数与边界（Parameters and Boundaries）
- **输入前提**：核对区间、迭代能力和比较关系；空范围的all_of/none_of为true，any_of为false。
- **输出空间**：reserve不创造元素；用resize或back_inserter，避免向正在遍历的同一vector追加。
- **位置与身份**：普通排序通常不使vector存储位置失效，但槽位内容会换；find结果不能自动跟踪原记录身份。

### 组合示例（Combined Example）
```cpp
#include <algorithm>
#include <iostream>
#include <numeric>
#include <vector>
int main() {
  std::vector<int> v{3, 1, 2};
  std::sort(v.begin(), v.end());
  std::cout << std::accumulate(v.begin(), v.end(), 0) << "\n";  // 期望输出: 6
}
```
## STL边界操作（STL Boundary Operations）

|需要|关键调用|前提与结果|
|---|---|---|
|改变元素数量|`v.resize(n)`|增长构造、缩小销毁；默认vector<int>增长项为0|
|接着删除遍历|`it = v.erase(it)`|接住下一有效位置；不继续递增原失效it|
|不覆盖唯一键|`auto [it, inserted] = m.insert({key, value});`|失败时it指已有值，不代表请求值已写入|
|缺失才构造|`m.try_emplace(key, args...)`|不覆盖旧值，参数表达式仍求值|
|覆盖或插入|`m.insert_or_assign(key, value)`|明确赋值语义，不与insert混淆|
|预留哈希元素|`m.reserve(n)`|按元素数量准备桶，可能rehash；不是vector的连续capacity|
|取最小堆顶|`std::priority_queue<int, std::vector<int>, std::greater<int>> q;`|需queue/vector/functional；top前判非空，pop不返回值|
|前K个有序结果|`std::partial_sort(first, middle, last)`|middle在合法范围内；前段排序，后段不保证|
|选第n项|`std::nth_element(first, nth, last)`|两侧不排序；nth==last不能解引用，统计分位定义另定|
|按谓词分组|`auto cut = std::partition(first, last, pred);`|前段满足、后段不满足，组内不保证原顺序|
|按条件删除|`std::erase_if(v, pred)`|C++20相应容器重载；不要用remove重排关联容器键|
|集合交集|`std::set_intersection(a0,a1,b0,b1,out)`|两段同规则排序，输出可写且不破坏输入；重复计数取min|
|迭代筛选视图|`auto view = values \| std::views::filter(pred);`|C++20过滤view本身勿机械const；底层/捕获须活着，结果不是快照|
|选择归约顺序|`std::accumulate(...)` 与 `std::reduce(...)`|前者左折叠，后者可重排/重分组，无策略reduce也不保证原顺序|

标准执行策略重载的回调未捕获异常按策略可触发terminate，包括seq对应重载；不能照搬无策略算法外层catch假设。unseq/par_unseq有向量化安全限制，加锁不是通用补救。普通示例不要求为查阅而安装并行运行环境。

概念与完整推导：[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++容器与迭代器/00-C++容器与迭代器知识笔记|00-C++容器与迭代器知识笔记]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++算法与惰性范围/00-C++算法与惰性范围知识笔记|00-C++算法与惰性范围知识笔记]]

## 泛型、可调用对象与现代语法（Templates and Modern C++）
模板在编译期实例化；Concept 可让约束和错误信息更清晰。

|功能（Operation）|实际写法（C++ Usage）|返回值与状态变化|
|---|---|---|
|函数模板|`template<class T> T max_value(T a, T b)`|为具体类型实例化函数|
|Concept 约束|`template<std::integral T>`|只接受满足概念的类型|
|类型推导|`auto value = expression;`|由初始化表达式推导类型|
|结构化绑定|`auto [key, value] = pair;`|创建元素绑定|
|Lambda|`[capture](auto x) { return x; }`|返回闭包对象|
|可选值|`std::optional<T>`|包含 T 或空状态|
|多类型值|`std::variant<A, B>`|保存当前候选；类型切换异常后可能无值，不能保证始终恰好一个值|
|只读字符串视图|`std::string_view`|非拥有字符视图；底层必须存活|
|常量表达式变量|`constexpr int limit{100};`|要求常量表达式初始化；constexpr 函数仍可能在运行时调用|
|格式化|`std::format("{}", value)`|返回字符串（C++20，实现支持有差异）|

### 参数与边界（Parameters and Boundaries）
- **推导**：核对T、const、引用与实际表达式的值类别；同一个T的多个参数不能靠任意转换凑一致。
- **寿命**：返回const T&不延长临时实参寿命；vector拥有视图元素不代表拥有所指字符。
- **约束**：requires检查形式不证明业务语义；回调异常不回滚外部副作用，按值回调也有复制/移动要求。

### 组合示例（Combined Example）
```cpp
#include <iostream>
#include <optional>
std::optional<int> parse(bool ok) { return ok ? std::optional{3} : std::nullopt; }
int main() {
  std::cout << parse(true).value_or(-1) << " " << parse(false).value_or(-1);  // 期望输出: 3 -1
}
```
## I/O、错误与并发（I/O, Errors, and Concurrency）
区分可恢复错误、程序错误和系统错误；避免裸 `new/delete`。

|功能（Operation）|实际写法（C++ Usage）|返回值与状态变化|
|---|---|---|
|控制台输出|`std::cout << value`|写入标准输出，返回 ostream 引用|
|文件输入|`std::ifstream in(path)`|构造输入流；失败状态可检查|
|整行读取|`std::getline(in, line)`|返回输入流引用，可在条件中检查提取成功；并非返回 bool|
|抛异常|`throw std::runtime_error(msg)`|栈展开并传播异常|
|捕获异常|`catch (const std::exception& e)`|按引用捕获多态异常|
|错误码|`std::error_code ec`|保存非异常式系统错误|
|创建线程|`std::jthread worker(fn)`|启动线程并在析构时请求停止、连接（C++20）|
|互斥锁|`std::mutex`|保护共享状态|
|作用域加锁|`std::lock_guard lock(mutex)`|构造时锁定，析构时释放|
|异步任务|`std::async(std::launch::async, fn)`|返回 future；调用策略为新线程异步执行|
|取得结果|`future.get()`|返回结果或重新抛出任务异常；只能取一次|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `catch` 吞掉错误。

### 组合示例（Combined Example）
```cpp
#include <future>
#include <iostream>
int main() {
  auto f = std::async(std::launch::async, [] { return 6 * 7; });
  std::cout << f.get() << "\n";  // 期望输出: 42
}
```
## 高频工作模式（Common Workflows）
- **最小闭环（Minimum Loop）**：先用最小输入跑通读取、转换、验证与输出，再替换真实数据。
- **组合优先（Composition First）**：把解析、业务逻辑和 I/O 分层，便于单元测试和复用。
- **可观测性（Observability）**：在边界处记录输入规模、关键参数、耗时和异常，不记录凭据。
- **可复现性（Reproducibility）**：固定随机种子、依赖版本和配置，并保存数据与模型版本。
## 常见错误与排查（Common Errors and Troubleshooting）
- **类型或范围不匹配**：检查声明、模板实参、转换发生顺序、数值范围及容器大小；C++ 对象没有通用的 `.dtype/.shape` 接口。
- **隐式修改**：链式操作前确认是否原地修改；必要时显式复制并写测试。
- **边界遗漏**：至少覆盖空输入、单元素、重复值、极端值和非法参数。
- **版本漂移**：遇到弃用警告时查询当前官方迁移说明，不长期屏蔽警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++工具链与构建/00-C++工具链与构建知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++基础类型与控制流/00-C++基础类型与控制流知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++自定义类型与状态建模/00-C++自定义类型与状态建模知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++指针引用与借用视图/00-C++指针引用与借用视图知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++函数回调与递归/00-C++函数回调与递归知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++存储期与资源所有权/00-C++存储期与资源所有权知识笔记]]
- [[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/模型制品与推理运行时/01-模型制品与ONNX：从导出到数值验收]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++类与运行时多态/00-C++类与运行时多态知识笔记|C++ 类、对象、继承与多态]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++文件流与持久化/00-C++文件流与持久化知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++模板与泛型接口/00-C++模板与泛型接口知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++容器与迭代器/00-C++容器与迭代器知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++算法与惰性范围/00-C++算法与惰性范围知识笔记]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/C++/系统案例（System Examples）/01-通讯录管理系统（Address Book Management System）]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/C++/系统案例（System Examples）/02-职工管理系统（Employee Management System）]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/C++/系统案例（System Examples）/03-机房预约系统（Computer Room Reservation System）]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/C++/系统案例（System Examples）/04-演讲比赛流程管理系统（Speech Contest Workflow System）]]
## 官方参考（Official References）
- [cppreference](https://en.cppreference.com/w/)
