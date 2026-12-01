---
title: CSS布局与响应式知识笔记
tags: [css, frontend, layout, responsive]
---
# CSS布局与响应式知识笔记

层叠样式表 (Cascading Style Sheets, CSS) 描述文档如何展示。HTML先提供元素、内容与语义，CSS再选择元素、决定属性值、计算盒尺寸与排布。理解布局需要沿着“匹配什么→哪个声明生效→盒子多大→如何分配空间→内容放不下怎么办”追踪，不能把所有现象都归结为选择器权重。

本篇覆盖常用选择器、层叠与继承、盒模型、普通流、Flex、Grid、定位和响应式排错。最少前置是理解HTML元素、class和父子关系，可查 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/HTML与文档结构/00-HTML与文档结构知识笔记|HTML与文档结构]]。顺序学习见 [[01-从样式冲突到可计算的盒子]]、[[02-活动卡片怎样适应不同宽度]]。这里不展开全部装饰、动画或历史浏览器兼容接口。

## 1. 规则、匹配和状态

一条样式规则包含选择器 (Selector) 和声明块；声明由属性和值构成。无效属性或不受支持的值通常使该声明被忽略，不代表整份样式表一定失效。

```css
.event-card {
  padding: 1rem;
  border: 1px solid #777;
}
/* 结果: class包含event-card的元素获得内边距和边框；其他声明仍可能参与层叠。 */
```

|写法|匹配关系|
|---|---|
|`p`、`.card`、`#main`|元素类型、class词、id|
|`[disabled]`、`[data-kind="book"]`|属性存在、属性值相等|
|`[class~="card"]`|空白分隔的属性词列表中包含card，不是任意子串|
|`[href^="https:"]`、`[href$=".pdf"]`、`[data-id*="part"]`|字符串前缀、后缀、子串；匹配不证明URL真实或安全|
|`.card.featured`|同一元素同时有两个类|
|`.card p`、`.card > p`|任意深度后代、直接子元素|
|`h2 + p`、`h2 ~ p`|同父节点下紧随的元素兄弟、后续匹配兄弟|
|`.card, .notice`|匹配任一分支的并集|

伪类 (Pseudo-class) 描述状态或结构条件，例如`:hover`、`:focus-visible`、`:checked`、`:disabled`、`:nth-child()`。伪元素 (Pseudo-element) 描述元素的一部分或生成的盒，例如`::before`、`::after`、`::selection`。伪元素不是HTML树中新插入的普通元素；不要只用生成内容承载必需说明。

`:nth-child(2)`按全部元素兄弟计数，`:nth-of-type(2)`按同标签类型计数；二者从1开始。`:nth-child(2 of .card)`先筛选.card再取第二个，不等同于所有场景下的nth-of-type。文本换行节点不计入这里的元素序号。

```css
.card:not(.archived, .hidden) { border-color: #245; }
/* 结果: 只匹配既没有archived也没有hidden类的card。
   不等价于.card:not(.archived), .card:not(.hidden)：逗号会形成并集。 */
.card:has(> input:checked) { background-color: #eef6ff; }
/* 结果: 支持:has的环境中，拥有直接子级已选input的card被匹配；不改变选中状态。 */
```

`:is()`选择参数中的任一分支，`:where()`也能组织选择，但自身及参数对特异性贡献为零；`:is/:not/:has`按参数中最高特异性参与计算。普通选择器列表中无效分支可能使整条规则无效，`:is/:where`具有宽容列表行为；不能把同样的容错承诺套给`:not/:has`。具体语法与支持范围查 [Selectors Level 4](https://www.w3.org/TR/selectors-4/)。

## 2. 层叠先确定候选，再比较优先关系

层叠 (Cascade) 是同一元素同一属性存在多个声明时的选择过程。首先排除不适用的规则，例如选择器不匹配、媒体条件不满足或声明无效；然后按来源、重要性及相应层级等排序。同一比较阶段尚未分出结果，才继续看后续条件。

浏览器默认样式属于用户代理来源 (User-agent Origin)，用户定制样式属于用户来源，网页开发者样式属于作者来源。普通作者声明通常胜过普通用户和浏览器声明；重要声明的来源顺序反转，用户的重要声明可覆盖作者的重要声明。动画和过渡还参与独立优先级：运行中的过渡可胜过重要声明，动画值通常胜过普通声明但低于重要声明。`!important`改变的是层叠重要性，不是给选择器额外加一个“权重数字”。

层叠层 (Cascade Layer) 用`@layer`事先定义样式组顺序。对于同来源普通声明，后声明的层优先于前层，未分层普通声明优先于分层声明；重要声明的层顺序反转。行内style还具有元素附着声明的优先位置，不能只把它当一个普通ID选择器。

```css
@layer base, components;
@layer base { #notice { color: navy; } }
@layer components { .notice { color: maroon; } }
/* 推演结果: 对同时匹配两者的元素，在仅这些普通作者声明时，components层的maroon胜出。
   层顺序先于选择器特异性，不因base中有id就自动胜出。 */
```

选择器特异性 (Specificity) 常表示为三元组：ID数量、类/属性/伪类数量、类型/伪元素数量，按位从左到右比较，不按十进制进位相加。例如`#main p`是(1,0,1)，`.card .title`是(0,2,0)，前者较高。这个比较只在前面的层叠条件相同时有意义。作用域规则还可能用到作用域接近性 (Scoping Proximity)，距离作用域根更近者优先；仍相同才由声明出现顺序决定。没有使用`@scope`的基础示例不需要人为制造这一层。

不要为了修样式一路加ID或important。先在开发者工具查看规则是否匹配、是否被覆盖、所属层和最终计算值；修正确的来源或边界比增加竞争更可维护。[CSS层叠与继承](https://www.w3.org/TR/css-cascade-5/)、[作用域与排序](https://www.w3.org/TR/css-cascade-6/#cascade-sorting)

## 3. 继承与初始值不是另一场权重竞争

继承 (Inheritance) 决定未由当前元素指定的可继承属性如何从父元素取得值。文字颜色、字体等常可继承；盒尺寸、margin、padding通常不自动继承。父元素用了很强的选择器，也不会让继承颜色压过子元素自己的普通color声明。

|关键字|含义|
|---|---|
|`inherit`|显式使用父元素的该属性计算值|
|`initial`|使用该属性规范定义的初始值，不是某个HTML元素的浏览器默认外观|
|`unset`|可继承属性按inherit处理，其他按initial处理|
|`revert`|回退当前层叠来源的影响；作者样式中可能露出用户样式，不保证总是浏览器默认|
|`revert-layer`|回退当前层的影响，具体仍依层叠规则|

`all`可整体重置很多属性，但不重置`direction`、`unicode-bidi`及自定义属性；给按钮写`all: unset`可能同时去掉需要的外观与交互提示，不能把“清空样式”当无风险操作。简写也会重置未写出的子属性，例如后写background简写可能把先前background-color重置。

自定义属性 (Custom Property) 以`--`开头，使用`var()`取值，普通未注册自定义属性通常参与继承：

```css
:root { --space: 1rem; }
.card { padding: var(--space, 12px); }
/* 结果: --space有效时padding取1rem；回退值不是“所有不适合padding的值”的万能补救。 */
```

如果`--space`存在却为`red`，替换后不满足padding语法，不能认为必然改用12px。变量替换后的有效性要在属性语境判断。参见 [CSS自定义属性](https://www.w3.org/TR/css-variables-1/)。

## 4. 尺寸、单位与盒模型

盒模型 (Box Model) 从内向外是内容、内边距 (Padding)、边框 (Border)、外边距 (Margin)。以下宽度算式限于普通、非替换、没有额外最小/最大约束干扰的示例；margin不属于border-box宽度。

|box-sizing|width=200px、左右padding各16px、左右border各2px时|
|---|---|
|content-box|内容宽200；边框盒宽200+32+4=236px|
|border-box|边框盒宽200；内容宽200−32−4=164px|

```css
.card {
  box-sizing: border-box;
  width: 200px;
  padding: 16px;
  border: 2px solid #777;
}
/* 推演结果: 在无其他尺寸约束、无额外缩放时，边框盒200px，内容区164px；margin另计。 */
```

border-box不保证任何数值都能塞进去：内容尺寸不能为负，边框和内边距本身就超过指定尺寸时，实际外部尺寸仍可能大于指定width。`min-width`、`max-width`、布局算法和内容最小尺寸也会影响最终大小。[CSS尺寸与box-sizing](https://www.w3.org/TR/css-sizing-3/#box-sizing)

|单位/值|参考与边界|
|---|---|
|px|CSS像素，不应直接等同某个显示器物理像素|
|rem|相对根元素字体大小，便于统一间距尺度|
|em|一般相对当前元素字体；用于font-size时依据继承来的字体大小|
|百分比|参考由属性定义，不能统一解释为父元素同方向尺寸；不确定高度尤其容易使height百分比不按预想计算|
|vw/vh|视口比例；移动浏览器动态界面需区分小/大/动态视口单位svh/lvh/dvh|
|auto|按该属性和布局规则求值，不总是0或填满|

`line-height: 1.5`传递无单位系数，子元素按自己的字体计算；`line-height: 24px`传递长度，字体变大时可能显得拥挤。行盒还受同一行其他内容影响，不把line-height视为所有行内元素边框盒的高度。

`calc()`做带单位运算，`min/max/clamp`给尺寸设上下边界。运算仍须满足属性语法与参考条件；`width:100%`外加content-box内边距可能溢出，并不因为写了百分比就自动响应式。

## 5. 普通流、外边距合并与格式化上下文

普通流 (Normal Flow) 是未被浮动或绝对定位等移出的布局路径。常见横排文档中，块盒通常沿块方向依次排列，行内内容在行内方向排布并换行。`display`同时涉及元素对外怎样参与布局和对内怎样组织内容；例如flex容器本身可以作为块级盒，而内部项目采用Flex规则。

普通块布局中某些相邻块向外边距会合并 (Margin Collapsing)。两个正margin合并取较大者，不相加；正负参与时按最大正值加最小负值，纯负取绝对值最大的负值。父与首/末子元素也可能在满足条件时合并；有边框、内边距、行内容等分隔时条件不同。Flex/Grid项目之间不按普通块的margin合并规则处理。

块级格式化上下文 (Block Formatting Context, BFC) 为内部块布局提供边界，例如容纳内部浮动、阻止自身与子元素的外边距跨边界合并。`display: flow-root`能明确表达建立这种边界的目的；overflow:hidden也可能建立相关上下文，却还会裁切内容，不应作为通用“万能修复”。Flex/Grid创建各自的格式化上下文，不需要把它们都混称为同一种BFC。[CSS显示模型](https://www.w3.org/TR/css-display-3/)、[外边距合并](https://www.w3.org/TR/CSS22/box.html#collapsing-margins)

## 6. Flex：沿一条主轴分配空间

弹性布局 (Flexible Box Layout, Flexbox) 适合导航、工具栏等以一个方向组织的内容。容器`display:flex`让直接参与流的子项成为Flex项目；不是所有后代自动成为同一级项目。主轴 (Main Axis) 由flex-direction决定，交叉轴 (Cross Axis) 与它垂直；row沿行内方向，不能无条件称为“从左到右”。本篇数值例子假定horizontal-tb、ltr、row。

|容器配置|职责|
|---|---|
|flex-direction: row/column及reverse变体|选择主轴及排列方向；不改变DOM顺序|
|flex-wrap: nowrap/wrap/wrap-reverse|是否允许分行及交叉方向；正确拼写为nowrap|
|gap|项目/行之间的间隙，不等于外侧margin|
|justify-content|沿主轴分配伸缩之后剩余的对齐空间|
|align-items / align-self|交叉轴上项目的默认对齐/单项覆盖|
|align-content|多行容器中行的交叉方向分布；nowrap单行容器不适用，实际只排一行的wrap容器不能简单等同nowrap|

项目`flex`明确写三项最容易解释：增长因子grow、收缩因子shrink、基础尺寸basis。`flex:0 1 auto`是常见初始组合；`flex:none`为0 0 auto；`flex:auto`为1 1 auto。单数字简写在浏览器通常展开为带0%基础尺寸，百分比与0长度在不确定主轴尺寸时可能不同，教学计算优先显式给basis。

在没有约束导致冻结、增长因子总和至少1的简化情形，剩余正空间按grow比例增加到基础尺寸；负空间按`shrink × 内部基础尺寸`的比例扣除，而不是只看shrink。

例如容器内部宽600px、gap20px、两项基础200与100、grow为1与2：余量=600−20−200−100=280；增量为280/3与560/3；最终约293.33与286.67px，前者并不等于后者的一半。收缩例中容器280px、gap20px、基础200与100、shrink均1：缺40，按200:100分摊，约173.33与86.67px。数值已扣gap，未另加margin/padding/border。

这些是算法内部的条件化算例，不是任何页面的直接预测公式。自动最小尺寸、min/max约束、grow总和小于1、项目冻结后的再分配都会改变结果。常见长字符串溢出时，项目的自动最小尺寸可能挡住收缩；有意允许内容区缩小时可设`min-width:0`，同时决定文字换行或滚动策略。wrap只决定分行，不能保证每个项目都能装进一行。[Flex布局算法](https://www.w3.org/TR/css-flexbox-1/#resolve-flexible-lengths)

## 7. Grid：先确定轨道，再放项目

网格布局 (Grid Layout) 同时组织行列。网格线 (Grid Line) 分隔轨道 (Track)，相邻行列围出单元格；项目可跨多格。显式网格由template定义，放置超出显式范围时可能生成隐式轨道，用grid-auto-rows/columns约束。网格不是HTML数据表语义，不能用display:grid替代th/td表达的数据关系。

```css
.sessions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
.sessions > * { min-width: 0; }
/* 推演结果: 内部宽600px时，两个等分轨道各(600-20)/2=290px；内容仍需自身溢出策略。 */
```

`fr`是柔性轨道的空间份额，不等于整个容器宽度的百分比。固定轨道、gap和最小尺寸条件会先占据空间；裸1fr含自动最小限制，长内容可造成与直觉不同的尺寸。`minmax(0,1fr)`允许轨道最小为0，但不会把文字自动变成可读的短文字。

`grid-column:1 / 3`跨第1到第3条列线，也就是两个轨道；`1 / -1`到显式网格末线，不保证覆盖后来所有隐式列。`grid-template-areas`给区域命名，同名区域须构成矩形，`.`可留空。`grid-auto-flow:dense`会填洞，可能改变视觉顺序，不能靠它修复阅读顺序。

自动重复的`auto-fill`与`auto-fit`都先计算可容纳的重复轨道；放置后，auto-fit折叠空的重复轨道及相关间隙，auto-fill保留。若空间足够三列而只有两项，auto-fit可让两项通过fr利用腾出的空间；不能简单说一个按项目、一个按容器。

`min-content`表示按允许的软换行尽可能收缩后的内在尺寸，受最长不可断部分等影响，不是最短单词；`max-content`是不采用软换行时的内在需求。`fit-content()`在可用范围内约束尺寸，但最小内容要求可能仍超过给出的限值。`justify-items/align-items`定位项目在各自区域内的位置；`justify-content/align-content`定位轨道整体在容器中的分布，不是同一个问题。[Grid轨道与自动重复](https://www.w3.org/TR/css-grid-2/)

## 8. 定位与层叠上下文

|position|与普通流的关系及定位基准|
|---|---|
|static|普通布局，top/left等偏移不按定位方式生效|
|relative|保留原流位置，再相对原位置偏移；邻居不会自动填补它视觉移走后的空位|
|absolute|脱离普通流，按其绝对定位包含块放置；常用有定位的祖先建立基准|
|fixed|脱离普通流，常相对视口；transform等祖先可能建立不同包含块|
|sticky|保留流位置，在指定滚动范围内按阈值偏移；需要相关inset和足够空间，受祖先滚动容器影响|

包含块 (Containing Block) 是计算某些尺寸/偏移的参考区域，不永远是DOM父元素。`transform`等也能影响定位基准，不能只寻找position非static祖先就认为覆盖所有情况。

层叠上下文 (Stacking Context) 把内部绘制顺序作为一个整体参与外层排序。根、fixed/sticky、带非auto z-index的relative/absolute、部分Flex/Grid项目、opacity小于1、transform等都可能建立上下文；will-change只有预示相应属性时才有相关效果。一个上下文内部的z-index再大，也不会直接越过外层兄弟上下文的排序边界。应找到共同祖先下各自先进入的上下文，再比较，而不是全页面选最大数字。[定位与绘制顺序](https://www.w3.org/TR/css-position-3/#painting-order)

## 9. 响应式、长内容与排错顺序

响应式布局 (Responsive Layout) 按可用空间和使用条件调整。先让宽度、换行和轨道具有弹性，再在内容确实放不下时设断点 (Breakpoint)；不要仅按某款设备名字固定数值。

```css
.page { width: min(100% - 2rem, 60rem); margin-inline: auto; }
.cards { display: grid; grid-template-columns: 1fr; gap: 1rem; }
.card { min-width: 0; overflow-wrap: anywhere; }
@media (min-width: 48rem) {
  .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* 结果: 默认单列，视口达到断点时两列；page限制阅读宽度，长不可断文本可在必要处断开。
   前提: HTML设置适当viewport；极端狭小空间、内容最小宽度仍需实际检查。 */
```

`overflow-wrap:anywhere`允许为避免溢出增加断点，也影响相关最小内容计算；`word-break:break-all`更激进，不宜为了修一条URL让所有正文难以阅读。`white-space`控制空白与换行，`overflow`控制超出盒子的处理。单行省略常配合nowrap、hidden及text-overflow:ellipsis，但信息被截断后应有可达的完整内容；表格/代码更可能适合局部滚动而非强行断字。[CSS文本溢出](https://www.w3.org/TR/css-text-3/#overflow-wrap-property)

媒体查询 (Media Query) 根据视口或用户偏好等条件决定规则适用；`prefers-reduced-motion`可用于减少非必要动画，但不等于自动修复全部动效。容器查询 (Container Query) 则关注组件所在容器；需要建立合适的查询容器，不能直接把媒体查询条件换个关键词。组件级策略可后续扩展，本篇主例保持媒体查询。

排错顺序：确认规则匹配与计算值→确认盒尺寸及包含块→检查布局轴/轨道/间隙→检查自动最小尺寸及长内容→检查裁切、定位和层叠上下文。保留焦点可见性，不用outline:none消除“难看的框”；不靠order、reverse或dense把视觉顺序改得与键盘/阅读顺序矛盾。

## 阅读参考与验证边界

- [Front-End-Basics CSS](https://github.com/qiqihaobenben/Front-End-Basics/tree/392289bc466bd7abb70b47f67cca89cc86c61678/docs/css)，作者qiqihaobenben，仓库CC-BY-SA-4.0；其中历史口诀须按具体规范和条件判断。
- [realgeoffrey HTML与CSS笔记](https://github.com/realgeoffrey/knowledge/blob/59f9c5ac53add549307bb742c1019deae45ffeda/网站前端/HTML+CSS学习笔记/README.md)，作为布局问题与边界的阅读索引，原仓库GPL-2.0。

本文代码与数值用独立例子组织。注释中的尺寸是声明了条件的推演，不是对你的浏览器做过测量的报告；浏览器和辅助技术支持需在目标环境验证。
