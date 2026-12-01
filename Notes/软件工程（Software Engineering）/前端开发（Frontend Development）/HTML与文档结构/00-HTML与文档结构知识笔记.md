---
title: HTML与文档结构知识笔记
tags: [html, frontend, accessibility, forms]
---
# HTML与文档结构知识笔记

超文本标记语言 (HyperText Markup Language, HTML) 用元素表达文档内容、结构和交互控件的意义。它不是把文字摆到坐标上的绘图语言：同一份结构可以交给视觉浏览器、键盘操作、阅读模式和辅助技术使用。层叠样式表 (Cascading Style Sheets, CSS) 负责样式与布局，JavaScript负责需要程序控制的行为；HTML自身已经提供链接导航、表单、原生按钮等行为。

本篇从零解释文档、语义、链接、基础资源、表单和可访问性 (Accessibility)。不要求先会JavaScript。DOM在这里介绍到“结构和状态为何不同”，具体查询、修改及事件传播属于浏览器运行时；复杂布局另有CSS主题。按概念查阅本篇，逐步学习可读 [[01-从文本到可理解的网页结构]] 与 [[02-从输入控件到表单提交]]，两篇均可独立起步。

## 1. 元素、属性与文档树

元素 (Element) 通常由起始标签、内容、结束标签组成；属性 (Attribute) 描述元素的标识、配置或关系。标签名决定元素类别，属性名决定值怎样解释，不能凭外观给所有属性套同一种规则。

```html
<p id="intro" class="summary">本页介绍 <strong>HTML</strong>。</p>
<!-- 结果: p包含两段直接文本和一个strong子元素；id是intro，class含summary。 -->
```

这里`p`是段落，`strong`表示重要性；加粗是常见默认外观，重要性才是语义。元素可以嵌套，但必须符合内容模型 (Content Model)：例如段落不能装任意章节容器，链接内部不能随意再套交互按钮。浏览器能显示不代表结构合法，它可能已修复原标记。

`img`、`input`、`meta`等是空元素 (Void Element)，不放子内容，不写结束标签。在普通`text/html`中，写`<div />`不会得到XML式的自动闭合`div`；不能混淆HTML与XML解析规则。属性值通常加引号，文字中的`<`和`&`在需要避免被当作标记/字符引用时分别写作`&lt;`和`&amp;`。

布尔属性 (Boolean Attribute) 以“是否存在”表达真假。例如`disabled`、`checked`、`required`：`disabled="false"`仍然存在，因此仍禁用。要表达不禁用，应移除属性。`aria-*`、`contenteditable`等并不统一使用这套规则，不能机械照搬。

浏览器解析HTML后建立文档对象模型 (Document Object Model, DOM)。树中不只有元素，还包括文本、注释等节点。缩进换行也可能形成文本节点；因此“第一个子节点”和“第一个子元素”不是一回事。源码是输入文本，DOM是解析和后续操作形成的当前结构；开发者工具的Elements面板主要展示后者。

```mermaid
flowchart LR
  A[HTML文本] --> B[解析与结构修复]
  B --> C[DOM节点树]
  C --> D[配合CSS形成页面展示]
  C --> E[语义与状态供辅助技术使用]
  F[用户输入或脚本] --> C
```

图1：输入文本与当前对象树不同。图中省略布局、绘制细节；语义、视觉和交互状态相互关联，但不是同一份数据。

HTML提取场景应另看 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/网页数据采集/00-网页数据采集知识笔记#1. 页面源码、树与记录边界|网页采集的解析树与记录边界]]：非浏览器解析器不自动执行脚本，不能假定和最终浏览器DOM一致。

## 2. 最小文档与元信息

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="介绍公开读书活动的安排与报名方式。">
  <title>读书活动安排</title>
</head>
<body>
  <h1>本周读书活动</h1>
  <p>先了解主题，再选择合适的场次。</p>
</body>
</html>
<!-- 结果: 一个中文HTML文档；标签页标题与正文h1各自存在；无外部资源或网络提交。 -->
```

|部分|责任与边界|
|---|---|
|`<!doctype html>`|声明现代HTML文档类型，使常规页面使用标准模式；不是让浏览器下载DTD文件，也不表示一次性冻结的HTML版本|
|`html lang`|给文档内容指定语言，帮助发音等处理；使用适当的BCP 47语言标签。局部其他语言可在局部覆盖，不负责翻译文字|
|`head`|放文档元信息及资源关系；与页面内的`header`不是同一个概念|
|`meta charset`|声明字符编码；文件也应实际保存为UTF-8，并与服务端配置协调，不能靠改声明修复已损坏字节|
|`meta viewport`|使移动设备布局视口按设备宽度建立，初始缩放为1；它不会自动把固定宽度布局变成响应式布局|
|`title`|描述整个页面，常用于标签页/历史/书签；正文标题仍需要`h1`等元素|
|`description`|提供页面摘要元数据，不保证搜索引擎一定采用这段摘要|
|`body`|页面主体文档内容|

编码声明应尽早放在`head`中。不要从旧模板复制一长串`http-equiv`、浏览器私有设置或禁止缩放参数；每个设置都需要明确目的。`maximum-scale=1`、`user-scalable=no`不适合作为普通页面默认设置，用户放大文字是实际阅读需要。

`meta`不能替代所有HTTP响应头；缓存、Cookie、内容安全等机制有各自定义的处理位置。搜索引擎提示也不是访问控制：不想公开的内容必须在服务端限制访问，不能靠页面元数据隐藏。文档元信息依据可查 [HTML文档元数据](https://html.spec.whatwg.org/multipage/semantics.html)。

## 3. 语义结构与标题层级

语义化 (Semantic Markup) 是按内容责任选择元素，而不是按期望的颜色、粗细或大小选标签。用户可能通过标题跳读、通过地标定位导航或直接找到主要内容；如果所有对象都是没有说明的`div`，这些结构需要另行补足。

|元素|适合表达的责任|常见误用|
|---|---|---|
|`main`|页面主要内容；通常提供一个可见的主要内容区域|把每张卡都当main|
|`header`、`footer`|页面或所属章节的介绍、收尾信息|认为只能各出现一次，或与head混用|
|`nav`|主要导航区|把所有偶然含链接的段落都标成导航|
|`article`|可独立理解、分发的内容单元，如一篇文章|因为视觉上是矩形卡片就使用article|
|`section`|围绕一个主题的章节，通常有标题|只为了加边距而大量嵌套|
|`aside`|与主要内容相关但可相对独立的补充|按“显示在右边”决定语义|
|`div`、`span`|没有更合适语义时的通用容器；分别常用于块状/行内组织|用可点击span替代原生按钮|

标题`h1`至`h6`表达层级。入门页面采用“一个页面主标题→各部分二级标题→部分内三级标题”的显式结构；不要靠字体大小判断层级，也不要假定只嵌套`section`就会把其中所有`h1`自动降为合适层级。当前标准还定义标题偏移机制，但本篇不依赖其跨环境支持；直接写清`h1/h2/h3`更容易检查。[HTML章节与标题](https://html.spec.whatwg.org/multipage/sections.html#headings-and-outlines)

`article`与`section`的判断是内容能否独立成篇，而不是哪个标签更高级。两者都不保证SEO排名或无障碍合规；标题、文本、交互和实际使用仍需检查。

## 4. 文字、列表与表格保留什么关系

`p`表示段落；`em`表示语气上的强调，`strong`表示重要性；`code`标记代码内容，`pre`保留空白与换行，仍需参与布局，不能把它解释为“不需要排版”。普通段落中的连续空白通常被折叠，连续敲空格不适合控制布局。

`ul`适合无序集合，`ol`适合有顺序或编号意义的步骤，成员用`li`。术语及解释可用`dl`配合`dt`和`dd`。不要为视觉缩进改用一个不对应内容关系的元素。

表格表达行列数据，不能用来代替整页布局。`caption`说明表格主题；`th`标记表头，简单表格可用`scope="col"`或`scope="row"`说明表头作用方向；`td`是数据单元格。`thead`、`tbody`组织行组，不等于自动建立所有复杂表头关系。

```html
<table>
  <caption>读书活动场次</caption>
  <thead><tr><th scope="col">场次</th><th scope="col">开始时间</th></tr></thead>
  <tbody>
    <tr><th scope="row">上午场</th><td>10:00</td></tr>
    <tr><th scope="row">下午场</th><td>14:00</td></tr>
  </tbody>
</table>
<!-- 结果: 两个场次与时间分别成行；每个时间都有列标题和对应行标题。 -->
```

视觉上画边框不是表格语义的来源。出现多级表头或跨行跨列时，先判断能否拆为更清楚的数据表达；确需复杂表格再显式建立表头关联，不把上面简单示例泛化为任意表格。参见 [WAI表格表头](https://www.w3.org/WAI/tutorials/tables/one-header/)。

## 5. 链接、URL与资源

锚元素`a`在有`href`时表达超链接 (Hyperlink)。`href`给出目的地，链接文字告诉读者为什么去那里。导航到文章、下载页或本页片段使用链接；提交、展开、保存等操作使用合适的按钮。

```html
<a href="#sessions">查看场次</a>
<h2 id="sessions">场次安排</h2>
<!-- 结果: 链接指向同页id为sessions的元素；不发起报名操作。 -->
```

相对URL按文档基准地址解析：文档URL为`https://example.org/events/index.html`时，`guide.html`指向同目录文件，`/guide.html`指向站点根目录文件，`#sessions`指向当前文档片段。`base href`会改变相对URL基准，也可能改变你以为是“本页”的链接含义；没有明确需要时不要添加。不存在的片段目标不会因链接看起来正常而自动生成。

`target="_blank"`请求新浏览上下文，是否表现为标签页由环境决定。普通站内阅读不必强制新窗口；确有需要时让读者知道。`rel`表达关系及相关处理，例如可显式写`noopener`隔离`opener`；不要混淆`nofollow`、隐私保护和访问权限。

`link rel="stylesheet" href="..."`声明关联样式表；`img src="..."`加载图像；`script src="..."`指向脚本。`src`与`href`由具体元素定义，不是一个可以预测全部加载行为的“阻塞/不阻塞”二分。`type`同样依上下文解释，例如脚本的`type="module"`表达模块语义，不是普通媒体类型字符串；资源加载和脚本调度在浏览器主题中进一步说明。

图像的替代文本 (Alternative Text) `alt`表达图像在当前上下文的作用：信息图要有等价信息；纯装饰图用`alt=""`，不是省略`alt`；仅含图标的操作入口需要可理解的名称。复杂图不能靠几个词替代全部数据，应在邻近正文提供解释。`title`悬浮提示不能替代`alt`或可见标签。[WAI图像替代文本决策](https://www.w3.org/WAI/tutorials/images/decision-tree/)

基础图像写法中的`width`、`height`可给浏览器比例信息，减少加载后布局跳动；不是让资源文件自动压缩。`picture`、`srcset`解决多候选图像选择，音视频需考虑字幕与文字稿，`iframe`是另一个文档上下文而非普通容器。这些能力不能以“一个标签就全部处理完成”概括，本篇先不展开完整媒体与嵌入接口。

## 6. 标识、状态与全局属性

|属性|解释和使用边界|
|---|---|
|`id`|文档内唯一标识；可被片段、label、脚本引用；重复id会使定位歧义，不自动变成列表|
|`class`|以空白分隔的类名集合，可供样式/查询使用；可以重复，不是唯一身份|
|`data-*`|应用自定义数据，例如data-session-id；仍是客户端可见可改的属性，不存秘密或权限真相|
|`lang`、`dir`|语言和文字方向；dir可用ltr、rtl、auto，方向不是翻译或视觉左右对齐的同义词|
|`hidden`|表示内容当前不相关，不应按普通内容显示；有until-found等专门状态，不宜一概称为普通布尔属性|
|`tabindex`|影响焦点处理；通常优先原生可交互元素，额外容器用0加入常规顺序，用-1供程序定位；避免正数重排|
|`contenteditable`|允许编辑元素内容，不自动提供表单字段、验证、持久化或安全过滤|
|`spellcheck`|拼写检查提示，具体语言、界面和支持依环境，不构成数据正确性验证|
|`title`|补充提示，不是可靠的唯一说明；触屏和键盘用户未必能得到同样提示|

HTML属性和DOM对象属性 (Property) 相关但不永远相同。输入框的`value`标记通常设置初始值；用户编辑后当前值保存在控件状态中，不能只看原始`value="..."`判断将提交什么。复选框同样区分初始`checked`与当前选中状态。这是以后编写受控表单时必须理解的边界。

隐藏不是删除，也不是安全措施；隐藏字段仍可能提交。禁用、只读、不可见分别影响不同机制，不能互相替代。全局属性与交互定义参见 [HTML全局属性](https://html.spec.whatwg.org/multipage/dom.html#global-attributes) 和 [HTML用户交互](https://html.spec.whatwg.org/multipage/interaction.html)。

## 7. 表单从控件状态生成数据

表单 (Form) 把输入控件组织成一次提交。基本流程是：用户改变当前控件状态→浏览器执行适用的约束验证→构造字段条目→根据方法与编码生成请求→服务端再次验证并决定业务结果。看见提交按钮不意味着服务端接口已存在。

|配置|作用|
|---|---|
|`action`|提交目标URL；应与真实服务端接口一致|
|`method="get"`|把查询字段放入URL，适合查询筛选；不要用来承载口令或执行修改操作|
|`method="post"`|通常把数据放入请求体；不因此自动加密、鉴权或防止重复操作|
|`enctype`|POST表单编码；普通字段默认application/x-www-form-urlencoded，传文件通常用multipart/form-data|
|控件`name`|提交字段名；id不能代替它|
|控件当前值|提交候选值；不一定等于HTML中写的初始属性|

原生表单默认编码不是JSON。后端必须按约定解析字段，再做类型和业务校验。即使输入是数字型控件，常规文本字段通过表单传输时仍应按文本输入处理，而不是假定已经得到后端整数。

### 7.1 控件、标签与选择

`label for`指向控件`id`，把说明与控件关联；`name`决定传输字段。`fieldset`把相关选择分组，`legend`给整组命名。`placeholder`是输入提示，输入后可能消失，不能替代标签。

```html
<form action="/registrations" method="post">
  <label for="reader">报名姓名</label>
  <input id="reader" name="reader" required autocomplete="name">
  <fieldset>
    <legend>选择场次</legend>
    <label><input type="radio" name="session" value="morning" required>上午场</label>
    <label><input type="radio" name="session" value="afternoon">下午场</label>
  </fieldset>
  <label><input type="checkbox" name="reminder" value="yes">接收提醒</label>
  <button type="submit">提交报名</button>
</form>
<!-- 结果: 姓名与一项场次为必填；勾选提醒才产生reminder=yes字段。
     副作用: 在HTTP(S)站点提交时会尝试请求同源/registrations；本例未提供服务端。 -->
```

同表单中同名的单选按钮属于一组，提交选中的值；复选框可多选，未选中的项通常不进入条目列表。多个同名控件可以产生多个同名条目，服务端不能总用“一个键只留最后一个值”的处理方式。

`select`通过`option value`表达可选值；`textarea`适合多行文本；`input type="email"`提供邮件地址格式约束，不能证明邮箱真实存在；`type="password"`改变显示，不加密传输；`type="file"`由用户选择文件，不能任意读取用户磁盘。选择控件时优先用原生能力。[HTML表单](https://html.spec.whatwg.org/multipage/forms.html)

### 7.2 哪些值会提交

以下是普通控件的常见规则，不穷举图像按钮、自定义控件等特殊算法：

|控件状态|通常进入条目列表吗|原因|
|---|---|---|
|有name的普通已启用文本框|是，包括允许的空字符串|提交按字段及当前状态生成，不靠“是否填写过”判断|
|只有id，没有name|否|缺少字段名|
|disabled控件|否|禁用控件排除在普通构造规则外|
|适用readonly的文本控件|是|只读限制用户编辑，不等同禁用|
|未选中的checkbox/radio|否|选中状态决定条目存在|
|有name的hidden input|是|隐藏的是展示，不是提交资格|
|提交按钮|通常只包括本次提交者的name/value，若有|其他按钮不是本次动作来源|

条目列表 (Entry List) 是有序的名字和值的序列，值可能是字符串或文件，不应过早当作不允许重复键的普通对象。正式算法依据见 [HTML构造表单条目列表](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#constructing-the-entry-list)。

### 7.3 验证和信任边界

`required`限制空值，`min/max/step`给适用数值控件限定范围和步长，`minlength/maxlength`限定适用文本长度，`pattern`给适用文本控件指定模式。每项都有适用控件范围；不要认为随便贴到`div`就会生效。

约束验证 (Constraint Validation) 主要帮助正常用户及时修正输入；它不验证名额、权限或数据库唯一性。客户端标记和请求都可以被修改，服务端必须重新验证类型、范围、允许字段、身份与业务约束。即使客户端显示“合法”，网络、并发或业务条件仍可能导致失败。`novalidate`等可以绕过部分浏览器验证，因此服务端不可把浏览器检查当可信前提。

应区分“已发请求”“服务端接受”“业务已完成”三种状态。错误提示写出哪里错、怎样改，保留可修正输入；只把边框变红不足以解释原因。原生普通按钮应显式写`type="button"`，提交按钮写`type="submit"`，避免表单内省略类型引发意外提交。[WAI表单验证](https://www.w3.org/WAI/tutorials/forms/validation/)

## 8. 可操作结构与ARIA的边界

可访问名称 (Accessible Name) 是辅助技术用于识别对象的名称；角色说明对象是什么，状态说明当前是否选中、展开等。可见文字、原生标签及语义元素通常能建立这些信息，但视觉上相邻不等于程序上已关联。

无障碍富互联网应用 (Accessible Rich Internet Applications, ARIA) 通过角色、状态和属性补充可访问语义。优先使用原生`button`、`a href`、`input`和对应标签。仅写`role="button"`并不会给`div`增加焦点、Enter/Space激活和禁用行为；作者必须另行实现这些交互。ARIA描述语义，不是行为引擎。[WAI-ARIA使用原则](https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/)

焦点 (Focus) 表示当前接收键盘操作的对象。保持文档顺序与合理操作顺序一致，保留可见焦点样式；不要用正`tabindex`修补混乱布局。`tabindex="-1"`通常用于需要由程序定位但不加入顺序Tab导航的对象，并不等于“彻底无法聚焦”。控件名称应与可见标签一致，避免用不相关的`aria-label`覆盖用户看见的文字。

基础检查可以不写脚本：只用Tab/Shift+Tab移动，确认能到达主要控件且看得见焦点；用Enter/Space按原生行为操作；放大文字后确认内容和按钮仍可用；核对标题、标签、表头和图像等价信息。真正的辅助技术兼容性仍需要相应环境验证，不能仅靠HTML结构正确宣称全部可访问性验收通过。

## 9. 常见故障按层定位

|现象|先检查|不要用什么掩盖|
|Elements结构与源文本不同|非法嵌套、解析修复、脚本修改|凭截图判断源码必然正确|
|点击标签不定位输入框|for与id是否一致、id是否重复|给每段文字手写点击脚本|
|后端收不到可见字段|name、disabled、选中状态、实际编码|盲目修改后端字段类型|
|按钮触发了意外请求|所在表单、button type|只阻止某一次鼠标点击而漏掉键盘提交|
|页面能用鼠标，不能用键盘|原生语义、焦点顺序、焦点样式|只加role并认为行为已补齐|
|图片不存在时信息消失|alt是否表达作用，复杂图是否有正文等价信息|把文件名当说明|

判断题：把一个输入框的id写成`reader`，但没有name，服务端能否因此收到reader字段？

> [!answer]- 答案与原因
> 不能。id用于文档定位和关联，普通表单的字段名来自name。显示、定位和传输是三个不同责任。

本篇按HTML Living Standard的稳定基础机制组织；标准与浏览器支持会演进，进阶属性需单独查兼容性。代码注释描述规范推演的结果与副作用，不代表示例后端已运行或无障碍环境已验收。

## 延伸阅读

- [Front-End-Basics：HTML基础](https://github.com/qiqihaobenben/Front-End-Basics/blob/392289bc466bd7abb70b47f67cca89cc86c61678/docs/html/intro.md)，作者qiqihaobenben，仓库采用CC-BY-SA-4.0；阅读其中历史建议时结合本文所引当前规范判断条件。
- [WHATWG HTML Living Standard](https://html.spec.whatwg.org/)，用于查询元素和浏览器处理规则。
- [W3C WAI Tutorials](https://www.w3.org/WAI/tutorials/)，用于进一步检查页面结构和交互的可访问性。
