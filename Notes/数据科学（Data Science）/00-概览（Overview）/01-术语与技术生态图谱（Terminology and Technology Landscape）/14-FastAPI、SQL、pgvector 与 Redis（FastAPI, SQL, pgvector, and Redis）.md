---
title: "FastAPI、SQL、pgvector 与 Redis（FastAPI, SQL, pgvector, and Redis）"
tags:
  - data-science/terminology
status: published
c_teacher_version: "1.0"
detail_level: recall-guide
created: 2026-09-29
updated: 2026-09-29
---
# FastAPI、SQL、pgvector 与 Redis（FastAPI, SQL, pgvector, and Redis）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

适合已经接触过相关技术、需要恢复功能与操作思路的读者。前置是基本 Python 阅读能力；先读每节的场景与机制，再推演最小示例，完整实现沿小节末尾的详细笔记链接继续学习。

完整机制见[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL与Redis存储知识笔记]]及[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|API身份与后台任务知识笔记]]。

## SQL、约束、索引与事务（SQL, Constraints, Indexes, and Transactions）

- 主键（Primary Key）唯一标识记录；唯一约束（Unique Constraint）维护业务唯一性；外键（Foreign Key）维护表间引用关系。
- 索引（Index）以额外空间和写入成本换取特定查询的更快定位；索引必须围绕真实查询条件设计，不是越多越好。
- 事务（Transaction）把多步修改作为一个一致性单元提交或回滚。参数化查询把 SQL 结构与数据分开，可避免输入被解释成 SQL 语法。

例如保存一份文档及它的分块：文档 ID 是主键；同一租户的外部来源 ID 可以设唯一约束；分块的 document_id 用外键指向文档。这样并发插入也由数据库维护约束，而非只依赖插入前查询。

```sql
-- 示意 SQL：表已创建，tenant_id 与 external_id 有唯一约束。
BEGIN;
INSERT INTO documents (id, tenant_id, external_id) VALUES (1, 7, 'manual-v1');
INSERT INTO chunks (id, document_id, body) VALUES (10, 1, 'Refund policy');
COMMIT;
-- 状态变化：成功提交后两条记录一起可见；失败时调用方应 ROLLBACK。
```

真实请求中的值用数据库驱动参数绑定，不能拼接 SQL 字符串。事务不能自动覆盖另一个独立向量服务。

详细学习：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL 与 MySQL 持久化（SQL and MySQL Persistence）]]。

## FastAPI Router、Dependency 与 Pydantic（FastAPI Routing, Dependencies, and Pydantic）

- Router 按业务领域组织路径操作；依赖注入（Dependency Injection）集中处理认证、数据库会话和共享校验；Pydantic 在系统边界验证请求与响应 Schema。
- 统一错误格式应包含稳定错误码、可读消息和请求 ID；HTTP 状态码表达协议层结果，业务错误码表达领域原因。

先看一个请求体的解析过程；更大的应用再用 Router 分组路由、用 Dependency 提供会话与身份。

```python
# 简化真实代码：已导入 FastAPI、BaseModel、Field；省略启动命令。
class SearchRequest(BaseModel):
    query: str = Field(min_length=1)
    top_k: int = Field(default=5, ge=1, le=20)

app = FastAPI()

@app.post("/search")
def search(request: SearchRequest):
    return {"query": request.query, "limit": request.top_k}
# 期望响应：POST /search，JSON {"query":"refund"}
# 返回 {"query":"refund","limit":5}；top_k=0 时请求校验失败。
# 示例仅展示契约，没有执行检索，也尚未启动 HTTP 服务。
```

字段合法不等于有权限；真实检索还需从可信身份获得 tenant_id，不能信任客户端任意指定的租户。

详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 请求、响应与数据契约（FastAPI Requests, Responses, and Data Contracts）]]、[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 依赖、安全、路由与测试（FastAPI Dependencies, Security, Routing, and Testing）]]。

## REST 接口、SSE、OpenAPI 与健康检查（REST APIs, SSE, OpenAPI, and Health Checks）

- 文档上传、查询、会话、引用和删除应使用可理解的资源模型。SSE 适合单向流式 Token 或事件；每个事件需有明确类型，客户端断开时应按任务合同传播取消并释放本地资源；取消等待不保证远端计算停止，需持久继续的后台任务应与连接生命周期分离。
- OpenAPI 描述请求、响应、认证和错误契约，可生成客户端并驱动接口测试。
- 存活检查（Liveness）回答“进程是否活着”，就绪检查（Readiness）回答“是否可以接收流量”；后者可检查必要依赖，但不应执行昂贵全链路请求。

详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 请求、响应与数据契约（FastAPI Requests, Responses, and Data Contracts）]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

## 关系模型、约束、迁移与事务（Relational Modeling, Constraints, Migrations, and Transactions）

- 用户、文档、Chunk、会话和消息应使用稳定 ID 与外键表达关系；唯一约束可裁决重复键，但完整幂等还需要正确作用域、输入冲突处理、业务提交与结果复用；索引服务真实查询路径。
- Schema 迁移（Schema Migration）把数据库结构变化版本化，使开发、测试和生产按同一顺序演进。
- 文档与 Chunk 的状态更新需要事务或可恢复工作流，避免主记录显示成功但索引只写入一部分。

PostgreSQL 和 MySQL 都是关系型数据库；这里的数据 Schema 指表结构及约束，Migration 是按版本执行结构变更。注意 PostgreSQL 还用 schema 表示容纳表等对象的命名空间，不要把两个语境混淆。先增加兼容字段、部署兼容代码，再清理旧字段，通常比一次破坏性替换更利于回滚。数据库连接池复用连接，但不应让不同请求意外共享未结束事务。

详细学习：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL 与 MySQL 持久化（SQL and MySQL Persistence）]]。

## pgvector 与向量检索（pgvector and Vector Search）

- pgvector 把向量与关系数据保存在 PostgreSQL 中，可利用事务、连接和 Metadata Filter。`<->` 表示 L2 距离，`<#>` 表示负内积，`<=>` 表示余弦距离；排序方向和索引操作符必须与度量一致。
- 默认精确检索不引入ANN相对同一候选域、距离和K的近邻遗漏；这不保证返回全部业务证据或语义正确。HNSW 与 IVFFlat 是近似索引。HNSW 通常有更好的速度—召回权衡，但构建更慢、内存更多；IVFFlat 需要已有数据训练列表，并通过 lists/probes 权衡速度与召回。

pgvector 是 PostgreSQL 扩展。它让向量列可以与租户 ID、文档 ID 一起查询，不是另一个独立模型，也不负责生成向量。下面把“存储 → 距离排序 → 取回 ID”的主过程写出来。

```sql
-- 简化真实 SQL：测试数据库已安装 vector 扩展；以下语句会创建表并写入数据。
CREATE TABLE demo_items (id bigint PRIMARY KEY, embedding vector(3));
INSERT INTO demo_items VALUES (1, '[1,0,0]'), (2, '[0,1,0]');
SELECT id FROM demo_items ORDER BY embedding <=> '[1,0,0]' LIMIT 1;
-- 期望结果：id = 1；<=> 是余弦距离，越小越近。
```

`vector(3)` 的 3 必须匹配编码模型输出维度。近似索引的过滤可能在候选扫描后生效，从而不足 K 条；需要结合版本和执行计划调整扫描预算或迭代扫描。无论过滤实现在哪一步，未授权正文都不能返回模型。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/04-向量存储：Milvus 与 pgvector#P1. 扩展、模型与数据库分别做什么（Responsibilities）|PostgreSQL 与 pgvector 向量检索]]。通用链路仍见 [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/01-RAG：从资料到有依据的回答|RAG 原理]]。

## 查询计划与慢查询（Query Plans and Slow Queries）

- `EXPLAIN` 展示优化器计划，`EXPLAIN ANALYZE` 会实际执行并显示真实耗时与行数，因此对写操作使用时必须谨慎。
- 重点比较估算行数与实际行数、顺序扫描、连接方式、排序、缓存命中以及过滤掉的行数。慢查询不一定缺索引，也可能是低选择性、统计信息过期、返回数据过多或 N+1 查询。

先看过滤条件返回多少行，再看扫描、连接和排序花在哪里。小表顺序扫描可能比索引更便宜，不应该看到 Seq Scan 就立即加索引。

```sql
-- 示意 SQL：documents 表及 tenant_id 字段已存在。
EXPLAIN SELECT id FROM documents WHERE tenant_id = 7;
-- 输出模式：查询计划，实际节点取决于统计信息、索引与数据规模。
-- 此语句只解释计划；EXPLAIN ANALYZE 会实际执行被解释的语句。
```

详细学习：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL 与 MySQL 持久化（SQL and MySQL Persistence）]]。

## Redis 数据结构、Key 与 TTL（Redis Data Structures, Keys, and TTL）

- String 适合缓存值和计数器，Hash 适合对象字段，List 适合简单序列，Stream 是带 ID 的追加日志并支持消费组。选择数据结构应依据访问模式，而不是把所有内容序列化为一个大字符串。
- Key 应包含业务域、租户和版本，例如 `rag:v1:tenant:{tenant_id}:session:{session_id}`；TTL控制键的有效期，但不证明期间数据仍新鲜或权限仍有效，也不构成全局内存上限；到期不等于主数据删除。

Redis 是支持多种数据结构的数据存储服务。缓存场景下先设计 Key 的业务域与失效规则，再选字符串或哈希等结构；客户端对象只是连接入口。

```python
# 简化真实代码：client 是已连接、decode_responses=True 的 redis.Redis 客户端。
client.set("demo:tenant7:answer:v1", "cached answer", ex=60)
answer = client.get("demo:tenant7:answer:v1")
# 期望结果：SET成功、键未过期、未被淘汰/删除且服务正常时 answer == "cached answer"。
# 状态变化：写入一个约 60 秒后过期的 Key；到期再 get 返回 None。
```

这个 Key 只是示例；真实模型响应缓存还应包含问题、模型参数与知识版本，防止错用旧答案或串租户。

详细学习：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/03-Redis：从重复读取到缓存一致性]]。

## 缓存穿透、击穿与一致性（Cache Penetration, Breakdown, and Consistency）

- 缓存穿透（Cache Penetration）是大量不存在的 Key 每次都访问数据库；可使用输入校验、短 TTL 空值或概率结构缓解。
- 缓存击穿（Cache Breakdown）是热点 Key 失效时大量请求同时回源；可使用互斥重建、逻辑过期与明确降级缓解；随机化 TTL 主要分散多个 Key 的同时过期，不单独解决一个热点 Key 的击穿。
- Cache-aside 常见流程是读缓存未命中后读数据库并回填；写入通常先更新数据库再删除缓存，并接受明确的一致性窗口。

随机 TTL 可以分散多 Key 同时过期造成的雪崩，但不能独自解决同一个热点 Key 的击穿。单热点要控制谁负责回源：其他请求等待、读取允许的旧值或明确降级。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
# 伪代码：cache/db/lock 是应用抽象，不是某个库的 API。
value = cache.get(key)
if value is missing:
    with lock(key):
        value = cache.get(key)
        if value is missing:
            value = db.read(record_id)
            cache.set(key, value, ttl=60)
return value
# 结果：锁内再次检查，避免排队请求重复回源；锁超时与缺失值策略需单独设计。
```

详细学习：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/03-Redis：从重复读取到缓存一致性]]。

## 后台任务、状态机、幂等与删除一致性（Background Jobs, State Machines, Idempotency, and Deletion Consistency）

- 文档解析和 Embedding 耗时较长，应提交后台任务并立即返回任务 ID。状态机至少区分 `pending`、`running`、`succeeded` 和 `failed`，同时记录重试次数与错误原因。
- 幂等键或唯一约束避免重复上传产生重复索引。删除文档需协调主记录、Chunk 和向量；跨系统操作无法使用单一事务时，可采用可重试步骤、补偿和最终一致性。

把“请求已接受”和“索引可查询”分成两个状态。任务 ID 用于查进度；幂等键用于识别同一次业务提交，二者不一定相同。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
# 伪代码：状态存储、队列、解析与索引函数由应用实现。
with db_transaction():
    task = create_or_reuse_task(tenant, request_key, input_fingerprint)
    if task.is_new:
        save_outbox_event(task.id)  # 与任务同事务保存；投递器之后发送。
return {"task_id": task.id, "status": task.current_status}

# Worker在另一上下文中处理；领取失败表示当前无执行资格。
claim = claim_current_attempt(task_id)
if claim is not None:
    try:
        chunks = parse_and_split(claim.document_version)
        staged = upsert_staging_vectors(chunks, version=claim.version)
        validate_artifacts(staged)
        publish_if_current(claim, staged)  # 原子核对版本/删除标记/代次后发布并成功。
    except Exception as error:
        record_outcome_if_current(claim, error)  # 未知外部结果留待对账，不盲目重试。
# 状态变化：同键同输入复用任务，冲突输入拒绝；只有有效发布后才是succeeded。
```

任务被取消或文档已删除时，迟到Worker不能重新发布可见索引；版本、删除标记与执行资格必须在受保护的提交/发布步骤检查，仅“先查一次再无条件写入”仍有竞态。上面函数名只描述必须实现的合同；Outbox仍可能重复投递，稳定ID不替代执行代次与版本隔离。

详细学习：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/RAG检索证据与评估/02-RAG 评估、更新与失败定位|RAG 评估、索引更新与故障诊断（RAG Evaluation, Index Updates, and Troubleshooting）]]、[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|可观测性、安全与故障恢复（Observability, Security, and Recovery）]]。

## 单元、集成与故障测试（Unit, Integration, and Failure Testing）

- 单元测试验证切块、权限和状态转换等纯逻辑；集成测试验证 API、数据库迁移、约束与事务；外部 LLM/Embedding 使用契约一致的 Mock，另保留少量受控真实联调。
- 必须覆盖权限越界、重复上传、解析失败、超时、模型不可用和删除后不可检索。

详细学习：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|FastAPI 依赖、安全、路由与测试（FastAPI Dependencies, Security, Routing, and Testing）]]、[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/00-可复现工程与验证知识笔记|项目结构、配置、日志与测试（Project Structure, Configuration, Logging, and Testing）]]。

深入资料：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/04-FastAPI 推理服务：可复制的运行闭环|03-FastAPI 机器学习推理服务模板（FastAPI ML Inference Service Template）]]。

深入资料：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|01-FastAPI 请求、响应与数据契约（FastAPI Requests, Responses, and Data Contracts）]]。

深入资料：[[Notes/软件工程（Software Engineering）/后端与API（Backend and APIs）/API、身份与应用服务/00-API身份与后台任务知识笔记|02-FastAPI 依赖、安全、路由与测试（FastAPI Dependencies, Security, Routing, and Testing）]]。

深入资料：[pgvector 官方文档](https://github.com/pgvector/pgvector)。

深入资料：[FastAPI Dependencies](https://fastapi.tiangolo.com/tutorial/dependencies/)。

深入资料：[FastAPI Testing](https://fastapi.tiangolo.com/tutorial/testing/)。

深入资料：[Redis 数据类型](https://redis.io/docs/latest/develop/data-types/)。

深入资料：[Redis 使用场景](https://redis.io/docs/latest/develop/use-cases/)。

## 复习与推演（Recall and Walkthrough）

> [!question] 1. Pydantic 校验通过是否代表用户有权访问文档？

> [!answer]- 参考答案
> 不代表；还需依据可信身份检查租户和资源权限。

> [!question] 2. 事务能保证另一个向量服务一起提交吗？

> [!answer]- 参考答案
> 普通数据库事务不能直接覆盖独立服务，需要可恢复步骤、补偿或适当的分布式协调。

> [!question] 3. pgvector 会生成文本向量吗？

> [!answer]- 参考答案
> 不会；它存储和检索向量，向量需要由兼容的嵌入模型生成。

> [!question] 4. 余弦距离排序方向是什么？

> [!answer]- 参考答案
> 距离越小越近；不要把相似度的降序习惯直接套在距离上。

> [!question] 5. 看到顺序扫描就应建立索引吗？

> [!answer]- 参考答案
> 不应。小表或低选择性查询可能适合顺序扫描，要看数据、成本和真实耗时。

> [!question] 6. Redis TTL 到期是否删除数据库主记录？

> [!answer]- 参考答案
> 不会；它影响对应缓存键，主数据有独立生命周期。

> [!question] 7. 为什么单热点失效不能只靠随机 TTL？

> [!answer]- 参考答案
> 同一个热点键仍可能被大量并发请求回源，需要互斥重建、旧值或降级策略。

> [!question] 8. 删除文档后迟到任务重新写索引，怎样阻止？

> [!answer]- 参考答案
> 例如任务在文档版本 3 时启动，用户删除后把状态改为 deleted 并推进版本。任务提交结果时必须在受控提交/发布步骤验证版本仍是 3 且未删除，否则丢弃结果；查询侧也要排除已删除版本。只在任务启动时检查一次不够，稳定 ID 也只能防重复，不能单独阻止旧结果复活。

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|图谱导航]]

核对依据（2026-09-29）：[FastAPI 请求体](https://fastapi.tiangolo.com/tutorial/body/)、[pgvector](https://github.com/pgvector/pgvector)、[redis-py](https://redis.io/docs/latest/develop/clients/redis-py/)。用于核对本篇相关职责与简化调用，不表示覆盖所有版本和部署环境。
