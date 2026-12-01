---
title: HTML结构与表单速查
tags: [html, operations-reference]
---
# HTML结构与表单速查

用于已经理解HTML后检查关键配置，不代替 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/HTML与文档结构/00-HTML与文档结构知识笔记|HTML知识笔记]]。以下采用普通原生HTML基础机制；特殊控件、脚本拦截提交与框架表单需按具体合同核对。

## 页面结构

|要做什么|先选用|检查点|
|---|---|---|
|声明文档|doctype、html lang、meta charset|UTF-8声明与实际文件一致；lang表明内容语言|
|命名页面|title与正文h1|两者分别服务标签页等文档入口与正文结构|
|组织主内容|main、section、明确h1/h2/h3|标题按内容层级，不按字体大小；不依赖section自动降级标题|
|组织独立文章|article|判断能否独立理解，不仅看卡片外观|
|导航到页面或片段|a href|目标存在；片段id唯一；相对URL基准正确|
|执行动作|button|表单中明确type=button或submit|
|表达数据表|caption、th、td、scope|简单表头关联明确，表格不承担整页布局|
|添加图像|img src、alt、宽高比例|信息图提供等价信息；装饰图alt为空；资源真实存在|

## 表单最小配置

```html
<form action="/search" method="get">
  <label for="query">查询关键词</label>
  <input id="query" name="q" type="search" required>
  <button type="submit">搜索</button>
</form>
<!-- 推演结果: 输入HTML并点击按钮，向站点/search?q=HTML导航。
     前提: 放在HTTP(S)站点，且该站点有/search处理入口；本片段不提供后端。
     空输入会受适用的required约束阻止；URL会暴露查询值，不用于秘密输入。 -->
```

|属性/状态|结果与误用边界|
|---|---|
|label for ↔ input id|建立标签关联；id必须唯一|
|name|提交字段名；id不替代name|
|value/当前值|提交依据控件当前状态，源码初始值不一定等于当前值|
|同名radio|同一表单内一组单选，提交选中项的value|
|checkbox未选中|通常无条目，不自动产生false|
|disabled|普通提交不包含该控件；字符串false仍是属性存在|
|readonly|适用文本控件仍可提交，不等于disabled|
|type=hidden|隐藏展示，但可提交；不提供保密和防篡改|
|GET|字段进入URL，适合查询|
|POST|字段通常在请求体；不自动加密或鉴权|
|enctype|普通POST表单默认URL编码；文件通常用multipart/form-data；默认不是JSON|
|required、min/max/step等|只在适用控件上限制输入；服务端另行验证|

## 字段丢失与键盘问题的检查顺序

1. 查实际提交目标、方法和编码是否符合服务端合同。
2. 查控件name、禁用状态和当前选中状态；同名条目不要被后端意外覆盖。
3. 查本次提交按钮是否就是预期submitter；辅助按钮明确type=button。
4. 查标签for/id、自然焦点顺序及可见焦点；先用原生控件。
5. 查服务端返回的业务错误，不把客户端验证通过视为操作完成。

`role="button"`不会自动给通用元素补齐键盘和提交行为；`tabindex="0"`只处理一部分焦点问题，不能把任意容器变成完整控件。需要原理和完整例子时读 [[Notes/软件工程（Software Engineering）/前端开发（Frontend Development）/HTML与文档结构/02-从输入控件到表单提交|表单讲义]]。
