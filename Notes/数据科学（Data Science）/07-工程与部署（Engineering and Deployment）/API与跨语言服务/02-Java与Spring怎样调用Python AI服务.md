---
title: "Java、Spring Boot 与 Python AI 服务协作（Java, Spring Boot, and Python AI Integration）"
tags:
  - data-science/engineering/api
  - c-teacher/1.0
status: promoted
detail_level: self-study
c_teacher_version: "1.0"
c_teacher_status: verified_with_declared_limits
created: 2026-10-11
updated: 2026-10-20
version_scope: "Java 17+ 示例；Spring MVC 概念与注解按官方指南核对，具体 Boot 依赖由项目锁定"
official_docs_checked_at: 2026-10-11
---

# Java、Spring Boot 与 Python AI 服务协作（Java, Spring Boot, and Python AI Integration）

按概念查阅见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API与跨语言服务/00-Java与Python服务协作知识笔记|00-Java与Python服务协作知识笔记]]；本篇保留具体请求链与标准库例子的教学顺序。

## 0. 学完后应该能做什么（Learning Goals）

公司已有一个Java业务服务，现在想给用户加上文档问答。模型和检索代码在Python里，两个进程不能直接共享一个字典：Java要把经过权限检查的问题发过去，拿回结果，还要处理网络失败。这篇沿着这次问答，先认识参与的对象，再走到线上数据合同和失败边界。

前置只需要函数、对象、异常和HTTP请求/响应。学完应能说明一次请求经过哪些对象、怎样跨语言、出错时谁负责，以及为什么数据库事务不能自动覆盖远程模型调用。它不是完整Java语言或生产项目模板。

是否学习由目标岗位决定：如果业务系统全是 Python，不必为了“企业级”再加 Java。已有 Java 业务系统需要调用 Python 模型时，分开部署可保留原业务生态，又让模型依赖、GPU 扩缩容和发布独立变化；代价是网络失败、接口版本和运维对象增加。

> [!question] 理解检查
> 把模型独立成 Python 服务，是否就减少了所有系统复杂度？

> [!answer]- 参考答案
> 它降低了语言依赖和发布耦合，但增加网络、契约、鉴权和故障治理成本。只有独立部署或团队边界确实带来收益时才值得拆分。

## 1. 先认清 Java、JVM 与框架（Language, Runtime, and Framework）

Java 是静态类型语言，变量和方法声明类型，编译器会检查许多不匹配；JVM 是运行 Java 字节码的虚拟机。JDK 包含开发工具，例如 `javac` 编译器；Maven/Gradle 是构建工具，负责依赖解析、编译和打包，不是模型运行库。Spring 管理对象和应用基础设施，Spring Boot 在其上提供自动配置与启动约定；自动配置依据依赖、配置和已有对象作决定，不等于自动理解业务逻辑。

先读懂下面这段普通 Java，再看框架注解。`static` 方法属于类，不需要先创建外层类对象；`new` 构造对象，点号调用其方法；`main` 是这里的执行入口。`record` 是数据载体，组件引用不能重新赋值，但其中引用的对象不一定深度不可变：

```java
// 保存为 ContractDemo.java；Java 17+，不依赖 Spring、不访问网络。
import java.util.List;

public class ContractDemo {
    // record 声明数据载体，自动生成 question() 等访问方法；不自动校验业务。
    record AskRequest(String question) {}
    record AskResponse(String answer, List<String> sources) {}

    static AskResponse answer(AskRequest request) {
        if (request == null || request.question() == null
                || request.question().isBlank()) {
            throw new IllegalArgumentException("question must not be blank");
        }
        // 固定演示响应，不冒充真实模型生成。
        return new AskResponse("demo: " + request.question(), List.of("doc-1"));
    }

    public static void main(String[] args) {
        AskResponse result = answer(new AskRequest("hello"));
        System.out.println(result.answer());      // 输出: demo: hello
        System.out.println(result.sources().size()); // 输出: 1
    }
}
```

`List<String>` 中的泛型参数说明元素应为字符串，不是“任意对象列表”；`List.of` 返回不可修改的列表，调用 `add` 会失败。`Map<String, String>` 则表示字符串键到字符串值的映射。Java 引用可能为 `null`，读取前要根据契约校验，不能以为类型为 `String` 就一定有内容。`throw` 抛出异常，中断正常返回；Web 边界要把预期异常转成合适错误响应，不能把堆栈和内部地址直接发给用户。

并发方面，多个请求可能同时进入同一个服务对象。不可把“当前用户”“当前问题”存在共享可变字段里；应作为参数或请求局部变量传递。线程安全集合只保护特定集合操作，不会自动使“先查额度、再扣额度”这样的复合业务原子化。线程池也要有容量和等待边界，远端慢调用不是免费等待。

> [!question] 理解检查
> 为什么声明 `record AskRequest(String question)` 后还要检查空白问题？

> [!answer]- 参考答案
> 类型声明规定字段类型，不规定“非空且有实际文本”的业务规则。record 也不是自动业务验证器。

## 2. Spring 分层与依赖注入（Layers and Dependency Injection）

Bean 是由 Spring 容器管理的对象。依赖注入（Dependency Injection）是先声明一个对象需要哪些协作者，再由容器提供它们。例如问答 Service 需要 AI Client，Controller 需要 Service；构造器把关系写明，测试时也容易提供假客户端。它不是每次 HTTP 请求都创建一套新对象；常见 Bean 默认在容器中共享，所以仍要遵守上一节的状态隔离。

```text
HTTP request
  -> authentication + request validation
  -> Controller: HTTP 与业务对象之间转换
  -> Service: 权限范围、业务规则、调用顺序
  -> AI Client: 序列化、远程调用、响应与错误转换
  -> Python AI service: 检索/推理
  -> Service -> Controller -> HTTP response

Service -> Repository / Mapper -> database
```

Controller 接外部输入，不应承担所有 SQL 和模型编排；Service 表达业务用例；Repository/Mapper 处理持久化；AI Client 封装远端接口。层数不是越多越好，拆分的意义在于各自只有明确职责，尤其是能独立测试远端失败。

下面是 Spring MVC 片段，不是完整可启动项目：省略包名与 import，假设已配置 Spring Web、扫描所在包，并注册 `AskService` Bean。`AskInput`/`AskOutput` 是本项目 DTO（Data Transfer Object，传输数据对象），不是框架内置类型。

```java
@RestController
class AskController {
    private final AskService service;

    // 单构造器声明依赖；Spring 提供已注册的 AskService。
    AskController(AskService service) {
        this.service = service;
    }

    @PostMapping("/v1/ask")
    AskOutput ask(@RequestBody AskInput input) {
        // JSON -> DTO 只完成数据转换；Service 仍须校验内容和业务授权。
        return service.ask(input);
    }
}
// 预期行为：POST JSON 经反序列化后传给 service.ask，再将结果序列化为响应。
// 安全过滤器、DTO、Service、启动类、错误映射尚未实现，不能直接上线。
```

`@RestController` 表示结果作为响应正文，`@PostMapping` 约定路径和方法，`@RequestBody` 绑定请求正文。需要自动字段验证时再配置 Bean Validation 及验证注解；添加 `@RequestBody` 本身不等于已完成所有校验。启动类通常用 `@SpringBootApplication` 与 `SpringApplication.run` 引导应用，构建工具依据项目锁定依赖。框架机制依据 [Spring REST 指南](https://spring.io/guides/gs/rest-service/) 和 [依赖注入说明](https://docs.spring.io/spring-framework/reference/core/beans/dependencies/factory-collaborators.html)。

> [!question] 理解检查
> 为什么模型地址、超时和错误解析最好放在 AI Client，而不是散落在每个 Controller？

> [!answer]- 参考答案
> 它们属于同一个远端边界；集中后能统一接口版本、时间预算和错误语义，并用假客户端测试业务，而不必让每个 Controller 重复网络细节。

## 3. 跨语言传的是契约，不是对象（Cross-language Contracts）

序列化把内存对象变成可传输的字节，反序列化再把字节解释为另一进程的数据。Java 对象和 Python 字典不是共享引用；双方依靠字段约定协作。先定义请求、响应、错误，再分别实现，不应把 Python 私有对象或序列化执行格式直接传给 Java。

一个教学请求可以是：

```json
{"request_id":"demo-001","question":"退款需要多久？","top_k":3}
```

成功响应的结构可以是：

```json
{"request_id":"demo-001","status":"answered","answer":"以有效政策为准。","sources":["policy-7"]}
```

这些文字仅演示结构。`question` 应为长度受限的非空字符串；`top_k` 是检索条数，应约定整数范围，例如 1～20；`sources` 是证据 ID 数组，不是证明回答正确的标志。身份由认证结果产生，租户和权限范围由可信服务推导，不能信任客户端随意提交的 `user_id`。`request_id` 用于关联日志，不自动成为幂等键。无证据拒答可以是成功完成请求的一种业务状态，不必伪装成服务崩溃。

还要共同约定空字符串、`null`、缺失字段是否不同，时间格式与时区，整数范围，未知字段策略和版本兼容性。例如不能一方把秒数当毫秒，也不能把另一方的合法拒答当可重试错误。新增可选字段通常比删除字段容易兼容，但仍取决于接收方是否拒绝未知字段。

gRPC 是以远程方法和消息契约为中心的调用框架，常用 Protocol Buffers 定义消息并生成客户端 Stub（本地调用代理）及服务端接口。调用看似本地函数，实际仍经过网络：有序列化、超时、取消和远端失败。支持一元、服务端流、客户端流和双向流；生成代码可以减少手写字段映射，但不能自动定义业务权限或让接口变更无风险。已有统一 gRPC 基础设施时可采用；简单外部 API 常先用 HTTP/JSON，不能只凭“二进制”断言整个应用更快。机制见 [gRPC 核心概念](https://grpc.io/docs/what-is-grpc/core-concepts/)。

> [!question] 理解检查
> Java 和 Python 都有一个叫 `AskRequest` 的类，是否说明接口已经兼容？

> [!answer]- 参考答案
> 不说明。要核对线上的字段名称、类型、单位、必填规则、错误和版本语义；类名相同甚至不是跨语言通信的必要条件。

## 4. 网络调用必须有失败边界（Timeouts and Failure Boundaries）

下面用 Java 标准库构造请求，但**不发出网络调用**。固定 JSON 避免分散注意力；实际动态文本必须用 JSON 库序列化，不能手工拼接用户字符串。

```java
// 保存为 RequestDemo.java；Java 17+，只构造并检查请求。
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.time.Duration;

public class RequestDemo {
    public static void main(String[] args) {
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(2)) // 新连接建立的等待上限。
                .build(); // 客户端应复用，不为每个请求重复创建连接管理对象。
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:8000/v1/ask"))
                .timeout(Duration.ofSeconds(5)) // 请求级超时，不等于完整业务截止时间。
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(
                        "{\"request_id\":\"demo-001\",\"question\":\"hello\",\"top_k\":3}"))
                .build();
        System.out.println(request.method());                 // 输出: POST
        System.out.println(request.timeout().orElseThrow().toSeconds()); // 输出: 5
        System.out.println(client.connectTimeout().orElseThrow().toSeconds()); // 输出: 2
    }
}
```

真的调用时，`client.send(request, BodyHandlers.ofString())` 会阻塞当前线程并返回 HTTP 响应，也可能抛出 I/O 或中断异常。不能直接把 `response.body()` 当成功答案：先检查状态码和响应大小，再解析 JSON、检查字段及业务状态。`ofString()` 会把正文收集为字符串；生产中需额外限制大小，流式生成则要选流式处理方式。长调用会占线程或连接资源，必须有并发上限、队列上限和取消策略。参数语义见 [Java HttpClient](https://docs.oracle.com/en/java/javase/17/docs/api/java.net.http/java/net/http/HttpClient.html)。

整条业务链应有剩余时间预算：若用户总共只等 8 秒，上游已经耗时 4 秒，就不能再给每次下游调用完整的 8 秒，更不能无限重试。gRPC 应显式设置适当 Deadline，并考虑传播剩余预算；调用取消也不保证服务端已经撤销所有计算或副作用，见 [gRPC Deadline](https://grpc.io/docs/guides/deadlines/)。

|边界事件|调用方应保留的信息|不能做什么|
|---|---|---|
|400/字段校验失败|错误类别和安全的字段说明|原样无限重试|
|401/403|身份或权限失败，交由认证流程处理|伪装空答案或换租户重试|
|429/暂时不可用|重试条件、剩余预算、必要时 Retry-After|各层同时无上限重试|
|超时或连接断开|请求可能已处理、调用 ID、后续查询方式|默认认为远端未执行|
|200 但结构错误|远端合同错误和脱敏诊断|吞掉异常返回成功|

对于有副作用的操作，需要服务端真正支持幂等和结果查询，不能只加一个Header就认为安全。数据库记录、工具调用和计费都可能成为副作用。字段与响应合同见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/API、身份与应用服务/01-FastAPI：从请求到可信的数据契约|请求与响应契约]]；超时与重试见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/容器交付与运行恢复/04-服务保护：从超时未知到有界恢复|服务保护与安全恢复]]。语言变化不改变这些边界。

> [!question] 理解检查
> Java 等模型响应超时后，把异常捕获并返回空字符串为什么危险？

> [!answer]- 参考答案
> 空字符串会混淆“合法空结果”“远端失败”“可能仍在执行”，上层既无法安全重试，也无法说明任务状态。应保留明确错误类别和调用关联信息。

## 5. JPA、MyBatis 与事务的职责（Persistence and Transactions）

JPA（现称 Jakarta Persistence）是一套对象关系持久化规范，Hibernate 是常见实现。ORM 把实体对象及其关系映射到表；Spring Data JPA 在其上提供 Repository 抽象，减少常见数据访问样板。MyBatis 是 SQL 映射框架，开发者明确写 SQL，再把参数和结果映射到 Java 对象。它们都不是数据库本身，也不消除索引、事务与 SQL 性能问题。

例如查用户的有效任务，JPA 可以通过实体及查询方法表达条件；MyBatis 可以显式写带参数绑定的 SQL。关系和常规增删改多时，JPA 往往更贴近对象模型；复杂查询需要精确 SQL 控制时，MyBatis 较直观，但不是绝对分界：JPA 也能写显式查询，MyBatis 同样需要设计映射和事务。依据 [Spring Data JPA 入门](https://spring.io/guides/gs/accessing-data-jpa/) 与 [MyBatis 说明](https://mybatis.org/mybatis-3/)。

参数绑定表示把用户输入当数据传给驱动，而不是拼成 SQL 语法；它不能替代租户过滤。查询返回实体也不应直接作为外部 DTO，否则可能暴露内部字段，或在序列化关联对象时触发大量额外查询。连接池复用数据库连接，但池的容量有限；把远程模型调用放在长数据库事务中等待，可能一直占连接与锁。

```text
# 职责伪代码：不是 Spring 或 MyBatis 的真实 API。
job_id = jobs.create_pending(user_scope, input_ref)  # 短事务提交待处理状态。
result = ai_client.call(input_ref, deadline)          # 网络失败不在本地事务控制内。
jobs.finish_if_pending(job_id, result)               # 短事务按允许的状态转换写回。
# 输出：任务 ID 与最终状态；崩溃时可能仍为 pending，需要超时巡检或恢复。
```

这段伪代码说明事务边界，不是完整可靠队列：创建任务后立即崩溃可能未调用模型，模型完成后崩溃可能未写回。需要可靠投递时再使用事务发件箱、幂等执行与恢复机制，而不是声称一个 `@Transactional` 就能同时回滚 Python 服务。对于仅查询、无任务持久化的同步接口，也不必机械引入任务表。

> [!question] 理解检查
> 在 Java 方法上加事务注解，远端 Python 已经发出的邮件能否因本地数据库回滚自动撤销？

> [!answer]- 参考答案
> 不能。本地事务只管理参与该事务的资源；远端副作用需要单独设计幂等、状态查询或补偿，不能假定一起回滚。

## 6. 最小验收与学习边界（Acceptance and Scope）

本文两个Java标准库例已使用Java 18.0.2.1、`javac --release 17`离线编译并运行，输出与注释一致，没有发出HTTP请求。Spring注解片段不是完整应用，未做启动或联调验证；不能把标准库编译通过当作Spring服务通过。

先用假 AI Client 验证 Service 的权限、字段和错误分支，再用合同测试验证双方实际序列化与响应；最后才接真实模型，检查超时、取消、拒答、限流和日志关联。至少覆盖正常、非法字段、越权、远端超时、畸形响应和重复操作；不能因为 Java 编译通过、Python 单测通过，就认为两端接口已经兼容。

本文两个标准库例分别检查数据对象和请求构造，不启动服务；Spring 片段只用于理解职责，不包含依赖构建、认证、异常映射或实际 Python 客户端。目标岗位要求独立开发 Java 服务时，还需系统练习语言、测试、构建与数据库集成，不能把读完本篇当作已经具备完整 Java 项目经验。

> [!question] 理解检查
> 双方单元测试全部通过但联调失败，下一步应只查网络吗？

> [!answer]- 参考答案
> 不应。先检查实际请求/响应、字段单位、状态和认证合同；再检查网络与超时。单元测试可能各自使用了不一致的假数据。
