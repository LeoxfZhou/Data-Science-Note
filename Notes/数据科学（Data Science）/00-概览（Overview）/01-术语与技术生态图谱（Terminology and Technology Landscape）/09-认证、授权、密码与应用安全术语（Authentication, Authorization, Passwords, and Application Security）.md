---
title: 认证、授权、密码与应用安全术语（Authentication, Authorization, Passwords, and Application Security）
aliases:
  - 应用认证与密码安全术语
tags:
  - notes1.0/published
  - c-teacher/1.0
  - security/authentication
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-22
updated: 2026-09-29
---
# 认证、授权、密码与应用安全术语（Authentication, Authorization, Passwords, and Application Security）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与安全主线（Learning Goal and Security Flow）

这篇不教授完整密码学实现，而是帮助你在面试和工作中说清：系统怎样确认身份、保护密码、携带登录状态，以及限制用户和 Agent 能做什么。

```text
凭据
→ 认证：确认主体是谁
→ 会话或 Token：携带认证结果
→ 授权：判断能否对资源执行动作
→ 审计：记录谁在什么时候做了什么
```

第一次必须掌握 Authentication、Authorization、Argon2id、Salt、Pepper、Session、Cookie、JWT、OAuth、OIDC、RBAC 和最小权限。

完整身份、接口与任务机制见[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|API身份与后台任务知识笔记]]；部署侧输入与秘密边界见[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|交付安全与运行恢复知识笔记]]。

## 1. Identity、Credential、Authentication 与 Authorization

**重要度：核心高频。**

- **身份（Identity）**：系统中代表用户、服务或设备的主体记录。
- **凭据（Credential）**：用于证明身份的材料，例如密码、私钥、API Key 或一次性验证码。
- **认证（Authentication）**：验证“你是谁”。
- **授权（Authorization）**：判断已经识别的主体“能对哪个资源做什么”。
- **审计（Audit）**：记录身份、动作、资源、结果和时间，支持追责与排错。

```text
用户提交凭据
→ Authentication 成功，得到 user_id
→ Authorization 检查 user_id 是否能读取 document_42
→ 允许或拒绝
```

登录成功不等于拥有所有权限；认证通常先于授权，但服务间和匿名资源也可能使用不同策略。

## 2. Hash、加密、编码与 HMAC（Hashing, Encryption, Encoding, and HMAC）

**重要度：核心高频。**

|机制|主要目的|能否恢复原文|是否需要秘密密钥|
|---|---|---|---|
|哈希（Hashing）|生成固定长度摘要、比较完整性|正常设计下不可逆|普通哈希不需要|
|加密（Encryption）|保护内容机密性|可用正确密钥解密|需要|
|编码（Encoding）|改变表示形式便于传输|可以直接解码|不需要|
|HMAC|用秘密密钥验证完整性与来源|不是用来恢复原文|需要|

Base64是编码，不是加密；SHA-256是快速通用哈希，不是合适的密码存储方案；HMAC-SHA256与裸SHA-256的安全目标也不同。比较哈希需要可信的预期摘要；攻击者若能同时替换文件与摘要，普通哈希不能认证来源。HMAC证明消息来自持有共享密钥的一方，不能区分共享同一密钥的所有主体，也不提供公开可验证的不可否认性。

## 3. Argon2id：密码应该怎样存（Password Storage）

**重要度：核心高频。**

### 3.1 问题场景

假设用户注册：

下面只是示意提交的两个字段，不是可运行代码；示例密码故意很弱，不应实际使用。

```text
username = leo
password = 12345678
```

如果数据库直接保存：

```text
leo | 12345678
```

数据库一旦泄漏，攻击者立即得到所有明文密码，还可能拿这些密码尝试其他网站。正确做法是保存专门密码哈希方案的输出，而不是明文或可逆密文。

### 3.2 注册流程

```text
用户输入明文密码
→ Argon2id + 独立 Salt + 成本参数
→ 编码后的密码哈希字符串
→ 数据库
```

伪调用可以写成：

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
hashed_password = hash_password("12345678")
# 结果：得到带随机盐与成本参数的编码记录；随机盐使具体字符串不固定。
```

数据库中的结果类似：

```text
$argon2id$v=19$m=...,t=...,p=...$salt$hash
```

它通常同时编码算法版本、成本参数、Salt 和哈希结果。Salt 不需要秘密，因此可与结果一起保存。

### 3.3 登录验证流程

登录时不是把 Hash 解密回来，而是验证候选密码在存储参数下是否匹配：

```text
用户本次输入的明文密码
             ↓
       Argon2id verify ← 数据库中的编码哈希
             ↓
        匹配 / 不匹配
```

伪调用：

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
is_valid = verify_password(plain_password, hashed_password)
# 结果：此伪接口约定正常校验返回True或False；损坏记录等故障另行处理。
```

这里的伪接口约定返回布尔结果；真实库可能通过异常表达不匹配或损坏记录，须按接口合同处理，不能混为同一种失败。不应打印明文密码、完整哈希或认证密钥到日志。

### 3.4 为什么不用 SHA-256 直接保存密码

SHA-256 被设计为快速计算。对文件完整性校验，快是优点；对密码，快会让攻击者能在离线环境高速尝试海量候选。

Argon2id 是内存困难（Memory-hard）的密码哈希方案，可通过内存、迭代和并行度参数提高每次猜测的成本。合法登录也会付出成本，因此参数必须按实际服务器容量测试，不能无限调高。

### 3.5 Argon2id 不负责什么

- 不验证用户是否有权限访问某个资源。
- 不加密需要恢复原文的数据。
- 不阻止弱密码被猜中，只是提高每次猜测成本。
- 不代替登录限流、多因素认证和泄漏监控。

## 4. Salt、Pepper 与 Work Factor

**重要度：核心高频。**

- **盐（Salt）**：为每个密码随机生成的独立值，使相同密码通常产生不同哈希，并抵抗预计算表。Salt 可公开并与哈希一起保存。
- **Pepper**：系统级可选秘密，多个密码可能共享，必须与密码数据库分开保存在秘密管理系统或 HSM 中。
- **工作因子（Work Factor）**：控制一次哈希需要的 CPU、内存、迭代或并行成本。

```text
数据库泄漏：Hash + Salt 被拿走
Pepper 位于独立秘密系统：未必同时泄漏
```

Pepper 轮换困难，因为系统不知道用户明文密码；泄漏后往往需要用户重置密码。它是纵深防御，不是 Salt 的替代品。

## 5. Session、Cookie 与 JWT

**重要度：核心高频。**

- **会话（Session）**：服务器保存的登录状态，客户端通常只携带随机 Session ID。
- **Cookie**：浏览器保存并按域、路径和安全属性发送的小型数据容器；可以存 Session ID，也可以存其他数据。
- **JSON Web Token（JWT）**：携带声明（Claims）的紧凑格式，可采用签名/消息认证的JWS或加密的JWE表示；常见三段形式是JWS，不是所有JWT的统一结构。[RFC 7519](https://www.rfc-editor.org/rfc/rfc7519.html)

### 5.1 Session 模式

```text
浏览器 Cookie: session_id=随机值
→ 服务端 Session Store
→ user_id、过期时间、状态
```

### 5.2 JWT 模式

```text
客户端携带 JWT
→ 服务验证签名、算法、issuer、audience、exp 等
→ 读取受信任 Claims
→ 再做授权
```

签名JWT通常不是加密内容，Base64URL解码后Claims可能可见；不要把密码和敏感秘密放进去。Token有效也不代表用户有权执行所有动作；撤权、退出登录和过期不是同一件事，需定义有效期与撤销/用户状态检查，不能只验证签名。

## 6. API Key、Secret 与 Rotation

**重要度：核心高频。**

- **API Key**：标识并认证调用方的共享凭据，常用于服务访问和计费。
- **Secret**：需要保密的值的总称，例如 API Key、私钥、数据库密码和 Pepper。
- **秘密管理（Secrets Management）**：安全存储、分发、访问控制、审计和轮换秘密。
- **轮换（Rotation）**：创建新凭据、逐步切换调用方并撤销旧凭据。

Secret 不应写入源码、笔记、日志、镜像或 Git。环境变量只是注入方式，不自动等于安全存储；生产环境通常需要专门的 Secret Manager 或受控平台能力。

## 7. OAuth 2.0 与 OpenID Connect

**重要度：核心高频。**

- **OAuth 2.0**：让客户端在资源所有者授权下获得有限访问权限的授权框架，重点是访问资源。
- **OpenID Connect（OIDC）**：建立在 OAuth 2.0 之上的身份层，增加 ID Token 和用户身份声明。

```text
用户
→ 身份/授权服务器登录并同意
→ 客户端获得授权结果
→ Access Token 调用资源服务器

OIDC 另提供身份信息，使客户端知道登录者是谁
```

OAuth 不是密码哈希算法，JWT 也不是 OAuth 的同义词。Token 的具体格式可以是 JWT，也可以是不透明随机值。

## 8. RBAC、ABAC 与最小权限

**重要度：核心高频。**

- **基于角色的访问控制（Role-based Access Control, RBAC）**：权限赋给角色，用户获得角色。
- **基于属性的访问控制（Attribute-based Access Control, ABAC）**：根据主体、资源、动作和环境属性动态判断。
- **最小权限原则（Principle of Least Privilege）**：主体只获得完成当前任务所需的最少权限、范围和时长。

```text
RBAC：user → analyst role → read reports
ABAC：department == resource.department AND time < expiry
```

RBAC 易管理但细粒度有限；ABAC 灵活但策略、测试和审计更复杂。实际系统可以组合使用。

### 认证、密码与多租户隔离（Authentication, Passwords, and Tenant Isolation）

- 认证（Authentication）确认用户是谁，授权（Authorization）确认用户能做什么。密码应使用专用慢哈希算法并带盐，不可明文或使用普通快速哈希。
- 多租户查询必须在可信代码或数据库策略中同时限定资源 ID 和租户 ID。只验证“用户已登录”不足以阻止用户 A 访问用户 B 的对象。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

### 已登录以后，为什么还要查资源权限

```python
# 简化真实代码：user 来自已验证的服务端身份，document 来自可信存储。
user = {"tenant_id": "A", "permissions": {"document:read"}}
document = {"tenant_id": "B", "text": "private"}
allowed = (user["tenant_id"] == document["tenant_id"]
           and "document:read" in user["permissions"])
print(allowed)  # 期望输出: False；认证成功不等于能读其他租户的资源。
```

不能从客户端请求体直接采信 `tenant_id` 作为身份；应由已验证身份推导可访问范围，并让数据库、缓存与检索都遵守。这里示范判断机制，不是完整认证实现。

## 9. TLS、多因素认证与应用攻击面

**重要度：工作常用。**

- **传输层安全（Transport Layer Security, TLS）**：保护传输的机密性和完整性；通常结合可信证书链与主机名校验确认服务端身份。关闭证书验证会破坏该身份保障，TLS也不替代应用的用户认证与资源授权。
- **多因素认证（Multi-factor Authentication, MFA）**：结合不同类别的证明因素，降低单个密码泄漏风险。
- **SQL 注入（SQL Injection）**：未受控输入改变数据库查询结构。
- **跨站脚本（Cross-site Scripting, XSS）**：不可信内容在浏览器中作为脚本执行。
- **提示注入（Prompt Injection）**：不可信文本诱导模型偏离应用指令或滥用工具。
- **越狱（Jailbreak）**：用户尝试绕过模型行为限制；与来自外部文档的间接提示注入来源不同。

输入验证、参数化查询、输出编码、权限隔离和 Tool 审批分别在不同层工作，不能只靠“更好的 Prompt”替代。

### Prompt Injection 与不可信检索内容（Prompt Injection and Untrusted Retrieved Content）

- 提示注入（Prompt Injection）是攻击者通过用户输入或外部文档诱导模型忽略开发者目标、泄露数据或调用不当工具；普通 Prompt 错误则是任务描述不清或格式不稳定。
- 检索文档、网页和工具结果都是不可信数据，不能因为它们位于“知识库”就拥有指令权限。
- 防护依赖最小权限、工具白名单、参数验证、数据隔离、输出校验和人工审批，不能只靠 System Prompt。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

### 文件上传、认证、限流与脱敏（Uploads, Authentication, Rate Limiting, and Redaction）

- 上传接口限制大小、扩展名、实际内容类型、文件数量、解压规模和存储路径，随机化服务端文件名，防止路径穿越和压缩炸弹。
- 对外接口需要认证、资源级授权和速率限制；日志和错误响应应移除密钥、密码、Token、个人数据和内部堆栈。

详细学习：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|07-可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

深入资料：[OWASP GenAI Security Project](https://genai.owasp.org/)。

## 10. 复习题（Review Questions）

> [!question] 1. Authentication 和 Authorization 的区别是什么？

> [!answer]- 参考答案
> Authentication 确认主体是谁；Authorization 判断该主体是否能对某个资源执行某个动作。

> [!question] 2. Argon2id 是加密算法吗？

> [!answer]- 参考答案
> 不是。它是专门用于密码存储的内存困难哈希方案，验证时比较候选密码，不把哈希解密回明文。

> [!question] 3. 登录时为什么不需要恢复数据库中的原密码？

> [!answer]- 参考答案
> 系统用数据库中的算法、Salt 和成本参数验证本次输入是否产生匹配结果，只需要真/假结论。

> [!question] 4. 为什么不能直接用 SHA-256 保存密码？

> [!answer]- 参考答案
> SHA-256 计算太快，数据库泄漏后攻击者可以高速离线猜测。密码哈希应故意增加计算和内存成本。

> [!question] 5. Salt 和 Pepper 的保密要求有什么不同？

> [!answer]- 参考答案
> Salt 每个密码独立，可与哈希一起存储；Pepper 是可选共享秘密，应与数据库分开保管。

> [!question] 6. Base64 为什么不是加密？

> [!answer]- 参考答案
> 它只是可逆的表示编码，不需要秘密密钥，任何人都能解码。

> [!question] 7. 签名 JWT 为什么不能存放密码？

> [!answer]- 参考答案
> 签名主要防篡改，不保证 Claims 机密；内容常可直接解码查看。

> [!question] 8. Session ID 和 Session 状态通常分别保存在哪里？

> [!answer]- 参考答案
> 浏览器 Cookie 常保存随机 Session ID，真正用户状态保存在服务端 Session Store。

> [!question] 9. OAuth 2.0 和 OIDC 的核心职责差别是什么？

> [!answer]- 参考答案
> OAuth 2.0 主要解决委托授权和访问资源；OIDC 在其上增加身份层，让客户端确认登录者身份。

> [!question] 10. RBAC 和 ABAC 怎样选择？

> [!answer]- 参考答案
> 权限可稳定归纳为角色时 RBAC 更简单；需要结合资源、时间、租户等动态属性时 ABAC 更灵活，也更难测试和审计。

> [!question] 11. 为什么 Agent 工具仍要做最小权限？

> [!answer]- 参考答案
> 模型和外部内容都可能出错或受提示注入影响；限制工具范围和副作用能降低单次误操作的损害。

> [!question] 12. 环境变量为什么不自动等于安全的秘密管理？

> [!answer]- 参考答案
> 环境变量只是传递方式，仍可能通过进程、日志、调试或错误配置泄漏；安全管理还需要受控存储、权限、审计和轮换。

## 11. 官方资料（Official References）

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [RFC 9106: Argon2 Memory-Hard Function](https://www.rfc-editor.org/info/rfc9106/)
- [RFC 7519: JSON Web Token](https://datatracker.ietf.org/doc/html/rfc7519)
- [OAuth 2.0](https://oauth.net/2/)

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]
