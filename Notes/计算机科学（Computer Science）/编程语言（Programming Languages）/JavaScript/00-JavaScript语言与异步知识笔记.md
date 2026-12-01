---
title: JavaScript语言与异步知识笔记
tags: [javascript, programming, asynchronous]
---
# JavaScript语言与异步知识笔记

JavaScript用值表示数据，用函数组织计算，用对象维护有身份的状态，用模块划分依赖，用Promise连接尚未完成的结果。理解这条链，比记住孤立的语法陷阱更容易判断程序为什么出错。

本篇从变量、表达式和控制流开始，不要求先掌握Python。覆盖常用语言核心、对象/函数、模块和异步错误链；DOM、网络、定时器及页面绘制属于宿主环境 (Host Environment)，这里只解释与语言衔接所需的边界。顺序讲解见 [[01-从输入值到可靠的数据变换]]、[[02-函数怎样保留状态并操作对象]]、[[03-模块与异步结果怎样连接]]；操作入口见 [[Notes/01-操作速查/09-前端开发（Frontend Development）/03-JavaScript语言与异步速查|JavaScript速查]]。

## 1. 语言、运行环境和程序入口

ECMAScript规定语言语法、值、对象及Promise等机制；浏览器提供DOM、页面事件等能力，Node.js提供文件、进程等能力。`console`也是宿主提供的观察接口。能够执行加法不代表环境一定有`document`；Promise属于语言也不代表它会自己发送请求。

表达式 (Expression) 求出一个值，例如`price * count`；语句 (Statement) 安排声明、判断、循环或返回。`=`把右侧结果赋给左侧绑定/属性，`===`比较值，不能互换。块用`{}`组织语句，对象字面量也用`{}`，含义由语法位置决定。标识符区分大小写，字符串可用单/双引号，模板字符串用反引号并以`${expression}`插入表达式。

本文单文件例子可放入`.mjs`后用已有Node运行，也可在支持相关语法的浏览器模块中使用；模块采用严格模式 (Strict Mode)。控制台的顶层作用域和显示方式可能不同，复现作用域问题时优先使用独立文件。行尾显式写分号；自动分号插入不会替你理解意图，例如`return`之后换行可能直接返回`undefined`。

```js
const unitPrice = 30;
let count = 2;
count += 1; // 读取旧count，加1，再写回同一绑定。
console.log(`合计：${unitPrice * count}`);
// 输出: 合计：90
```

## 2. 声明、初始化与作用域

绑定 (Binding) 是名字与值的联系。`let`允许重新赋值；`const`在声明时初始化并禁止重新赋值，但它引用的对象仍可能改变。`var`具有函数/脚本层面的作用域，不以普通块作为边界；新代码通常用`const`，确需重新绑定时用`let`。

词法作用域 (Lexical Scope) 按代码声明位置嵌套查找名字，先查当前环境，再查外层；内层同名绑定遮蔽外层。声明所在环境进入后、`let`/`const`初始化前属于暂时性死区 (Temporal Dead Zone, TDZ)，读取会抛`ReferenceError`，连`typeof`也不能绕过。`let value;`执行完之后才把绑定初始化为`undefined`。

```js
let count = 2;
try {
  // 内层count已经遮蔽外层，但尚未初始化。
  console.log(count);
  let count = 3;
} catch (error) {
  console.log(error.name);
}
console.log(count);
// 期望输出:
// ReferenceError
// 2
```

“提升”描述声明在实际语句执行前参与环境建立的效果，不是引擎真的把源代码搬到文件顶部。`var`绑定通常提前初始化为`undefined`，赋值仍在原位置；函数声明通常在其作用域初始化时可用，函数表达式则要等赋值语句执行。不能把这些结论合成“声明前读取一律是undefined”。模块顶层绑定不自动成为全局对象属性。

## 3. 值的类型、转换和比较

### 3.1 原始值与对象

语言类型共八种；除Object外为原始值 (Primitive Value)。类型属于值，变量可以先后绑定不同类型的值。动态类型不等于没有类型，也不等于任何运算都有效。

|类型|用途与关键边界|
|---|---|
|Undefined|唯一值`undefined`，常见于未提供参数、缺少属性、无显式返回值|
|Null|唯一值`null`，可用作应用约定的明确空值；不是对象|
|Boolean|`true`/`false`；条件表达式会做布尔转换|
|String|不可变的UTF-16码元序列；`length`不一定等于用户感知字符数|
|Number|双精度浮点数，包括`NaN`和正负无穷；安全整数范围为±(2^53−1)|
|BigInt|任意精度整数，写作`2n`；不能直接与Number混合做一般算术|
|Symbol|可用作不与普通字符串键冲突的属性键；每次`Symbol()`创建不同身份|
|Object|可有属性和内部行为；数组、函数、Map、Promise也都是对象|

`typeof null`是历史结果`"object"`，需单独判断；数组用`Array.isArray(value)`，可调用函数的`typeof`通常是`"function"`。`typeof`不能提供完整业务数据形状，也不能验证对象一定有正确字段。

```js
console.log(typeof null, Array.isArray([]), typeof (() => 1));
console.log("😀".length, [..."😀"].length);
console.log(Number.isSafeInteger(9007199254740992));
console.log(7n / 2n);
// 期望输出:
// object true function
// 2 1
// false
// 3n
// 结果: 字符串展开按码点迭代，也仍不保证一个元素就是一个可见字素。
```

原始值本身不能被原地改写；给字符串变量赋另一个字符串是在改变绑定。对象赋值则复制同一对象的引用值，不复制对象内容。参数传递也是值传递：对象参数与调用方暂时引用同一个对象，改属性可被双方观察，给参数重新赋值不会重绑调用方变量。无需用“所有原始值在栈、对象一定在堆”解释这些语言保证，具体内存布局由实现决定。

### 3.2 转换必须符合输入合同

`Number(text)`尝试转换整个字符串，`parseInt(text, radix)`解析合法整数前缀，二者适用任务不同。`Number("")`为0；`parseInt("12px", 10)`为12，并未证明整个输入有效。业务要求十进制整数时，应先校验文本形状，再转换和检查范围。

`+`既可能数值相加也可能字符串连接；`"2" + 1`为`"21"`。`Number.isNaN(x)`只检查值是否为数值NaN，不像全局`isNaN`先做转换。有限值检查用`Number.isFinite`，整数检查用`Number.isInteger`，安全整数检查用`Number.isSafeInteger`，按合同组合而非只查`typeof`。

布尔转换中，`false`、`undefined`、`null`、正负0、`NaN`、`0n`、空字符串为假；普通对象、空数组、`"0"`、`"false"`都为真。浏览器历史对象`document.all`有特殊兼容行为，不作为业务真假判断方案。

`a || b`返回首个真值或最后一个操作数，`a && b`返回首个假值或最后一个操作数；它们并不一定返回Boolean。`a ?? b`只在a为null/undefined时选b，适合保留合法的0或空字符串。可选链`a?.b`只短路空值，不验证类型，也不能保护一个从未声明的标识符。

```js
const limit = 0;
console.log(limit || 10, limit ?? 10);
console.log(Number(""), Number.isNaN(Number("12px")), parseInt("12px", 10));
console.log(({ profile: null }).profile?.name ?? "未填写");
// 期望输出:
// 10 0
// 0 true 12
// 未填写
```

### 3.3 相等不等于内容相同

`===`不做跨类型强制转换；对象比较身份，两个字段相同的对象仍不同。`NaN === NaN`为false，`+0 === -0`为true；`Object.is`分别给出true和false。Map/Set使用的相等规则把NaN视为同一个键，也合并正负0。`==`有类型转换规则；新业务代码优先明确转换后用`===`，读旧代码仍须知道`null == undefined`为true，不应把所有`==`结果当随机行为。

浮点运算可能产生舍入误差；`0.1 + 0.2 !== 0.3`不是语言忽然改变类型。误差容限须匹配数量级和业务精度，不能统一加`Number.EPSILON`解决所有问题。金额可按业务使用安全范围内的整数最小单位，或经验证的十进制方案。

## 4. 控制流、集合和数据变换

`if/else`选择路径；`for`维护初始化、条件与每轮更新；`while`反复检查条件；`break`结束循环，`continue`进入下一轮。函数中的`return`结束本次函数调用，不只是结束一轮循环。`switch`匹配后若无`break`会继续后续分支，除非明确需要贯穿，否则应终止分支。

数组是有序的索引集合，索引从0开始；`for...of`读取可迭代对象的值，适合数组；`for...in`枚举可枚举字符串属性名，可能含继承属性，不宜作为数组值循环。普通对象默认不可直接`for...of`，可先用`Object.entries`得到自身可枚举字符串键值对。

|操作|结果与副作用|
|---|---|
|`map(fn)`|返回映射后的新数组；回调仍可能修改原元素对象|
|`filter(fn)`|返回通过判断的新数组；保留原元素身份|
|`find(fn)`|返回首个匹配元素或undefined；不复制元素|
|`some(fn)`/`every(fn)`|返回Boolean，遇到决定结果的元素可提前结束；空数组分别false/true|
|`reduce(fn, initial)`|累积为一个值；提供初始值便于处理空数组|
|`slice(start, end)`|复制区间，end不包含；浅复制，不改原数组|
|`splice(start, deleteCount, ...items)`|原地删除/插入，返回被删除元素|
|`sort(compareFn)`|原地排序；默认按字符串比较；数值升序可用`(a,b)=>a-b`|
|`toSorted(compareFn)`|返回排序后的新数组；旧运行环境需核对支持或先复制再sort|

稀疏数组的空位与显式undefined并非处处相同；例如map跳过空位。入门数据处理优先构造稠密数组，并在边界明确缺失数据表达。

解构 (Destructuring) 从对象/数组取值；默认值只处理undefined，不处理null。展开 (Spread) 在数组中消费可迭代值，在对象中复制自身可枚举属性，均不是深复制。剩余参数 (Rest Parameter) 用`...name`收集余下参数为数组，须放参数列表末尾。

```js
const rows = [{ id: "a", count: 2 }, { id: "b", count: 0 }];
const active = rows.filter(row => row.count > 0);
const labels = active.map(({ id, count }) => `${id}:${count}`);
const total = rows.reduce((sum, row) => sum + row.count, 0);
console.log(labels.join(","), total, active[0] === rows[0]);
// 输出: a:2 2 true
// 状态变化: 创建active和labels数组；rows及元素属性没有被本例修改。
```

Map适合任意值作为键，`get`缺失返回undefined，可用`has`区分存储了undefined的情况；Set保存唯一值，去重对象时按身份而非字段。对象更适合固定字段记录。不能把JSON序列化往返当通用深复制：BigInt、循环、函数、undefined、Date、原型等有各自限制。宿主的`structuredClone`支持更多数据，但也不是所有对象均可复制，需按数据合同选工具。

## 5. 函数、闭包与this

函数是一等值 (First-class Value)：可赋值、传参和返回。回调 (Callback) 只是被交给其他代码调用的函数；`map`回调同步调用，Promise反应处理器稍后调用。没有显式`return`时返回undefined，箭头表达式体自动返回，箭头块体仍需`return`。

默认参数在实参为undefined时求值；对象默认参数在每次调用时创建。普通函数可使用自身`arguments`，它是类数组对象；箭头没有自身arguments，优先用剩余参数明确输入。JavaScript不按参数类型自动选择同名函数重载；需要自己判断输入合同，或用不同函数名。

闭包 (Closure) 是函数与其创建时可访问词法环境的联系。闭包捕获绑定，不是拍下一个永不变化的值快照。外层调用结束后，只要返回函数仍可访问相关绑定，状态就仍可使用；每次外层调用建立独立环境。

```js
function makeCounter(start = 0) {
  let count = start;
  return () => ++count;
}
const first = makeCounter();
const second = makeCounter(10);
console.log(first(), first(), second());
// 输出: 1 2 11
// 状态变化: first保留的count为2，second保留的count为11，互不共享绑定。
```

普通函数的`this`主要由调用方式决定：`obj.method()`以obj为接收者；严格模式下`fn()`为undefined；`call/apply`显式提供接收者，`bind`创建固定接收者的新函数；`new`为可构造函数创建实例并执行构造逻辑。箭头函数没有自身this，沿词法环境取外层this，call/bind不能替它另设this；箭头也不可作为构造函数。

变量按声明位置查找，与普通函数this按调用方式绑定是两套机制。把`obj.method`作为值取出再调用，可能失去接收者；需要传`obj.method.bind(obj)`或包装为`() => obj.method()`。闭包可长时间保留数据，垃圾回收基于可达性而非“函数return就销毁全部变量”；解绑不用的回调和释放外部引用比机械禁止闭包更准确。

## 6. 对象、属性与原型

对象属性键为字符串或Symbol。数据属性保存值及可写/可枚举/可配置标记，访问器属性通过getter/setter计算读写行为。因此读取属性也可能执行代码，展开对象会读取可枚举属性值，不保证复制访问器描述符。

原型链 (Prototype Chain) 支持委托查找：先找对象自身，再沿内部原型找，直到null。`Object.hasOwn(obj, key)`只检查自有属性；`key in obj`也查原型。普通赋值通常在实例上创建/更新自有属性，但继承的setter、只读属性等会改变结果，不能概括为永远覆盖。

```js
const defaults = { category: "reading" };
const event = Object.create(defaults);
event.title = "共读";
console.log(event.category, Object.hasOwn(event, "category"), "category" in event);
event.category = "workshop";
console.log(event.category, defaults.category);
// 期望输出:
// reading false true
// workshop reading
```

`class`把构造、原型方法、继承等组织为明确语法，但不是另一套基于复制的对象系统。实例字段在实例自身，普通实例方法在类的prototype上；`static`成员在类本身。`extends`建立继承关系，派生构造器使用this前须调用`super()`。私有字段`#name`有语言访问限制，给属性取下划线名字则只是一种约定。

函数对象的`.prototype`属性与对象内部的原型不是一回事：通常`new C()`得到实例的内部原型为`C.prototype`，而`Object.getPrototypeOf(C)`描述C这个函数自身的原型。并非所有函数都可new或都有prototype。`instanceof`受原型关系、自定义行为与跨realm影响，不能替代外部数据校验。

## 7. 模块与依赖的执行顺序

ES模块 (ES Module, ESM) 用`export`公布绑定、`import`连接绑定，拥有独立顶层作用域且自动严格。具名导入必须匹配导出名，可用`as`改本地名；默认导出使用默认导入语法。静态import位于模块顶层，依赖可在执行前分析；这不表示所有值已在“编译时”计算完毕。动态`import(specifier)`返回Promise，可用于条件加载。

导入是只读的活绑定 (Live Binding)：导出模块更新自己的绑定，导入方下次读取能观察更新；导入方不能给该绑定重新赋值，但若值为可变对象，仍可能改其属性。循环依赖不是自动安全：执行时读取尚未初始化的导出绑定会报错。优先把共同合同下沉到独立模块，或把必须延迟的读取放进明确调用阶段。

Node可用`.mjs`明确选择ESM，用`.cjs`选择CommonJS；`.js`还受package配置及运行时规则影响。原生ESM相对导入写完整扩展名。浏览器模块通过URL加载，裸包名需导入映射或构建工具等支持，不能因为Node能找到包就假定浏览器也能。

CommonJS的`require`是加载函数，`module.exports`是导出值，均非ECMAScript关键字；返回对象可以被多个调用者共享。不要把“CommonJS值拷贝”误解为对象深复制。ESM/CommonJS互操作随运行时版本及模块特征变化，不建立“永远不能互相加载”或“完全等价”的规则。

## 8. Promise、await与错误传播

Promise表示一个结果的完成状态：等待 (Pending)、成功 (Fulfilled)、拒绝 (Rejected)。成功或拒绝后不能转换状态，但成功值若是对象，其属性不会自动冻结。调用`resolve(otherPromise)`会跟随对方结果，此时可能仍在等待；“已确定如何解决”与“已成功”不同。

构造器传入的执行器同步运行；then处理器通过作业 (Job) 调度，当前同步调用链结束后才执行。一次Promise不创建一个工作线程，也不会自动把CPU重计算移走。宿主把这些作业与自身事件循环整合，浏览器与Node的全部队列顺序不能只靠一句“微任务优先”推断。

```js
console.log("A");
const ready = new Promise(resolve => {
  console.log("B");
  resolve(2);
});
ready.then(value => console.log("D", value));
console.log("C");
// 期望输出: 依次为A、B、C、D 2，每项一行。
// 结果: 执行器同步运行，成功处理器稍后运行；没有网络或线程任务。
```

`then`返回新Promise：处理器返回普通值→新链成功；抛异常→新链拒绝；返回Promise/thenable→新链跟随它。没有return的处理器会以undefined成功，可能导致后续步骤过早开始。`catch`是拒绝处理，若返回回退值就把链恢复为成功；仅记录日志而不重抛也会吞掉失败。`finally`适合清理，一般保留原结果，但自身抛错或返回拒绝Promise会替换原结果。

`async`函数调用总返回Promise；函数体会执行到首个await才让出当前执行。`await`接收值或Promise，暂停当前async函数的后续部分，不阻塞整个线程；成功时产生值，拒绝时在await处抛异常。同步try/catch无法捕获未await、未return到当前链的未来拒绝；应在真正拥有该异步操作的调用层处理。

|组合|成功/失败合同|边界|
|---|---|---|
|`Promise.all(items)`|全部成功，按输入顺序返回数组；任一拒绝则拒绝|不自动取消其他工作；空输入成功为[]|
|`Promise.allSettled(items)`|等全部完成，返回每项status及value/reason|业务失败仍须自行解释；空输入为[]|
|`Promise.race(items)`|跟随首个完成的结果，无论成功失败|空输入一直等待；不取消输掉的操作|
|`Promise.any(items)`|首个成功；全部拒绝时为AggregateError|空输入拒绝；不是“第一个完成”|

串行等待适合后项依赖前项；独立工作可先创建Promise再统一等待，但并发量须控制。`forEach(async ...)`不收集和等待回调返回的Promise；用`for...of`串行，或`map`得到Promise数组后`Promise.all`连接失败链。Promise没有通用强制取消能力；AbortSignal等是宿主/API约定，需要底层操作支持。

## 9. 边界验证与排错顺序

外部输入先验证存在性、类型、格式和业务范围，再进入核心计算；JSON解析成功只证明语法有效。避免把不可信字符串交给eval或Function执行，也不要假定TypeScript将来会自动验证运行时数据。

排错按因果顺序：先看输入值及类型→名字是否在可访问且已初始化的作用域→是否意外共享对象→普通函数的调用接收者→模块模式/路径/初始化顺序→异步结果是否被return/await连接→错误在哪一层被处理。把异常名、发生语句和条件一起记录，比只记“JS有坑”更可迁移。

## 参考

- [ECMAScript语言类型](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html)、[执行环境](https://tc39.es/ecma262/multipage/executable-code-and-execution-contexts.html)、[函数对象行为](https://tc39.es/ecma262/multipage/ordinary-and-exotic-objects-behaviours.html)。规范网页持续更新，本篇采用已稳定的语言核心，不将页面年份等同全部运行时支持。
- [Promise规范](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-promise-objects)、[Node ES模块](https://nodejs.org/api/esm.html)。核对日期：2026-12-01；本地关键例子核验环境为Node 26.10.0，版本敏感的加载互操作须按目标环境复查。
