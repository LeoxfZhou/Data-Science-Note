---
title: React组件状态与副作用知识笔记
tags: [react, components, state, effects]
verified: 2026-12-01
versions: React 18及19共有的函数组件与客户端API
---
# React组件状态与副作用知识笔记

React把界面描述为当前数据的结果。它负责调用组件、保留状态并把必要变化提交给宿主环境；浏览器仍负责DOM、布局、绘制和事件。React不自动提供后端接口、路由、持久存储或安全授权。

最少前置是HTML表单、JavaScript函数/数组/模块/Promise。参考 [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/JavaScript/00-JavaScript语言与异步知识笔记|JavaScript]] 与 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/浏览器运行机制/00-浏览器事件渲染与请求知识笔记|浏览器机制]]。TypeScript可辅助工程检查，但不是理解React的必修。

本篇按概念查阅；逐步学习见 [[01-从活动卡片到组件与渲染]]、[[02-表单与列表怎样共享可靠状态]]、[[03-请求结果怎样跟随当前界面]]，操作查询见 [[Notes/01-操作速查/09-前端开发（Frontend Development）/07-React组件状态与Effect速查|React速查]]。示例使用React 18/19共有API和JSX转换环境；不假设浏览器能直接执行JSX，也不覆盖服务端组件或某一全栈框架。

## 1. 元素描述、组件与JSX

组件 (Component) 是可组合的界面单位。函数组件接收属性 (Props)，返回React节点，例如元素、文本、数组或`null`。组件返回的是界面描述，不是立即执行的DOM命令。一个组件可被挂载多次，各位置有独立状态。

JSX是JavaScript的语法扩展。转换工具把它编译成创建元素描述的JavaScript；自动运行时可由工具补入所需JSX函数，旧转换配置可能要求显式导入React。编译JSX与补齐浏览器缺少的API是两件事，转换语法不自动提供所有polyfill。

```jsx
// 在已配置JSX转换的模块中使用；纯函数不修改activity。
export function ActivityCard({ activity, children }) {
  return (
    <article className="card">
      <h2>{activity.title}</h2>
      <p>{activity.seats > 0 ? `剩余 ${activity.seats} 个名额` : '已满'}</p>
      {children}
    </article>
  );
}
// 结果: 定义一个组件；尚未挂载。
// <ActivityCard activity={{title:'读书会', seats:2}}>欢迎参加</ActivityCard>
// 挂载后显示标题、剩余2个名额和“欢迎参加”。
```

大写单标识符`ActivityCard`引用组件，小写`article`表示宿主元素。属性用花括号传表达式，字符串可直接用引号；对象不能直接作为文本子节点，要读取其字段。`children`接收起止标签之间的内容。自定义组件收到`className`也不会自动应用到DOM，必须自行转交。

JSX标签需闭合；并列元素可包在片段 (Fragment) `<>...</>`中，片段不额外生成DOM元素。常用DOM属性为`className`、`htmlFor`、`onClick`，`aria-*`与`data-*`保留连字符。`return (`应在同一行，避免自动分号插入提前返回。

条件可用三元表达式或提前返回；`0 && <span>…</span>`得到数字0，可能显示出来，数量条件写`count > 0 && ...`。字符串作为文本子节点不会被当HTML解析；这不意味着任意URL、直接HTML注入或外部脚本都安全。不要把不可信内容交给`dangerouslySetInnerHTML`。

## 2. 渲染、提交与浏览器绘制

渲染 (Render) 指React调用组件计算下一份界面描述；提交 (Commit) 才把需要的变化应用到DOM并处理相关引用。浏览器绘制 (Paint) 是另一层工作。一次组件函数执行不保证对应一次实际DOM变化或一帧可见画面。

```mermaid
flowchart LR
  A[用户事件或外部结果] --> B[请求状态更新]
  B --> C[React调用组件计算界面]
  C --> D[提交必要DOM变化]
  D --> E[浏览器布局与绘制]
  D --> F[按依赖同步外部系统]
```

图中的Effect与绘制没有统一先后承诺。非交互引起的Effect通常在绘制之后，交互引起的Effect可能在绘制之前；Effect中的重计算仍会占用主线程。

组件渲染必须保持纯粹 (Pure)：相同props/state/context应得到相同描述，不在渲染中发请求、登记全局监听、修改传入对象或下单。React可能重复调用、暂停或放弃某次渲染，未提交的计算不应留下外部痕迹。创建本次渲染局部数组并填充是允许的，修改外部共享数组则不同。

客户端入口通过`createRoot(domNode)`建立根，再调用`root.render(<App />)`。已有服务端生成的React HTML应按水合 (Hydration) 合同使用`hydrateRoot`，不能用客户端新建根的例子推断服务端渲染流程。

## 3. 状态快照与更新队列

`useState(initial)`返回`[当前状态, setter]`。状态 (State) 是React按组件位置保存的记忆，不是组件函数内的可变局部变量。setter请求后续渲染；当前事件处理器闭包里的变量仍是本次渲染快照。

```jsx
import { useState } from 'react';
export function Counter() {
  const [count, setCount] = useState(0);
  function addTwo() {
    setCount(n => n + 1);
    setCount(n => n + 1);
    console.log(count);
  }
  return <button onClick={addTwo}>次数 {count}</button>;
}
// 结果: 初次显示0；首次点击的console输出0，更新提交后显示2。
// 第二次点击输出2，随后显示4；没有把当前闭包中的count改成新值。
```

更新器 (Updater) 依次接收队列中前一步的待更新值。若两次都写`setCount(count + 1)`，它们读取同一快照，例如都请求替换为1，结果不是2。纯更新器中不能发请求或修改旧对象；开发检查可能重复调用它以发现不纯行为。

React可批处理 (Batch) 多个更新以减少提交；不要据此推断每个setter立即改变DOM，或多个独立点击永远合成一次处理。`await setCount(...)`没有等待提交的意义，setter不返回表示提交完成的Promise。

新旧状态通过`Object.is`比较，相同值可跳过不必要的更新；这不是深比较。对象与数组应构造新引用并只复制被修改的层次。`useState`对象更新是替换，不像class的`setState`那样浅合并。

```js
const before = { name: '读书会', options: { seats: 2 } };
const after = { ...before, options: { ...before.options, seats: 1 } };
console.log(before.options.seats, after.options.seats);
// 输出: 2 1
// 结果: after和after.options都是新对象；原数据保留，可比较前后状态。
```

只复制外层再修改`next.options.seats`仍会污染共用的内部对象。数组增加用展开、删除用`filter`、替换用`map`；需要排序先复制，不能直接对state调用原地`sort`。

`useState(() => expensiveInitial())`是惰性初始化，只用于初始化阶段，函数仍须纯粹；不是每次props变化都重算初值。若要保存一个函数本身，setter也需包一层`setHandler(() => newHandler)`，否则React会把它当更新器。

## 4. 身份、列表与状态重置

React通过树中的位置、组件类型及同级`key`识别对应关系。相同位置和身份通常保留状态；移除组件、改变类型或改变key会使相应状态重建。状态不储存在JSX变量名称里。

列表应使用业务稳定ID作为key，key只需在同级列表唯一。数组下标会把身份绑定到位置，插入/删除/排序时，带局部编辑状态的行可能对应到另一条业务数据。每次渲染生成随机key会反复卸载重建，丢输入和焦点。`key`不是普通prop，子组件需要ID时另传`activityId`。

有意重置编辑器时可用`<Editor key={recordId} record={record} />`，使切换记录重新初始化。若希望保留每条记录的未提交草稿，则应把草稿提升并按ID存储，而不能一边重置组件一边期待它替自己记住旧稿。

组件定义放在模块顶层；在父组件内部每次重新定义子组件函数会产生不同类型，可能导致子树状态重置。

## 5. 事件与受控表单

事件处理器 (Event Handler) 是传给React的函数，`onClick={handleClick}`在点击时执行；`onClick={handleClick()}`会在渲染时调用。参数可由闭包传入`onClick={() => choose(id)}`。读取异步前所需的`event.currentTarget.value`应在处理器同步阶段完成，不依赖回调结束后currentTarget仍指向原元素。

受控输入 (Controlled Input) 由state提供当前值，再由`onChange`同步记录用户输入。文本值初始化为`''`，checkbox使用布尔`checked`与`event.target.checked`。不要让同一输入在`undefined`和字符串之间切换受控模式。

非受控输入用`defaultValue`或`defaultChecked`设初值，此后由DOM维护，提交时通过表单数据读取；改变默认值不等于控制当前编辑值。文件输入通常由用户选择，再读取文件列表，不能用普通文本value方式设置文件。

表单提交用`onSubmit`，保留键盘Enter路径；需要由客户端接管才`preventDefault()`。非提交按钮显式`type="button"`，提交按钮`type="submit"`。保留label与输入的关联，状态和错误用可见文字表达。`type="number"`的编辑值也可能暂时为空，先保留字符串，在提交边界验证和转换，不能把空串悄悄当成0。

## 6. 状态归属、派生值与reducer

共享状态提升 (Lifting State Up) 到最近共同父组件：父级持有数据，通过props传值和回调，子级报告意图。不要让父子各自保留一份“已选列表”，再靠Effect相互抄写。

能由现有状态直接计算的值是派生值 (Derived Value)，如筛选结果、已选数量。渲染时计算即可；额外存为state会增加两份值不一致的机会。只有跨渲染需要独立记忆、且无法直接推导的信息才是状态候选。

转换复杂时，`useReducer(reducer, initialState)`返回`[state, dispatch]`。归约函数 (Reducer) 是`(state, action) => nextState`的纯函数，action说明发生什么，不能在reducer中执行请求。所有分支返回完整下一状态；未知action应显式失败或按声明策略处理，不能意外返回`undefined`。这不是必须安装Redux的理由。

```js
function selectionReducer(ids, action) {
  if (action.type === 'clear') return [];
  if (action.type === 'toggle') {
    return ids.includes(action.id)
      ? ids.filter(id => id !== action.id)
      : [...ids, action.id];
  }
  throw new Error(`未知动作: ${action.type}`);
}
const a = selectionReducer([], { type: 'toggle', id: 'a1' });
console.log(selectionReducer(a, { type: 'toggle', id: 'a1' }), a);
// 输出: [] ['a1']（控制台数组排版可能不同）
// 结果: 原数组a没有被第二次调用修改。
```

## 7. Context、自定义Hook与ref

上下文 (Context) 传递某类共享值，消费者通过`useContext`读取上方最近匹配Provider。没有Provider才使用创建时的默认值；Provider明确传`undefined`不会自动退回默认值。Context本身不是持久化数据库或全局状态容器。

```jsx
import { createContext, useContext } from 'react';
const DensityContext = createContext('comfortable');
function Summary() {
  const density = useContext(DensityContext);
  return <p data-density={density}>活动概览</p>;
}
export function Page() {
  return <DensityContext.Provider value="compact"><Summary /></DensityContext.Provider>;
}
// 结果: 挂载Page时Summary读到compact；单独挂载Summary读到comfortable。
// .Provider写法适用于React18/19；React19也支持更简洁的Provider写法。
```

Provider值按`Object.is`比较，创建新对象会改变引用并通知消费者；Context不是自动减少渲染的优化器。先确认状态职责，再考虑分拆不同更新频率的Context。

自定义Hook (Custom Hook) 用`use`开头，将有状态逻辑组合起来。每次调用仍有自己的状态，两个组件调用同一Hook不等于共享同一数据；共享要靠共同父级、Context或明确定义的外部存储。

`useState`、`useReducer`、`useEffect`等常规Hook应在组件或自定义Hook顶层、提前返回之前按稳定顺序调用，不能在事件回调里临时调用。React按调用顺序对应状态，条件性跳过会破坏对应关系。React19的`use(resource)`有专门规则，不要从本文常规Hook规则推导所有API完全一致。

引用 (Ref) 由`useRef(initial)`返回稳定对象，`ref.current`可变但修改不触发渲染。适合保存DOM句柄、计时器ID等非显示状态；显示值用state。DOM节点挂载前或卸载后可能为空，操作前判断。

```jsx
import { useRef } from 'react';
export function FocusField() {
  const inputRef = useRef(null);
  return <><input ref={inputRef} aria-label="活动名称" />
    <button type="button" onClick={() => inputRef.current?.focus()}>定位输入</button></>;
}
// 结果: 挂载后点击按钮将焦点移到输入框；仅修改ref不会重新渲染。
```

## 8. Effect建立和撤销外部同步

副作用同步 (Effect) 用来在已提交界面与外部系统之间建立关系，如订阅、计时器或按当前条件读取资料。`useEffect(setup, dependencies)`中setup可返回清理函数，不能直接返回Promise。

依赖列表包括setup中读取的响应式值：props、state以及组件内声明的变量/函数。React逐项用`Object.is`比较；依赖不是“我希望什么时候运行”的任意开关。遗漏依赖会让闭包使用旧值，不应通过关闭检查伪装修复。

|形式|语义|容易误判的边界|
|---|---|---|
|省略依赖参数|每次相关组件提交后重新同步|若又不断改state，可能循环|
|`[]`|不因响应式依赖变化而重建|卸载/重新挂载仍会重建，开发检查也可额外执行|
|`[roomId]`|roomId变化后的提交清旧建新|不是只在初次运行；对象依赖看引用|

```jsx
import { useEffect, useState } from 'react';
export function OnlineBadge() {
  const [online, setOnline] = useState(null);
  useEffect(() => {
    function refresh() { setOnline(navigator.onLine); }
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, []);
  return <p>{online === null ? '检测中' : online ? '浏览器报告在线' : '浏览器报告离线'}</p>;
}
// 状态变化: 挂载后读取并订阅浏览器网络状态，卸载时移除同一个监听函数。
// 结果: navigator.onLine只反映浏览器判断，不能保证某个API可达。
```

依赖变化时先用旧闭包清理，再用新值setup；卸载也清理。开发Strict Mode可额外进行setup→cleanup→setup来暴露未对称撤销的问题，不应通过“只执行一次”的ref标志隐藏。正确目标是多次建立/撤销仍保持外部资源数量正确。

请求可在setup内部启动async函数，返回同步cleanup。清理时既尝试中止资源，也标记结果过期：取消可能来不及，底层也可能忽略signal。请求对应的身份应随结果保存，渲染时只显示当前身份结果，避免旧结果覆盖新界面。详细实现见第三篇讲义。

订阅Effect不能替代用户事件：购买、发送消息等由明确动作触发的操作应在事件流程中执行，并由服务端保障幂等/权限；不能把“组件出现”当购买授权。

Effect只在客户端执行。只有必须在绘制前测量并同步调整布局时才考虑`useLayoutEffect`；它可能阻塞绘制，不能当默认更快版本。`useMemo`缓存计算、`useCallback`缓存函数身份是性能工具，不是外部副作用容器，也不是正确性保证。

## 9. 请求状态和错误的边界

请求至少区分未开始、加载中、成功空集、成功有数据、失败。仅有`isLoading`和`items`常不足以解释错误；将状态写为带`kind`的对象，可避免同时显示“加载中”和“失败”等非法组合。

`fetch`收到HTTP错误状态通常仍返回Response，须检查`ok`；JSON解析和业务结构验证是后续独立步骤。UI应显示当前请求错误，不把旧请求失败当新请求失败。用户取消是意图改变，不一定要显示网络故障。客户端停止等待不等于服务端已撤销写入。

渲染错误边界 (Error Boundary) 与请求错误处理不同：不要期待组件渲染边界自动捕获任意事件处理器、定时器或Promise拒绝。事件和异步流程须显式捕获并产生可解释状态。完整错误边界实现、服务端数据框架与缓存库属于更深工程主题。

## 10. 排错与理解检查

先问“谁持有权威状态”，再查“此次闭包是什么快照”，最后查“当前外部同步是否仍有效”。输入不动查value/onChange，状态跳错查key与嵌套组件定义，请求回旧查身份与cleanup，Effect循环查对象依赖和state反馈链。不要一开始就加memo或省略依赖。

> [!question] 一个筛选列表同时保存全部数据、关键词和筛选结果三份state，有什么风险？
> 删除一条原数据后，怎样保证显示和数量一致？

> [!answer]- 推演
> 筛选结果由全部数据和关键词决定，额外保存会产生同步遗漏。保留两份独立输入，渲染时filter并读取结果length；无需为每个输入变化启动Effect抄写第三份状态。

> [!question] 清理时调用abort后，还需要判断结果归属吗？

> [!answer]- 推演
> 需要。实现可能忽略signal，已完成的异步工作也可能继续回调。cleanup阻止旧同步实例发布，结果身份防止旧结果被当作当前请求展示；两者与资源取消职责不同。

## 官方参考

- [React：状态快照](https://react.dev/learn/state-as-a-snapshot)、[状态保留与重置](https://react.dev/learn/preserving-and-resetting-state)。
- [useState](https://react.dev/reference/react/useState)、[useReducer](https://react.dev/reference/react/useReducer)、[useContext](https://react.dev/reference/react/useContext)、[Hook规则](https://react.dev/reference/rules/rules-of-hooks)。
- [useEffect](https://react.dev/reference/react/useEffect)、[不一定需要Effect](https://react.dev/learn/you-might-not-need-an-effect)、[受控输入](https://react.dev/reference/react-dom/components/input)、[createRoot](https://react.dev/reference/react-dom/client/createRoot)。
