---
title: Pandas表格与数据处理知识笔记
tags:
  - pandas
  - data-processing
---
# Pandas表格与数据处理知识笔记

本篇覆盖表格数据模型、类型、标签对齐、安全赋值，以及清洗、连接、分组、重塑、文件合同、分块、时间序列与窗口。需要会Python字典、列表与基本数组形状；不要求先掌握全部NumPy。课堂推导见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/01-同一行是谁：标签对齐、索引与安全赋值|01-同一行是谁：标签对齐、索引与安全赋值]]。

使用pandas 3.x语义；3.0起写时复制成为唯一模式，默认字符串推断也发生变化。例子是文档规则支持的预期，未声称本机执行；不能把旧版警告、默认类型与赋值行为直接套用。

## 1. Series、DataFrame与Index

`Series` 是带索引的一维数据，可有名称；`DataFrame` 是带行索引和列索引的二维表，每列可以有自己的dtype；`Index` 保存轴标签，其元素不能像普通列表那样逐项原地改写，但可以给对象设置新的索引。

```python
import pandas as pd
scores = pd.Series([90, 82], index=['A', 'B'], name='score')
df = pd.DataFrame({'name': ['Alice', 'Bob'], 'score': scores}, index=['A', 'B'])
print(scores.name, df.shape) # 期望输出: score (2, 2)
print(df.index.tolist())     # 期望输出: ['A', 'B']
print(df.columns.tolist())   # 期望输出: ['name', 'score']
```

标签承载身份，位置承载当前排列。索引允许重复，也允许不适合作业务主键的值；`set_index`本身不证明业务唯一性或非空。若一行表示一个学生，学号需按业务合同检查类型、非空和唯一；城市等分组标签通常不唯一。

构造方法包括 `pd.Series(data,index=...,dtype=...,name=...)`、`pd.DataFrame(data,index=...,columns=...)` 和 `DataFrame.from_records(records)`。列字典中普通等长序列按位置放入，带索引的Series按标签对齐。显式传index不会把Series强制按当前顺序塞进去。

## 2. 列类型与检查合同

`shape`、`columns`、`dtypes`、`isna().sum()`、主键的 `is_unique` 分别回答规模、字段、表示类型、缺失量和重复问题。`head()`只展示少量样本，不能代替全列检查。`info()`打印概要并返回None，不应把其返回值当处理后的表。

pandas 3.x默认推断的字符串类型 `str` 使用NaN缺失语义；显式 `dtype='string'` 对应可空字符串，通常使用 `pd.NA`。不要把所有字符串列都当旧版object。可空整数 `Int64` 与普通NumPy `int64`不同，前者能保存整数和缺失标记。

```python
import pandas as pd
df = pd.DataFrame({'age': [18, None], 'name': ['Alice', None]})
df = df.astype({'age': 'Int64', 'name': 'string'})
print(str(df['age'].dtype))       # 期望输出: Int64
print(df['age'].isna().tolist()) # 期望输出: [False, True]
# 结果: age保持整数语义并能表示缺失；name显式使用可空字符串。
```

`astype`适合已满足转换格式的数据；`pd.to_numeric(...,errors='coerce')`将不可解析内容转为缺失，之后仍须检查哪些值转换失败。将非法内容变成NaN不等于完成清洗。缺失检查用 `isna`，不靠与NaN/NA相等判断。[3.x迁移说明](https://pandas.pydata.org/docs/user_guide/migration.html)

## 3. 选择标签还是选择位置

| 入口 | 选择规则 | 主要边界 |
|---|---|---|
| `.loc[行标签,列标签]` | 标签或可对齐布尔条件 | 标签切片包含存在的右端点；缺标签可能报KeyError |
| `.iloc[行位置,列位置]` | 从0开始的位置 | 切片右端不含；单位置越界报错，切片可越界截断 |
| `.at[标签,列]` | 单个标签位置 | 业务标量访问应先保证标签唯一 |
| `.iat[行号,列号]` | 单个整数位置 | 从0开始 |

标签可以是整数，`loc[1]`依旧找标签1，不是第二行。pandas 3.x的Series整数键不再依赖旧的位置回退，取首项写 `s.iloc[0]`。

唯一列名下，`df['score']`返回Series，`df[['score']]`保留DataFrame。重复标签会改变返回形状和选择结果，不能只凭标量键就断言取到单值。[索引文档](https://pandas.pydata.org/docs/user_guide/indexing.html)

布尔Series在标签选择时按index对齐，等长布尔数组按位置使用；从其他表拿来的掩码需要核对身份。无法对齐的布尔Series会报错，不能简单当False。使用 `&`、`|`、`~`并给比较加括号；`.iloc`用位置布尔数组，不把带标签Series当位置掩码。

## 4. 自动对齐与缺失

二元运算先按标签对齐再算，通常使用两侧标签的并集；一侧没有对应标签则出现缺失。DataFrame还涉及列标签，不能只比行数和列数。

```python
import pandas as pd
left = pd.Series({'A': 10, 'B': 20})
right = pd.Series({'B': 1, 'C': 2})
result = left + right
print(result.isna().to_dict()) # 期望输出: {'A': True, 'B': False, 'C': True}
print(result.loc['B'])         # 期望输出: 21.0
print(left.add(right, fill_value=0).to_dict())
# 期望输出: {'A': 10.0, 'B': 21.0, 'C': 2.0}
```

`fill_value=0`是“缺少这一侧可视作0”的业务决定，不适用于所有缺测；双方都缺失的位置也不能假定变0。

赋列时，标量广播、等长普通序列按位置、Series按标签。`to_numpy()`会移除标签，只有已经证明排序和身份一致时才用它主动要求位置赋值；不能把它当对齐报错的通用修复。

## 5. 写时复制与赋值对象

写时复制 (Copy-on-Write，CoW) 使从另一个pandas对象派生的对象在修改时表现为独立对象，底层数据可先共享、写入时再按需复制。它不是“每次读取就复制全部数据”，也不是Python别名隔离：`other=df`仍是同一个对象。

要更新原表，用单次 `df.loc[mask,'score']=value`。链式 `df[mask]['score']=value`针对临时对象，在3.x不会更新父表；选列后调用 `fillna(...,inplace=True)`也不能用来更新父表，应把结果赋回该列。

```python
import pandas as pd
df = pd.DataFrame({'score': [58, 72, 91]})
part = df['score']
part.iloc[0] = 60
print(df['score'].tolist()) # 期望输出: [58, 72, 91]，3.x CoW下父表不变
df.loc[df['score'] < 60, 'score'] = 60
print(df['score'].tolist()) # 期望输出: [60, 72, 91]
```

以上60分调整仅是赋值示例，不代表可以擅自修改真实成绩。`to_numpy()`共享底层数据时可能返回只读数组；需要独立改写时显式复制，不绕开保护去修改共享数组。CoW不负责递归复制object单元格里的任意可变Python对象。[CoW迁移](https://pandas.pydata.org/docs/user_guide/migration.html#copy-on-write-cow)

## 6. 结构调整与主键验证

`rename(columns={...})`改列名，`drop(columns=[...])`或`drop(index=[...])`删除指定标签，默认返回新对象，需要接住结果。新增列可以由同索引列计算，如 `df['revenue']=df['price']*df['quantity']`。

`reindex`要求目标标签顺序，并给新增标签引入缺失；`reset_index`则将现有索引变为普通列并重建默认索引，`drop=True`会舍弃原索引值。前者不是重排行号，后者也不是自动修复业务身份。

```python
import pandas as pd
df = pd.DataFrame({'score': [90, 82]}, index=['A', 'B'])
expanded = df.reindex(['B', 'C', 'A'])
print(expanded.index.tolist()) # 期望输出: ['B', 'C', 'A']
print(expanded['score'].isna().tolist()) # 期望输出: [False, True, False]
```

将记录变为可信表格的顺序是：必需字段→主键非空及唯一→数值转换及范围→派生列→设置索引。唯一不等于非空：一个缺失学号未必形成重复，却仍不能识别学生。完整学生表函数见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/01-同一行是谁：标签对齐、索引与安全赋值#7. 把检查集中到表格入口|成绩表入口]]，它有明确输入合同，不是假设涵盖所有业务schema的通用验证器。

清洗与连接见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/02-订单为什么越合越多：清洗、连接与分组|02-订单为什么越合越多：清洗、连接与分组]]，输出形状见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/03-一格为什么有两个值：重塑与分组结果的形状|03-一格为什么有两个值：重塑与分组结果的形状]]；文件、时间与性能见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/04-文件能读为什么还不够：数据合同与分块状态|文件读写与性能]]、[[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/05-同一笔订单属于哪一天：时区、重采样与窗口|时间序列与窗口]]。

## 7. 清洗与版本去重

清洗 (Data Cleaning) 是建立并执行字段合同，不等于尽量删行。`assign`返回带新增或替换列的表，可结合 `.str.strip()` 规范空白、`to_numeric(errors='coerce')` 标记数值解析失败。应区分原缺失与解析新增缺失，保留原始值、行身份和处理原因。

`dropna(subset=[...])`只按指定字段判断；`how='any'`与`how='all'`分别表示任一缺失或全缺失。`fillna`接收标量、字典或对齐对象，填0必须符合业务含义。分组中位数可用 `groupby(...)[col].transform('median')`产生逐行对应的填充值；全缺失组仍需后续决策。`ffill`假定已按实体和可靠时间排序，不能把前一个客户的值填给另一个客户。

`duplicated(subset=...,keep=...)`标记重复，`drop_duplicates`按当前顺序保留。`keep='last'`不意味着最新：必须先解析时间并排序；同时间冲突应另设确定性优先级或报错，不能任意取最后一条。先挑最新再检查金额，与先排除坏金额再挑最新，表达不同业务合同，后者可能静默回退到旧值。

`sample(n=...,random_state=...)`用于抽样检查，不代表全表验证；固定随机配置有助复现，但不能证明样本代表性。

## 8. 拼接、连接与行数合同

`concat`沿轴拼接并对齐另一轴标签；`axis=0`叠行、`axis=1`拼列，`join`决定另一轴取交集还是并集。`ignore_index=True`重建拼接轴编号，不会根据业务主键去重。`merge`按键匹配，`join`常以索引对接，也可用 `on`将左列对接右索引；应明确键，而非只按“横向合并”选API。

`merge(on=...,how=...)`常用inner/left/right/outer/cross；`left_on/right_on`处理键名不同，`suffixes`处理重名非键列。关系基数 (Cardinality) 表示一个键在两侧各对应几行：同键左侧m行、右侧n行会生成m×n个匹配。`validate='many_to_one'`要求右键唯一；`one_to_one`要求两边唯一；`many_to_many`不提供唯一性检查。

```python
import pandas as pd
orders = pd.DataFrame({'order_id':[1,2,3], 'customer_id':[10,10,20], 'amount':[100.,120.,80.]})
customers = pd.DataFrame({'customer_id':[10,20], 'segment':['A','B']})
joined = orders.merge(customers, on='customer_id', how='left', validate='many_to_one', indicator=True)
print(joined['segment'].tolist()) # 期望输出: ['A', 'A', 'B']
print(joined['_merge'].tolist())  # 期望输出: ['both', 'both', 'both']
```

`indicator=True`区分left_only/right_only/both；验证右键唯一不代表所有左键都匹配。pandas两侧空键可彼此匹配，不能照搬SQL的NULL比较直觉；连接前明确拒绝、隔离或保留空键的策略。行数、唯一订单数与金额总量应结合业务预期核对。[merge文档](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.merge.html)

## 9. 分组的输出形状与统计口径

`groupby`建立分组规则，调用聚合等操作后才获得结果。`as_index=False`让常规聚合的分组键保留为列；`sort=True`默认排序组键，不排序组内观测。`dropna=True`默认排除缺失分组键；若保留未知组应显式 `dropna=False`。3.x分类分组的 `observed=True`只呈现实际出现的类别，完整类别表需明确选择。[groupby文档](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.groupby.html)

| 方法 | 输出合同 | 适合的任务 |
|---|---|---|
| `agg` | 每组汇总，多个指标形成列 | 每客户总额、订单数 |
| `transform` | 与输入行索引对应；组标量可广播回组内 | 每行组均值、填充、相对值 |
| `filter` | 根据整组条件保留原行 | 只保留至少两条记录的组 |
| `apply` | 由函数结果决定，组合/索引更复杂 | 内置聚合无法表达的操作 |

`size`数行，`count`按列数非缺失值。默认sum可能把全缺失组汇总为0；需要区分“未知”与0时使用合适的 `min_count`。变换不等于聚合后去掉索引直接赋值，标签错配仍会发生。

组内 `rank`产生逐行排名，`rolling`产生窗口结果，后者常带“组键＋原行索引”的多层索引。`sort=False`改变组出现顺序，不替你按时间排序。原行索引唯一时可按索引重新对齐窗口结果；有重复索引先建立稳定行ID，不能靠 `.tolist()`丢掉标签后直接赋回。

## 10. 重塑与多层索引

`melt(id_vars=...,value_vars=...)`把多个测量列变成变量名和值两列，标识字段重复出现。`pivot(index=...,columns=...,values=...)`把每个唯一键组合放入一个单元格；组合不唯一会报错，因为无法判断该留哪一个值。

`pivot_table(...,aggfunc=...)`允许聚合重复组合，必须明确求和、平均或其他含义；默认均值不是所有任务的正确选择。聚合造成信息丢失，不可声称能无损恢复原长表。[pivot文档](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.pivot.html)

`stack`把列层级压入行索引，`unstack`反向展开某层行索引；这涉及多层索引 (MultiIndex)，不是随意改变数组形状。`explode`把列表状单元格展开成多行，其他字段随之重复，行数和统计粒度都会改变；单行订单金额随商品列表复制后不能再直接求和。

方法链使用 `assign`表达列变化、`pipe`将表交给命名函数。质量检查、分支和需要复用结果的位置应保留中间变量；不要为了链式外观隐藏被排除的行和口径变化。推导见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/02-订单为什么越合越多：清洗、连接与分组|02-订单为什么越合越多：清洗、连接与分组]]、[[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/03-一格为什么有两个值：重塑与分组结果的形状|03-一格为什么有两个值：重塑与分组结果的形状]]。

## 11. 文件格式与读取合同

CSV保存文本，不自动保存可靠的dtype、单位与主键约定。`read_csv`接收路径、URL或类文件对象；普通调用返回DataFrame，设置 `chunksize`则返回读取器。选择列用 `usecols`，固定类型用 `dtype`，指定编码用 `encoding`，缺失标记用 `na_values`及 `keep_default_na`。`usecols`只选择需要的列，不证明源文件没有额外字段；若要求精确schema，另查原表头。

标识符如001应读为字符串，避免变成1。默认缺失词可能把业务代码NA当缺失，按字段合同决定是否关闭默认规则。`parse_dates`是解析请求，不是日期验证证明：遇到不可解析值或混合时区时可能保留整列原文本。需要严格合同，读取后显式 `to_datetime(...,format=...,errors='raise')`并核对缺失与时区。[CSV参数](https://pandas.pydata.org/docs/reference/api/pandas.read_csv.html)

`to_csv(path,index=False,encoding='utf-8')`写出不带索引；索引若是业务ID，先恢复成列或明确写入。写操作可能覆盖同名文件，真实任务先定输出位置与版本策略。

Excel以工作簿和工作表组织，`read_excel(sheet_name='orders')`返回一表，sheet列表或None返回表名字典；需要支持格式的可选引擎，如xlsx常用openpyxl。显示格式、公式文本或缓存值不等于已验证的数据合同。[Excel接口](https://pandas.pydata.org/docs/reference/api/pandas.read_excel.html)

Parquet是列式格式，保留类型并支持压缩和列裁剪，适合反复机器读取；明确使用pyarrow可避免旧引擎回退假设。当前3.1文档已弃用fastparquet与auto选项，不把旧版“双引擎等价”当永久保证。`read_parquet(columns=[...])`只读取目标列，仍需检查业务字段含义。[Parquet接口](https://pandas.pydata.org/docs/reference/api/pandas.read_parquet.html)

## 12. Schema检查与分块累计

表结构合同 (Schema) 不只列名，还包括类型、主键非空/唯一、允许缺失、数值范围和业务单位。读取后验证再聚合，因为聚合会压缩错误证据。示例检查要准确声明范围，不能检查三列就宣称完整业务schema全部通过。

分块读取 (Chunked Reading) 用 `read_csv(...,chunksize=C)`每次产生至多C行。C是行数，不是内存字节上限；字符串长度、解析缓冲和运算临时结果都会影响内存。with管理读取器，异常也关闭资源。

城市累计金额只需保留“城市→总额”，不必保存所有明细：块内先汇总，再累加到跨块字典。若不同城市数为U，主要状态随C与U增长；U接近总行数时仍可能很大。不要先把整个文件读成字符串再宣称大文件分块省内存；StringIO只适合小型教学输入。

| 目标 | 必须保留的跨块信息 | 易错点 |
|---|---|---|
| 总和 | 每组累计和 | 块内固定宽度溢出不能靠事后转Python int修复 |
| 均值 | 每组总和与有效计数 | 块均值不能直接平均，缺失的分母须一致 |
| 精确去重 | 已见键或外部唯一索引 | 块内去重不消除跨块重复 |
| 全局排序 | 可归并有序段及归并过程 | 各块有序不等于整体有序 |
| 最新版本 | 每键已知最优版本及冲突规则 | 后面块可能出现更新记录 |

例如 `[10,20]`与`[30]`的块均值是15和30，直接平均22.5；累计总和60、计数3才得正确均值20。把每块结果append后最后concat仍累计所有中间结果，不等于流式状态固定。

## 13. 选择执行方式

列表达式、字符串/日期访问器通常最直接；`Series.map`适合逐值映射，字典没有的键通常变成缺失；`replace`的未匹配值通常保留，两者不等价。`DataFrame.apply(axis=1)`逐行调用函数常增加Python开销，不应优先替代简单列运算。必须迭代时 `itertuples(index=False)`通常比 `iterrows`更轻且更能保留字段类型，但效果仍需按真实数据测量。

```python
import pandas as pd
df = pd.DataFrame({'price':[10.,20.], 'quantity':[2,3], 'city':['SH','BJ']})
df['revenue'] = df['price'] * df['quantity']
df['city_name'] = df['city'].map({'SH':'Shanghai','BJ':'Beijing'})
print(df['revenue'].tolist()) # 期望输出: [20.0,60.0]
print(df['city_name'].tolist()) # 期望输出: ['Shanghai','Beijing']
```

优先级是选择起点，不是速度定理；向量化也会分配中间数组。不要在apply函数里原地修改传入行或组，返回结果更容易追踪。完整读取与累计例子见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/04-文件能读为什么还不够：数据合同与分块状态|04-文件能读为什么还不够：数据合同与分块状态]]。

## 14. 时间点、跨度与时区

时间点 (Timestamp) 表示日历上的位置；时间跨度 (Timedelta) 表示持续多久，例如两次事件相差90分钟。`pd.to_datetime`解析日期，`errors='raise'`遇到非法文本失败，`errors='coerce'`把失败项变成时间缺失值NaT；后者必须接缺失处理，不能当作数据已修复。`.dt`访问器用于Series中的日期值，如 `.dt.hour`、`.dt.strftime(...)`。

无时区时间 (Timezone-naive) 没有地区解释；有时区时间 (Timezone-aware) 才能确定对应的绝对时刻。对无时区Series用 `.dt.tz_localize('Asia/Shanghai')`解释当地钟面，对已有时区值用 `.dt.tz_convert('America/New_York')`改变显示而保持时刻。上海2026-01-01 09:00对应UTC 01:00、纽约2025-12-31 20:00。先确定报表时区再分日，否则同一订单可能落入不同日期。

夏令时回拨可能出现重复钟面时间，拨快可能出现不存在时间；localize的 `ambiguous`、`nonexistent`指定处理，默认拒绝这些情况。不能无依据推断或平移业务事件。去掉时区也需区分：`tz_localize(None)`保留当地钟面；`tz_convert(None)`转为UTC后去掉时区。[时区解释接口](https://pandas.pydata.org/docs/reference/api/pandas.Series.dt.tz_localize.html)

## 15. 时间分桶与重采样

重采样 (Resampling) 将时间轴按频率分桶，然后选择聚合或补齐规则。需要日期类索引，或通过 `on='time'`指定日期列；普通字符串列不够。`D`是日，`MS`是月初频率。`closed`决定边界属于哪个桶，`label`决定结果用哪条边界标记，两者独立。日/月初桶可显式设置left/left；不能把某一种频率的默认值推广到所有频率。[重采样参数](https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.resample.html)

例如1月1日10:00金额10、18:00金额20，1月2日09:00金额30，日总额为30、30。`resample('D')['amount'].sum()`计算总额，mean计算平均单笔金额，二者回答不同问题。降采样减少时间粒度；升采样增加时间位置，不会创造新观测。`ffill`假定上次状态持续，适合某些状态值，不能机械复制订单金额；插值也需要业务依据。

空桶与真实零不同。`sum(min_count=1)`让没有有效观测的桶保持缺失；若确认采集完整、零订单才代表零，可另行填0。resample覆盖输入时间范围，不保证自动生成业务要求的整年；固定报表区间需显式日历再reindex。时间索引允许多笔订单同刻，不能把时间戳当唯一订单键。

## 16. 滑动、累计与指数窗口

窗口计算 (Window Calculation) 为当前行选一组历史值，再计算统计量。排序、分组身份、缺失值和端点共同决定结果。

| 方法 | 选取范围 | 对10、20、30、40求均值的结果 |
|---|---|---|
| rolling(3,min_periods=1) | 当前及前两行 | 10、15、20、30 |
| expanding(min_periods=1) | 起点到当前 | 10、15、20、25 |
| ewm(alpha=0.5,adjust=False) | 递减权重的历史 | 10、15、22.5、31.25 |

整数rolling窗口数的是行，时间窗口如 `'2D'`按时间距离取值，样本数可变；`min_periods`是最低有效观测数，不是补足窗口。整数窗口默认要求窗口大小个有效值，时间窗口默认1，示例显式写明以免混淆。先按主体和时间排序，不能跨客户直接滚动；时间窗口要求时间轴满足排序条件，重复时刻要明确先后或聚合规则。[rolling接口](https://pandas.pydata.org/docs/reference/api/pandas.Series.rolling.html)

本例无缺失且按观测顺序衰减，递推为 $y_0=x_0$、$y_t=(1-\alpha)y_{t-1}+\alpha x_t$。`adjust=False`必须明确；默认True是有限历史的衰减加权归一化，起始结果不同。`ignore_na`影响缺失位置的权重；不规则采样若按经过时间衰减，需要另立时间权重合同，不能把每条样本一步当作每小时一步。[ewm接口](https://pandas.pydata.org/docs/reference/api/pandas.Series.ewm.html)

窗口通常包含当前值。若用来预测当前订单/时刻，先确认当前值是否已经可知；`shift(1)`可以排除当前行，但不能自动解决全部时间泄漏。带中心窗口更可能用到未来值。逐步推导与完整月汇总见 [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/05-同一笔订单属于哪一天：时区、重采样与窗口|05-同一笔订单属于哪一天：时区、重采样与窗口]]。
