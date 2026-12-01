---
title: 从源码到程序：编译、链接与CMake
tags: [cpp, programming, teaching]
version_scope: C++20教学基线；Clang或GCC风格命令；CMake 3.20+
---
# 从源码到程序：编译、链接与CMake

## 先走通一次：文本怎样变成输出

在独立练习目录保存 `main.cpp`，并确保已有支持 C++20 的编译器。这里先观察一条完整路径，后面再打开各个阶段。

```cpp
#include <iostream>
int main() {
    std::cout << "Hello, C++!\n";
    return 0;
}
// 结果：定义程序入口；保存源码不会自动执行。构建并运行后打印 Hello, C++!。
```

在该目录执行（Clang/GCC 风格、Unix 终端）：

```bash
c++ -std=c++20 -Wall -Wextra -Wpedantic -g main.cpp -o hello
./hello
# 期望输出：Hello, C++!
# 状态变化：先从 main.cpp 生成 hello，再启动 hello；会写入输出文件。
```

第一行输入是文本文件，输出是平台程序；第二行输入是这个程序，才产生终端文字。若第一行失败，第二行没有新的程序可运行；目录里遗留的旧 `hello` 甚至可能造成“改了代码却结果不变”的错觉。真实操作应确认构建成功再运行，避免覆盖重要文件。

这两行并不意味着内部只有两步。编译器驱动协调预处理、代码生成与链接；接下来先辨认工具职责，再用中间文件把过程打开。下文输出均为教学预期，不是本次机器实测记录。

## 0. 这篇笔记解决什么问题（Learning Contract）

写出 C++ 源码只是第一步。真正可运行的程序还要经过编译器前端、代码生成、链接器和运行环境。本篇让你能回答：**源码怎样变成可执行文件，IDE、编译器、标准库和构建系统分别负责什么，以及报错应先在哪个阶段定位。**

学完后，你应该能够：

- 区分语言标准、编译器、标准库、构建系统和 IDE；
- 追踪 `.cpp` → 预处理结果 → 目标文件 → 可执行文件；
- 使用标准版本、警告、调试和优化参数编译程序；
- 根据错误发生在编译、链接还是运行阶段选择检查方向；
- 用最小 CMake 项目表达多文件目标；
- 解释 C++ 与 CPython 的执行模型，而不是简单说“编译 vs 解释”。

> [!question] 理解检查
> 为什么在 IDE 里点“运行”失败，不能立即判断是 C++ 语法错误？

> [!answer]- 参考答案
> IDE 只是协调编辑、构建和调试；失败还可能来自编译器未配置、标准不匹配、链接缺少定义、工作目录错误或程序运行异常，必须先确定失败阶段。

## 1. 五个容易混淆的对象（Toolchain Roles）

### 1.1 C++ 语言标准（Language Standard）

标准规定语法、类型系统、标准库接口和程序语义。本文使用 C++20 教学模式，不以最新标准编号作为安装要求。编译器支持某个 `-std` 模式，不代表该版本所有特性都已完整实现，应查看具体编译器状态页。

本知识链以 C++20 作为稳定教学基线，需要 C++23 特性时会明确标注。

### 1.2 编译器（Compiler）

编译器把源码翻译成目标代码，并完成词法、语法、类型和部分静态诊断。常见实现：Clang、GCC、MSVC。

### 1.3 标准库实现（Standard Library Implementation）

`std::vector`、`std::string`、算法和 I/O 等接口由标准规定，但具体代码由库实现提供。Clang 在不同平台可配合 libc++ 或 libstdc++；编译器版本与标准库版本不是同一个概念。

### 1.4 构建系统（Build System）

构建系统描述“有哪些源文件、生成哪些目标、依赖哪些库、使用哪些参数”。CMake 是**构建系统生成器**：它读取 `CMakeLists.txt`，再生成 Ninja、Makefile 或 IDE 工程等底层构建规则。

### 1.5 IDE（Integrated Development Environment）

CLion、Visual Studio、VS Code 等提供编辑、索引、运行和调试界面。IDE 不会替代编译器或构建系统；它只是调用并展示这些工具的结果。

```text
IDE / 编辑器
   ↓ 调用与展示
构建系统（CMake → Ninja/Make/IDE Project）
   ↓ 组织命令
编译器 + 汇编器 + 链接器
   ↓ 使用
C++ 标准库与第三方库
   ↓ 产生
可执行文件 / 静态库 / 动态库
```

> [!question] 理解检查
> 安装了 CLion，为什么仍可能提示找不到编译器？

> [!answer]- 参考答案
> IDE 不一定自带完整工具链；它需要配置可用的 Clang/GCC/MSVC、构建工具和系统 SDK，缺少其中任一项都可能无法构建。

## 2. 从源码到可执行文件（Compilation Pipeline）

假设源文件为 `main.cpp`：

```cpp
#include <iostream>

int main() {
    std::cout << "Hello, C++!\n";
    return 0;
}
// 期望输出：按相邻构建命令成功编译、链接并运行后，输出上面 cout 指定的文字或数值。
```

### 2.1 预处理（Preprocessing）

处理 `#include`、`#define`、条件编译等预处理指令，得到当前源文件经预处理后的翻译单元（Translation Unit）；通常因引入头文件而变大，但大小不是它的定义。

```bash
c++ -std=c++20 -E main.cpp -o main.ii
# 输出文件: main.ii；只做预处理，不生成可执行文件。
```

`-S`、`-c` 作用于源码时会先经过前面的必要阶段，不要求手动生成 `.ii` 才能执行。完整构建也不要求把每个中间结果保存到磁盘。

`#include` 的教学直觉是“把头文件声明带入当前翻译单元”，但真实实现还涉及 include 搜索路径、头文件保护和模块。不要把头文件当成独立运行单元。

### 2.2 编译与代码生成（Compilation）

编译器解析语法、检查类型并生成汇编或内部表示。只生成汇编文本：

```bash
c++ -std=c++20 -S main.cpp -o main.s
# 输出文件: main.s；便于检查生成的汇编，不执行链接。
```

### 2.3 汇编为目标文件（Assembly/Object Generation）

```bash
c++ -std=c++20 -c main.cpp -o main.o
# 输出文件: main.o；包含机器码与未解析符号，通常还不能直接运行。
```

### 2.4 链接（Linking）

链接器把一个或多个目标文件与库组合，解析跨文件符号，生成最终程序：

```bash
c++ main.o -o hello
./hello
# 输出: Hello, C++!
```

Clang 官方驱动的阶段选项正好对应这条链：`-E` 停在预处理，`-S` 停在汇编文本，`-c` 停在目标文件，不指定阶段选项则继续调用链接器。

> [!question] 理解检查
> `main.o` 已包含机器码，为什么通常仍不能直接运行？

> [!answer]- 参考答案
> 目标文件可能含未解析的函数和库符号，也没有完整可执行文件入口和装载信息；链接器必须把所有定义与运行库组合成平台可执行格式。

## 3. 第一个可重复的编译命令（Compiler Command）

```bash
c++ -std=c++20 -Wall -Wextra -Wpedantic -g main.cpp -o hello
./hello
# 输出: Hello, C++!
```

参数逐项解释：

|参数|输入|作用|输出/状态变化|
|---|---|---|---|
|`-std=c++20`|标准模式名称|按 C++20 解析和检查|改变可用语言/库特性|
|`-Wall`|无额外值|启用一组常用警告，不是所有警告|在标准错误输出诊断|
|`-Wextra`|无额外值|增加更多有价值警告|发现未使用参数等问题|
|`-Wpedantic`|无额外值|提示非标准扩展|帮助保持可移植性|
|`-g`|无额外值|写入调试信息|供调试器映射源码|
|`-o hello`|输出路径|指定最终文件名|生成 `hello`|
|`main.cpp`|源文件路径|作为编译输入|进入当前翻译单元|

> [!tip]
> 警告不是“可以永远忽略的小问题”。学习和 CI 阶段应先消除警告；是否加入 `-Werror` 要由项目决定，因为编译器升级可能新增警告并让旧代码突然无法构建。

### 3.1 Debug 与 Release 不是语言模式

常见调试构建：

```bash
c++ -std=c++20 -Wall -Wextra -Wpedantic -O0 -g main.cpp -o hello_debug
# 输出文件: hello_debug；优先可调试性，不代表程序逻辑自动正确。
```

常见优化构建：

```bash
c++ -std=c++20 -Wall -Wextra -Wpedantic -O2 -DNDEBUG main.cpp -o hello_release
# 输出文件: hello_release；启用优化并关闭依赖 NDEBUG 的 assert。
```

- `-O0`/`-O2` 控制优化等级；
- `-g` 控制调试信息，和优化并非绝对互斥；
- `-DNDEBUG` 会影响 `assert`，不应拿它控制必须执行的业务校验。

> [!question] 理解检查
> 为什么 Release 模式通过，仍不能证明程序没有未定义行为？

> [!answer]- 参考答案
> 优化器可以基于“程序没有未定义行为”的前提变换代码；越界、悬空引用等错误可能在不同优化级别呈现不同症状，成功运行一次不是正确性证明。

## 4. 多文件编译与头文件职责（Multiple Translation Units）

一个最小多文件项目：

```text
calculator/
├── include/
│   └── math.hpp
└── src/
    ├── main.cpp
    └── math.cpp
```

`math.hpp` 放声明：

```cpp
#pragma once

int add(int left, int right);
// 结果：公开函数声明，没有执行调用。
```

`math.cpp` 放定义：

```cpp
#include "math.hpp"

int add(int left, int right) {
    return left + right;
}
// 结果：提供函数定义；调用 add(2, 3) 返回 5，本文件自身未调用。
```

`main.cpp` 调用：

```cpp
#include <iostream>

#include "math.hpp"

int main() {
    std::cout << add(2, 3) << '\n';
    return 0;
}
// 期望输出：按相邻构建命令成功编译、链接并运行后，输出上面 cout 指定的文字或数值。
```

分别编译再链接：

```bash
c++ -std=c++20 -Wall -Wextra -Wpedantic -Iinclude -c src/math.cpp -o math.o
c++ -std=c++20 -Wall -Wextra -Wpedantic -Iinclude -c src/main.cpp -o main.o
c++ main.o math.o -o calculator
./calculator
# 输出: 5
```

`#pragma once` 依赖常用编译器支持，可用标准头文件保护宏替代；它防止当前翻译单元重复包含，不消除跨翻译单元的普通函数重复定义。

`-Iinclude` 把目录加入头文件搜索路径，不自动添加 `math.cpp` 到链接输入。头文件主要公开声明和模板/内联定义；普通非内联函数如果在多个翻译单元的头文件中重复定义，可能违反单一定义规则（One Definition Rule, ODR）。

> [!question] 理解检查
> 编译 `main.cpp` 成功，最终链接却提示 `undefined symbol: add`，第一处应检查哪里？

> [!answer]- 参考答案
> 声明已经足够让 `main.cpp` 编译；链接错误说明没有找到匹配定义，应检查 `math.cpp` 是否参与构建、函数签名是否一致，以及目标文件/库是否传给链接器。

## 5. 读懂三类失败（Failure Boundary）

### 5.1 编译错误（Compile Error）

常见原因：语法错误、类型不匹配、名称不可见、头文件缺失、所选标准不支持语法。

```cpp
int main() {
    int count = "three";  // 错误: 字符串字面量不能初始化 int
}
// 预期结果：编译诊断，不生成此程序的新可执行文件；具体报错文本依编译器而异。
```

第一检查点：诊断中的第一个源文件位置和错误，而不是后续级联信息。

### 5.2 链接错误（Link Error）

常见原因：声明有但定义缺失、目标文件没加入、库顺序/路径错误、定义重复、应用二进制接口（Application Binary Interface, ABI）不兼容。

```text
源码可分别编译
   ↓
链接器解析 add(...) 失败
   ↓
检查定义、签名、目标文件与链接库
```

### 5.3 运行时错误或逻辑错误（Runtime/Logic Error）

程序已经生成并启动，但可能崩溃、越界、资源泄漏或输出错误。此时重装编译器通常无效，应最小化输入并使用断言、调试器、测试和 Sanitizer。

```bash
c++ -std=c++20 -g -O1 -fsanitize=address,undefined main.cpp -o hello_san
./hello_san
# 输出: 正常程序仍输出 Hello, C++!；越界或部分未定义行为会产生诊断。
```

Sanitizer 是需要工具链及相应运行库支持的运行时检测工具，只能发现执行路径上覆盖到的部分问题，不能替代测试和代码审查。

> [!question] 理解检查
> 为什么链接错误不应该通过修改函数内部算法来解决？

> [!answer]- 参考答案
> 链接器尚未进入运行逻辑，它找不到符号定义或无法组合目标文件；应先修复构建目标、签名、库和 ABI 契约。

## 6. 最小 CMake 项目（Build Description）

命令行适合单文件学习；正式项目应把源文件与参数写进可版本控制的构建描述。

```cmake
cmake_minimum_required(VERSION 3.20)
project(calculator LANGUAGES CXX)

add_executable(calculator
    src/main.cpp
    src/math.cpp
)

target_include_directories(calculator PRIVATE include)
target_compile_features(calculator PRIVATE cxx_std_20)
set_target_properties(calculator PROPERTIES CXX_EXTENSIONS OFF)

if(MSVC)
    target_compile_options(calculator PRIVATE /W4)
else()
    target_compile_options(calculator PRIVATE -Wall -Wextra -Wpedantic)
endif()
# 结果：描述目标与构建要求；这里没有执行程序。
```

配置、构建、运行是三个不同阶段：

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug
cmake --build build
./build/calculator
# 预期输出: 5
# 前置：已安装 CMake、相应构建工具和编译器；本段为单配置、Unix 路径示例，未声明本次运行。
```

- `-S .`：源码目录；
- `-B build`：把生成文件放在独立构建目录；
- `add_executable`：定义目标及其源文件；
- `target_*`：只把头文件路径、标准和警告施加到指定目标；
- `cxx_std_20`：请求至少理解 C++20 的模式，不锁定恰好 C++20，也不保证所有特性可用。
- `CXX_EXTENSIONS OFF`：请求不使用编译器扩展模式，不构成完整移植性证明。

上述命令适用于普通 Ninja、Unix Makefiles 等单配置生成器。Visual Studio、Xcode 等多配置生成器用 `cmake --build build --config Debug` 选择构建配置，程序默认可能在 `build/Debug/`，Windows 通常带 `.exe`；按实际生成器及输出设置定位，不能固定照抄 `./build/calculator`。配置完成只说明生成了规则，随后才构建和运行。

不要全局堆积编译参数；目标级配置能避免第三方库和不同目标互相污染。

> [!question] 理解检查
> 为什么推荐 `cmake -S . -B build`，而不是把生成文件混在源码目录？

> [!answer]- 参考答案
> 独立构建目录便于切换 Debug/Release、清理生成物、保持源码树整洁，并减少误把二进制或缓存提交到 Git 的风险。

## 7. 跨平台工具链（Platform Differences）

|平台|典型编译器|常见标准库/SDK|常见命令边界|
|---|---|---|---|
|macOS|Apple Clang|libc++ + macOS SDK|`clang++`/`c++`，应用受 SDK 与部署目标影响|
|Linux|GCC 或 Clang|libstdc++ 或 libc++|系统包版本影响编译器和动态库|
|Windows|MSVC、Clang-cl、MinGW-w64|MSVC STL 或 MinGW 运行时|参数风格、ABI 和运行库选择不同|

同一源码跨平台失败时，依次检查：

1. 使用的编译器、架构和标准模式；
2. 头文件与库来自哪个 SDK/包管理器；
3. Debug/Release 运行库与 ABI 是否一致；
4. 文件路径、大小写、换行和字符编码；
5. 是否依赖编译器扩展或未定义行为。

```bash
c++ --version
# 输出模式：当前编译器名称、版本与目标平台；具体内容随机器变化，不引用旧机器的固定值。
```

> [!question] 理解检查
> 为什么“都支持 C++20”仍不能保证两个编译器生成的库可以直接混用？

> [!answer]- 参考答案
> 源语言标准相同不代表 ABI、标准库实现、编译选项和运行库相同；二进制接口不兼容仍会导致链接或运行错误。

## 8. C++ 与 Python 的执行模型（C++ vs CPython）

不能简单概括成“C++ 编译、Python 逐行解释”：

- C++ 通常提前生成平台机器码和可执行文件；
- CPython 通常先把 `.py` 编译成字节码，再由 Python 虚拟机执行；
- NumPy、PyTorch 等 Python 库的大量计算实际由 C/C++/CUDA 扩展完成；
- 性能由算法、数据布局、编译优化、运行时和跨语言开销共同决定。

C++ 的资源管理也不等于“凡事手写 `new/delete`”。现代默认是资源获取即初始化（Resource Acquisition Is Initialization, RAII）、标准容器和智能指针，让对象生命周期自动释放资源。裸内存操作只在确有所有权和性能需求时使用。

> [!question] 理解检查
> Python 调用 PyTorch 很快，为什么不反驳“C++ 常提前编译为机器码”这个事实？

> [!answer]- 参考答案
> Python 负责高层调度，重计算通常进入已编译的 C++/CUDA 内核；整体速度来自跨语言系统，而不是所有 Python 语句都变成本机机器码。

## 9. 一个从空目录到运行的实操（Independent Practice）

建立 `calculator` 多文件项目并完成：

1. 直接用编译器分别生成 `main.o` 与 `math.o`；
2. 链接并得到输出 `5`；
3. 故意漏掉 `math.o`，记录链接器的第一条错误；
4. 使用 AddressSanitizer/UndefinedBehaviorSanitizer 编译；
5. 写入上面的 `CMakeLists.txt`，在安装 CMake 的环境完成 out-of-source 构建；
6. 保存编译器版本、标准模式和完整命令。

> [!success]- 验收条件
> 能解释每个生成文件；正常程序输出 `5`；能区分编译与链接错误；警告为 0；CMake 只配置目标级选项；报告明确区分实际运行与静态核对。

> [!question] 理解检查
> 如果只能保留一条排错原则，为什么应该是“先确认失败阶段”？

> [!answer]- 参考答案
> 预处理、编译、链接和运行各自面对不同输入与状态；先定位阶段可以把搜索范围从整个项目缩小到对应契约，避免用不相关操作掩盖第一故障点。

## 10. 本篇总结（Summary）

1. 语言标准、编译器、标准库、构建系统和 IDE 是五个不同层次。
2. C++ 源码通常经过预处理、编译、汇编和链接生成可执行文件。
3. 标准模式、警告、调试信息和优化等级应显式记录。
4. 编译错误、链接错误和运行错误的第一检查点不同。
5. 多文件项目用头文件公开声明、源文件提供普通定义，并由构建系统组织目标。
6. 教学基线是 C++20；实际特性仍需核对所用编译器和标准库支持。

> [!question] 理解检查
> 从 `main.cpp` 到 `hello` 的最短完整链路是什么？

> [!answer]- 参考答案
> 编译器驱动预处理和编译源码、汇编为目标代码，再调用链接器解析符号并组合运行库，最终生成平台可执行文件 `hello`。

## 参考资料（References）

- [Clang 驱动阶段](https://clang.llvm.org/docs/CommandGuide/clang.html)
- [CMake 特性要求](https://cmake.org/cmake/help/latest/manual/cmake-compile-features.7.html)
- [CMake 构建类型](https://cmake.org/cmake/help/latest/variable/CMAKE_BUILD_TYPE.html)
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/C++/C++工具链与构建/00-C++工具链与构建知识笔记|按概念查阅工具链与构建]]
