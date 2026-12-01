---
title: "Python 标准库与工程工具速查表（Python Standard Library and Engineering Tools Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - python/standard-library
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11–3.14"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# Python 标准库与工程工具速查表（Python Standard Library and Engineering Tools Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
本页的 `os`、`sys`、`pathlib`、`json`、`csv`、`logging`、`argparse`、`subprocess`、`tempfile`、`shutil`、`datetime`、`collections`、`itertools`、`functools`、`statistics`、`sqlite3` 等均属于 Python 标准库（Standard Library）：随 Python 提供，无独立 PyPI 安装包，也不应执行同名 `pip install`。第三方工程工具集中列在 [[Notes/01-操作速查/07-工程与部署（Engineering and Deployment）/02-Python 项目结构、配置、日志与 pytest 速查表（Python Project Structure, Configuration, Logging, and pytest）]]。
### JupyterLab 与 IPython Kernel（JupyterLab and IPython Kernel）
- **安装包（Distribution）**：`jupyterlab`、`ipykernel`。
- **导入模块（Import Module）**：`jupyterlab`、`ipykernel`；通常通过 CLI 启动而非在业务代码中导入。
- **安装命令（Installation）**：`python -m pip install -U jupyterlab ipykernel`。
- **用途（Purpose）**：JupyterLab 提供交互式开发界面，ipykernel提供Python执行内核；install子命令另行注册启动规格，注册不等于已选择或启动。
- **正式笔记（Detailed Note）**：[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/00-可复现工程与验证知识笔记#2. 环境隔离、依赖声明与重建证据|环境隔离、依赖与重建]]。

|功能（Operation）|实际写法（Usage）|返回值与状态变化|
|---|---|---|
|启动 JupyterLab|`python -m jupyter lab`|启动本地 Web 服务并持续占用进程|
|注册内核|`python -m ipykernel install --user --name NAME --display-name LABEL`|写用户级 kernelspec；同名可能覆盖，先核对NAME用途|
|列出内核|`python -m jupyter kernelspec list`|输出可选内核与目录|
|删除内核|`python -m jupyter kernelspec uninstall NAME`|删除 kernelspec；不删除虚拟环境|

```bash
python -m ipykernel install --user --name ds-env --display-name "Python (ds-env)"
python -m jupyter lab
# 状态变化：第一条写入用户级kernelspec，同名可能覆盖；第二条启动本地常驻Web服务。
# 前提：当前解释器是目标环境、组件已安装，ds-env没有未知用途；本页未执行这些操作。
```
- **环境边界（Environment Boundary）**：必须在目标虚拟环境中执行 `python -m ipykernel install`；用 `sys.executable` 核对 Notebook 当前解释器，避免“终端已安装但 Notebook 导入失败”。
目标内核环境通常只需ipykernel，Jupyter前端可在另一个环境。IPython中`%pip install 包名`针对当前内核环境安装，可能联网并变更依赖；它不是普通Python语法。包升级后保存工作、重启内核并按顺序重跑，已加载模块不会因磁盘升级自动替换。

以下模块随 Python 安装：`pathlib`、`collections`、`itertools`、`functools`、`datetime`、`json`、`re`、`logging`、`argparse` 与 `typing`。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后按受影响接口与实际任务选择核验；普通笔记不要求逐块运行，也不为查阅安装全部工具。历史验证字段不表示本次重跑了全页。
## 路径与文件系统（pathlib and Filesystem）
`pathlib.Path` 用对象表达路径；跨平台代码避免手工拼接分隔符。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建路径|`Path('data') / 'raw.csv'`|返回新 Path|
|解析绝对路径|`path.resolve()`|返回解析后的绝对 Path|
|判断存在|`path.exists()`|返回布尔值|
|判断文件|`path.is_file()`|返回布尔值|
|创建目录|`path.mkdir(parents=True, exist_ok=True)`|创建目录，返回 None|
|读取文本|`path.read_text(encoding='utf-8')`|返回 str|
|写入文本|`path.write_text(text, encoding='utf-8')`|覆盖写入并返回字符数，有外部副作用|
|枚举直接子项|`path.iterdir()`|返回迭代器|
|递归匹配|`path.rglob('*.csv')`|返回 Path 迭代器|
|改名或移动|`path.rename(target)`|返回新 Path，有外部副作用|
|文件元数据|`path.stat()`|返回 os.stat_result|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
from pathlib import PurePosixPath
path = PurePosixPath("data") / "raw" / "sample.csv"
print(path.name, path.suffix, path.parent)
# 期望输出:
# sample.csv .csv data/raw
```
## 常用容器（collections）
标准库容器提供计数、默认值、双端操作和字段化元组。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|频次统计|`Counter(items)`|返回 Counter 映射|
|最高频项|`counter.most_common(n)`|返回 (元素, 次数) 列表|
|默认容器|`defaultdict(list)`|缺键时创建默认值并写入映射|
|双端队列|`deque(iterable, maxlen=None)`|返回 deque|
|左端加入|`queue.appendleft(x)`|原地修改，返回 None|
|两端弹出|`queue.popleft() / queue.pop()`|移除并返回元素；空队列抛 IndexError|
|固定字段元组|`namedtuple('Point', 'x y')`|返回元组子类|
|映射叠加|`ChainMap(primary, fallback)`|返回按顺序查找的视图|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
from collections import Counter, deque
counts = Counter("banana")
queue = deque([1, 2])
queue.appendleft(0)
print(counts.most_common(2))
print(queue.popleft(), list(queue))
# 期望输出:
# [('a', 3), ('n', 2)]
# 0 [1, 2]
```
## 迭代组合（itertools and functools）
组合迭代器避免一次性物化大数据；缓存和归约用于复用计算。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|连续计数|`itertools.count(start=0, step=1)`|返回无限迭代器|
|重复值|`itertools.repeat(obj, times=None)`|返回有限或无限迭代器|
|连接迭代器|`itertools.chain(a, b)`|惰性依次产出|
|组合|`itertools.combinations(items, r)`|返回无重复位置组合|
|排列|`itertools.permutations(items, r=None)`|返回位置排列|
|笛卡尔积|`itertools.product(a, b, repeat=1)`|返回元组迭代器|
|按相邻键分组|`itertools.groupby(items, key=...)`|返回键与组迭代器；通常先排序|
|累计|`itertools.accumulate(items, func=operator.add)`|返回累计结果迭代器|
|函数缓存|`functools.lru_cache(maxsize=128)`|装饰函数并缓存参数到结果|
|偏函数|`functools.partial(fn, preset)`|返回预绑定参数的新可调用对象|
|归约|`functools.reduce(fn, items, initial)`|返回单个累计结果|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
from functools import lru_cache
from itertools import combinations
@lru_cache(maxsize=None)
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)

print(list(combinations("ABC", 2)))
print(fib(10), fib.cache_info().hits)
# 期望输出:
# [('A', 'B'), ('A', 'C'), ('B', 'C')]
# 55 8
```
## 日期、JSON、CSV 与正则（Serialization and Text）
序列化前明确时区、编码、缺失值与 schema。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|当前 UTC|`datetime.now(timezone.utc)`|返回带时区 datetime|
|解析 ISO 时间|`datetime.fromisoformat(text)`|返回 datetime；格式非法抛 ValueError|
|时间差|`end - start`|返回 timedelta|
|JSON 编码|`json.dumps(obj, ensure_ascii=False)`|返回 JSON 字符串|
|JSON 解码|`json.loads(text)`|返回 Python 对象；非法 JSON 抛 JSONDecodeError|
|JSON 文件读取|`json.load(file)`|从文本流返回 Python 对象|
|CSV 字典读取|`csv.DictReader(file)`|逐行返回字符串字典|
|CSV 字典写入|`csv.DictWriter(file, fieldnames=...)`|返回写入器，有外部副作用|
|正则查找首项|`re.search(pattern, text)`|返回 Match 或 None|
|正则全部匹配|`re.findall(pattern, text)`|返回字符串或元组列表|
|正则替换|`re.sub(pattern, repl, text)`|返回新字符串|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import json, re
from datetime import datetime, timezone
record = {"name": "测试", "at": datetime(2026, 1, 1, tzinfo=timezone.utc).isoformat()}
text = json.dumps(record, ensure_ascii=False)
print(json.loads(text)["name"])
print(re.findall(r"\d+", "v2 has 14 items"))
# 期望输出:
# 测试
# ['2', '14']
```
### JSONL 逐条消费（JSON Lines）

每行一个完整 JSON 值；业务可额外要求它必须是对象。不要用一次 `json.load` 解析多条独立值，也不要把解析成功等同于字段合法。

```python
import json
from io import StringIO

with StringIO('{"id":1}\ninvalid\n{"id":2}\n') as stream:
    for line_number, line in enumerate(stream, 1):
        try:
            value = json.loads(line)
        except json.JSONDecodeError:
            print("bad_line:", line_number)
            continue
        print(value)  # 本例只展示语法解析；正式业务还要校验对象与字段。
# 期望输出:
# {'id': 1}
# bad_line: 2
# {'id': 2}
```

写出时用 `json.dumps(record, ensure_ascii=False) + "\n"`，不要使用多行缩进。逐行处理仍须限制单条大小、避免下游累计全部结果；文件关闭前必须完成消费。完整清洗与错误策略见 [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记#9. JSON、JSONL、CSV与记录合同|JSONL 数据合同]]。

## 日志、命令行与配置（Logging, CLI, and Configuration）
命令行参数承载显式配置；日志用于诊断，不得记录密码或令牌。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|创建记录器|`logging.getLogger(__name__)`|返回 Logger|
|基础配置|`logging.basicConfig(level=logging.INFO)`|配置根记录器，通常仅入口调用|
|带参数日志|`logger.info('rows=%d', rows)`|延迟格式化并写日志|
|定义解析器|`argparse.ArgumentParser()`|返回参数解析器|
|位置参数|`parser.add_argument('input')`|注册必填参数，返回 Action|
|可选参数|`parser.add_argument('--epochs', type=int, default=10)`|注册带默认值参数|
|布尔开关|`parser.add_argument('--debug', action='store_true')`|出现时结果为 True|
|解析参数|`parser.parse_args()`|返回 Namespace；非法参数退出进程|
|环境变量|`os.getenv('APP_MODE', 'dev')`|返回字符串或默认值|
|类型别名|`type Row = dict[str, object]`|Python 3.12+ 创建类型别名|
|类型检查|`typing.get_type_hints(fn)`|返回解析后的注解字典|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import argparse
parser = argparse.ArgumentParser()
parser.add_argument("--epochs", type=int, default=10)
args = parser.parse_args([])
print(args.epochs)
# 期望输出:
# 10
```
## 复制、随机、统计与测试辅助（Utility Modules）
注意浅复制、伪随机和统计函数的边界。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|浅复制|`copy.copy(obj)`|复制最外层，嵌套对象仍共享|
|深复制|`copy.deepcopy(obj)`|递归复制，返回独立对象|
|固定随机种子|`random.seed(42)`|重置模块级伪随机状态|
|随机抽样|`random.sample(population, k)`|无放回返回新列表；k 过大抛 ValueError|
|安全随机令牌|`secrets.token_urlsafe(nbytes)`|返回适合安全用途的字符串|
|均值|`statistics.mean(data)`|返回算术平均；空输入抛 StatisticsError|
|中位数|`statistics.median(data)`|返回中位数|
|临时目录|`tempfile.TemporaryDirectory()`|返回可清理的上下文管理器|
|对象序列化|`pickle.dumps(obj)`|返回 bytes；不得反序列化不可信数据|
|差异比较|`difflib.unified_diff(a, b)`|返回统一差异格式迭代器|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import random, statistics
random.seed(7)
values = random.sample(range(10), 4)
print(values)
print(statistics.mean([2, 4, 6]))
# 期望输出:
# [5, 2, 6, 9]
# 4
```
## Conda 环境与解释器核验（Conda Environments and Interpreter Verification）
Conda 环境（Conda Environment）是可复用的解释器与依赖集合，项目（Project）是代码、配置和数据的组织边界；二者不是同一个概念。一个项目通常固定使用一个环境，但多个项目可以共享环境，项目也可以为不同任务准备多个环境。

|功能（Operation）|实际写法（Command / Python Usage）|返回值与状态变化|
|---|---|---|
|查看环境|`conda env list`|列出环境；当前环境带 `*`|
|创建环境|`conda create -n ds python=3.11`|创建名为 `ds` 的隔离环境，有磁盘副作用|
|从文件创建|`conda env create -f environment.yml`|按声明创建环境，有磁盘与网络副作用|
|激活环境|`conda activate ds`|修改当前 Shell 的 PATH 与环境变量|
|退出环境|`conda deactivate`|恢复上一层环境|
|导出最小历史|`conda env export --from-history`|输出显式安装的主要依赖|
|删除环境|`conda env remove -n ds`|删除整个环境；执行前确认不在使用且项目依赖已记录|
|核验 Python 命令|`command -v python`|输出 Shell 实际解析到的解释器路径|
|核验当前解释器|`python -c 'import sys; print(sys.executable)'`|输出运行代码的解释器绝对路径|
|核验 pip 归属|`python -m pip --version`|输出 pip 版本及所属环境路径|
|临时环境变量|`APP_ENV=dev python app.py`|只为该次进程及其子进程设置变量|
|读取环境变量|`os.environ['APP_ENV']`|返回字符串；缺失时抛 `KeyError`|
|可选读取|`os.getenv('APP_ENV', 'dev')`|返回字符串或默认值，不修改环境|

### 最小核验流程（Minimal Verification Workflow）
```bash
conda activate ds
command -v python
python -c 'import sys; print(sys.executable)'
python -m pip --version
# 输出中的三个路径都应指向同一个 ds 环境；绝对路径因机器而异。
```
### 常见错配与安全边界（Common Mismatches and Safety Boundaries）
- **终端能导入、IDE 不能导入**：IDE 选择了不同解释器；把项目解释器切换到 `sys.executable` 显示的环境。
- **`pip install` 后仍然找不到包**：裸 `pip` 可能属于别的环境；改用 `python -m pip install ...` 并再次核验路径。
- **Notebook 仍使用旧环境**：内核（Kernel）与启动 Notebook 的 Shell 可以不同；在单元格中检查 `sys.executable` 并选择正确内核。
- **删除边界**：删除环境前保存 `environment.yml` 或依赖锁定文件，确认目标名称和路径，不能把环境删除等同于删除项目代码。
- **秘密信息**：令牌只通过环境变量或秘密管理器注入；不要写入源码、命令历史、日志或 Git。

### 环境重建与诊断补充

|目的|关键调用|前提与结果边界|
|---|---|---|
|创建venv|`python3 -m venv .venv`|写环境目录；已有未知目录不要复用，不能加--clear强行重置|
|无需激活使用环境|`.venv/bin/python -m pip --version`|macOS/Linux；Windows用`.venv\Scripts\python.exe`|
|查发行包版本|`importlib.metadata.version('pandas')`|返回版本字符串；缺元数据抛PackageNotFoundError，不证明导入成功|
|查模块规格|`importlib.util.find_spec('pandas')`|返回规格或None；不保证实际加载成功，点号子模块查询可能导入父包|
|检查安装依赖|`python -m pip check`|仅检查包元数据约束，不分析全部业务import或ABI|
|导出Conda需求|`conda export -n ds --from-history --format=environment-yaml --file=environment-intent.yml`|版本需支持；写文件可能静默覆盖，历史规格不等于完整项目需求|
|导出平台制品|`conda export -n ds --format=explicit --file=environment-explicit.txt`|平台相关Conda包URL；不包含所有系统/驱动或混装pip状态|
|从平台制品重建|`conda create -n ds-rebuild --file environment-explicit.txt`|新环境名未占用且平台兼容；可能联网安装|
|查看镜像来源|`conda config --show-sources`、`conda config --show channels`|只读；分享前遮蔽私人路径和带凭据URL|

环境YAML由`conda env create -f environment.yml`消费；explicit、Conda MatchSpec和pip requirements不是同一种文本协议，不能仅凭.txt扩展名互换。环境导出和终端重定向都可能覆盖文件，先核对输出路径。删除环境前还需确认其中没有误放的源码、数据或私有配置；本页不授权清理Vault资料。

直接依赖声明→解析/锁定→干净环境安装→最小导入/项目检查，各步产物不同。`pip freeze`是环境快照，不推断项目依赖；`pip install -r`不自动删除所有清单外包。新版本Conda导出参数按本机`conda export --help`确认，传统env export条目保留供既有版本使用。

完整机制与步骤：[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/01-换一台机器仍能运行：文件、Git与GPU环境#4. 路径对了，还要确认谁在执行 Python|从解释器身份到环境重建]]。依据：[Conda导出](https://docs.conda.io/projects/conda/en/stable/commands/export.html)、[IPython内核](https://ipython.readthedocs.io/en/stable/install/kernel_install.html)。本次仅核对环境相关条目，未执行安装、注册、启动或删除命令。

### Conda 镜像配置与诊断

镜像改变下载来源，不会修复依赖冲突、错误解释器或缺少目标平台构建。先用上表的 `conda config --show-sources` 查看实际生效配置，保存将修改的配置文件再编辑；不要覆盖不明来源的现有设置。

下面是 `.condarc` 的完整结构示例：`channels` 选择频道，`default_channels` 指定默认频道地址，`custom_channels` 将命名频道映射到镜像根路径，`show_channel_urls` 帮助观察来源。仅在镜像确实提供这些频道且支持目标平台、用途符合相应仓库条款时使用。声明 `custom_channels` 不等于已把所有这些频道加入搜索顺序。

```yaml
channels:
  - defaults
show_channel_urls: true
default_channels:
  - https://mirrors.tuna.tsinghua.edu.cn/anaconda/pkgs/main
  - https://mirrors.tuna.tsinghua.edu.cn/anaconda/pkgs/r
  - https://mirrors.tuna.tsinghua.edu.cn/anaconda/pkgs/msys2
custom_channels:
  conda-forge: https://mirrors.tuna.tsinghua.edu.cn/anaconda/cloud
  pytorch: https://mirrors.tuna.tsinghua.edu.cn/anaconda/cloud

# 结果: Conda 按这些 channel 映射访问镜像；实际可用性仍取决于网络、镜像同步和包平台。
```

macOS/Linux 通常在用户主目录的 `.condarc`，Windows 通常在用户配置目录的 `.condarc`；以 `--show-sources` 的结果为准。[TUNA 使用帮助](https://mirrors.tuna.tsinghua.edu.cn/help/anaconda/)还提供仅社区频道的配置，不要与默认频道方案盲目叠加。地址与同步范围会变化，使用前核对帮助页和项目平台。

```bash
conda clean -i
conda create --name mirror-check python
# 状态变化: 第一条清理索引缓存；第二条联网解析并创建环境。
# 前提: mirror-check 名称未被使用，已有配置已保存，确认实际频道与平台可用。
# 输出模式: 显示求解、下载和创建结果；可能因网络或依赖失败，本页未执行。
```

URL 不要包在 `<...>` 中交给 Shell，尖括号有重定向含义。安装失败先区分网络、版本约束、Wheel 平台、编译工具及 ABI；不要把所有错误归为镜像。分享日志时遮蔽令牌和带凭据的代理 URL。

### IDE 操作与调试入口

先确认 IDE 运行配置中的解释器与 `sys.executable` 一致，再查编辑动作。按键取决于操作系统、Keymap、插件和版本，下表只是常见 macOS 习惯，不是跨 IDE 的接口保证。

|动作|用途|常见 macOS 习惯|
|---|---|---|
|查找/替换|定位和批量修改文本|`Cmd+F` / 当前 Keymap 的 Replace|
|注释切换|批量添加或移除行注释|通常为 `Cmd+/`|
|运行/调试|启动普通运行或调试会话|以 Run/Debug 菜单显示为准|
|停止程序|终止当前运行配置|IDE Stop 或终端 `Ctrl+C`|
|跳转定义|查看模块、类或函数来源|`Cmd+Click` 常见，但可配置|

断点暂停时看调用栈、局部变量、分支和循环状态；异常断点用于捕捉抛出时刻。标准库 `breakpoint()` 默认可进入调试器并等待交互，不应留在无人值守运行路径中。复制粘贴、行首行尾属于编辑动作，不改变解释器身份。运行、调试、停止以当前 IDE 菜单及按键设置为准。

## 高频工作模式（Common Workflows）
- **最小闭环（Minimum Loop）**：先用最小输入跑通读取、转换、验证与输出，再替换真实数据。
- **组合优先（Composition First）**：把解析、业务逻辑和 I/O 分层，便于单元测试和复用。
- **可观测性（Observability）**：在边界处记录输入规模、关键参数、耗时和异常，不记录凭据。
- **可复现性（Reproducibility）**：固定随机种子、依赖版本和配置，并保存数据与模型版本。
## 常见错误与排查（Common Errors and Troubleshooting）
- **类型或形状不匹配**：先打印 `type`、`dtype`、`shape`，再检查广播、索引和设备。
- **隐式修改**：链式操作前确认是否原地修改；必要时显式复制并写测试。
- **边界遗漏**：至少覆盖空输入、单元素、重复值、极端值和非法参数。
- **版本漂移**：遇到弃用警告时查询当前官方迁移说明，不长期屏蔽警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/00-可复现工程与验证知识笔记#2. 环境隔离、依赖声明与重建证据|环境隔离、依赖与重建]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python数据表达与控制流/00-Python数据表达与控制流知识笔记|Python数据表达与控制流]]、[[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python函数、资源与状态]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/01-异常与资源生命周期|异常与资源生命周期]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/Python程序与状态/00-Python对象、数据与资源知识笔记|Python对象、数据与资源知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/对象协议与组合设计/00-Python对象协议与组合设计知识笔记|Python对象协议与组合设计知识笔记]]
- [[Notes/计算机科学（Computer Science）/编程语言（Programming Languages）/Python/文本模式与正则表达式/00-文本模式与正则表达式知识笔记|文本模式与正则表达式知识笔记]]
- [[Notes/计算机科学（Computer Science）/计算机系统与网络（Systems and Networks）/并发与网络通信/00-并发与HTTP可靠通信知识笔记|并发与HTTP可靠通信知识笔记]]
## 官方参考（Official References）
- [Python 3 文档](https://docs.python.org/3/)
