---
title: Java与Python服务协作知识笔记
tags:
  - data-science/engineering/api
  - knowledge-note
version_scope: "Java 17语言及标准库示例；Spring项目依赖由具体项目锁定"
---

# Java与Python服务协作知识笔记

本篇整理已有Java业务系统调用Python AI服务所需的基础概念：语言与框架、对象职责、线上数据合同、失败控制及持久化。目标是读懂和判断协作设计，不是掌握完整Java语言或取得生产项目经验。逐步学习与完整标准库算例见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/02-Java与Spring怎样调用Python AI服务|配套讲义]]；同目录的Flask篇是完整实践模板，保持独立用途。

## 1. 语言、运行时与框架各负责什么

| 对象 | 职责 | 不应混淆的边界 |
|---|---|---|
| Java | 静态类型语言，声明变量、方法及类型关系 | 类型正确不保证业务输入有效 |
| JVM | 执行Java字节码的虚拟机 | 不等于Python模型运行环境 |
| JDK | Java开发工具集合，包含`javac`等 | 与构建项目的依赖管理不同 |
| Maven / Gradle | 解析依赖、编译、测试和打包等构建工作 | 不负责模型推理算法 |
| Spring | 管理对象及应用基础设施 | 不自动推断业务权限和流程 |
| Spring Boot | 在Spring上提供启动与自动配置约定 | 自动配置受依赖、设置和已有对象影响，并非自动完成应用 |

`new`构造对象，点号访问成员或调用方法；`static`方法属于类，不必先创建该类实例。`main`是普通Java程序的一种启动入口。泛型`List<String>`规定列表元素类型，`Map<String, String>`规定键和值类型；引用仍可能为`null`。抛出异常的`throw`会离开正常返回路径，Web边界要将预期错误转成安全响应，不能泄露堆栈或内部地址。

记录类 (Record) 适合声明数据载体，会生成组件访问方法；组件引用不能重新赋值，但被引用对象不一定深度不可变。它也不自动执行“问题必须非空白”等业务校验。

```java
// Java 17+概念片段；置于合适的类中，不是独立可运行文件。
record AskRequest(String question) {}
AskRequest request = new AskRequest("   ");
boolean blank = request.question().isBlank();
// 结果（静态推导）：blank为true；对象已构造，说明record并未自动拒绝空白。
// 如果question为null，直接调用isBlank会失败，必须先按合同判空。
```

`List.of(...)`返回不可修改的列表，尝试添加元素会失败；不要把“不能改列表结构”推广为任意元素对象也不可变。完整构造、校验、返回响应算例见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/02-Java与Spring怎样调用Python AI服务#1. 先认清 Java、JVM 与框架（Language, Runtime, and Framework）|语言基础算例]]。

## 2. 服务分层、依赖注入与共享状态

典型职责链为：HTTP边界完成身份识别和输入转换，Controller转接业务，Service决定规则和调用顺序，AI Client处理远端协议，Python服务执行检索或推理；数据库访问另由Repository或Mapper承担。这是职责分配，不是规定必须建立多少层。

**Bean**是Spring容器管理的对象。**依赖注入 (Dependency Injection, DI)** 让对象通过构造器等方式声明所需协作者，由容器提供。例如Service依赖AI Client，Controller依赖Service；测试可把真实客户端替换成返回固定响应的假客户端。其作用是明确依赖和隔离边界，不是自动保证线程安全。[Spring依赖注入](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html)

常见Bean默认由容器共享，多个请求可能同时调用它。当前用户、问题、租户范围应随参数或请求局部状态传递，不能写入共享可变字段等待下一步取用。线程安全集合只能保护约定的操作，不能自动使“检查余额后扣款”这样的多步业务成为原子操作。远端慢请求还会占据线程、连接和排队空间，需要有限容量。

Spring MVC的关键注解：

- `@RestController`使返回值作为响应正文处理。
- `@PostMapping("/v1/ask")`声明HTTP方法及路径。
- `@RequestBody`将请求正文绑定到参数；不等于完成字段验证和业务授权。
- 自动字段验证需要相应验证依赖和注解；启动入口常用`@SpringBootApplication`与`SpringApplication.run`，实际依赖版本由项目确定。

传输数据对象 (Data Transfer Object, DTO) 是项目定义的请求/响应类型，并非框架自动提供。Controller片段省略DTO、Service、配置和错误处理时，不能当完整可上线应用。见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/02-Java与Spring怎样调用Python AI服务#2. Spring 分层与依赖注入（Layers and Dependency Injection）|分层与注解示例]]。

## 3. 跨语言合同与序列化

**序列化 (Serialization)** 把内存数据变成传输字节；**反序列化 (Deserialization)** 在另一端按规则重建数据。Java对象和Python字典不是共享引用；同名类也不证明线上协议兼容。

一个HTTP/JSON合同可以约定：

```json
{"request_id":"demo-001","question":"退款需要多久？","top_k":3}
```

这只是请求结构示意。约定`question`为长度受限的非空字符串、`top_k`为1～20的整数，接收端仍须执行校验。响应可以包含`request_id`、`status`、`answer`和证据ID数组`sources`；存在证据ID不等于答案获得充分支持。合法拒答是一种业务结果，不必当服务崩溃。

合同至少包括字段名、类型、必填性、范围、单位、时间格式与时区、错误形式、未知字段和版本策略。缺失、`null`、空字符串可能含义不同。新增可选字段也只有在接收方允许未知字段时才容易兼容，不能只看字段数量判断。

身份来自认证结果，租户和数据范围来自可信授权，不能信任客户端自报的`user_id`。`request_id`帮助关联日志，**幂等键 (Idempotency Key)** 则需要服务端配套处理重复操作；一个字符串Header不会自动实现幂等。

**gRPC**以远程方法及消息合同为中心，常用Protocol Buffers定义消息，再生成客户端代理 (Stub) 和服务端接口。它支持一元、服务端流、客户端流及双向流；方法调用的外观不消除网络、超时、取消或权限问题。生成代码减少手写映射，不保证变更兼容。选择HTTP/JSON或gRPC应考虑现有基础设施、客户端与合同需求，不能仅凭二进制编码断言整个应用更快。详见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/02-Java与Spring怎样调用Python AI服务#3. 跨语言传的是契约，不是对象（Cross-language Contracts）|线上合同与gRPC]]。

## 4. 超时、错误与重试的含义

**连接超时 (Connect Timeout)** 限制建立新连接的等待；**请求超时 (Request Timeout)** 限制一次请求等待；**截止时间 (Deadline)** 表达整段工作愿意等待到何时。它们不自动涵盖所有重试和业务后处理。

Java标准库可用`HttpClient.newBuilder().connectTimeout(...)`配置客户端，用`HttpRequest.newBuilder().timeout(...)`配置请求，再`build()`得到对象。构造请求尚未发出网络调用。`client.send(request, BodyHandlers.ofString())`会阻塞调用线程，返回HTTP响应或抛出I/O、中断等异常；复用客户端可避免每请求重建连接管理对象。请求构建接口依据[Java 17文档](https://docs.oracle.com/en/java/javase/17/docs/api/java.net.http/java/net/http/HttpRequest.Builder.html)。

响应不能只取`body()`就当成功答案：要检查状态、大小、格式及业务状态。`ofString()`会收集正文成字符串，不能靠收集完成后的长度检查阻止此前的内存消耗；需要流式读取时选择相应处理器，并另外实施大小限制。动态JSON应用序列化库生成，不手工拼用户文本。

例如总预算8秒，上游已用4秒，剩余工作最多共享4秒，而不是每次下游调用重新得到8秒。gRPC也应设置适当deadline，传播剩余预算；服务端取消之后仍可能需要主动停止衍生工作，已经完成的副作用不会因此自动撤销。[gRPC截止时间](https://grpc.io/docs/guides/deadlines/)

| 现象 | 合理处理 | 危险误解 |
|---|---|---|
| 非法字段、400 | 修正请求，保留安全诊断 | 同样输入无限重试 |
| 401/403 | 区分认证与授权失败 | 伪装空答案或换租户试探 |
| 429、暂时不可用 | 根据服务合同、剩余预算和Retry-After决定有限重试 | 各层同时无上限重试 |
| 超时、断连 | 保留调用标识，判断是否需查状态 | 认定远端一定没执行 |
| 200但结构错误 | 报远端合同失败 | 把任意正文当成功 |

对扣款、邮件、工具执行等副作用，要设计幂等、状态查询和必要补偿。即使模型调用不修改业务数据，重试也可能重复消耗算力或费用。应有并发、队列和重试上限；取消需沿调用链传播，不能假设客户端断开就释放所有后台工作。见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/02-Java与Spring怎样调用Python AI服务#4. 网络调用必须有失败边界（Timeouts and Failure Boundaries）|请求构造与失败边界]]。

## 5. 持久化与远程调用的事务边界

**对象关系映射 (Object-Relational Mapping, ORM)** 把对象及关系映射到表。JPA，即Jakarta Persistence，是持久化规范；Hibernate是常见实现；Spring Data JPA提供Repository抽象。MyBatis则强调显式SQL及参数/结果映射。两者都不取代数据库，也不消除索引、连接池和SQL性能问题。

对象关系和常规增删改可采用JPA，复杂SQL控制可采用MyBatis；这不是绝对分界，JPA也能显式查询。绑定参数将值作为数据传递，不能代替租户过滤。内部实体直接返回给外部可能泄露字段，也可能因关联加载引出额外查询，应明确DTO边界。

数据库连接池容量有限，长事务等待远端模型会占用连接，且可能持有锁。可将任务状态分别用短事务提交，把网络调用置于其间：

```text
# 职责伪代码，不是框架API；省略鉴权和错误映射。
job = create_pending(scope, input_ref)  # 短事务提交
result = call_ai(input_ref, deadline)  # 远程执行，不受本地事务自动回滚
finish_if_pending(job, result)         # 短事务、受控状态转换
# 状态变化：正常路径pending→完成；任一步崩溃都需检查实际持久化状态。
```

创建后崩溃可能尚未调用模型，模型完成后崩溃可能没写回结果。该分段方法减少长事务，不自动提供可靠投递。**事务发件箱 (Transactional Outbox)** 可将业务状态和待发送事件放入同一本地事务，之后再投递；配合幂等及恢复解决重复或中断，而非保证所有远端行为天然只执行一次。

`@Transactional`不能自动撤销Python已经发出的邮件。只查询、无持久任务需求的接口也不必机械加任务表。详见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/02-Java与Spring怎样调用Python AI服务#5. JPA、MyBatis 与事务的职责（Persistence and Transactions）|持久化机制与崩溃窗口]]。

## 6. 验证分层与学习边界

拆分Java业务与Python模型能隔离模型依赖、发布和扩缩容，但增加网络、版本和运维成本。全Python系统不必为了“企业级”再增加Java层。

验证先用假AI Client检查业务权限和错误分支，再核对双方真实序列化合同，最后才在需要时联调模型。必须区分：

1. 编译或标准库运行，只证明对应代码和输出，不证明Spring能启动。
2. 单端单元测试，可能使用不一致假数据，不证明双方合同兼容。
3. 合同测试，覆盖字段、单位、状态和错误，不等于真实负载验收。
4. 联调与容量测试，才检验实际环境的网络、取消、限流、资源与日志关联。

正常、非法字段、越权、远端超时、畸形响应及重复操作分别对应不同失败边界。现有讲义保留标准库离线运行证据；本知识笔记的片段和状态例子用于理解，未声称已启动Spring、调用真实模型或完成生产联调。完整实践的构建依赖、鉴权、异常映射和发布还需按具体项目实现。
