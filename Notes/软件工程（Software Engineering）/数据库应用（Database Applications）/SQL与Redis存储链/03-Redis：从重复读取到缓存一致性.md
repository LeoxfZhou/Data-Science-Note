---
title: Redis：从重复读取到缓存一致性
tags:
  - database/redis
  - learning-tree
version_scope: Redis 7.x常用命令；扩展命令按部署版本核对；redis-py
---
# Redis：从重复读取到缓存一致性

概念查阅：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL与Redis存储知识笔记]]；本篇按具体问题逐步展开。

同一篇热门文章被一千个人读取，数据库可能重复查出同一份内容。如果把结果暂存起来，后面的请求直接复用，能否省掉这些工作？可以，但新的问题马上出现：文章改了怎么办、谁负责更新副本、一千个人同时发现副本过期又怎么办？

**缓存（Cache）**就是为了复用而保存的副本。Redis是一种通过网络访问、以内存数据结构为主要操作对象的服务，可用于缓存、去重集合和任务协调。它不是“更快的MySQL替代品”：两者的关系约束、查询、事务与恢复目标不同。这里先讲可重建副本，下一篇再讲不能随意丢掉的任务状态。

前置只需认识Python字符串、字典、集合，以及“数据库是事实来源”。本篇先解释一次读取，再看键、结构和失效；代码标明离线与外部服务边界，不要求一开始就运行Redis。

## 1. 先走通一次命中与一次未命中

**旁路缓存（Cache-Aside）**的“旁路”意味着应用自己协调缓存与事实数据库，并非Redis自动监听所有表变更。

1. 用请求的完整身份计算缓存键，去Redis读取。
2. 有可用副本叫**命中（Hit）**：解码、检查合同后返回。
3. 没有副本叫**未命中（Miss）**：去数据库读取，这一步叫**回源**。
4. 验证取到的结果，把副本写回Redis并设置寿命，这叫**回填**；再返回用户。

缓存不是免费的一跳。若原数据库查询只需1毫秒，访问缓存加编码却需2毫秒，而且每个问题都不同，缓存可能反而更慢。应量命中率、对象大小、网络、序列化和下游成本；“用了Redis”不等于接口变快。

### 键决定哪些请求可以共用答案

**键（Key）**是查找副本的名字，**值（Value）**是保存的内容。同一句“报销标准”，在公司A和B、知识库v1和v2中可能有不同答案。键身份要涵盖影响结果的租户/权限范围、模型与生成参数、知识版本和请求内容；不是只给问题字符串取摘要就完成隔离。

```python
def cache_key(tenant_id: int, knowledge_version: int, url_digest: str) -> str:
    if tenant_id <= 0 or knowledge_version <= 0:
        raise ValueError("租户和知识版本必须为正数")
    if len(url_digest) != 64 or any(c not in "0123456789abcdef" for c in url_digest):
        raise ValueError("摘要必须为64位小写十六进制")
    return f"crawler:v1:tenant:{tenant_id}:kb:{knowledge_version}:page:{url_digest}"

key = cache_key(7, 2, "a" * 64)
print(key)
# 输出: crawler:v1:tenant:7:kb:2:page:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
# 这个页面缓存例子没有模型调用；答案缓存还需加入实际模型、参数及授权范围身份。
```

键会进入日志、监控和诊断输出，不放密码、令牌或完整个人信息。键中有tenant_id也不等于访问已授权；可信身份检查必须先完成。常用命名空间还包括 `crawler:demo:seen:url`（已见指纹）、`crawler:demo:frontier`（待处理任务）、`crawler:demo:worker:17:heartbeat`（工作者心跳）。名字应反映职责，不能用同一标记同时表示“见过”和“已完成”。

### Redis返回字节，不会替你理解对象

Redis协议承载字节，客户端 `decode_responses=True`帮助把适合解码的响应转成文本；它不会自动把JSON变字典。应用仍须约定编码、字段、类型、版本和坏数据处理。

```python
import json

record = {"url": "https://example.test/a", "status": 200}
payload = json.dumps(record, ensure_ascii=False, sort_keys=True)
restored = json.loads(payload)
print(payload)             # 输出: {"status": 200, "url": "https://example.test/a"}
print(restored["status"])  # 输出: 200
# 状态变化：对象→JSON文本→对象；本例未连接Redis。
```

日期、自定义对象不能假定直接JSON编码；反序列化后也要验证结构，损坏副本不能直接当业务事实。对不可信内容使用pickle可能执行代码，跨组件优先使用约定明确的JSON或MessagePack等格式，同时限制大小与解析资源。

## 2. 先选怎样访问，再选数据结构

一个完整页面通常整体读写，适合String；只改工作者的一个状态字段，Hash更直接；需要精确记住哪些URL出现过，用Set。不要因为Python对象像字典，就把所有用途都塞进一个大JSON。

|结构|常用参数与返回|适合的访问|边界|
|---|---|---|---|
|字符串（String）|`SET key value EX seconds NX`设置；GET返回值或空；INCR返回新整数|整个缓存值、计数器|SET整体替换；NX仅键不存在才设置；计数重试可能重复加|
|哈希（Hash）|`HSET key field value`返回新增字段数；HGET/HGETALL取字段/全部|对象分字段更新|不是关系表；更新已有字段可能返回0，不代表失败；大对象可能成热点|
|列表（List）|LPUSH/RPUSH返回新长度；BLPOP/BRPOP带秒级等待参数，返回键与元素或超时空值|有顺序的简单队列|弹出后崩溃不能靠列表自动找回处理状态|
|集合（Set）|SADD返回新增成员数；SISMEMBER判断存在|精确去重、标签|不保序；成员多时消耗内存|
|有序集合（Sorted Set）|ZADD接收score和member，默认返回新增数；ZRANGE可带分数|优先级、到期任务|同分按成员排序规则；时间到期领取仍需原子协议|
|消息流（Stream）|XADD返回消息ID；XREADGROUP领取；XACK返回确认数|消费组、可恢复处理|要治理待确认、重领、保留期与裁剪，不自带业务恰好一次|

上表是服务器命令语义；redis-py会转换部分结果，例如普通SET成功常返回True、NX条件不满足返回None，SISMEMBER返回布尔值。不能混用命令行的`OK`与Python布尔值来写分支。[SET命令](https://redis.io/docs/latest/commands/set/)

下面接口片段要求一个隔离实例以及未被占用的 `learning:cache-demo:*` 键；重复执行时新增字段数、列表长度会变化，不能把首次结果当恒定输出：

```python
# client是decode_responses=True的redis.Redis客户端；本段会写外部Redis。
client.set("learning:cache-demo:page", "文章正文", ex=60)
print(client.get("learning:cache-demo:page"))  # 未过期且无其他写入时输出: 文章正文
added = client.hset("learning:cache-demo:worker", mapping={"status": "idle"})
print(added)  # 首次新增字段输出: 1；更新已有字段通常为0。
print(client.hgetall("learning:cache-demo:worker"))
# 新键且未被其他请求修改时输出: {'status': 'idle'}
expiry_set = client.expire("learning:cache-demo:worker", 60)
# 结果：键仍存在时expiry_set=True；若已不存在则False，不表示任务完成。
length = client.rpush("learning:cache-demo:list", "job-17")
# 状态变化：列表尾部追加job-17；length是追加后的长度，不是任务完成数。
client.zadd("learning:cache-demo:due", {"job-17": 100, "job-18": 120})
print(client.zrange("learning:cache-demo:due", 0, -1, withscores=True))
# 新键且无其他写入时输出: [('job-17', 100.0), ('job-18', 120.0)]
# 仅page/worker在这里设置TTL；list/due由任务生命周期管理，不能默认随意过期。
```

Redis还支持位图（Bitmap）进行紧凑布尔状态操作、HyperLogLog进行近似基数统计、地理位置结构进行距离/范围查询。JSON/搜索能力与部署产品及版本有关；Hash字段级过期等新能力也不能直接假定旧服务支持。精确去重不能拿近似基数统计代替；本篇不是Redis向量检索的说明书。

位图的索引要对应明确的统计口径。若要统计某用户本月签到天数，可为“用户＋月份”建一个键，用日期减一作位偏移；同一天重复置 1，`BITCOUNT` 仍只多计一天。若改成“日期”为键、“用户编号”为偏移，同一个命令得到的就变成当日签到人数。编号稀疏且很大时，位图可能为中间空位付出可观内存。

同一个计数命令也有不同的恢复要求。`INCR article:7:views` 将文章阅读量加一并返回新值；若改成用 `INCR order:sequence` 分配订单号，一次主从切换回到较小的计数就可能重发旧号。阅读量少计一次和两个订单共用身份的后果不同。需要唯一的订单号时，应在持久账本上强制唯一，并设计故障后的发号恢复。

有序集合也可以保存滑动窗口 (Sliding Window) 内的请求：分数用请求时间，成员用唯一请求 ID，免得同一毫秒的两次访问互相覆盖。若限额为 60 秒内最多 3 次，原子地移除窗口外记录、计数、仅在少于 3 时添加新成员。连续到达的第 4 次会被拒绝；分成多个网络往返，则两名请求者可能同时看到已有 2 条并各自放行。

## 3. 副本活多久，和副本是否正确，是两件事

**生存时间（Time To Live, TTL）**限制键的寿命；`SET ... EX 60`表示秒，`PX`表示毫秒。到期影响缓存键，不删除数据库原记录。没有TTL或容量治理，副本可能长期陈旧并占满内存。

TTL也不保证60秒里一直正确。第1秒缓存价格10，第2秒数据库改成12，后续命中仍可能返回10。普通目录可以允许短暂旧值，余额、权限撤销等关键判断不能只等自然过期。陈旧窗口还受旧请求回填、TTL重设、失效延迟影响，不能笼统说“从数据库更新起绝不会超过一个TTL”。

到期键有两种发现途径：读取时发现已过期，按不存在处理；服务器也会主动抽查带过期时间的键，逐步回收内存。因此逻辑过期与物理内存回收可以发生在不同时刻。另一个方向是键还没到期却因内存压力被淘汰，具体策略见本篇第 6 节。

### 更新数据库后旧值为什么还会回来

常见写路径先提交数据库，再删除相关缓存，让下次读取重建。如果先删缓存、数据库还没更新，夹进来的读者会把旧数据库值填回。先更新再删除减少这类窗口，但仍挡不住更早开始的慢读者：

```python
# 离线交错状态模型，不连接Redis或数据库。
database = {"price": 10, "version": 1}
cache = {}
old_snapshot = dict(database)          # 读者R已经读到旧值，尚未回填。
database.update(price=12, version=2)   # 写者W提交新版本。
cache.pop("item:7", None)              # W删除缓存。
cache["item:7"] = old_snapshot         # R晚到，重新写回旧值。
print(database["price"], cache["item:7"]["price"])  # 输出: 12 10
```

这个例子中的每个请求单独看都“按顺序做了”，交错后仍出错。另一个窗口是数据库已提交、删除缓存失败。如果失效重试只放在进程内存，崩溃后就丢了。可在数据库事务中记录待发失效事件，再可靠投递，这叫事务发件箱（Transactional Outbox）；它提供恢复能力，不提供零延迟一致性。下一篇的[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/04-可靠队列：从领取任务到确认与恢复#两个存储系统，需要可恢复的交接|跨系统交接]]会继续解释为什么仍可能重复发送。

给缓存加 `version` 字段也不够，写入或读取时必须真的使用可信版本做判断。若用“只接受不旧于当前版本”的协议，比较与写入要原子，版本来源/删除后的水位还须可靠；不能先GET比较再无条件SET，也不能在缓存键消失后假定没有更新版本。对强一致业务，宁可缩小缓存范围，或在权威数据库做最终判断。

> [!question] 删除缓存成功，是否证明今后读到的一定是新数据？

> [!answer]- 参考答案
> 不证明。更早读到旧数据的请求可能晚到回填；还要考虑版本检查、请求协调或业务允许的陈旧窗口。删除成功只证明那次删除完成，不证明所有旧请求都停止了。

## 4. 缓存没了，怎样不把数据库一起压垮

先辨认到底是谁重复回源：

- **穿透（Cache Penetration）**：查的对象根本不存在，每次缓存与数据库都查不到。先做输入校验，可短期缓存“确定不存在”，但必须与未命中、数据库超时区分；新对象创建时应清除此负结果。概率过滤结构也要考虑误判及更新策略。
- **击穿（Cache Breakdown）**：一个热点键失效，很多请求争着重建同一个值。让一个请求负责，其他等待、读允许的旧副本或明确降级。
- **雪崩（Cache Avalanche）**：大量键集中到期或Redis整体故障。TTL随机抖动分散集中到期，却修不好服务器停机；要有界回源、超时、降级和拒绝，不能把所有失败转成无限查库。

**单飞（Single-flight）**就是同一个键只让一个请求负责重建。流程要在拿到协调权以后再查一次缓存，因为排队期间前一个请求可能已填好：

```text
# 伪代码；cache/source/coordination是职责抽象，不是可直接调用的Redis API。
value = cache.get(key)
if value is missing:
    with coordination.for_key(key):
        value = cache.get(key)
        if value is missing:
            value = source.read(record_id)
            cache.set(key, value, ttl=60)
return value
# 结果：二次检查避免等待者重复回源；超时、负结果和协调失败仍需明确处理。
```

进程内锁只保护同一个进程；多个Worker并行时需要跨进程协调。**租约（Lease）**给持有资格设置期限，防持有者崩溃后永久堵塞。Redis常见获取形式为 `SET lock_key token NX PX milliseconds`：NX保证不存在才创建，token标识本次持有者，PX限制资格时间。

### 释放自己的锁，不等于阻止旧工作

A持锁太久，资格过期；B随后拿到锁。A恢复后直接DEL就会删掉B的锁。因此释放必须在一个原子步骤内比较令牌再删；先GET再DEL仍有竞态。

```lua
-- Redis Lua示意：KEYS[1]为锁键，ARGV[1]为本次随机持有令牌。
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
end
return 0
-- 结果：令牌仍匹配时删除并返回1；不是当前持有者则返回0。
-- 只保护释放，不保证跨Redis/数据库事务，也不证明旧持有者已停止工作。
```

这是[Redis锁模式](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)中的持有者核对思路，不是适合一切并发问题的万能锁。租约过期并不会终止A的进程，A仍可能把旧结果覆盖B。更严格写入可能需要资源端检查递增代次令牌（Fencing Token）或数据库版本/事务；随机持有令牌用于识别所有者，不等同递增代次。

用代次数字看区别：A取得41，B后来取得42；如果资源端已经接受42，再收到A携带41的写入就拒绝。保护发生在真正保存结果的地方，而非只在锁服务里。代次必须由可靠机制递增分配，资源端还必须原子比较并记录；随机UUID只有“是不是同一持有者”的意义，没有41早于42的次序信息。

**分布式锁 (Distributed Lock)** 的续租也要在同一个原子步骤内核验持有者令牌并延长 TTL。例如 Java 客户端 Redisson 的可重入锁可以由看门狗 (Watchdog) 周期续租。等待上限控制调用者肯等多久，显式租期控制获得锁后多久自动释放；指定固定租期时不能再假定看门狗会延长它。进程长暂停或网络断开仍可使续租失败。对于仅凭主节点写入成功就返回的锁，若切换前还未复制，新主节点可能再次授予资格。[Redisson 锁与续租](https://redisson.pro/docs/data-and-services/locks-and-synchronizers/)

```mermaid
sequenceDiagram
    participant A as 工作者 A
    participant R as Redis
    participant B as 工作者 B
    participant D as 结果存储
    A->>R: 获取租约，值为令牌 A
    Note over A,R: A 暂停，租约到期
    B->>R: 获取租约，值为令牌 B
    B->>D: 提交代次 42，存储接受
    A->>R: 比较 A 再删除，返回 0
    A->>D: 提交旧代次 41，存储拒绝
```
图 1　令牌比对保护 Redis 里的锁，代次检查保护结果存储。图中假定代次由可靠机制分配，两项检查分别发生在拥有相应状态的一端。

进程内的[[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/01-Python并发：任务、共享状态与收尾#3.2 在 Java 服务里，先找出大家拿的是哪把锁|对象监视器]]只对共享该对象的线程生效。如果目的只是保证一人一单，优先用数据库在提交处核对唯一身份；如果目的是让多台机器少做重复的缓存重建，租约才直接保护了稀缺工作。

缓存TTL限制副本寿命，锁TTL限制协调资格，不能混为一个参数。数据库唯一约束、原子更新、请求幂等或串行化可能比跨进程锁更合适；本节锁主要用于减少重复回源，不给不可逆业务提供未经验证的正确性承诺。

> [!question] 把锁TTL从1秒改成60秒，是否彻底解决旧持有者覆盖新结果？

> [!answer]- 参考答案
> 只是改变窗口，无法保证进程永不暂停超过60秒。旧工作需要在资源提交边界被版本/代次检查拒绝；释放令牌核对只防误删别人的锁。

### 最后一份库存怎样从预扣走到订单

**库存预扣 (Stock Reservation)** 给合格请求暂留一份活动配额。商品详情可以从数据库回填；正在受理的配额还包含已预扣、尚未落库的数量。活动开始前按活动与商品初始化可售量并预热详情；活动中库存键缺失应暂停受理并核对未结预扣。若每次缺键都把数据库剩余量填回去，同一份货可能再次被预留。

假设同一活动限每人一份，商品 7 只剩一份。网关先限制进入速率，详情读取命中缓存即可返回，购买请求才进入写路径。用短 Lua 脚本在 Redis 内串行完成以下步骤，给用户和后台共用同一个预订号：

1. 用活动、商品和用户查预订记录。同一购买重试返回原预订号，不重复扣库存。
2. 检查活动状态、库存键及数量。库存为零返回售罄；键缺失或类型异常返回待核查。甲和乙同时购买时，先执行成功的脚本把数量从 1 改为 0，后执行者只能读到 0。
3. 在同一脚本里扣减、保存“用户 → 预订号”并向消息流追加待落单事件，成功后只返回“已受理”。这样应用不会在扣减与发消息的两次调用之间退出。用 `KEYS` 传入库存、预订记录和流的键名，`ARGV` 传入用户与预订号；Redis Cluster 下让这些键共用哈希标签 (Hash Tag)，例如 `sale:{event3-sku7}:stock`、`sale:{event3-sku7}:buyers`、`sale:{event3-sku7}:jobs`。
4. 消费者在一个数据库事务中按预订号去重，同时用活动、商品、用户唯一约束落实限购，[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/02-可靠写入：事务、幂等与结构迁移#锁住哪条索引记录，哪次读取还能继续|按剩余量条件扣库]]并创建订单。只有确认提交或查到相同订单，才确认消息。预订号也是客户端查询最终结果的凭据。

```mermaid
flowchart TD
    G["网关限流后的购买请求"] --> L["Lua 核对用户与可售量"]
    L -->|"已有预订"| P["返回原预订号"]
    L -->|"库存为零"| S["返回售罄"]
    L -->|"尚有配额"| Q["预扣并登记预订，追加待落单事件"]
    Q --> W["消费者按预订号处理"]
    W --> T["数据库事务：唯一约束、条件扣库、写订单"]
    T -->|"已提交"| A["确认消息，预订可查为成功"]
    T -->|"提交结果未知"| C["按原预订号查账"]
    C -->|"已提交"| A
    C -->|"仍待确认"| R["保留待处理记录，继续核对"]
```
图 2　同一预订在 Redis 返回受理和在数据库成为订单，是两个时刻。队列让消费者按数据库能承受的速率落单，持续入流超过处理能力时还要收紧入口。

下面是上述受理步骤的 Redis 7.x 脚本片段。假设活动已开启，调用方传入同槽且互不相同的三个专用键，库存由活动方写为非负十进制整数；预订号全局唯一，用户身份已校验。以库存为 1、用户甲申请预订 r17 为例：

```lua
-- KEYS 依次是库存 String、按用户索引的预订 Hash、待落单 Stream。
-- ARGV 依次是用户 ID 和预订号。先校验，再进行有副作用的操作。
local user, reservation = ARGV[1], ARGV[2]
local previous = redis.call('HGET', KEYS[2], user)
if previous then return {'existing', previous} end
local stock = redis.call('GET', KEYS[1])
if not stock then return {'unavailable'} end
if not string.match(stock, '^%d+$') then return {'unavailable'} end
if stock == '0' then return {'sold_out'} end
local stream_type = redis.call('TYPE', KEYS[3]).ok
if stream_type ~= 'none' and stream_type ~= 'stream' then
    return redis.error_reply('unexpected event key type')
end
redis.call('DECR', KEYS[1])
redis.call('HSET', KEYS[2], user, reservation)
redis.call('XADD', KEYS[3], '*', 'user', user, 'reservation', reservation)
return {'accepted', reservation}
-- 结果: 甲首次得到 accepted、r17，库存变为 0，同时产生一条事件。
-- 甲重试得到 existing、r17；此时乙首次请求得到 sold_out，均不再写入。
```

`EVAL` 的键数量在本例为 3，三个键之后才是两个普通参数。固定脚本可用 `SCRIPT LOAD` 得到摘要，再用 `EVALSHA` 按摘要执行；服务器重启或切换后遇到 `NOSCRIPT` 时应重新装载。也可以用 `WATCH` 监视依赖键，让 `EXEC` 在键改变时放弃本次事务，由客户端重读重算。热点上大量冲突会反复消耗往返，短脚本把这次判断移到数据所在节点执行。

Lua 的原子执行保证同节点的其他请求不能插进脚本，执行期错误不会撤销已成功的写命令。写入前核对键的类型和参数，把脚本限制在有界操作；库存、预订或事件出现部分写入时，用预订记录、流和订单对账。Redis 保留期与持久化必须覆盖恢复窗口；若整个受理记录可能在故障中丢失，业务要明确这次受理可失效，要求可追溯的受理回执则必须另外可靠保存。[Redis Lua 执行合同](https://redis.io/docs/latest/develop/programmability/eval-intro/)

同一个库存键会成为**热点键 (Hot Key)**。增加分片能分散不同商品，同一商品的原子扣减仍在一个分片执行。超时先按原预订号查询；确定终止时，要先在权威账本以状态条件把该预订置为已取消，使晚到的落单无法成功，再按同一预订号至多归还一次配额。若数据库也已售罄，应按账本校准剩余配额，直接加回 1 会再次放行。

## 5. 去重先决定什么才算同一份资料

**规范化（Canonicalization）**把确实等价的输入变成稳定形式，再计算指纹。URL的主机名通常不区分大小写，路径、查询参数和片段却不能任意改写。下面只接受无凭据的普通ASCII主机名HTTP(S)链接，保留路径、查询、片段和显式端口；这是保守的示例合同，不是完整URL解析规范。国际域名、IPv6与站点特定等价规则要另行实现与测试。

```python
from hashlib import sha256
from urllib.parse import urlsplit, urlunsplit
import re

def canonical_url(raw: str) -> str:
    if any(c.isspace() for c in raw):
        raise ValueError("URL不能含空白")
    parts = urlsplit(raw)
    if (parts.scheme.lower() not in {"http", "https"} or not parts.hostname
            or parts.username is not None or parts.password is not None
            or not re.fullmatch(r"[A-Za-z0-9.-]+(?::[0-9]+)?", parts.netloc)):
        raise ValueError("示例只接受无凭据的ASCII主机名HTTP(S) URL")
    _ = parts.port  # 验证端口范围，不把无效端口静默丢掉。
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(),
                       parts.path or "/", parts.query, parts.fragment))

url = canonical_url("HTTPS://Example.Test/a?q=1#section")
digest = sha256(url.encode("utf-8")).hexdigest()
print(url)          # 输出: https://example.test/a?q=1#section
print(len(digest))  # 输出: 64
# 保留fragment是保守默认；若只缓存普通HTTP响应体，可明确忽略fragment后再取摘要。
```

片段不发给HTTP服务器，但客户端路由/浏览器渲染可能用它；是否移除取决于缓存对象。查询参数顺序、尾斜线、默认端口也只在有证据时合并。错误归一化会让不同资料共用指纹；摘要本身也不是绝无碰撞的数学保证。

将指纹放进Set，用一次 `SADD`完成检查与登记：首次新增返回1，已存在返回0。先 `SISMEMBER` 再 `SADD`会留下两次操作之间的竞态。单个成员命令具有原子判重效果，却不保证后面任务已入队或业务已完成。

```python
# client为已连接的redis-py客户端；digest为上述URL指纹。
added = client.sadd("crawler:demo:seen:url", digest)
is_new = added == 1
# 结果：首次登记is_new=True，重复False；只表示登记，不表示下载/保存完成。
```

如果先SADD成功、进程马上崩溃，还没发任务，seen会永久阻止“未完成”工作。要把queued、processing、done、failed分开；队列篇继续处理这个跨步骤失败，而不是把一个集合当完整状态机。

## 6. 连上Redis以后，仍要能观察和恢复

Python包与导入名都叫 `redis`。客户端保存配置并按需借连接：`host/port/db`选服务与逻辑库，`decode_responses`控制文本解码，`socket_connect_timeout`限制建连等待，`socket_timeout`限制命令响应等待。生产还要配置认证、TLS和连接池上限，不把凭据写进代码。

```python
from redis import Redis

client = Redis(host="127.0.0.1", port=6379, db=0,
               decode_responses=True, socket_connect_timeout=2, socket_timeout=2)
# 状态变化：建立惰性客户端对象，不证明Redis在线。
# 真正执行client.ping()并获得True才验证当次连通、认证和响应。
# 也可Redis.from_url(url, ...)，但含密码的URL不能写入日志。
```

连接超时、认证失败、只读副本、内存上限、协议错误不是同一种问题；重试有预算，提交结果未知的写操作还需对账。对缓存可以明确降级回源，但必须限制并发；对业务去重或任务状态不能把写失败当“没关系只是缓存”。

查很多键时，用增量扫描避免一次 `KEYS *` 遍历大库造成长阻塞。`scan_iter(match=..., count=100)`中的COUNT是工作量提示，不保证每次100个；扫描不是快照，可能重复，原生SCAN空批也不表示结束，要看游标是否归零。[SCAN规则](https://redis.io/docs/latest/commands/scan/)

```python
# 外部只读遍历；client是已配置客户端，不在本例删除或更新任何键。
for found_key in client.scan_iter(match="crawler:demo:*", count=100):
    print(found_key)
# 输出模式：匹配键名，可为空、重复或顺序变化；不能假定完整快照。
```

### 缓存可重建，任务却不能随意淘汰

**RDB快照**保存某个时点的数据状态，恢复时从这份状态重建；**追加文件（Append Only File, AOF）**记录写入操作，恢复时据此重建数据，并可通过重写压缩历史记录。快照可以理解成“某时刻拍下的状态”，追加文件更接近“保存下来的变更”；二者可以结合，实际恢复路径由配置决定。若最新可恢复快照停在10:00，10:05的任务就不能只靠这份快照找回；AOF也要看相关写入是否已按同步策略可靠落盘。

允许丢多少数据、多久恢复决定配置与备份策略。开启持久化不表示所有已响应写入在任意故障下都零丢失。`maxmemory`与淘汰策略决定内存满时删哪些键或拒绝写入；可丢缓存和不可丢任务共用实例之前，必须评估这些后果。

**内存淘汰 (Key Eviction)** 从候选键中腾出空间。`allkeys-lru` 从全部键中近似选择最近最少使用者，`allkeys-lfu` 近似选择访问频率低者；`volatile-*` 只在设有过期时间的键中选择，`noeviction` 则在内存不足时拒绝需要新增数据的命令。锁本身带 TTL，选用 `volatile-*` 也可能提前淘汰锁。对照 `INFO stats` 中的 `expired_keys` 与 `evicted_keys`，可以区分集中到期和内存压力；业务任务、库存配额和可丢缓存应按恢复要求分配容量。[Redis 淘汰策略](https://redis.io/docs/latest/reference/eviction/)

### 一台 Redis 宕机，谁决定下一次写到哪里

**主从复制 (Primary–Replica Replication)** 让主节点接收写入，副本异步追赶。同一份数据多了一份可提升的副本，读请求也可分流，但刚写入的值仍可能在副本上读不到。**哨兵 (Sentinel)** 负责监测并协调切换：一个哨兵先判断主节点不可达，达到配置的判定票数后才认定客观下线；执行切换还需获得多数哨兵授权。被授权的哨兵选取合适副本提升，重配其他副本，支持 Sentinel 的客户端重新发现主节点。三个哨兵、判定票数为二时，网络另一侧孤立的单个哨兵不能独自完成切换。已应答但来不及复制的预扣也可能丢失。[Redis Sentinel](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/)

如果单个主节点放不下所有键，Redis Cluster 才进一步做**分片 (Sharding)**：键映射到 16384 个哈希槽 (Hash Slot)，不同主节点负责不同槽，同槽多键操作才能在该节点一次完成。加副本提供冗余，加分片分摊不同键的容量和负载；两者都不能替代持久备份或让一条热点库存记录自动拆开。[Redis Cluster 槽与多键操作](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)

安全和验收要落实到观察：限制网络可达范围、TLS/认证、最小ACL与危险管理命令；监控内存、命中率、延迟、连接数、过期/淘汰、复制及任务pending；备份后实际演练恢复。隔离环境至少验证重复SADD、真实TTL过期、服务不可用时有界回源、旧读回填与安全释放；本篇离线模型不替代这些集成测试。

> [!question] Redis不可用时，把每个失败请求都直接送数据库，是否就实现了高可用？

> [!answer]- 参考答案
> 不一定，可能把原本被缓存挡住的全部流量同时压向数据库。要限制回源并发、设置超时、降级或拒绝，并区分缓存副本故障与不能跳过的任务/去重状态故障。

下一篇：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/04-可靠队列：从领取任务到确认与恢复|任务领取、确认与恢复]]。
