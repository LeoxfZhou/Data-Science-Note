---
title: CSS布局与排错速查
tags: [css, operations-reference]
---
# CSS布局与排错速查

已理解机制后查配置和排错顺序；完整解释见 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/CSS布局与响应式/00-CSS布局与响应式知识笔记|CSS知识笔记]]。

## 先定位问题属于哪一层

|现象|先检查|
|---|---|
|样式没有出现|选择器匹配、声明有效性、媒体条件、来源/important/层、特异性和覆盖关系|
|子文字没跟随父颜色|是否已有自己的color声明；继承不与子声明直接争权重|
|width比想象大|content-box/border-box、padding/border、margin、min/max及布局算法|
|Flex项目不缩小|基础尺寸、shrink、自动最小尺寸、长内容；不要只加overflow:hidden|
|Grid列被长字符串撑开|裸fr的自动最小限制、项目min-width、换行/滚动策略|
|z-index很大仍被遮挡|共同祖先下各自的层叠上下文；不是全局比较所有数字|
|sticky不吸附|相关inset、最近滚动容器、可移动空间和包含边界|
|视觉顺序与Tab不同|order/reverse/dense/显式放置不等于DOM重排|

## 常用配置及其作用

```css
*, *::before, *::after { box-sizing: border-box; }
.toolbar { display: flex; flex-wrap: wrap; gap: .75rem; }
.cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.card { min-width: 0; overflow-wrap: anywhere; }
/* 结果: 边框盒口径、可换行工具栏、两列轨道及长文本处理分别配置。
   前提: 对应class存在；不自动生成窄屏单列，也不证明所有内容都适合断字。 */
```

|配置|适用与边界|
|---|---|
|flex: 0 1 auto|不主动增长、允许收缩、自动基础尺寸；不保证内容最小尺寸允许缩到任何值|
|flex: 1 1 200px|以200px起步按条件伸缩；不是固定200px|
|justify-content / align-items|Flex主轴余量对齐/交叉轴项目对齐；先确认轴方向|
|align-content|行的交叉分布；nowrap容器不适用，wrap的实际单行不应简单混同nowrap|
|grid-template-columns|显式列轨道；fr分配空间份额，gap另外占空间|
|repeat(auto-fit,minmax(200px,1fr))|放置后折叠空重复轨道；容器窄于200px仍可能溢出|
|auto-fill|保留空重复轨道，与auto-fit不是“一个按项目一个按容器”|
|grid-column: 1 / -1|跨到显式网格末线，不承诺覆盖所有隐式轨道|
|display: flow-root|建立独立块级格式化上下文，不附带overflow:hidden的裁切|
|overflow-wrap: anywhere|允许必要的长词断点，影响相关内在尺寸；不适合所有代码/标识展示需求|
|white-space: nowrap|不按普通机会换行，可能溢出；省略号需额外宽度/溢出配置|
|line-height: 1.5|继承系数，由每个元素字体求行高；不是固定长度|

## 状态与选择器陷阱

- `:not(.a,.b)`表示都不匹配；不要改成`:not(.a),:not(.b)`的并集。
- `:where()`及其参数特异性为零；`:is/:not/:has`按参数最高特异性参与。
- `disabled="false"`依旧是HTML布尔属性存在，`:disabled`可能仍匹配；CSS不负责修复HTML语义。
- `var(--x,12px)`不保证`--x:red`在padding语境会回退12px，替换后的语法仍需合法。
- `outline:none`会移除焦点提示，不作为常规重置；保持键盘位置可见。

## 需要改变一个条件时

测宽度之外，还要测试增加长标题、减少项目、放大文字、窄屏和键盘操作。分别记录尺寸测量、截图观察与实际跳转，不能用其中一项代替全部验收。可复制页面及手算过程见 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/CSS布局与响应式/02-活动卡片怎样适应不同宽度|布局讲义]]。
