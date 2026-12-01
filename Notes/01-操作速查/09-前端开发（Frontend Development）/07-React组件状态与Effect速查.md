---
title: React组件状态与Effect速查
tags: [cheatsheet, react, hooks]
verified: 2026-12-01
versions: React 18及19共有客户端API
---
# React组件状态与Effect速查

查询入口：[[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/React/00-React组件状态与副作用知识笔记|React知识笔记]]。需要完整示例时读 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/React/02-表单与列表怎样共享可靠状态|表单与列表]]、[[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/React/03-请求结果怎样跟随当前界面|Effect与搜索请求]]。本页不覆盖所有框架、服务端组件与路由API。

## 1. 环境与入口

|检查项|预期|错误时先查|
|---|---|---|
|react与react-dom|使用匹配的版本|锁文件、重复依赖、无效Hook调用|
|JSX|由既有构建工具转换|裸浏览器不能执行JSX|
|裸包导入|由构建工具或明确import map解析|不能仅放script type=module就假定可解析react|
|根容器|元素实际存在|脚本入口时机、ID拼写|
|createRoot|客户端新建界面|已有服务器React HTML使用hydrateRoot|
|静态类型|可选TypeScript支线|类型声明不验证HTTP响应|

```jsx
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
const element = document.getElementById('root');
if (!element) throw new Error('缺少root');
const root = createRoot(element);
root.render(<App />);
// 结果: 在已有React/JSX工程中请求挂载App；App.jsx是本地模块，不是npm包。
// root.unmount()用于移除整个根；不要每次点击都createRoot。
```

安装/升级前读取现有package与锁文件，沿用项目包管理器及版本策略；不要照抄一个无版本的安装命令覆盖现有依赖。普通学习笔记不要求为了验收安装React环境。

## 2. JSX与身份

|需求|写法/规则|风险|
|---|---|---|
|自定义组件|大写单标识符`<Card />`|小写按宿主标签处理|
|多根内容|`<>...</>`|片段不产生额外DOM|
|动态文本|`{item.title}`|不要直接输出整个对象|
|CSS类|`className`|自定义组件须自己转交|
|label关联|`htmlFor`或包住input|不可只靠placeholder标识输入|
|无障碍/数据属性|`aria-*`、`data-*`|保留连字符|
|条件|三元或明确布尔条件|`0 && ...`会得到0|
|列表身份|同级唯一且稳定的业务ID|随机key导致重建；下标在重排时串状态|
|读取业务ID|另传id或对象|key不是普通props|
|有意重置|更换组件key|重置局部state与DOM，不保留未提升草稿|
|组件定义|模块顶层|父组件内新定义可能改变类型|

## 3. Hook合同

|API|输入|返回/行为|边界|
|---|---|---|---|
|useState|初始值或纯初始化函数|当前值、稳定setter|初值不随后续props自动重置|
|setter|下一值或纯更新器|请求更新，返回undefined|不能await它等待DOM提交|
|useReducer|纯reducer、初始参数、可选init|state、dispatch|reducer返回完整下一状态|
|useRef|初始current|稳定引用对象|改current不触发渲染|
|useEffect|setup、可选依赖数组|建立外部同步；可返回cleanup|setup不能直接为async函数|
|useContext|createContext得到的对象|最近Provider的值|无Provider才用静态默认值|
|useMemo|纯计算函数、依赖数组|缓存计算结果|性能工具，不放外部副作用|
|useCallback|函数、依赖数组|缓存函数身份|不自动减少所有子树工作|

常规Hook放在函数组件或自定义Hook顶层、提前返回前。不在条件、循环、事件或普通函数中调用。React19的use(resource)另有规则，不能将其例外推广给useState/useEffect。

## 4. 更新不生效或读取旧值

|现象|原因|修复方向|
|---|---|---|
|setter之后log仍旧值|当前渲染闭包是快照|计算next或观察后续渲染，别await setter|
|两次加1只增加1|两次都用同一旧快照替换|依赖前值时传纯更新器|
|改对象后不重画|返回了相同引用|复制变化路径并返回新对象|
|嵌套旧数据也变了|只复制外层、内层仍共用|每个被修改层都复制|
|部分字段消失|useState对象是替换|显式保留其他字段；不依赖class浅合并行为|
|状态每次重置|类型/key变化或卸载|查嵌套定义、随机key、条件树位置|

```js
const state = { filters: { query: '' }, ids: ['a'] };
const next = { ...state, filters: { ...state.filters, query: '书' } };
console.log(state.filters.query, next.filters.query, state.ids === next.ids);
// 输出: 空字符串、书、true（具体控制台分隔样式不同）
// 结果: 只复制变化路径；未修改ids可以继续共享。
```

Object.is不是深比较。不要为了“通知更新”先修改旧state再复制，这仍污染旧快照。先构造新值，再提交。

## 5. 表单与状态归属

|需求|建议|避免|
|---|---|---|
|受控文本|value始终字符串，onChange同步更新|undefined与字符串混用|
|受控勾选|checked布尔值，读取target.checked|把value当选中状态|
|非受控初值|defaultValue/defaultChecked|期待后续默认值变化等于受控编辑|
|数字输入|保留编辑字符串，提交时验证转换|空串直接Number变0而被误接受|
|提交|form onSubmit处理Enter与按钮|只绑定按钮click漏键盘路径|
|其他按钮|显式type=button|表单中意外提交|
|总数与筛选|从权威state派生|Effect反复抄写第二份数据|
|多组件同步|提升最近共同父级或明确Context|两次调用同一Hook误以为共享状态|

回调向上传递意图，props向下提供值。Context可减少层层传参，但其value引用变化仍会通知消费者；共享值与性能问题分别设计。

## 6. Effect选择与清理

|任务|放置位置|判断理由|
|---|---|---|
|filter/map、格式化|渲染期间纯计算|由现有输入直接推导|
|用户点击报名|事件处理流程|明确的业务动作，不是挂载同步|
|订阅窗口事件|Effect＋移除监听|外部资源需要对称建立/撤销|
|按当前请求读取数据|Effect或框架数据机制|依赖变化意味着旧同步过期|
|点击后聚焦DOM|事件＋ref|读取已挂载节点，先判空|
|绘制前测量定位|必要时useLayoutEffect|会阻塞绘制，不是默认优化|

依赖变化的提交：旧cleanup→新setup；卸载：cleanup。开发Strict Mode可能额外setup/cleanup检查，不能以“只跑一次”标志掩盖不对称资源管理。

依赖列表固定长度、内联书写，包含setup读取的响应式值。[]不表示跨卸载、重新挂载永远只执行一次。对象/函数依赖按Object.is比较，不深看字段；不要隐藏依赖来强行控制时机。

Effect不是后台线程；非交互Effect通常可晚于绘制，交互Effect可能早于绘制。昂贵同步代码仍会阻塞主线程。Effect不在服务器渲染时执行。

## 7. 异步结果最低检查集

|路径|必须确认|失败表现|
|---|---|---|
|新请求|有独立身份与loading|旧数据被贴到新条件下|
|HTTP返回|检查response.ok|404误当正常JSON业务结果|
|解析成功|验证业务字段/ID|列表key冲突或渲染对象错误|
|成功空集|独立空状态|空结果误报故障|
|当前失败|捕获并显示可理解状态|未处理Promise拒绝|
|旧成功/旧失败|不得覆盖当前结果|慢请求倒灌|
|清空/卸载|撤销发布权并尝试abort|旧回调恢复已退出界面|
|同词重试|比较请求身份而非仅字符串|第一次A冒充第三次A|

Abort只尝试停止资源，不保证服务端回滚；还要撤销旧任务发布权。结果保留request身份，渲染时拒绝不匹配结果。不要在finally无条件setLoading(false)，否则旧任务可关闭新任务的loading。

本地模拟器、纯函数测试、真实React挂载和真实HTTP是不同证据。用Promise手工控制时序可检查竞态合同；未安装React或未运行浏览器时，不声称Strict Mode/DOM焦点/屏幕状态已验。

## 8. 安全与性能边界

JSX文本不解析HTML；dangerouslySetInnerHTML、URL、外部脚本仍需独立审查。客户端隐藏按钮不替代服务器权限，Context中保存用户信息不等于建立可信授权。

先修状态归属和Effect反馈环，再测性能；不要用memo掩盖正确性问题。大列表、昂贵计算、上下文高频更新分别定位；useMemo/useCallback缓存不是业务保证，不应改变移除缓存后的正确结果。

class组件仍受支持，旧生命周期/Fiber源码不直接构成当前公共API合同。React19新API需按具体文档核对，不把新API无说明地放进React18示例。

## 官方入口

[useState](https://react.dev/reference/react/useState) · [useReducer](https://react.dev/reference/react/useReducer) · [useEffect](https://react.dev/reference/react/useEffect) · [useContext](https://react.dev/reference/react/useContext) · [useRef](https://react.dev/reference/react/useRef) · [受控输入](https://react.dev/reference/react-dom/components/input) · [状态身份](https://react.dev/learn/preserving-and-resetting-state)。
