---
title: HTTP状态缓存与跨源速查
tags: [http, caching, cors, cheatsheet]
---
# HTTP状态缓存与跨源速查

协议原理见 [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/HTTP语义与缓存/00-HTTP语义与缓存知识笔记|知识笔记]]；连续案例见 [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/HTTP语义与缓存/01-一次活动请求怎样获得可信响应|请求与响应]]、[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/HTTP语义与缓存/02-同一份活动资料何时可以复用|缓存与验证]]。

## 1. 响应检查

|观察|下一步|不要推断|
|200|媒体类型→结构→业务状态|已经拿到所需业务数据|
|201 / 202|新资源位置 / 后续任务状态|202等于完成|
|204 / HEAD|按无内容合同处理|无正文是JSON解析故障|
|301/302/303|查看最终方法、URL和凭据处理|提交正文一定重放|
|307/308|方法保留，核对目标与正文可重放|跨主机所有认证头自动安全复制|
|304|使用匹配的已有副本并更新元信息|又收到一份新的JSON|
|401/403/405|认证 / 权限 / 方法与Allow|原样重试能修复|
|409/412|读取冲突合同和当前版本|直接覆盖解决所有冲突|
|429/503|Retry-After及总预算|所有5xx都可无限重试|
|fetch取消或超时|确认业务是否已执行、幂等/状态查询|服务器已回滚|

## 2. 缓存字段

|字段或指令|作用|常见边界|
|max-age|新鲜度寿命，秒|Age和驻留时间要算入，不每跳重置|
|s-maxage|共享缓存寿命|私有缓存不使用；共享优先于max-age|
|private / public|限制 / 明确允许共享缓存|private不是默认值，public不等于可公开所有用户数据|
|no-cache|复用前成功验证|可保存，可返回304|
|no-store|不保存本次相应内容|不保证追溯清除旧副本和其他层存储|
|must-revalidate|陈旧后不得未经验证复用|断网也不能随意返回旧响应|
|immutable|新鲜期内不变化|不是永久有效|
|Expires / Date / Age|到期日期 / 响应日期 / 响应年龄|都不是文件最后修改时间|
|Vary|请求字段参与变体匹配|同URL不代表同语言或同压缩表示|
|ETag / If-None-Match|表示标签与条件读取|标签带引号；If-None-Match弱比较|
|Last-Modified / If-Modified-Since|修改日期与日期条件读取|HTTP日期，不是毫秒；有If-None-Match时忽略日期条件|
|If-Match|基于版本的条件写入|强比较；检查与写入必须原子化|

诊断缓存顺序：是否允许存→key与Vary是否匹配→年龄/寿命→请求限制→验证器→304合并或新200。浏览器历史恢复、Service Worker和HTTP缓存分开看。

## 3. 跨源与Cookie

|检查对象|要点|
|源|协议、主机、端口；不要与同站混同|
|预检|OPTIONS声明实际方法与字段；允许响应须2xx和正确许可头|
|实际响应|也需匹配CORS共享头；业务错误响应同样需按合同可读|
|凭据|include不绕过Cookie作用域、SameSite和浏览器策略|
|带凭据响应|精确Allow-Origin及Allow-Credentials:true，不能用星号来源|
|动态Origin|正确Vary: Origin，避免共享缓存错配|
|跨源读取ETag|需Expose-Headers: ETag；普通响应字段不都自动可读|
|Set-Cookie|不是普通可暴露脚本响应头；Cookie属性不等于业务认证|
|CORS失败|某些请求可能已执行；不替代CSRF与鉴权|
|no-cors|不是获得可读JSON的办法|

## 4. 协议层定位

DNS/连接/TLS失败尚未等同于HTTP错误；HTTP状态正确尚未等同于应用成功；应用成功尚未等同于界面显示新结果。HTTP/2多路复用不消除TCP层阻塞，HTTP/3可靠QUIC流也仍受拥塞和服务负载影响。不要用关闭证书验证、删除缓存或无限重试代替定位。
