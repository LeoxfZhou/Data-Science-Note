---
title: SQL：从关系记录到查询计划
tags:
  - database/sql
  - learning-tree
version_scope: MySQL 8.4 / InnoDB；离线实验单独标为 SQLite
---
# SQL：从关系记录到查询计划

概念查阅：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/00-SQL与Redis存储知识笔记|SQL与Redis存储知识笔记]]；本篇按具体问题逐步展开。

你采集了三篇文章，保存在 Python 列表里。现在有三个问题：程序退出后资料还在吗？两个人同时保存同一篇怎么办？怎样只取某个站点最近发布的文章，而不是每次把所有内容搬回 Python 再筛选？

关系数据库把资料保存为有规则的记录；SQL 告诉数据库要取哪些记录；索引为常见查找提供更合适的路径。我们先用三篇文章走通“保存什么 → 查出什么 → 为什么这样查”，再看数据变多以后如何判断慢在哪里。并发写入和升级表结构是下一篇的职责，不必先背完所有数据库名词。

> [!note] 学习位置与实验边界
> 前置只需认识 Python 的字典、列表和条件判断。本篇主 SQL 以 MySQL 8.4 为准；建表和样例数据仅用于你新建的隔离学习数据库，不要向生产库粘贴。文中的确定结果以指定测试数据为前提，实际计划与耗时不能预先保证。篇末内存 SQLite 实验用于验证查询含义，不验证 MySQL 的锁、隔离或优化器。

## 1. 把一份资料变成可约束的记录

### 列表已经能装字典，为什么还需要数据库

假设 Python 交给存储层的是 `{"source_url": "https://a.example/1", "title": "Python 入门"}`。单个字典描述了一条资料，却没有说明：URL 重复时怎么办、标题能否缺失、另一条资料属于哪个站点，以及多人同时修改时谁看见什么。

**关系数据库（Relational Database）**用表表达同类记录：一行是一条记录，一列是一种属性。不同表通过键关联。**数据库管理系统（Database Management System, DBMS）**是执行保存、查询、并发控制与恢复的软件，MySQL 就是其中一种；它管理的一个数据库包含表、索引等对象。

**结构化查询语言（Structured Query Language, SQL）**表达你希望得到什么结果，不要求你亲自写逐行扫描循环。Python 通过**数据库驱动（Database Driver）**发送语句与参数，数据库返回行，驱动再把它们转换为元组或字典。路径是：Python 记录 → 驱动 → 数据库表；查询时则是条件 → 数据库执行 → 结果行 → Python。

### 身份、业务重复和归属不是同一件事

给每篇文章分配 `id`，可以唯一指向这条记录，这是**主键（Primary Key）**。但同一 URL 重复采集两次，仍可能分配两个不同 id；因此还要用**唯一约束（Unique Constraint）**限制真正的业务身份。文章的 `site_id` 指向站点表的 `id`，**外键（Foreign Key）**则防止它指向不存在的站点。

**表结构契约（Schema）**把列、类型、缺失规则和约束一起规定下来。这里的 schema 是结构含义；在 PostgreSQL 等系统中，schema 还可指表所在的命名空间，不要混为一谈。

先建立站点，再建立文章。下面保留了采集时常用的标题、发布时间、内容摘要和原始 JSON：

```sql
-- MySQL 8.4：仅在已选定的、没有同名表的学习数据库执行。
CREATE TABLE site (
    id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE article (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    source_url VARCHAR(512) COLLATE utf8mb4_bin NOT NULL,
    site_id BIGINT UNSIGNED NULL,
    title VARCHAR(500) NOT NULL,
    published_at DATETIME NULL,
    collected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    content_hash CHAR(64) NOT NULL,
    raw_payload JSON NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_article_source_url (source_url),
    KEY idx_article_published_at (published_at),
    CONSTRAINT fk_article_site FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- 状态变化：新建两个空表；重复source_url、不存在的非空site_id会被约束拒绝。
-- 这仍是单一采集库模型；多租户系统应按业务设计(tenant_id, external_id)等唯一键。
```

`InnoDB` 是本篇依赖的事务存储引擎。`AUTO_INCREMENT` 负责分配数字身份，不能当作连续无缺口的业务序号。`NOT NULL` 表示该字段必须有值；空字符串与未知不是同一回事。`site_id` 可为空表示尚未归属站点，非空时才必须引用已有站点。

URL 的路径可能区分大小写，因此示例显式使用区分大小写的排序规则（Collation）；不能任由默认的不区分大小写规则把两个不同路径合并。排序规则还涉及字符等价与尾部空格等行为，输入规范化仍须明确；URL 前后空白应先拒绝或按契约清理。数据库约束执行的是你定义的规则，不会自动理解网站的 URL 语义。

|要保存什么|类型与参数|为何这样选|必须先决定的边界|
|---|---|---|---|
|标题、短URL|`VARCHAR(n)`，n为字符上限|长度可变但有合同|超长应拒绝或改结构，不能截断后判重；索引另受字节限制|
|正文|`TEXT`|保存较长文本|普通索引不是全文搜索，不能无条件索引整个正文|
|身份、计数|`BIGINT`|64位整数|带前导零的业务编号通常应是字符串|
|精确十进制|`DECIMAL(p,s)`，总位数p、小数位s|避免把十进制金额直接当二进制浮点|确定精度、取值与舍入策略|
|发布时间|`DATETIME`|保存日历日期与时间|自身不携带时区；统一入库时区，会话时间策略影响默认当前时间|
|原始补充字段|`JSON`|保留可变化的合法JSON文档|核心可查询字段与约束不要全部藏在JSON里|

为什么 URL 不直接开到 2048 字符并建完整唯一索引？`utf8mb4` 最多每字符四字节，2048×4 已超过常见 InnoDB 16 KiB 页、DYNAMIC 行格式的3072字节索引键上限。512字符示例也不是所有页大小都可照搬。支持长URL时，可保留完整文本并索引规范化URL摘要；摘要冲突仍要核对原文与业务身份。**前缀唯一索引不是完整判重**：两个不同后缀可能共用前缀。[InnoDB限制](https://dev.mysql.com/doc/refman/8.4/en/innodb-limits.html)

如果是给旧表后加外键，先审计孤立的 `site_id`，并核对两列类型和索引兼容。`ON DELETE CASCADE` 会让删除站点连带删除文章，只有业务真的要求随父对象删除才启用；采集事实通常选择限制删除或软删除。建表/改表属于**数据定义语言（Data Definition Language, DDL）**；改旧表前还要考虑旧行与旧程序，不能把本篇新建空表的顺利结果当迁移验证。

一个字段该引用当前值，还是保存当时的值，取决于这一行记录哪个事实。订单可引用商品 ID，但订单明细还要保存数量和成交单价：两件各 200 元的商品后来调价到 180 元，历史金额仍是 400 元。若只连接当前商品表重算，就会错成 360 元。把每件商品单独存成明细行，才能按商品统计销量；把名称拼成一个文本字段，会同时丢掉稳定身份和数量边界。金额也可存成最小货币单位的整数，前提是明确币种与单位。

不确定现有表与代码是否使用同一合同，先运行 `SHOW CREATE TABLE article;`。它只返回实际建表定义，不修改数据；核对列、默认值、约束与表选项，再检查INSERT省略的非空列是否有合法默认值。不要靠同名表就假定结构一致。

> [!question] 两个请求都查到URL不存在，然后分别插入。仅有自增主键能阻止重复采集吗？

> [!answer]- 参考答案
> 不能，两次可得到不同id。应在真正写入时用业务唯一约束把关；先查再写之间存在竞态。约束冲突后还需区分相同内容重试与同键不同内容，不一律覆盖。

## 2. 查询怎样把输入变成结果

### 先放入能手算的数据

下面三篇文章中，两篇属于站点7，另一篇属于站点8；第三篇还不知道发布时间。站点9没有文章，用来观察左连接的作用。`content_hash` 只是64位教学占位字符，不冒充真实正文摘要。

```sql
INSERT INTO site(id, name) VALUES (7, '技术站'), (8, '新闻站'), (9, '空站');
INSERT INTO article(id, source_url, site_id, title, published_at, content_hash)
VALUES
 (1, 'https://a.example/1', 7, 'Python 入门', '2026-09-01 10:00:00', REPEAT('a',64)),
 (2, 'https://a.example/2', 7, 'Python 查询', '2026-09-02 10:00:00', REPEAT('b',64)),
 (3, 'https://b.example/1', 8, '数据库新闻', NULL, REPEAT('c',64));
-- 状态变化：site有3行，article有3行；collected_at取插入时数据库当前时间。
-- 重复执行会触发约束；不要用覆盖/删除已有数据的方式强行重跑。
```

我们要“九月以来最近的 Python 文章”。`SELECT` 的输入包括表、过滤、输出列和排序，输出是**结果集（Result Set）**，即零行或多行、每行有指定列：

```sql
SELECT id, source_url, title, published_at
FROM article
WHERE published_at >= '2026-09-01 00:00:00'
  AND title LIKE '%Python%'
ORDER BY published_at DESC, id DESC
LIMIT 20;
-- 指定样例的结果顺序：id=2，然后id=1；每行含所列4列。
-- 3号文章发布时间未知且标题不匹配，不会进入结果。
```

先从 `FROM` 找资料，再由 `WHERE` 筛行，最后按 `SELECT` 指定列展示，并排序截取。完整的逻辑理解顺序约为 `FROM/JOIN → WHERE → GROUP BY → HAVING → SELECT → ORDER BY → LIMIT`。这是**语义顺序，不是数据库必须逐步物化的执行程序**；优化器可以选择等价执行路径。

`LIKE` 的 `%` 匹配任意长度，`_` 匹配一个字符。`=`、`<>`、`>`比较值，`BETWEEN` 包含两端，`IN (...)`选择一组候选。别名由 `AS` 给出，同层 `WHERE` 通常还不能引用 `SELECT` 新取的别名。

### 不知道不是零，也不是空字符串

第三篇的发布时间是 `NULL`，含义是未知。与未知做普通等号比较，不会得到true。因此必须写 `IS NULL`，而不是 `= NULL`。

```sql
SELECT id FROM article WHERE published_at IS NULL;
-- 期望结果：3。

SELECT COUNT(*) AS all_rows, COUNT(published_at) AS known_times
FROM article;
-- 期望结果：all_rows=3，known_times=2。

SELECT id,
       CASE WHEN published_at IS NULL THEN '待确认' ELSE '已知' END AS time_status,
       COALESCE(site_id, 0) AS display_site
FROM article ORDER BY id;
-- 期望结果：(1,已知,7)、(2,已知,7)、(3,待确认,8)。
-- COALESCE取首个非NULL值；这里0只作展示回退，不把未知站点真的写成站点0。
```

`COUNT(*)` 数行，`COUNT(列)`只数非NULL。`SUM/AVG/MIN/MAX`跨行统计，通常忽略NULL；没有可聚合值时不要擅自把NULL当0。`CASE` 是逐行条件表达式，`COALESCE` 是有目的的缺失替代，二者都不能修复来源事实缺失。

### 行内加工、去重与分页各解决不同问题

`TRIM` 去首尾空白、`REPLACE`替换片段、`LOWER`统一大小写、`CONCAT`拼接文本、`DATE`取日期部分、`ROUND`按精度舍入。这些表达式改变输出，不代表表中原值被改写。类型、NULL和排序规则会影响结果：例如MySQL `CONCAT`的参数含NULL时结果也可能为NULL；参数应匹配列类型，避免数字/字符串隐式转换造成错误比较或索引失效。

```sql
SELECT CONCAT('标题：', TRIM(' Python ')) AS label,
       LOWER('SQL') AS normalized,
       REPLACE('a-b', '-', '_') AS replaced,
       DATE('2026-09-01 10:00:00') AS day,
       ROUND(12.345, 2) AS rounded;
-- 期望结果：标题：Python | sql | a_b | 2026-09-01 | 12.35。

SELECT DISTINCT site_id FROM article ORDER BY site_id;
-- 期望结果：7、8；DISTINCT对所有选出列的组合去重，不是任意挑一整行。

SELECT id, title FROM article WHERE id > 1 ORDER BY id LIMIT 2;
-- 期望结果：id=2和3；输入1是上次最后看到的id。
```

按偏移分页 `LIMIT 100000, 20`可能需要找到并跳过大量行。**键集分页（Keyset Pagination）**像上例记住最后一个稳定键，只继续向后取。按发布时间排序时，则要同时保存时间和唯一id，续页条件也要对应这两个键；只记时间会漏掉同一时间的其他记录。键集分页不是跨请求快照：数据期间被修改仍需要业务约定。没有唯一末级排序键，也没有“数据库天然顺序”的保证。

若产品要求直接跳到某个深页，手里没有上一页的游标，可考虑**延迟关联 (Deferred Join)**：内层沿能覆盖筛选和排序的窄索引跳过偏移，只取目标页的主键，再按主键连接取标题和正文，外层显式恢复相同顺序。这样仍要跳过前面的索引条目，节省的是为被跳过记录读取宽行的成本。

> [!question] 查询按发布时间倒序，20篇恰好同一时间。只存最后时间作为下一页游标，会发生什么？

> [!answer]- 参考答案
> 下一页用“小于此时间”可能跳过尚未显示的同时间文章；用“小于等于”又可能重复。应加唯一id作为排序末级键，并让游标与续页比较同时包含时间、id；未知时间另外制定排序规则。

## 3. 一篇文章一行，还是一个站点一行

文章里只有站点编号，界面却要显示站点名称。**连接（Join）**按编号把两张表的相关行放到一起；**聚合（Aggregate）**则把多行缩成每组一行。先决定输出粒度，才知道该用哪一个。

```sql
SELECT a.id, a.title, s.name
FROM article AS a INNER JOIN site AS s ON a.site_id = s.id
ORDER BY a.id;
-- 期望结果：3行，每篇文章一行，前两行name=技术站，第三行name=新闻站。

SELECT s.id, s.name, COUNT(a.id) AS article_count
FROM site AS s LEFT JOIN article AS a ON a.site_id = s.id
GROUP BY s.id, s.name
ORDER BY s.id;
-- 期望结果：(7,技术站,2)、(8,新闻站,1)、(9,空站,0)。
```

`INNER JOIN`只保留匹配行；`LEFT JOIN`保留全部左侧站点，没文章时右侧列补NULL。这里计数必须是 `COUNT(a.id)`，否则 `COUNT(*)` 会把空站补出的那一行也算作1。

如果只要至少两篇的站点，在 `GROUP BY` 后加 `HAVING COUNT(a.id) >= 2`，就只剩站点7。`WHERE`先筛行，`HAVING`后筛组。左连接后用 `WHERE a.published_at >= ...` 会滤掉右侧NULL行；如果仍要保留零篇站点，应把右表时间条件放进连接条件，再统计符合条件的文章。**SQL能执行，不等于结果粒度符合问题。**

假设文章表3行、站点表3行，省略关系条件而做交叉连接（Cross Join）会得到9行，每篇搭配每个站点。真实一对多关联也会增加行数：一篇文章3个分块，Join后就有3行。不能在这种结果上随意 `LIMIT 20`，再声称取了20篇文章。

### 想问“有没有”，不必把所有匹配行搬来

**子查询（Subquery）**是放在另一条查询里的查询。`EXISTS`只关心是否存在符合条件的行，适合“有哪些站点已经有文章”：

```sql
SELECT s.id FROM site AS s
WHERE EXISTS (SELECT 1 FROM article AS a WHERE a.site_id = s.id)
ORDER BY s.id;
-- 期望结果：7、8；站点7即使有两篇，也只返回一次。
```

如果需要把多步逻辑命名，用**公共表表达式（Common Table Expression, CTE）**。它像为查询中间结果取名字，不自动创建长期保存的新表：

```sql
WITH recent AS (
    SELECT site_id, id FROM article
    WHERE collected_at >= CURRENT_TIMESTAMP - INTERVAL 1 DAY
)
SELECT site_id, COUNT(*) AS n FROM recent GROUP BY site_id ORDER BY site_id;
-- 输出模式：最近一天各站点采集条数；若刚插入上述数据且无其他行，结果为(7,2)、(8,1)。
```

再区分连接与集合合并：Join横向组合列，`UNION`纵向拼接同列数、兼容类型的结果并去重；`UNION ALL`保留重复，通常少做去重工作。不是名字相近就可以互换。

```sql
SELECT site_id FROM article WHERE id <= 2
UNION ALL
SELECT site_id FROM article WHERE id = 3;
-- 结果包含7、7、8，未指定ORDER BY时不承诺行顺序。
-- 将UNION ALL改为UNION后得到7和8的集合，不再保留重复7。
```

## 4. 既想保留每篇文章，又想知道它排第几

`GROUP BY`会把文章压成站点统计，文章细节不见了。若要“每篇仍是一行，同时标出它在本网站的次序”，就需要**窗口函数（Window Function）**：在一组相关行上计算，再把结果附在各行旁边。

先看两个不同问题：按发布时间给每篇唯一顺序，和按发布时间给相同时间并列排名。`ROW_NUMBER`给连续编号；`RANK`允许并列并跳过后续名次，例如值9、9、7对应排名1、1、3。给RANK也加唯一id后通常不再并列，不能把两种排序规则混用。

```sql
WITH ranked AS (
    SELECT id, site_id, title,
           ROW_NUMBER() OVER (
               PARTITION BY site_id ORDER BY published_at DESC, id DESC
           ) AS rn
    FROM article
    WHERE published_at IS NOT NULL
)
SELECT id, site_id, title FROM ranked WHERE rn = 1 ORDER BY site_id;
-- 指定样例结果：(2,7,Python 查询)；站点8没有已知发布时间，按此规则不参与。
```

`PARTITION BY`指定在每个站点内重新计数；窗口里的 `ORDER BY`定义计数顺序，不替代最外层的结果排序。先在CTE算 `rn`，再在外层过滤，避免同层 `WHERE rn=1` 还拿不到窗口结果。

**前一行值 `LAG`**可比较相邻采集量；**窗口帧（Window Frame）**明确参与汇总的行范围。以下用3天数量走一遍：

```sql
WITH daily AS (
    SELECT 1 AS day_no, 2 AS n
    UNION ALL SELECT 2, 5
    UNION ALL SELECT 3, 3
)
SELECT day_no, n,
       LAG(n) OVER (ORDER BY day_no) AS previous_n,
       SUM(n) OVER (
           ORDER BY day_no ROWS BETWEEN 1 PRECEDING AND CURRENT ROW
       ) AS two_row_sum
FROM daily ORDER BY day_no;
-- 期望结果：(1,2,NULL,2)、(2,5,2,7)、(3,3,5,8)。
```

“前1行+当前行”是行数窗口，不自动等于前一天+今天：若中间缺一天，两行可能隔了两天。要按日历解释，就先补齐日期或选合适的时间范围逻辑。显式 `ROWS` 也能避免把默认帧对并列值的处理误当逐行累计。[MySQL窗口函数](https://dev.mysql.com/doc/refman/8.4/en/window-function-descriptions.html)

需要自己生成短序列或逐层展开父子目录时，可用**递归CTE（Recursive CTE）**：初始部分给起点，递归部分接上一轮结果；必须有终止条件和规模限制，真实层级还应处理循环引用。

```sql
WITH RECURSIVE seq(n) AS (
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM seq WHERE n < 3
)
SELECT n FROM seq ORDER BY n;
-- 期望结果：1、2、3；n<3阻止继续生成4。
-- 这是查询级结果，不往article写入三条记录。
```

> [!question] 需求是“列出每篇文章，并附上本网站文章总数”。直接GROUP BY站点能做到吗？

> [!answer]- 参考答案
> 不能直接保留每篇细节，它把行压成每站一行。可用`COUNT(*) OVER (PARTITION BY site_id)`给每篇附加统计，或先聚合再按站点连接；先明确输出仍是每篇一行。

## 5. 查询变慢后先看它走了哪条路

### 索引给定位提供捷径，但也要维护

现在文章从3篇变成百万篇。每次按站点、时间查询都逐行检查，会浪费很多读取。**索引（Index）**是一种额外维护的查找结构，帮助缩小候选行范围；它不是“给这列按一下加速按钮”。

以常见有序索引理解，先按站点、再在同一站点按发布时间排列，就适合“站点7，九月之后，按时间展示”：

```sql
CREATE INDEX idx_article_site_time ON article(site_id, published_at);
-- 状态变化：新增复合索引；磁盘与写入维护成本增加，不改变文章记录数。

EXPLAIN
SELECT id, title FROM article
WHERE site_id = 7 AND published_at >= '2026-09-01 00:00:00'
ORDER BY published_at;
-- 输出：计划而非文章正文；使用哪一个key、估算多少行由当前统计和数据决定。
```

**复合索引（Composite Index）**的列顺序有意义：同站点内部才按时间排列，所以不能凭这条索引就保证“跨所有站点按时间过滤”同样高效。有些优化器路径可能利用它的其他性质，但不是设计时的无条件承诺。给每列分别建单列索引，也不自动等同于这条组合路径。

在 InnoDB 的 B+ 树索引 (B+ Tree Index) 中，内部页根据键值缩小查找范围，有序叶子页支持继续扫描相邻记录。**聚簇索引 (Clustered Index)** 的叶子保存整行，本例按主键 `id` 组织。**二级索引 (Secondary Index)** 的条目包含索引列和主键。上例用站点与时间找到条目后，若还要取 `title`，通常要用其中的主键再查整行，这一步叫**回表 (Row Lookup)**。

把上例的投影改成 `SELECT id, published_at`，过滤、排序和返回所需的列在同一二级索引里就能找到，这条查询具备使用**覆盖索引 (Covering Index)** 的条件。索引是否覆盖取决于查询要哪些列。同一个索引，加回 `title` 就会失去这项条件。索引的最左前缀取决于建索引时的列次序和可用谓词，在 `WHERE` 中交换两个 `AND` 条件的书写次序不会改变树的排列。[InnoDB 聚簇索引与二级索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html)

写入一篇文章，还要更新相关索引；更新被索引的发布时间时，索引条目也必须反映新值。页分裂、缓存和日志可能增加成本。如果只改未参与某索引的字段，并非每个索引键都一定改变；更不能说5个索引必然让每次更新慢5倍。

`DATE(published_at)=...`对原列套函数、类型不匹配引起隐式转换、`LIKE '%Python%'`前导通配符，都可能使普通索引不能按预期缩小范围。不能因此一律禁止函数，而应看表达式、索引类型、实际计划是否匹配。小表或取全表大部分数据时，扫描整表可能更便宜。

### 从计划看行经过哪里，再看时间

**查询优化器（Optimizer）**估算多条访问路径的成本，选出**查询计划（Query Plan）**。`EXPLAIN`展示计划；`EXPLAIN ANALYZE`实际运行受支持的语句后报告测量。所以后者不是无副作用的说明书，即使SELECT不改行，也会消耗CPU、I/O与连接资源。

```sql
EXPLAIN ANALYZE FORMAT=TREE
SELECT id, title FROM article
WHERE site_id = 7 AND published_at >= '2026-09-01 00:00:00'
ORDER BY published_at;
-- 输出模式：实际操作树、时间、行数与循环次数；不是article结果集。
-- 副作用：真正执行查询。先用代表性测试数据，禁止把它当生产写操作的安全预览。
```

如果从慢查询日志 (Slow Query Log) 取得的 SQL 要与表格计划对照，用 `EXPLAIN FORMAT=TRADITIONAL` 放在同一条 SELECT 前。先看 `type` 区分全表扫描（ALL）、全索引扫描（index）、区间扫描（range）和按键值查找（ref），再看 `key` 实际选了哪个索引、`rows` 预计要检查多少行。最后看 `Extra`：`Using index` 提示索引覆盖，`Using filesort` 表示额外排序，排序可以在内存中完成。若只取几行却要扫大量条目，再检查过滤和排序能否共用同一条索引。字段的组合比单看“用上了索引”更能解释开销。[MySQL 表格计划字段](https://dev.mysql.com/doc/refman/8.4/en/explain-output.html)

下面是**人为构造的读图练习**，不是上面三行数据会产生的结果：

```text
Filter: site_id=7  (cost=900; estimated rows=10; actual time=0.030..18.0; rows=8000; loops=1)
  Table scan      (cost=900; estimated rows=100000; actual time=0.020..12.0; rows=100000; loops=1)
# 结果含义：扫描十万行，过滤留下八千行；过滤节点估计10行却实际8000行。
```

从子节点向父节点读：先扫描，再过滤。条件通过比例8000÷100000=8%，但仅凭8%不能断言索引必胜；还要考虑行宽、回表、排序和缓存。估计误差要在**同一个节点**比较10与8000，不能拿扫描十万与过滤八千冒充估计误差。

MySQL TREE中的 `cost`不是毫秒；`actual time=a..b`表示到首行和完成迭代的耗时信息，单位毫秒，多循环时需按平均每次理解并结合 `loops` 看重复工作。父节点时间包含子节点，不能把所有时间加起来当总耗时。PostgreSQL计划的字段与语法不同，不逐字照搬。[MySQL EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/explain.html)

排查顺序沿着实际请求，而不是见慢就建索引：

1. 保存完整SQL、参数、数据规模，先区分连接池等待、网络、外部模型与数据库执行。
2. 找读取很多却丢弃很多、排序很重或重复循环很多的步骤，检查过滤/连接/排序路径。
3. 估计偏离时检查统计是否陈旧、数据倾斜、列相关性；不要先用强制索引掩盖问题。
4. 一次只改一个因素，保持结果语义、数据和负载可比，同时测写入代价。热缓存的一次快查询不是整体生产性能证明。

### 单条都很快，接口为什么仍慢

先查20篇文章，再为每一篇单独查站点名字，一共21次访问。这叫 **N+1查询（N+1 Query）**：慢可能来自大量往返，不是某一条计划很差。

可以一次JOIN取名称，或收集站点ID批量读取。若关联的是分块这种一对多数据，合并又会扩张行，必须保护分页和权限语义；不能为减少查询次数把“20篇文章”变成“20个分块”。缓存也不是修复任意N+1的第一步，先定位重复工作。

## 6. 不启动服务器，也能检查自己是否理解查询

下面用 Python 自带的SQLite构造内存表；结束即关闭，不修改本地文件。它验证左连接计数、NULL与窗口行号，不是运行前面的MySQL DDL，也不证明生产并发安全。

```python
import sqlite3

connection = sqlite3.connect(":memory:")
try:
    connection.executescript("""
        CREATE TABLE site(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE article(id INTEGER PRIMARY KEY, site_id INTEGER, published_at TEXT);
        INSERT INTO site VALUES(7,'技术站'),(8,'新闻站'),(9,'空站');
        INSERT INTO article VALUES(1,7,'2026-09-01'),(2,7,'2026-09-02'),(3,8,NULL);
    """)
    counts = connection.execute("""
        SELECT s.id, COUNT(a.id)
        FROM site s LEFT JOIN article a ON a.site_id=s.id
        GROUP BY s.id ORDER BY s.id
    """).fetchall()
    latest = connection.execute("""
        WITH ranked AS (
            SELECT id, site_id,
                   ROW_NUMBER() OVER(PARTITION BY site_id ORDER BY published_at DESC,id DESC) rn
            FROM article WHERE published_at IS NOT NULL
        )
        SELECT id FROM ranked WHERE rn=1 ORDER BY site_id
    """).fetchall()
    print(counts)  # 输出: [(7, 2), (8, 1), (9, 0)]
    print(latest)  # 输出: [(2,)]
finally:
    connection.close()  # 无论查询成功还是异常，都释放本次内存数据库。
```

可以改两个条件再预测：把 `COUNT(a.id)`换成 `COUNT(*)`，空站会变成1；去掉窗口查询的 `WHERE published_at IS NOT NULL`，站点8的3号文章也进入各站的第一名。不是SQL自己“理解错了”，是你更改了结果契约。

> [!question] 建了索引却不用，是否说明数据库坏了？索引更新成本是否意味着所有索引都应该删掉？

> [!answer]- 参考答案
> 都不能这样判断。索引只是路径候选，小表、低选择性、表达式不匹配或统计误差都会影响选择。应在相同结果与代表性负载下比较读取收益、写入成本和空间，再决定增删。

> [!question] 文章表已能保证URL唯一，是否就能保证“保存文章、创建解析任务、发送队列消息”一起成功？

> [!answer]- 参考答案
> 不能。唯一约束只保护指定业务键；同库多步写入需要事务，跨数据库与队列还需可恢复投递。下一步要区分写入成功、提交结果未知和重复重试，而不是继续添加查询语法。

## 7. Text-to-SQL：先确定问题，再让数据库计算

前面是人写SQL。**自然语言问数（Text-to-SQL）**则多了一层翻译：把用户的话转换为查询。数据库仍只执行SQL，不会替我们判断“发布时间”是否被误换成“采集时间”。完整链路是：识别请求 → 明确口径与权限 → 选择查询路径 → 生成与检查SQL → 受控执行 → 核对并解释结果。只有存在自主选择工具、反馈后调整步骤等控制机制时，才需要进一步讨论Agent；固定翻译流程也可以完成问数。

### 7.1 一句话怎样变成可检查的查询要求

沿用文章与站点表。用户问：“列出每个站点在2026年9月发表的文章数，没有文章的也要列出来。”先把含义展开，而不是马上要求模型输出SQL：

- **意图**是读取统计，不是删除文章、修改站点或解释一个术语。写操作不能混入默认只读查询通道；不支持的请求应明确拒绝或转入另外授权的业务流程。
- **指标与粒度**是每站一行、每篇文章计一次；不是每篇一行，也不是分块数。站点表提供完整站点集合，文章表提供匹配事实。
- **时间**使用 `published_at`，不是 `collected_at`。假设当前库保存的是已统一时区的时间，区间为9月1日零点（含）至10月1日零点（不含）；真实系统还需先确定业务时区和存储转换。
- **缺失值与范围**是发布时间未知的文章不计入该月，零篇站点保留；只在当前用户获准访问的站点范围内统计。

模型需要的结构信息不止列名，还包括表粒度、主外键、字段业务含义和允许的访问范围，这一步通常称为**结构映射（Schema Linking）**。若只给出 `created_at` 而不说明它代表什么，SQL即使合法也可能答非所问。检索到的历史SQL只能作候选示例，要重新核对结构版本、权限和指标定义。

“上月文章表现怎样”尚不足以生成确定查询：表现可能指数量、阅读量或转化率；应先澄清，或采用已明确约定且在答案中公开的默认口径。不能让复杂查询分支替用户悄悄作业务决定。

### 7.2 简单和复杂是路由策略，不是安全等级

高频、口径稳定的问题可映射到审核过的查询模板，模型或规则只负责提取受约束的参数。例如“某站点9月发了几篇”可以填站点和时间范围。模板路径易测试，但只适用于模板覆盖的含义；不能删掉“没有文章的也要列出来”等条件，强行套进最近似模板。

对于跨表、跨粒度、时间比较或新指标，先形成可核对的查询计划：需要哪些表、连接键是什么、在哪一层聚合、怎样保留零值对象，再生成SQL。可用CTE把逻辑阶段写在同一条查询中，不必拆成多次数据库调用；若确需多次查询，要考虑读到的数据是否处于可比较的快照。上例至少要看清“站点为左表、月内文章作为右侧匹配、按站点计数”这三件事。

路由依据是模板是否准确覆盖、字段和关联是否明确、是否需要分解以及执行成本，不是简单地“单表用小模型、多表用大模型”。一句话很短，也可能涉及昂贵扫描或敏感字段。简单与复杂路径最后都必须经过同一个执行检查入口；模型自报低置信度可触发澄清，高置信度不能跳过检查。

### 7.3 用小数据看见口径错误

以下独立SQLite实验只验证上述查询含义，SQL是手写固定模板，没有连接模型或生产数据库。它不是任意生成SQL的安全执行器。示例站点均假定已授权；生产权限不能靠这个假设实现。

```python
import sqlite3

con = sqlite3.connect(":memory:")
try:
    con.executescript("""
        CREATE TABLE site(id INTEGER PRIMARY KEY);
        CREATE TABLE article(id INTEGER PRIMARY KEY, site_id INTEGER, published_at TEXT);
        INSERT INTO site VALUES (7), (8), (9);
        INSERT INTO article VALUES
          (1,7,'2026-09-01 00:00:00'),
          (2,7,'2026-09-30 23:59:59'),
          (3,8,NULL),
          (4,8,'2026-10-01 00:00:00'),
          (5,8,'2026-09-20 12:00:00');
    """)
    # 时间条件放在ON中：限制哪些文章匹配，不删除没有匹配的站点。
    sql = """
        SELECT s.id, COUNT(a.id) AS article_count
        FROM site AS s LEFT JOIN article AS a
          ON a.site_id = s.id
         AND a.published_at >= ? AND a.published_at < ?
        GROUP BY s.id ORDER BY s.id
    """
    rows = con.execute(sql, ("2026-09-01 00:00:00", "2026-10-01 00:00:00")).fetchall()
    assert rows == [(7, 2), (8, 1), (9, 0)]
    print(rows)  # 输出: [(7, 2), (8, 1), (9, 0)]
finally:
    con.close()  # 状态变化：释放内存数据库，不生成磁盘数据库文件。
```

这里时间使用固定宽度、统一格式与时区的文本，字符串顺序才与本例时间顺序一致；真实日期类型、时区和驱动参数规则需按数据库选择。`?`绑定的是值，不是表名或SQL结构；不要用字符串拼接代替参数绑定。[Python sqlite3参数绑定](https://docs.python.org/3/library/sqlite3.html#how-to-use-placeholders-to-bind-values-in-sql-queries)。

有三种“能执行但答错”的修改：把时间条件移到 `WHERE` 会丢掉站点9；把 `COUNT(a.id)`改成 `COUNT(*)` 会把它计为1；把上界 `<` 改成 `<=` 会多算10月1日零点的文章。只检查SQL是否报错，三个问题都发现不了。必须用能区分条件的测试数据，而非只挑一次恰好正确的结果。

### 7.3.1 把一条正确查询变成可靠训练样本

假设只有500条真实问题，却有200多个业务查询模式。沿用“9月各站点文章数，零篇也显示”：不要先让模型改写100遍，而要记录它教什么——按发布时间、每站一行、保留零篇站点、半开时间区间。若500条集中在单表计数，句子再多也没有教会跨表粒度。

可以先列一个局部覆盖表。下面是教学设计，不是已生成数据集：

|候选变化|希望补的能力|必须核对的标签变化|
|---|---|---|
|“没有发布的站点也列出”|同义表达|仍保留LEFT JOIN与零篇站点|
|“只列有文章的站点”|条件改变|允许排除零篇，不能沿用原答案而不检查|
|“按采集时间统计”|字段语义|时间字段改为采集时间，不能只换文字|
|“文章表现怎样”|含糊问题|先澄清指标，不强写文章数查询|

先按原始问题族分训练和测试，再从训练侧生成这些候选。若原句在测试、改写句在训练，可能测到记忆而非迁移。另存问题、结构版本、口径、SQL、模板族和审核结果，才能追溯哪一轮生成引入错误。

接着用前面的站点7、8、9小数据审核：正确结果含(9,0)，误把过滤移到WHERE会漏掉9，COUNT(*)会把9算成1。两条错误SQL都能运行，因此“执行成功”不能直接成为正确标签。若测试数据库恰好每站都有文章，第一种错误还可能被隐藏；要主动放入能区分口径的反例。生成SQL再反向生成自然语言，可以发现部分偏移，但与生成器共享误解时仍会一起答错，需业务规则与人工核验。

最后统计每个模式有哪些独立样本、失败集中在哪个条件，补缺口后再训练；少数危险模式不能被高频简单查询的平均分淹没。开发集上的错例可回流训练，测试集一旦被反复据此改进，就不再是未见测试。这个流程给出数据生产与检查方法，没有实际调用生成模型、连接生产数据库或声称500条已覆盖所有模式。

### 7.4 执行与解释都要保留原问题

生成SQL以后，检查方言、完整结构、允许操作、实际表列和行权限，再交给最小权限账号与资源预算执行。参数绑定不能授权任意SQL，检查以SELECT开头也不够；只读查询仍可能大量扫描，LIMIT不能代替执行超时。第5节的EXPLAIN帮助判断计划，不证明业务正确；EXPLAIN ANALYZE还会实际执行，不是无代价的预检。

执行反馈可以支持有限修复。例如列不存在时重新核对结构，但每次改写都要重新校验；权限错误应停止，不交给模型寻找绕过方式。保存原需求、结构版本、当前SQL与脱敏错误，限制总次数、时间和成本。SQL不报错但月份、指标或连接粒度错误，需要对照口径与结果样例，不能靠反复执行自行发现。

最后解释的是数据库返回的结果：本例应说“按发布时间统计，站点7为2篇、8为1篇、9为0篇；未知发布时间不计入该月”。输出还应保留实际时间范围、单位、数据更新/快照说明和适用权限范围，不让模型把文章数解释成阅读量。空结果、超时和权限拒绝也不能都改写为“没有数据”。评测分别观察需求/结构映射、执行成功、结果正确及拒答处理；一次SQL文本相同或单快照结果相同，都不足以证明普遍正确。

> [!question] 理解检查
> 用户要求零篇站点也返回，生成器却把时间条件写在WHERE里。数据库没有报错，下一步该增加模型重试次数吗？

> [!answer]- 参考答案
> 先定位语义错误：WHERE排除了右侧为NULL的行，违背保留零篇站点的要求。修正连接与过滤位置，用空站点样例对账；重试必须有真实反馈和预算，不能把没有报错当作正确。


### 7.4.1 “返回空”之前，究竟哪一步没有得到结果

仍用“9月各站点文章数”。程序应先辨认失败位置，再选择修复，而不是把所有情况送回模型要求“换一种SQL”：

|实际观察|当前含义|适当下一步|
|---|---|---|
|找不到发布时间字段的元数据|尚未形成可靠字段映射|核对Schema版本、字段说明，必要时澄清；不能猜成采集时间|
|获准查询成功，结果集零行|当前条件与可见范围下没有结果行|保留筛选条件，核对语义；不擅自扩大到其他租户|
|聚合返回一行计数0|查询有返回行，但计数为0|按指标解释，不能写成数据库故障|
|连接失败或超时|没有取得完整结果|分类依赖故障，有限重试或明确失败，不把旧快照冒充新结果|
|权限拒绝|当前读取不获准|停止该路径，不能换表、账号或模型绕过|

无分组的聚合与分组查询在没有匹配记录时可能返回不同形态，NULL、0和零行不能混为一谈；以具体SQL语义与驱动返回为准。若展示缓存，需要说明数据时间、查询条件和权限范围，而不是只给一句“当前为0”。

源SQL被解析器分成一条Statement，只能支持“能被这个解析器分析”的有限结论。`sqlparse`官方将自身定位为非验证型解析器；应用还要按方言检查完整结构，拒绝不支持的表达，限制允许的表列和调用能力，再用受限数据库身份执行。不能用检测SELECT前缀或一个关键词黑名单代替这条边界。[sqlparse说明](https://sqlparse.readthedocs.io/en/latest/intro.html)

同样，给统计SQL加LIMIT 10只限制返回的行数，不保证只读取10条源记录。先检查过滤范围、连接粒度和计划，再决定索引、预聚合、缓存或获准的异步查询；这些优化不能悄悄改变指标。异步只把等待移到任务状态里，仍要限制数据库运行时间、并发与总资源。界面超时不保证查询已取消，重试前核对原任务是否仍在运行，避免叠加负载。

最后明确产品模式：仅生成SQL时标注未执行；用户确认执行时展示真实查询和范围，确认后仍走最终校验；受控自动执行则只开放已界定的能力。不要把安全责任交给“用户点过确认”，更不要在模型修正SQL后复用旧版的检查结果。

### 7.5 指标目录也会错：平均每单与平均每件

文章例子说明了行数会受连接影响；金额指标还可能在生成SQL之前就用错分母。假设现在要回答“这两笔订单平均每单多少钱”，手上只有下列教学数据，金额已按同一币种和同一业务口径整理，均为有效且非空的订单金额：

|订单|订单金额|购买件数|
|---|---:|---:|
|A|100元|1件|
|B|300元|3件|

先把问题中的“每单”翻译成分母：两笔订单。分子是100+300=400元，所以**平均订单金额 (Average Order Value，AOV)**是400÷2=200元/单。若改问“平均每件多少钱”，分母变成1+3=4件，得到400÷4=100元/件。这些是手算结果；两种答案都能通过合法SQL得到，但回答的是两个不同问题。

假如指标目录把AOV定义写成“平均订单金额”，却只关联`order_quantity`，还把“平均单价”作为不加区分的别名，问题就出在元数据。增加模型重试次数无法保证修正。应先把指标合同写清：使用哪些金额、哪些订单、按什么时间过滤、怎样计算订单数，以及退款和取消订单如何处理。金额列与订单身份都要能追溯，别名只能帮助找候选，不能替换定义。

在“一行一单、订单唯一、金额全部有效非空”的简化表上，`AVG(order_amount)`符合本例AOV。若每笔订单被拆成多个商品明细行，先确定明细金额是否可求和，或订单总额是否在各行重复，再还原一单一行后聚合。直接把重复的订单总额求和，即使分母用了去重订单数，也仍可能算大。`AVG`通常忽略NULL，若分母业务上应包含缺失金额的订单，也不能默默按非空行计算；需要先处理或明确披露缺失口径。没有符合条件的订单时，平均值无定义，应返回约定的无数据状态。

> [!question] 理解检查
> 把A订单的购买件数改为2，金额和订单数都不变，AOV是否变化？

> [!answer]- 参考答案
> 不变，仍为200元/单。平均每件成交价变为400÷5=80元/件。只改变件数就改变“平均每单”结果，说明分母很可能选错了。


下一篇：[[Notes/软件工程（Software Engineering）/数据库应用（Database Applications）/SQL与Redis存储链/02-可靠写入：事务、幂等与结构迁移|可靠写入、事务与迁移]]。

### 全量Schema与检索Schema怎样比较

小型数据库的完整获准结构能放进预算时，全部提供是合理基线。结构检索可以减少无关表列与输入开销，但漏掉连接依赖也会生成错误SQL，不能预设准确率一定提高。

例如问题是“每个客户购买了哪些商品”，结构为customers→orders→order_items→products。只召回客户与商品两张表，没有订单和明细，就缺少真实连接路径；不能凭同名id直接连接。应连同主外键、表粒度、必要过滤字段和业务定义一起回取，在当前授权范围确认。关系缺失时返回缺口，不让模型猜造字段。

对照固定相同问题、数据库快照、可见范围、模型与提示约束，比较全量Schema和检索Schema。记录实际输入Token、必要表/列/连接覆盖、SQL语义与结果正确性、澄清/拒绝、延迟及总费用。SQL能运行不等于语义正确；空表或偶然相同结果可能掩盖错误连接，需有能区分错误的测试数据。还应计入检索和索引更新成本，分别查看多表连接、长尾字段及权限题的退步。

表结构或业务口径变化后更新索引和版本映射；查询时按同一版本回取。把模型输入缩短不是项目效果证据，个人提升数字须绑定真实基线、配置与逐题结果。本段是对照设计，没有运行数据库实验。

