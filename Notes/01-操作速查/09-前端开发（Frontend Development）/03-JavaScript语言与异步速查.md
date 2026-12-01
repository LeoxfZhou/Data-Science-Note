---
title: JavaScript语言与异步速查
tags: [javascript, operations-reference]
---
# JavaScript语言与异步速查

完整机制见 [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/JavaScript/00-JavaScript语言与异步知识笔记|JavaScript知识笔记]]。下表适用于现代ECMAScript核心；Node/浏览器提供的模块与宿主接口需按实际环境核对。无需安装npm包才能使用这里的语言内置对象。

## 输入、空值和比较

|功能|实际写法|返回值与状态变化|
|---|---|---|
|转换整个数字文本|`Number(text)`|Number或NaN；空白文本为0，不能代替业务校验|
|读整数前缀|`parseInt(text, radix=10)`；调用写`parseInt(text, 10)`|读到非法字符停止；可能接受`12px`为12；radix=10是本表推荐显式值，不是所有省略情况的语义|
|有限数值|`Number.isFinite(value)`|Boolean，不先把字符串转数字|
|安全整数|`Number.isSafeInteger(value)`|Boolean；仍需检查正负和业务上限|
|检查NaN|`Number.isNaN(value)`|只对数值NaN为true；不转换输入|
|检查数组|`Array.isArray(value)`|Boolean；不要用typeof区分数组与普通对象|
|空值默认|`value ?? fallback`|仅null/undefined改用fallback，保留0、false和空串|
|可选属性|`record?.profile?.name`|空值链返回undefined；不是字段形状校验，也不能保护未声明名字|
|严格相等|`left === right`|不做跨类型转换；对象按身份；NaN不等自身|
|特殊数值相等|`Object.is(left, right)`|NaN等自身，正负0不等|
|文本两端空白|`text.trim()`|新字符串，原字符串不变|
|整数金额|`Number.isSafeInteger(cents * count)`|检查计算结果安全性；不自动处理汇率、小数币种及溢出|

```js
const text = " 12 ";
const value = Number(text.trim());
console.log(Number.isSafeInteger(value), value ?? 10, 0 || 10);
// 输出: true 12 10
// 结果: Number可转换此输入；业务上下限仍需另外检查。
```

## 数组与集合

|功能|实际写法|返回值与状态变化|
|---|---|---|
|变换每项|`items.map((item, index) => expression)`|新数组；表达式体返回值，块体要return；元素对象可能共享|
|筛选|`items.filter(item => condition)`|新数组，保留原元素引用|
|找一项|`items.find(item => condition)`|匹配元素或undefined|
|找索引|`items.findIndex(item => condition)`|匹配索引或−1；不能把0当“未找到”|
|是否包含|`items.includes(value, fromIndex=0)`|Boolean；NaN可找到，空位按undefined处理|
|至少/全部满足|`items.some(fn)`、`items.every(fn)`|Boolean；空数组分别false/true|
|汇总|`items.reduce((acc,item)=>next, initialValue)`|最终累积值；不提供初值时空数组会抛TypeError|
|复制区间|`items.slice(start=0, end=items.length)`|浅复制新数组；end不包含，支持负索引|
|原地替换|`items.splice(start, deleteCount, ...inserted)`|返回删除项数组，修改原数组；显式给deleteCount避免误删尾部|
|追加/移除末项|`items.push(value)`、`items.pop()`|push返回新长度；pop返回移除值或undefined，均原地修改|
|数值排序|`items.sort((a,b)=>a-b)`|返回同一数组并原地排序；无比较器默认按字符串|
|复制后排序|`[...items].sort((a,b)=>a-b)`|新容器但元素仍共享；现代环境也可用toSorted|
|无副作用倒序|`items.toReversed()`|新数组；旧环境需检查支持或先复制再reverse|
|值迭代|`for (const item of items)`|逐项读取，可break/continue；不是自动等待异步回调|
|键值映射|`map.set(key,value)`、`map.get(key)`、`map.has(key)`|set返回Map自身；get缺失为undefined，has区分缺失|
|去重|`new Set(values)`|按值/对象身份去重，保留插入顺序；不是深层内容去重|

```js
const items = [{ count: 2 }, { count: 1 }];
const sorted = [...items].sort((a, b) => a.count - b.count);
console.log(sorted[0].count, items[0].count, sorted[0] === items[1]);
// 输出: 1 2 true
// 结果: 原容器顺序不变，排序容器仍共享元素对象。
```

## 对象、函数和作用域

|功能|实际写法|返回值与状态变化|
|---|---|---|
|取字段和默认值|`const { count = 1 } = record`|仅undefined触发默认；null保留|
|浅复制并改字段|`const next = { ...record, count: 2 }`|新外层对象；嵌套字段仍可能共享|
|取自有字符串键|`Object.keys(record)`|自有可枚举字符串键数组；不含Symbol及继承键|
|取键值对|`Object.entries(record)`|二维数组，便于for...of；值为原属性值|
|检查自有键|`Object.hasOwn(record, key)`|Boolean；与`key in record`查继承不同|
|读取原型|`Object.getPrototypeOf(record)`|原型对象或null；不等于读取构造函数的prototype属性|
|显式接收者调用|`fn.call(receiver, arg1)`、`fn.apply(receiver, args)`|立即调用并返回函数结果|
|固定接收者|`fn.bind(receiver, ...prefixArgs)`|新函数，尚未调用；箭头this不被重设|
|收集参数|`function sum(...values) { return values.reduce((a,b)=>a+b,0); }`|定义可调用sum，未调用时不计算；values为数组|
|定义箭头返回对象|`const make = id => ({ id });`|定义make，调用后返回新对象；括号避免被解析为块|
|定义块体箭头|`const double = x => { return x * 2; };`|定义double；遗漏return会返回undefined|
|禁止重新绑定|`const record = { count: 1 }`|record不能改绑，属性仍可变|
|局部可变状态|`let count = 0`|允许重新赋值；初始化前访问为TDZ错误|

```js
"use strict";
const receiver = { value: 3 };
function read() { return this.value; }
const readBound = read.bind(receiver);
console.log(readBound());
// 输出: 3
// 结果: bind创建新函数；调用时使用固定receiver。
```

## 模块与异步

|功能|实际写法|返回值与状态变化|
|---|---|---|
|具名导出|`export { count, save };`|模块公布既有绑定；不是复制全部数据|
|具名导入|`import { save as persist } from './store.mjs';`|建立只读活绑定persist；写完整相对扩展名|
|默认导出/导入|`export default value;`／`import local from './store.mjs';`|使用默认导出槽，不与具名花括号混用|
|动态导入|`import(specifier)`|Promise，成功为模块命名空间，失败需处理|
|已知值进入结果链|`Promise.resolve(value)`|返回跟随value的Promise；value为Promise不等于立刻成功|
|继续成功链|`promise.then(value => nextValue)`|新Promise；返回值/抛错/返回Promise分别决定后续结果|
|处理拒绝|`promise.catch(error => fallback)`|返回fallback会恢复成功；需保留失败则throw|
|清理|`promise.finally(() => cleanup())`|通常透传原结果；清理抛错或拒绝会替换结果|
|等待并接异常|`const value = await promise`|当前async函数/模块暂停后恢复；拒绝在await处抛出|
|独立操作全部成功|`await Promise.all(items.map(start))`|按输入顺序得到结果；任一拒绝，其他操作不自动取消|
|收集所有结局|`await Promise.allSettled(promises)`|每项为status及value/reason；业务失败仍需判断|
|第一个成功|`await Promise.any(promises)`|首个成功值；全部拒绝为AggregateError|
|第一个完成|`await Promise.race(promises)`|首个成功或拒绝；空输入永不完成；不是取消机制|
|串行异步|`for (const item of items) { await work(item); }`|逐项等待，失败若未捕获则结束当前async函数|

```js
async function run() {
  const settled = await Promise.allSettled([
    Promise.resolve(2), Promise.reject(new Error("模拟失败"))
  ]);
  console.log(settled.map(item => item.status).join(","));
}
run();
// 输出: fulfilled,rejected
// 结果: 两个结局均被收集；没有发送请求或写入外部系统。
```

## 诊断与环境边界

|现象|实际检查|返回值与状态变化|
|---|---|---|
|声明前读取报错|检查同作用域let/const及内层遮蔽|TDZ是ReferenceError，不是undefined|
|数字变成拼接|检查输入typeof及+两侧值|明确转换并校验后再计算|
|更新一份记录影响另一份|比较外层与嵌套字段的`===`|定位共享引用，沿修改路径创建必要新对象|
|方法单独调用失败|检查是否从`obj.method()`变成`fn()`|严格模式普通调用this为undefined；按需绑定/包装|
|列表结果全是undefined|检查map箭头块体是否return|补return恢复结果，不能靠加async修复|
|异步外层catch没捕获|检查操作是否await或返回到本链|连接错误传播后再决定重抛或回退|
|循环结束但工作未完成|检查是否用了forEach(async...)|改成串行for...of或map＋all；控制实际并发|
|循环模块初始化失败|定位顶层访问尚未初始化的导出|拆共同依赖或延后调用，不以活绑定推断自动安全|
|模块路径找不到|确认.mjs/.cjs/package模式、扩展名和解析环境|Node包解析与浏览器URL解析不同|
|取消后仍出现结果|确认底层是否支持取消，回调是否检查当前请求身份|race超时不等于底层已停止|

## 使用边界

- 示例只演示语言数据和结果链，不代表服务端事务、持久化或网络请求成功。
- Node运行命令使用已有环境的`node file.mjs`；浏览器要采用模块加载入口，不能把import粘进任意经典脚本就期望有效。
- `toSorted`/`toReversed`、私有字段、顶层await等需目标运行环境支持；不为速查默认安装构建工具或polyfill。
- 输入验证应在可信边界执行，类型声明不能代替它；不把外部文本交给eval/Function执行。
- 数组方法可能读取属性、调用回调或getter；“返回新数组”不等于没有任何副作用。复制也不保证深层独立。
- 实际性能取决于数据规模、分配和宿主行为；不为每个小循环引入并发，也不把async当CPU并行工具。
