---
title: 换一台机器仍能运行：文件、Git与GPU环境
status: promoted
tags:
  - engineering
  - environment
  - reproducibility
---
# 换一台机器仍能运行：文件、Git与GPU环境

> [!note] 双层阅读
> 概念查阅：[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/00-可复现工程与验证知识笔记|可复现工程与验证知识笔记]]。讲义顺序为本目录01环境与版本→02项目合同→03测试；原有路径与章节保持可用。

你在电脑上写了一个评论分类程序，拿几条脱敏评论试过，结果正确。现在要交给远端 GPU 跑更多数据，却先后遇到“文件找不到”“明明安装了包却不能导入”“有显卡但程序用不了”。这三种失败可能与模型本身完全无关。

我们要建立的不是一张万能安装命令表，而是一条能定位差异的运行路线：**确定输入输出 → 选择运行位置 → 固定代码与配置 → 确认路径和解释器 → 检查系统与设备 → 最小运行 → 保存与停止。** 学完后，你应能指出每一步检查的对象，知道失败时先查哪一层，而不是一律重装环境。

阅读只需要能执行终端命令、理解函数输入输出。`cd` 改变当前目录，`python` 启动某个解释器；下面会解释它们为什么经常“看起来对了，实际不是同一个”。

## 1. 模型需要 GPU，不等于全部工作都搬到 GPU

先把任务拆成三件事：检查原始文件、运行分类模型、汇总结果。前后两件可能只需要普通 CPU；只有中间的计算确实较重。分开安排，才能减少上传数据、远端等待和计费时间。

|位置|适合承担什么|需要额外确认什么|
|---|---|---|
|本机|整理文件、开发接口、小样本与可承受的推理|内存、算力、散热和长时间运行能力；本地权限与备份仍要管理|
|远端 GPU|需要兼容加速器的训练、量化、较大模型或性能测量|上传范围、显存、架构、驱动、存储持久化、实例和存储费用|
|在线 API|把模型运行交给厂商，发送请求取得结果|数据政策、网络、限流、模型版本、请求或Token/媒体时长计费|

远端不一定比本机划算：如果半小时都在处理路径错误，GPU 可能一直空闲但实例仍收费。在线 API 不要求你管理显卡，却不能让你任意控制权重和运行时。需要 CUDA 的任务还要有兼容的 NVIDIA 环境；Apple GPU 和 CPU 并不走同一条后端路线。

对评论任务，可以先在本机核对字段、空行、编码和少量输入；只有确认数据可处理且允许上传，才迁到远端。原始内容含姓名或内部文档时，不能把“程序能发请求”当成“允许发给厂商”。每次跨机器边界都要检查输入、输出的敏感性及服务保存/训练政策，优先使用经过验证的脱敏工作副本。

## 2. 同一份文件名，为什么到另一台机器就找不到

**工作目录（Working Directory）**是相对路径的起点，不一定是脚本所在目录，也不是虚拟环境目录。`Path("data/raw/reviews.jsonl")` 的含义随进程工作目录改变；激活 Conda 不会顺便把你带到项目根目录。

先做两个只读观察：

```bash
pwd
ls -la
# 输出模式: 当前目录的绝对路径，以及包含隐藏文件的目录列表；不修改文件。
```

在项目根目录，把不同生命周期的东西分开：

```text
project/
├── data/raw/       # 原始输入，只读保留
├── data/working/   # 脱敏或清洗后的可重建副本
├── src/            # 代码
├── configs/        # 无真实密钥的配置
├── outputs/        # 本次输出、日志、报告
├── models/         # 模型权重与缓存，按来源和版本管理
└── README.md       # 从哪里启动、输入输出是什么
# 结果: 这是目录职责示意，不会自动创建文件或实现程序。
```

```bash
# 先确认 pwd 是自己的实验项目根目录，不要在用途不明的位置执行。
mkdir -p data/raw data/working src configs outputs models
# 状态变化: 创建缺少的目录，已有目录不覆盖；成功通常不打印输出。
```

原始输入不能被一次失败清洗覆盖；输出应有明确运行标识，不让两次运行抢同一个文件。模型缓存能重建，不代表它应该进入 Git；私有数据、真实 `.env`、私钥、大权重和大型输出均需独立判断存储与备份。

> [!question] 理解检查
> 程序可以导入所有包，却找不到 `data/raw/reviews.jsonl`。先重新安装依赖是否合理？

> [!answer]- 展开答案
> 先看当前目录、文件是否上传及路径大小写。包的搜索位置和数据相对路径是两套机制；导入成功不会证明输入文件位于预期位置。

## 3. 先固定“跑的是哪份代码”：Git 的三个位置

**Git** 是版本控制工具，记录文件快照及提交关系。它不替你保存所有数据，更不自动记录当时的 GPU、配置或未提交改动。只说“用了某个 commit”仍可能不足以重现一次运行。

想象你改了评论解析规则：

- **工作区（Working Tree）**是眼前实际编辑的文件。
- **暂存区/索引（Staging Area / Index）**是准备提交的快照；`git add` 把选中的当前内容放进去。
- **提交（Commit）**是已记录的版本；通常 `HEAD` 指向当前检出的提交。

文件暂存后又编辑一次，工作区与暂存区可以不同；提交保存暂存区，不自动包含后一次编辑。所以要同时检查状态和两种差异。

```bash
git status --short
git rev-parse --short HEAD
git diff --stat
git diff --cached --stat
# 输出模式: 状态列出暂存/未暂存/未跟踪路径；HEAD输出当前提交标识。
# 两个stat分别概括“工作区对索引”和“索引对HEAD”的差异，不是同一份清单。
# 边界: 尚无首次提交时HEAD无法解析；diff不展示未跟踪文件正文。
```

当昨天能处理、今天却少了一条评论时，先固定同一输入和预期，再用差异找线索。这叫**回归（Regression）**：修改让原本符合合同的行为退步。

```bash
git diff -- src/
git diff --cached -- src/
git log -5 --oneline -- src/
git show --stat HEAD
# 输出模式: 分别查看未暂存差异、待提交差异、影响目录的历史和当前提交统计。
# 结果: 全部只读；show --stat只有改动概况，不是完整代码差异。
```

找到“解析函数被改过”只是相关线索。还要用相同输入、配置和环境重现，检查 traceback 或失败前变量，并把最小失败样本加入回归测试。不要为试试历史版本就丢弃未提交工作；需要切换时先隔离实验副本或安全保存修改。

### 真正修改版本状态时，知道自己动了哪里

下面是查询与操作的对照，不是要顺序执行的脚本。提交前检查精确文件，远端和历史操作尤其不能在不明仓库里照抄。

|命令|改变或观察什么|使用边界|
|---|---|---|
|`git add path`|更新索引中所选路径|先看差异，避免把数据/凭据一起暂存|
|`git commit -m '说明'`|保存索引快照，通常推进当前分支|一次提交聚焦一个行为变化，附相应测试|
|`git log --oneline --graph --decorate`|只读提交关系及引用|提交先后不等于故障因果|
|`git switch -c topic`|从当前点创建并切换分支|不会自动把未提交改动隔离成另一个副本|
|`git fetch origin`|联网更新远端跟踪引用等对象|通常不合并当前分支、不修改工作区；不是push|
|`git rebase origin/main`|将本地提交重放到另一基线|改变提交身份；冲突时处理或中止，不随意改共享历史|
|`git stash push -u`|暂存跟踪及未跟踪改动，并清走相应工作区改动|默认不含忽略文件；不是长期备份|
|`git restore path`|默认用索引内容恢复工作区路径|可能丢弃未暂存修改，先确认并保留必要内容|
|`git restore --staged path`|默认从HEAD恢复索引，取消暂存|通常保留工作区内容，不等于删除文件|
|`git reflog`|只读本地引用曾经指向哪里|有期限且只覆盖已记录对象，不保证找回所有未保存文字|

代码、无秘密配置、依赖声明/锁文件和运行文档适合版本管理。`.gitignore` 主要避免匹配的未跟踪文件被常规添加，不会消除已跟踪内容及历史。秘密一旦泄露，先撤销或轮换，再处理仓库暴露位置；不是补一条忽略规则就安全了。

## 4. 路径对了，还要确认谁在执行 Python

命令名 `python` 是 Shell 找到的某个程序，不保证就是你刚安装包的解释器。先看身份，再安装或调试：

```bash
command -v python
python --version
python -m pip --version
python -c "import sys; print(sys.executable)"
# 输出模式: 命令解析位置、Python版本、pip所属路径、实际解释器路径。
# 结果: 只检查，不安装；路径应与所选项目环境一致。
```

**虚拟环境（Virtual Environment）**提供分开的 Python 包环境，通常基于已有解释器；它不隔离整个操作系统。Python 的 `venv` 可建立这样的环境，Conda 则还能管理一些非 Python 用户空间依赖，但也不会自动修好宿主机 GPU 驱动。

以下两种建环境方式选一种，在独立项目里按实际版本要求使用；不是每次排错都重建。它们有文件写入或联网安装副作用，本篇不要求自动执行。

```bash
# macOS/Linux：先确认 .venv 尚不存在；不要覆盖未知用途的环境。
python3 -m venv .venv
.venv/bin/python -c "import sys; print(sys.prefix != sys.base_prefix)"
# 预期输出: True；状态变化: 新建.venv，无需activate也能显式使用它。
# Windows通常使用 .venv\Scripts\python.exe。
```

```bash
# 前提：已安装Conda，且ai-lab名称未被其他项目占用。
conda create -n ai-lab python=3.11
conda activate ai-lab
python -c "import sys; print(sys.executable)"
python -m pip --version
# 副作用: 创建环境，可能下载依赖；确认提示后才安装。
# 输出模式: 两处解释器/包管理路径应属于ai-lab。
```

激活通常调整当前 Shell 的命令查找，不自动切换已经打开的 IDE 或 Notebook 内核。`python -m pip` 的价值是让“这个 Python”执行 pip，而不是依赖另一个可能指向别处的 `pip` 命令。

**依赖声明**表达项目主动需要哪些包和允许范围；**锁定结果**记录解析出的直接及间接依赖版本。`pip freeze` 列当前环境可发现的已安装包，并不分析项目真正需要什么，也不是操作系统快照。应从声明到解析，再在干净目标环境安装并运行项目测试；包版本相同仍不保证系统库、架构、驱动、数据和随机行为相同。

例如程序调用 FFmpeg，它是系统命令，不能因 `.venv` 创建成功就假定存在。容器能更明确地交付用户态依赖，但不包办宿主内核、硬件与驱动，见 [[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|容器与 Compose]]。

### 4.1 环境能运行，还要能从声明重建

回到评论分类器：开发环境曾装过Jupyter，不代表服务必须依赖它。直接依赖是程序主动使用的包，传递依赖是这些包又需要的包；一份环境快照只能告诉我们“这里有什么”，不能替我们判断“项目需要什么”。

把交付过程展开看，每一步产物不同：

|步骤|输入|输出及用途|
|---|---|---|
|声明|项目实际调用的包与兼容约束|requirements.in或pyproject.toml，表达项目意图|
|解析|声明、目标Python/平台、包索引|一组满足约束的直接和传递依赖|
|固定结果|选定版本与制品信息|保存供重建使用的清单或锁文件|
|干净安装|固定结果与兼容的目标环境|新的包目录，避免开发机偶然残留|
|检查|新环境与最小真实输入|导入、业务结果和边界测试证据|

`pip freeze`不做依赖求解；名字叫requirements.txt也不自动等于锁文件。当前[pip官方规则](https://pip.pypa.io/en/stable/cli/pip_freeze/)默认省略部分打包工具，`--all`可包含它们，但仍不是驱动和系统库快照。

例如使用pip-tools，在已经安装该工具的隔离练习环境中，把实际直接依赖写入requirements.in，再运行：

```bash
python -m piptools compile --generate-hashes --output-file requirements.txt requirements.in
# 前提: requirements.in存在，当前解释器已安装pip-tools；不是本篇自动执行的安装。
# 状态变化: 解析依赖并生成/更新requirements.txt，可能访问包索引。
# 输出模式: 固定版本、来源注释及制品哈希；具体版本取决于环境与解析条件。
```

生成文件供新环境按哈希安装，之后还要`pip check`、最小导入与项目测试。check只看包元数据约束，不能发现所有业务漏依赖。哈希确认下载字节，不证明包没有漏洞。升级比较声明与解析结果；回退同样恢复两者，并在干净环境重建。普通`pip install -r`不自动清掉全部额外包，不能用一个混装环境证明回退完成。[pip-tools说明](https://pip-tools.pypa.io/en/latest/)

如果评论分类器依赖特殊二进制库，先问目标平台有没有对应制品，再选工具。Conda可在自身包生态中管理Python及其他运行库/程序；uv面向Python项目、包和解释器管理，Python包也可以含原生扩展。二者都能隔离项目，uv还可共享缓存并按条件用链接或复制复用文件；共享缓存不等于两个项目共用可写包目录。一次升级影响另一项目通常说明环境边界没有独立，而不是缓存本身不该共享。[uv缓存](https://docs.astral.sh/uv/concepts/cache/)

虚拟环境、容器、驱动仍是不同层：容器镜像可包含用户态系统程序，但宿主架构、内核、驱动与挂载继续影响运行。换镜像下载源也不能创造目标平台缺失的Wheel。Notebook升级后还要核对内核与重启，内存中的旧模块不会随磁盘自动替换。

> [!question] 理解检查
> 开发机清单安装成功，干净环境却缺少程序直接import的包，应该把开发机所有包再freeze一遍吗？

> [!answer]- 展开答案
> 先定位漏声明的直接依赖，把需求补入声明并重新解析、安装、测试。全量快照可能把无关调试工具也带入，不能解释项目真正需要什么。


### 4.2 终端安装成功，为什么Notebook仍找不到包

假设评论分类器的终端用项目.venv，但Notebook还连着旧环境。你在终端安装pandas，改变的是.venv的包目录；单元格由旧进程执行，所以它仍可能报模块缺失。这不是安装自动失效，而是安装者和使用者不一致。

|动作|改变哪个对象|尚未改变什么|
|---|---|---|
|在终端激活.venv|当前Shell的命令查找优先级|已运行的IDE任务与Notebook内核|
|用.venv的Python安装ipykernel|该环境获得执行Notebook的组件|Jupyter菜单未必有独立注册入口|
|注册kernelspec|保存内核启动方式与显示名字|当前Notebook不会因此必然切换|
|在前端选择并启动目标内核|单元格由所选启动方式创建的进程执行|仍需核对实际路径，不能只信标签|
|升级包后重启|重新创建进程，重新导入磁盘内容|不保证Notebook乱序依赖或业务逻辑正确|

**内核规格 (Kernel Specification, kernelspec)** 可以理解为启动说明：它告诉前端如何运行内核，而不是虚拟环境的完整副本。把正确环境注册为可选入口后，再选择它：

```bash
# macOS/Linux；在目标项目，先确认.venv已存在且确为本项目解释器。
.venv/bin/python -m pip install ipykernel
.venv/bin/python -m ipykernel install --user --name review-lab --display-name "Python (review-lab)"
# 副作用：第一条联网并修改目标环境；第二条写用户级内核注册信息。
# 输出模式：安装日志，以及注册成功后kernelspec的位置；本笔记没有执行这两条命令。
# 前提：review-lab尚未用于其他用途；同名注册可能覆盖已有内核规格。
```

Windows把解释器入口换为`.venv\Scripts\python.exe`；不是把POSIX激活命令原样搬到PowerShell。`--name`是内核注册的内部标识，`--display-name`是菜单文字；菜单名字不能证明真实解释器身份。目标环境需要ipykernel，但Jupyter前端可以运行在另一个环境，不必为每个项目重复安装整套JupyterLab。

在前端选中这个内核后，新单元格检查：

```python
import sys
import importlib.metadata

print(sys.executable)
print(importlib.metadata.version("ipykernel"))
# 输出模式：所选内核的Python完整路径，以及环境元数据中的ipykernel版本。
# 结果边界：不是启动Jupyter服务的解释器，也不是菜单名称；未安装时版本查询会抛异常。
```

需要在IPython内核中安装包时可以用：

```ipython
%pip install pandas
# 副作用：用当前内核关联的Python环境安装pandas，可能联网并变更依赖。
# 输出模式：包解析与安装日志；不是普通.py语法，也不是所有Notebook内核通用语法。
```

此处只展示调用方式，不要求为了读懂笔记安装工具。安装后的磁盘版本与已经导入内存的模块可能不同，应保存必要工作、重启内核，再按顺序重新执行。重启会清空变量和内存状态，不会替你删除Notebook文件或输出；乱序执行产生的隐藏依赖仍要通过从头运行检查。不要把某个包的metadata版本当作当前已加载模块对象一定来自该版本的证明。

环境移动或重建后，旧kernelspec可能仍指向失效路径；重新核对实际解释器和注册信息，不能仅把菜单重命名。诊断时对照终端、IDE运行配置与Notebook各自的sys.executable；发现不同先修正入口，不要在多个环境反复安装来掩盖错位。

依据：[IPython内核注册](https://ipython.readthedocs.io/en/stable/install/kernel_install.html)、[IPython魔法命令](https://ipython.readthedocs.io/en/stable/interactive/magics.html#magic-pip)。

> [!question] 两个菜单项都显示Python (review-lab)，是否说明它们等价？注册完成后原单元格中的变量还在，是否说明切换成功？

> [!answer]- 答案
> 都不能。显示名不是唯一身份，应核对内部注册标识与实际sys.executable。注册本身不替换现有进程；变量是否还在也不能替代路径检查。明确选择/重启目标内核，再从头执行才能检查当前会话。


### 4.3 把同一个项目交给另一台机器

评论分类器需要Python、NumPy、Pandas和Requests。开发机安装成功后，把环境目录压缩发给另一台机器仍可能失败：解释器路径、系统架构和二进制文件可能不同。真正需要传递的是项目需求与足够明确的重建条件。

先问接收者的任务。如果他要在另一平台选出能用的组合，就交付需求及兼容条件；如果他在同平台调查“这次实验到底用的哪些Conda制品”，则另保留平台快照。这两份东西不应因为都叫环境文件就混为一谈。


#### 从项目需求到环境文件

Conda把Python本身也作为环境依赖解析；Anaconda、Miniconda、Miniforge是不同发行方式，不要把完整Anaconda安装等同于使用Conda。**频道 (Channel)** 是包来源，影响可用版本与构建；来源策略是重建条件的一部分。

一份手写环境文件可以表达项目意图，而不是复制整个环境目录：

```yaml
# 保存为独立练习项目的environment.yml；不是本机实际安装记录。
name: review-lab
channels:
  - conda-forge
  - nodefaults
dependencies:
  - python=3.12
  - numpy
  - pandas
  - pip
  - pip:
      - requests
# 结果：声明Python主次版本、Conda依赖和后续pip依赖；不是精确版本锁定。
```

这里Python版本只是教学选择，实际项目按兼容条件决定。nodefaults用于环境文件中排除默认频道的回落，不代表它是一个需要下载包的真实频道。pip小节描述Conda阶段之后的安装需求；它不让两个工具变成共享全部状态的同一个求解器。混用后需要调整核心依赖时，优先回到声明在新环境重建，不在旧环境反复覆盖试错。

```bash
# 前提：已安装支持这些命令的Conda，review-lab未被其他任务使用。
conda env create --file environment.yml
conda activate review-lab
python -c "import sys; print(sys.executable)"
conda list
conda deactivate
# 副作用：创建环境并下载/安装依赖；activate/deactivate改变当前Shell环境。
# 输出模式：创建日志、实际解释器路径、包清单。deactivate不删除任何环境。
```

导出前先决定要交给别人什么。下面的命令适用于支持`conda export`及相应格式的版本；先查看`conda --version`与`conda export --help`，不要把在线最新版文档当成本机已安装能力。

```bash
# 前提：review-lab存在，两个输出路径均已核对，不能覆盖未知文件。
conda export --name review-lab --from-history --format=environment-yaml --file=environment-intent.yml
conda export --name review-lab --format=explicit --file=environment-explicit.txt
# 状态变化：生成两份职责不同的文件；--file可能静默覆盖已有文件。
# 输出模式：前者为历史显式需求的YAML，后者带@EXPLICIT及平台包URL。
# 不执行安装，也不证明导出的内容已经在另一台机器验证。
```

|产物|保留的信息|使用边界|
|---|---|---|
|手写environment.yml|项目主动声明的需求、频道与pip小节|需重新解析；宽松范围可能得到不同版本|
|from-history结构化导出|Conda历史中的显式规格|更利于跨平台重新求解，但不是源码分析，不保证穷尽项目需求或所有pip变更|
|explicit导出|特定平台的Conda包URL和构建|用于兼容平台的精确制品重建；不等于系统/驱动或混装pip依赖的完整备份|

`--from-history`不能让explicit变成跨平台意图清单；两种格式的责任不同。explicit可用`conda create --name review-rebuild --file environment-explicit.txt`在独立新环境重建；环境YAML使用`conda env create --file ...`。文件扩展名都可能是txt，Conda规格也不等于pip的requirements语法，不能随便互换消费者。传统`conda env export --from-history`仍常见，按团队实际版本统一命令与产物责任。

导出文件要检查个人prefix、私有频道凭据和pip部分是否完整；提交之前先核对公开范围。精确URL对应的制品仍可能不可访问，换平台也可能不兼容。重建后需要最小导入与项目关键路径检查，不能仅凭导出成功宣布可复现。

环境退役和退出会话是两件事。只有确认目标环境无源码、数据、私有配置或其他使用者，并已保留重建信息后，才考虑`conda env remove --name review-lab`；它删除目标环境内容，不只是取消激活。本笔记只解释命令，不执行清理；Vault资料仍适用废纸篓要求，不能用包管理器删除来替代资料清理流程。

依据：[Conda导出格式](https://docs.conda.io/projects/conda/en/stable/commands/export.html)、[环境管理](https://docs.conda.io/projects/conda/en/stable/user-guide/tasks/manage-environments.html)。

#### 重建失败后，按失败位置找原因

镜像决定下载地址，不决定项目需要什么，也不会创造目标平台缺失的构建。先确认解释器、安装位置与依赖声明，再检查网络和构建日志。**应用二进制接口 (Application Binary Interface, ABI)** 描述已编译组件之间的调用/数据布局约定；包版本看起来已安装，也可能因动态库或ABI不兼容而在导入时失败。

```bash
# 只读取配置来源和频道顺序；输出可能含私有路径/URL，分享前脱敏。
conda config --show-sources
conda config --show channels
# 输出模式：哪些配置文件生效、实际频道及其顺序；不修改镜像或网络设置。
```

`.condarc`中的channels选择频道，default_channels和custom_channels分别描述默认频道地址及自定义频道映射；配置多份时先查来源，别不断追加相互冲突的条目。镜像站提供哪些频道与平台会变化，按其当前帮助页选择整套配置，不把含defaults与仅社区频道两套示例混拼；原有镜像地址不能视为永久可用。具体入口见[TUNA镜像说明](https://mirrors.tuna.tsinghua.edu.cn/help/anaconda/)。

`conda clean -i`清除的是索引缓存，会改变本地缓存状态；它不是每次失败必做的修复，也不提供缺失包。`python -m pip install --verbose 包名`会真正尝试安装而不只是查看日志，使用时先替换包名并确认目标环境。URL直接书写，不要把文档占位符的尖括号当实际命令字符。

|失败现象|应检查的证据|不能直接得出的结论|
|---|---|---|
|安装成功但import失败|sys.executable、pip所属路径、模块来源及完整回溯|一定是没装包|
|No matching distribution|Python/系统/CPU、版本约束、索引内容|一定是镜像网络慢|
|源码编译失败|首个构建错误、编译器、头文件、系统库|重新安装同一命令必会成功|
|已安装但导入动态库失败|实际制品、ABI与加载依赖|pip check通过就能排除|
|超时或证书问题|DNS、代理、证书链、配置来源|关掉证书验证或换更多镜像就是修复|
|无写权限|安装目标是否误指系统Python|应立即sudo pip install|

只保留排错所需类型、域名和脱敏路径，不把令牌或带密码的代理URL复制进公开日志。`pip check`只检查依赖元数据，模块规格可找到也不代表顶层代码能执行；从第一处失败边界继续追踪，不把所有问题都归因于网络。


> [!question] Mac上的explicit清单交给Linux后安装失败，是否只要换镜像？若from-history清单成功重建，是否证明开发机的所有pip包都已恢复？

> [!answer]- 答案
> 都不能。explicit中的平台构建可能不适用于Linux，应回到需求和目标平台重新解析；from-history主要表达Conda历史显式规格，仍须核对pip声明与实际项目调用。镜像是下载来源，不能替代依赖完整性或平台兼容性。


### 4.4 三条证据不一致时，先修哪一条

继续使用评论分类器：终端能找到pandas，IDE却失败。先分别运行身份检查。如果终端指向项目.venv，而IDE指向系统Python，重复安装前先修IDE入口。路径一致后，再检查包元数据与模块规格；这两项仍不等同实际导入成功。


#### 从解释器走到包的查找结果

CPython通常先把源码编译为字节码再执行，不能把Python概括成“完全不编译”。同一主次版本可在多个环境中存在，版本号不足以证明身份。终端的命令查找、实际进程路径、包元数据、模块查找与实际导入分别回答不同问题。

```python
import sys
import site
import platform
import importlib.metadata
import importlib.util

print(sys.executable)
print(platform.python_implementation(), platform.python_version())
print(platform.system(), platform.machine())
print(sys.prefix, sys.base_prefix)
print(site.getsitepackages())
try:
    print(importlib.metadata.version("pandas"))
except importlib.metadata.PackageNotFoundError:
    print("没有找到pandas的发行包元数据")
print(importlib.util.find_spec("pandas"))
# 输出模式：解释器路径、实现/版本、系统/架构、环境/基础前缀、包目录、发行版本及模块规格或None。
# 结果：收集诊断证据，不安装软件，不执行pandas的普通顶层导入。
# 环境与导入钩子异常仍可传播；本段不是隔离运行不可信Python环境的安全工具。
```

`sys.prefix != sys.base_prefix`可用于判断常规venv，但不能推广为识别所有Conda或其他隔离方式的通用判据。site列出的目录也不等于完整sys.path；自定义路径、用户目录和导入器继续影响查找。版本查询使用**发行包名**，find_spec使用**导入名**；例如发行名Pillow对应导入名PIL。

|观察结果|说明什么|下一步|
|---|---|---|
|解释器不属于预期项目|当前进程身份错位|先调整启动入口，再决定安装到哪里|
|元数据存在，find_spec为None|有安装记录不代表模块按此名字可见|核对发行名/导入名、安装内容、路径|
|find_spec返回规格|导入系统能定位该模块|仍要按任务需要检查实际导入，顶层代码可能失败|
|实际导入失败|执行或加载阶段发生错误|保留完整回溯，区分内部依赖、动态库与业务副作用|

`find_spec`不是纯文本搜索，也不是“包已安装”的万能布尔值。对于`pkg.child`会先导入父包pkg；自定义查找器也可能执行代码，因此只诊断可信环境。常见顶层名pandas的规格查询不等于执行pandas本身，但也不证明其依赖可加载。不要批量导入所有未知包来验证一个简单路径问题。

激活命令应与Shell对应。已有环境且来源可信时：

```bash
# macOS/Linux的bash或zsh；当前目录是项目根目录。
source .venv/bin/activate
python -c "import sys; print(sys.executable)"
deactivate
# 状态变化：当前Shell优先查找.venv/bin，退出后恢复激活前状态；不创建或删除环境。
# 输出模式：中间打印项目环境的实际解释器路径。
```

```powershell
# Windows PowerShell；前提：.venv已按项目选定解释器创建。
.\.venv\Scripts\Activate.ps1
python -c "import sys; print(sys.executable)"
deactivate
# 状态变化：只调整当前会话的环境；中间打印.venv对应python.exe路径。
# 若脚本策略阻止激活，可直接调用.\.venv\Scripts\python.exe，不必先放宽系统策略。
```

macOS/Linux可用command -v或which -a看命令候选；Windows可用where.exe看PATH中的候选，已安装旧式Python Launcher时还可用py --list-paths，其可用选项按实际Launcher版本核对。最终仍以程序内部sys.executable为准，不把菜单或提示符当证据。虚拟环境创建会复用已存在目录，不能把重复运行venv当安全重置；更不能对未知目录加--clear。

公开交付记录保留版本、平台、依赖与运行方法；.venv、缓存、Notebook检查点和秘密不当作源码提交。Notebook已保存输出也可能泄露数据和路径，应按公开范围核对。托管Notebook会重置运行环境，仍需保存可重建的依赖与数据入口，不能把暂时可运行等同永久保存。

依据：[venv身份与生命周期](https://docs.python.org/3/library/venv.html)、[模块规格查询](https://docs.python.org/3/library/importlib.html#importlib.util.find_spec)。本节代码用于说明调用与输出模式，未读取当前机器包清单。


> [!question] 诊断显示pandas版本存在，实际import却报另一个库无法加载，可以直接认定pandas没安装吗？

> [!answer]- 答案
> 不可以。安装元数据、模块可定位和加载执行是不同证据。先核对失败回溯涉及的内部依赖或动态库，再检查目标平台和版本组合；重复安装到另一个解释器只会增加混乱。

## 5. 进入远端后，先认识机器和存储

**SSH（Secure Shell）**提供加密的远程终端。成功连接只表示你取得会话，不表示程序、数据、持久盘和 GPU 都已准备好。

```bash
ssh user@host
# user/host替换成获得授权的账户和主机，不在命令中填写密码或私钥正文。
# 状态变化: 成功后进入远端Shell；首次连接须通过可信渠道核对主机指纹再接受。
# 主机指纹意外变化时先核实原因，不关闭校验来强行连接。
```

不默认用 root。连接后执行 Linux 的只读检查：

```bash
pwd
whoami
uname -a
free -h
df -h
lscpu
# 输出模式: 远端路径、用户、内核架构、内存、文件系统空间及CPU信息。
# 边界: 部分命令依赖Linux发行版工具，macOS不一定有同名实现。
```

目录叫 `data` 不代表是持久盘。以平台挂载和生命周期说明为依据，再用文件系统信息、自己可控的小文件保存/恢复测试确认；不要为验证而关停未知实例或触碰他人数据。关机、销毁、换实例的保留规则可能不同。

排错时常用的观察按问题选择，不必一次全部执行：

|问题|工具与输入|能得到什么|
|---|---|---|
|文件在哪里|`find path -type f -name '*.py'`|指定范围的匹配路径；不是全盘乱找|
|哪一行出现错误|`rg -n 'pattern' path`|文件、行号与匹配内容，输出也可能含秘密|
|查看一段文本|`sed -n '1,120p' file`|只读前120行；打印前先确认不含敏感内容|
|磁盘为何满|`df -h` 与 `du -sh path`|前者看文件系统空间，后者看指定目录占用|
|程序是否还在|`ps aux`、Linux常用 `pgrep -af name`|进程身份/参数；参数可能含凭据，不直接贴公开日志|
|资源是否紧张|`top`，或已安装的 `htop`|动态进程/资源观察，不自动解释根因|

`chmod u+x script.sh` 修改执行位，不证明脚本安全。`kill -TERM pid` 请求指定进程结束，可能被处理或忽略；只有核实进程身份并有权限时才用，随后检查是否真正退出。`Ctrl+C` 通常中断终端前台进程组，也不等于关闭云端实例。

管道把前一命令的输出交给下一命令。下面仅处理固定文本，不接触真实日志：

```bash
set -o pipefail
printf 'b\na\n' | sort | uniq -c
# 输出模式: 两行，分别表示a出现1次、b出现1次；前导空格依工具实现而异。
# 结果: pipefail让受支持Shell中的管道在任一阶段非零时返回非零；不会自动退出整个脚本。
```

## 6. GPU 检查：先证明设备可见，再证明程序能计算

“机器有显卡”“系统看见显卡”“当前 Python 可以使用显卡”是三个不同断言。**驱动（Driver）**负责硬件访问；**CUDA** 是 NVIDIA 的计算平台与相关运行支持；PyTorch 还要有兼容后端并在当前进程获得设备访问。

NVIDIA/Linux 环境先查：

```bash
nvidia-smi
# 输出模式: NVIDIA设备、驱动、显存占用及进程等；不存在时先检查平台/驱动/可见性。
# 结果: 只查询；显示的CUDA支持版本不等于当前Python所用PyTorch构建版本。
```

再在目标解释器里检查 PyTorch。下面只做查询，不加载模型或训练：

```python
import sys
import torch

print("python:", sys.executable)
print("torch:", torch.__version__)
print("cuda available:", torch.cuda.is_available())
print("cuda build:", torch.version.cuda)
if torch.cuda.is_available():
    print("device:", torch.cuda.get_device_name(0))
    free_bytes, total_bytes = torch.cuda.mem_get_info()
    print("free GiB:", round(free_bytes / 1024**3, 2))
    print("total GiB:", round(total_bytes / 1024**3, 2))
# 输出模式: 路径/版本/可用性；仅CUDA可用时查询设备和当时空闲/总显存。
# 边界: 空闲显存是瞬时观察，不保证后续请求能分配同样空间。
```

检查顺序为：平台实际分配 → 系统/驱动可见 → 当前解释器 → PyTorch 构建与兼容性 → 最小张量计算 → 完整模型与数据。CUDA 不可用时，Apple GPU 可能走 MPS；不要把它误诊为“电脑没有 GPU”，也不要照搬 NVIDIA 驱动安装。

确有获准的 CUDA 环境时，用一次极小运算检验运行边界，而不是直接开始完整训练：

```python
import torch

if not torch.cuda.is_available():
    print("CUDA不可用：跳过设备运算，不伪装GPU验证通过")
else:
    x = torch.tensor([1.0, 2.0], device="cuda")
    result = (x + 1).cpu().tolist()
    print(result)  # CUDA分支期望输出: [2.0, 3.0]
# 副作用: CUDA分支建立设备上下文并分配极小张量，不下载模型、不训练。
```

成功只证明这次设备访问和小运算，不证明模型能装入显存。模型参数、输入、标签或临时张量设备不一致属于下一层问题，不用改 `reshape` 来修设备。完整训练状态仍按相应 PyTorch 笔记诊断。

> [!question] 理解检查
> `nvidia-smi` 能显示显卡，当前 Python 却报告 CUDA 不可用。为什么不应先删除整个环境？

> [!answer]- 展开答案
> 先保留系统已识别设备的证据，检查解释器、PyTorch构建、可见性和兼容性。删除环境可能破坏可定位的线索，也没有证明驱动或平台问题会因此消失。

## 7. 连接成功以后，权限与费用仍有边界

API Key、Token 和私钥是权限凭据，不是随手打印的普通配置。环境变量是进程接收配置的通道，不是安全保险箱；真实值写在 `export ...` 字面命令中，还可能进入 Shell 历史。

下面假定已通过可信方式注入凭据，**只检查是否存在**，不读出它的内容：

```bash
if test -n "${SERVICE_API_KEY:-}"; then
  echo 'SERVICE_API_KEY is set'
else
  echo 'SERVICE_API_KEY is missing'
fi
unset SERVICE_API_KEY
# 输出模式: 存在/缺失二选一；不打印秘密值。
# 状态变化: unset清除当前Shell变量，后续子进程不再由它继承。
# 边界: 已启动的子进程可能仍持有副本；unset不撤销服务器上的凭据。
```

长期存储用受控凭据库或 Secret 服务；本地 `.env` 即使被忽略仍是明文。把值从存储交给进程、程序读取、最终轮换与撤销是不同动作，不能用一个 `export` 代替完整管理。

上传前逐项检查姓名、联系方式、地址、证件和内部文档；还要检查输出是否重新包含敏感信息。接口重试、并发及流式生成都可能影响用量与账单，不能把客户端取消理解成厂商一定没有计费。

结束运行按顺序：等待重要产物完整写入 → 核对持久目录和必要备份 → 停止相应任务/实例 → 在平台确认实例状态与剩余存储等计费项目。SSH 窗口关了，只说明会话结束；后台进程、实例和磁盘可能仍存在。

> [!question] 理解检查
> 已经 `unset` 密钥并关闭 SSH，是否证明远端程序失去凭据且停止计费？

> [!answer]- 展开答案
> 都不能证明。已启动进程可能持有继承值，服务端凭据需撤销才失效；实例和存储费用需在平台确认。变量、进程、实例和账户是不同状态。

## 8. 用最小记录收尾，下一次才有比较依据

在扩大样本前，先用一个文件、一个请求或能暴露关键问题的短媒体片段跑通合同；30–60秒只是媒体示例量级，不是所有任务必须处理这么多。记录以下六组证据：

- 输入身份与校验信息，敏感原文不进入公开日志。
- 代码提交以及未提交差异、配置与模型制品版本。
- Python、关键包、系统库、驱动、设备和工作目录。
- 实际输出路径、输出结构与验收结果。
- 耗时、资源、可确认的费用范围；没测的项目明确未知。
- 没验证的外部条件，例如尚未测并发、持久恢复或真实厂商限流。

文件缺失先看路径；包无法导入先看解释器；GPU失败先分层；磁盘满先识别确切目录，不能一条宽泛删除命令清空；在线API失败保留脱敏状态码、错误体和请求ID，再判断鉴权、配额或合同。诊断目标是找到**第一个与预期不同的边界**，不是一次执行更多命令。

最后做一次不必租机器的设计练习：假设评论数据不能公开，本机可检查样本，远端需要训练，另有少量脱敏汇总可能送在线API。画出三处数据流，列出本机可先做的步骤、原始/工作/输出/模型目录、Git/解释器/GPU检查、上传与提交限制，以及保存—备份—停止—费用确认顺序。只有数据确实允许离开本机时，远端分支才成立；不是练习写了远端就获得真实上传权限。

### 8.1 算完了没有：先画计时边界再比较快慢

分类结果正确后，同事问“一次预测要多久”。先确定起点：只测模型，还是从读评论文件开始？如果你的数字不包含文件读取，就不能把它称为用户等待的完整时间。

延迟 (Latency) 是一次任务的起点到终点耗时；吞吐量 (Throughput) 是一段观察时间内完成的工作量除以时间。并发能同时推进多个任务，因此吞吐不是任意一次请求延迟的倒数。

先用CPU求和看得见地测一次。`perf_counter`提供适合测间隔的时钟读数，两个读数相减才是耗时：

```python
from time import perf_counter
from statistics import median

for _ in range(2):
    sum(range(10000))  # 预热，不放入下面的5次记录。
times = []
for _ in range(5):
    start = perf_counter()
    total = sum(range(10000))
    times.append(perf_counter() - start)
print(total, len(times), all(t >= 0 for t in times))
# 输出: 49995000 5 True
print(median(times) >= 0)  # 输出: True；具体秒数依机器与当前负载变化。
# 结果: 只测求和，打印不在计时区间；没有测评论服务或GPU。
```

预热 (Warm-up) 把一次性初始化与稳定执行分开；关心冷启动则必须另记首次成本，不能删掉它假装用户不用等待。重复测量报告中位数和波动，不只挑最快一次。这五次只演示采样机制，不是生产性能结论。

把同样写法直接包住CUDA调用时，还有一层问题：CPU常常只负责提交，GPU仍在执行。下面是**手工示意的时间轴，不是真实测量**：

```text
时刻0 ms：CPU提交GPU任务
时刻1 ms：CPU调用返回；如果此时停止计时，只看到提交与调用开销
时刻8 ms：GPU本轮计算完成；需要结果的用户要等到这里
```

这不意味着每个GPU任务都是1或8毫秒，而是说明“返回”和“完成”可能是两个事件。用CPU时钟测CUDA时，通常按如下顺序划定边界：

```text
同步等待先前工作完成 → 记开始时间 → 提交本轮运算
→ 同步等待本轮设备工作完成 → 记结束时间
```

`torch.cuda.synchronize(device)`等待指定CUDA设备所有流的工作完成，不是让GPU更快；共享设备其他工作也会影响测量。无CUDA时不能无条件调用，MPS也不是CUDA。输入搬运放在起点外还是内要明确记录；两种数字测的不是同一件事。固定输入形状、批量、精度、硬件和模型模式，再比较算法或版本。[CUDA同步接口](https://docs.pytorch.org/docs/stable/generated/torch.cuda.synchronize.html)、[Python计时间隔](https://docs.python.org/3.13/library/time.html#time.perf_counter)

> [!question] 理解检查
> 新版本把数据搬到GPU的操作移到计时开始前，数字更小，能否说明端到端请求更快？

> [!answer]- 展开答案
> 不能。测量边界改变了，搬运仍可能占用用户等待时间。需要用相同端到端起止重新比较；若只报告纯设备计算，应明确排除了什么。

## 参考

- [Git diff](https://git-scm.com/docs/git-diff)：不同比较端点；其他变更命令执行前查对应本机帮助。
- [Python venv](https://docs.python.org/3/library/venv.html)：环境与解释器边界。
- [Conda环境管理](https://docs.conda.io/projects/conda/en/latest/user-guide/tasks/manage-environments.html)：创建、激活与环境生命周期。
- [PyTorch安装选择器](https://pytorch.org/get-started/locally/)：以当前平台兼容组合为准，不把旧安装字符串当永久保证。
- [GitHub敏感数据移除](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)：清理历史不能替代撤销已泄漏凭据。

所有机器路径、工具输出及计费规则都依实际平台。本篇命令示例不是本机/远端已经执行成功的日志。
