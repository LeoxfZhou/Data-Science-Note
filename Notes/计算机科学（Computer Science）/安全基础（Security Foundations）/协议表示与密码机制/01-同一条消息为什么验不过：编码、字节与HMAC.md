---
title: 同一条消息为什么验不过：编码、字节与HMAC
tags: [protocol, encoding, hmac]
---
# 同一条消息为什么验不过：编码、字节与HMAC

自己的测试服务收到一条“已处理3条记录”的通知。发送方说发的是count等于3，接收方也读到了3，却验不过认证标签。先不要换密钥：两边保护的可能不是同一串字节。

本篇沿一条通知走通“对象→JSON→字节→标签→验证”，再解释编码、普通摘要和重放。只需知道Python字典、字符串与bytes。概念参考见 [[Notes/计算机科学（Computer Science）/安全基础（Security Foundations）/协议表示与密码机制/00-协议表示与密码机制知识笔记|00-协议表示与密码机制知识笔记]]；示例不连接真实服务，所有密钥都是公开测试值。

## 1. 先完整验证一次通知

消息认证码 (MAC) 是附在消息旁的认证值。HMAC使用共享密钥和哈希函数生成标签；接收方重算后比较。它不隐藏消息，也不代替业务权限。

```python
import hashlib
import hmac
key = b'test-only-shared-key'
body = b'{"count":3}'
sent_tag = hmac.new(key, body, hashlib.sha256).digest()
received_body = body  # 模拟传输后收到完全相同字节，不真实联网。
expected = hmac.new(key, received_body, hashlib.sha256).digest()
print(len(body), len(sent_tag))  # 期望输出: 11 32
print(hmac.compare_digest(sent_tag, expected))  # 期望输出: True
# 结果: 此消息通过HMAC比较；没有执行通知业务、授权或防重放检查。
```

两方约定同一把密钥、SHA-256和原始body字节。发送方得到32字节标签，接收方不需要“解密标签”，而是计算自己期望的32字节并比较。只有掌握密钥的一方才能生成有效标签这一安全性质，依赖正确算法、密钥和协议使用；本例短密钥只是帮助观察接口。

## 2. 对象相同，为什么标签不同

JSON解析后相同，不代表JSON文字相同：

|表示|具体内容|长度|
|---|---|---|
|紧凑JSON字节|`b'{"count":3}'`|11字节|
|多一个空格|`b'{"count": 3}'`|12字节|
|解析后的对象|`{'count': 3}`|不是上述传输字节|

```python
import json
import hashlib
import hmac
key = b'test-only-shared-key'
a = b'{"count":3}'
b = b'{"count": 3}'
print(json.loads(a) == json.loads(b))  # 期望输出: True
print(hmac.compare_digest(hmac.digest(key, a, 'sha256'), hmac.digest(key, b, 'sha256')))
# 期望输出: False
# 结果: 空格改变了被认证字节，业务值不变也会验不过。
```

若协议规定保护原始body，收到什么字节就验证什么字节，不能先解析再重新序列化。若要保护规范化JSON，双方必须事先采用同一规范，连Unicode、数字和重复键处理都一致。临时加sort_keys并不是自动修复，可能偏离发送方合同。

方法、路径与查询也会影响动作含义。仅保护body，未必阻止同一body被拿到另一个接口使用；生产协议应明确完整认证输入及版本，优先采用成熟标准，不自行拼凑安全方案。

## 3. 字节怎样放进文本字段

“采集完成”是4个中文字符，UTF-8编码后12字节。哈希处理这12字节，输出32字节；hexdigest将每字节写成两个十六进制字符，得到64字符。字符数、字节数和摘要长度是不同层。

```python
import hashlib
message = '采集完成'.encode('utf-8')
print(len(message))  # 期望输出: 12
print(len(hashlib.sha256(message).digest()))  # 期望输出: 32
print(len(hashlib.sha256(message).hexdigest()))  # 期望输出: 64
# 结果: 长度来自编码和算法约定，不说明消息被加密。
```

标签或其他二进制若要放进JSON，可以用Base64变成ASCII；它没有秘密，任何人都能还原：

```python
import base64
raw = b'\x00binary\xff'
text = base64.b64encode(raw).decode('ascii')
print(text)  # 期望输出: AGJpbmFyef8=
print(base64.b64decode(text, validate=True) == raw)  # 期望输出: True
# 结果: 表示往返，不是保密通信；非法输入应按接口规则拒绝。
```

URL查询参数则使用URL编码，列表参数可通过urlencode(...,doseq=True)成为重复键；不要拿Base64代替URL的全部结构规则。URL-safe Base64有另一字母表，等号填充和严格解码按协议及版本确认，不猜测删除字符。把真实Token编码后仍不能公开。

## 4. 为什么普通摘要不够

假如通知只附SHA-256，别人改成count等于300，也能重算摘要。接收方看到摘要匹配，只知道消息与这个摘要一致，不知道摘要是谁提供的。

HMAC引入共享秘密，解决的是消息认证；加密解决保密，数字签名由私钥签、可信公钥验，验证者不必拥有签名私钥。这些不是“强弱不同的编码”。HMAC双方都能生成标签，不能仅凭标签向第三方证明是其中某一方发送。密码存储也不直接用快速SHA-256，而采用有盐和成本参数的专用密码哈希。

## 5. 标签正确，为什么第二次仍该拒绝

把第一节完全相同的body和tag再发送一次，HMAC仍会通过。算法没有记忆“刚才处理过”。重放保护需要协议状态：

```text
接收时间戳、nonce、body与tag
→ 按明确格式重建被认证字节，验证tag
→ 检查时间窗与请求权限
→ 原子认领当前调用方作用域下的nonce
→ 按业务事务/幂等合同执行，记录结果
结果: 已用nonce或过期消息不再次执行；这是流程示意，不是已实现的服务器。
```

时间戳与nonce必须受认证保护，否则攻击者可直接修改它们。时间窗只限制旧消息，不能挡住窗口内立即重复。两请求同时查询“nonce不存在”再各自写入也会重复，认领必须原子化。nonce记录至少覆盖对应重放窗口；持久性与故障恢复同样影响保证。

原来源以换行拼时间戳、nonce和body。使用这种格式必须禁止前两个字段含换行并固定编码、类型，否则字段边界可能有歧义；生产互操作应采用完整明示的规范。不要把下面几个字段“看起来都有”当成安全证明。

> [!question] 客户端没收到回复，能否换一个nonce重发就保证只处理一次？
>
> [!answer]- 参考答案
> 不能。新nonce可能通过重放检查，而旧请求已执行。需要业务幂等标识、查询原结果或明确重试合同，不能用防重放替代业务去重。

## 6. 怎样证明两端实现一致

固定输入必须有独立预期，不只运行自己的函数两遍。标准HMAC-SHA256向量可用于检查基础算法接口，再加协议自己的规范化向量；密码算法向量不覆盖时间窗、权限和存储竞态。

```python
import hmac
# RFC 4231测试用例1：公开测试密钥与消息，非真实凭据。
actual = hmac.digest(bytes.fromhex('0b' * 20), b'Hi There', 'sha256').hex()
expected = 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
print(hmac.compare_digest(actual, expected))  # 期望输出: True
# 结果: 可核对一个独立算法向量；不代表通知服务或整个安全协议已验证。
```

还要检查：改一个字节、换密钥、错误标签长度/类型、非法编码、过期时间、重复nonce和未知密钥版本。compare_digest用于同类型标签比较，减少按内容提前返回的时间差；它不是整条服务器逻辑恒定时间的承诺。日志记录失败类别和请求标识，避免密钥、完整Token及敏感明文。

> [!question] Base64解码成功且JSON对象有效，是否可以跳过HMAC？
>
> [!answer]- 参考答案
> 不可以。前两步只证明表示可读、格式合法，不证明消息来自持钥方或未被修改；即使HMAC有效，还需权限和重放检查。

依据：[Python HMAC](https://docs.python.org/3/library/hmac.html)、[Base64](https://docs.python.org/3/library/base64.html)、[RFC 4231测试向量](https://www.rfc-editor.org/rfc/rfc4231#section-4.2)。本篇示例用于理解，不是可部署通知服务。
