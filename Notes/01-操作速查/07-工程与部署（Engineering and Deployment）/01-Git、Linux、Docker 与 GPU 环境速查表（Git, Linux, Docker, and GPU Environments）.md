---
title: "Git、Linux、Docker 与 GPU 环境速查表（Git, Linux, Docker, and GPU Environments Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - engineering/environment
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Git 2.x；Linux 常用 GNU/POSIX 工具；Docker Engine/Compose 当前稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-10-11
verified_at: 2026-09-26
---
# Git、Linux、Docker 与 GPU 环境速查表（Git, Linux, Docker, and GPU Environments Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
命令执行前确认目录、目标和副作用；凭据放本地安全存储或环境变量，不写入镜像、日志和仓库。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级依赖后应重新运行示例与测试。
## Python 环境与依赖交付（Python Environments and Dependencies）

先区分三件事：`requirements.in` 或 `pyproject.toml` 表达直接依赖；解析工具选择直接与间接依赖的版本；干净环境安装与测试验证这组依赖是否够用。`pip freeze` 只报告当前已安装包，不替你分析项目需求。

**pip-tools**：安装包 `pip-tools`，导入/模块名 `piptools`；7.x 工作流于 2026-10-11 按官方文档核对。安装命令 `python -m pip install pip-tools` 会修改当前环境。只选团队已有的一套流程，不需要同时安装所有锁定工具。

| 功能（Operation） | 实际写法（Command Usage） | 返回值与状态变化 |
| --- | --- | --- |
| 确认解释器 | `python -c "import sys; print(sys.executable)"` | 当前进程实际解释器路径 |
| 确认 pip 归属 | `python -m pip --version` | pip 版本与安装路径 |
| 创建隔离环境 | `python3 -m venv .venv` | 当前目录生成环境，不更改 IDE 选择 |
| 环境快照 | `python -m pip freeze` | 输出已安装包；不求解锁定结果 |
| 解析直接依赖 | `python -m piptools compile --generate-hashes --output-file requirements.txt requirements.in` | 生成精确版本和制品哈希的安装清单 |
| 按清单安装 | `python -m pip install --require-hashes -r requirements.txt` | 下载、校验并安装；不自动卸载全部额外包 |
| 声明一致性检查 | `python -m pip check` | 检查已安装包的依赖元数据，不测试业务代码 |
| 有目标地升级 | `python -m piptools compile --upgrade-package requests --generate-hashes --output-file requirements.txt requirements.in` | 更新 Requests 的解析选择，相关间接包也可能改变 |

```bash
# 前提: 独立练习项目已保存 requirements.in，内容为 requests>=2.32,<3。
# 在全新目录名 .verify-env 中验证；不要覆盖用途未知的已有环境。
python3 -m venv .verify-env
.verify-env/bin/python -m pip install --require-hashes -r requirements.txt
.verify-env/bin/python -m pip check
.verify-env/bin/python -c "import requests; print(requests.__version__)"
# 输出模式: check 成功显示 No broken requirements found.，随后显示 Requests 版本。
# 副作用: 创建环境并联网安装；还需运行项目测试，不能只看安装成功。
```

这里的 `requirements.txt` 应先由表中解析命令生成。哈希不是漏洞扫描；精确版本不是跨系统兼容承诺。声明和生成结果都应保留，升级后在干净环境验证。细节见 [[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/01-换一台机器仍能运行：文件、Git与GPU环境#4.1 环境能运行，还要能从声明重建|依赖交付完整流程]]。

## Git 日常与恢复（Git Workflow and Recovery）
提交是快照；分支是可移动引用；远端操作前先查看状态和差异。

|功能（Operation）|实际写法（Command / Python Usage）|返回值与状态变化|
|---|---|---|
|状态|`git status --short`|返回工作树/暂存状态|
|差异|`git diff / git diff --staged`|返回未暂存/已暂存差异|
|选择暂存|`git add path`|更新索引|
|提交|`git commit -m 'message'`|创建提交并移动当前分支|
|历史|`git log --oneline --graph --decorate`|返回提交图|
|分支|`git switch -c codex/topic`|创建并切换分支|
|同步|`git fetch origin`|更新远端跟踪引用，不改工作树|
|变基|`git rebase origin/main`|重放提交，冲突时暂停|
|临时保存|`git stash push -u`|保存跟踪及未跟踪改动|
|恢复单文件|`git restore path / --staged path`|恢复工作树或取消暂存|
|找回引用|`git reflog`|返回本地引用移动历史|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。

### 组合示例（Combined Example）
```bash
git status --short
git log -1 --oneline
# 输出取决于当前仓库。
```
## Linux 文件、进程与文本（Linux Files, Processes, and Text）
优先只读检查，再执行移动、权限或进程操作。

|功能（Operation）|实际写法（Command / Python Usage）|返回值与状态变化|
|---|---|---|
|列文件|`ls -lah path`|输出含隐藏项的详细列表|
|查文件|`find path -type f -name '*.py'`|输出匹配路径|
|查文本|`rg -n 'pattern' path`|输出匹配行|
|查看文件|`sed -n '1,120p' file`|输出指定行|
|磁盘空间|`df -h / du -sh path`|输出文件系统/目录用量|
|进程|`ps aux / pgrep -af name`|输出进程信息|
|监控|`top / htop`|交互显示资源|
|终止|`kill -TERM pid`|请求优雅终止，有进程副作用|
|权限|`chmod u+x script.sh`|修改执行位|
|环境变量|`export APP_ENV=dev`|修改当前 shell 及子进程环境|
|管道失败|`set -o pipefail`|任一管道阶段失败时整体失败|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。

### 组合示例（Combined Example）
```bash
printf "b\na\n" | sort | uniq -c
# 期望输出：
#   1 a
#   1 b
```
## Docker、Compose 与 GPU（Containers and GPU）
镜像是只读模板，容器是运行实例，卷保存持久数据。

|功能（Operation）|实际写法（Command / Python Usage）|返回值与状态变化|
|---|---|---|
|构建|`docker build -t app:dev .`|创建镜像|
|运行|`docker run --rm -p 8000:8000 app:dev`|创建并运行容器|
|停止|`docker stop container`|向主进程发送停止信号；容器仍保留|
|重新启动|`docker start container`|启动已停止容器并保留其可写层|
|删除容器|`docker rm container`|删除停止的容器及其可写层，默认不删除命名卷|
|删除镜像|`docker image rm app:dev`|删除未被容器占用的镜像引用|
|环境文件|`docker run --env-file .env app`|注入变量；`.env` 不进 Git|
|绑定挂载|`docker run --mount type=bind,src="$PWD/data",dst=/app/data app`|直接映射主机目录，修改双方可见|
|命名卷|`docker run --mount type=volume,src=app-data,dst=/app/data app`|由 Docker 管理持久数据|
|端口映射|`docker run -p 127.0.0.1:8000:8000 app`|把宿主机 8000 转发到容器 8000，仅绑定本机|
|查看|`docker ps -a / docker images`|输出容器/镜像列表|
|检查对象|`docker inspect container`|返回完整 JSON 配置和运行状态|
|日志|`docker logs -f container`|流式输出日志|
|进入|`docker exec -it container sh`|启动容器内 shell|
|Compose 启动|`docker compose up -d --build`|构建并后台启动服务|
|Compose 状态|`docker compose ps`|输出当前项目服务状态|
|Compose 日志|`docker compose logs -f service`|持续输出指定服务日志|
|Compose 暂停服务|`docker compose stop`|停止服务但保留容器和网络|
|Compose 拆除|`docker compose down`|删除服务容器与网络，默认保留命名卷|
|Compose 连卷删除|`docker compose down -v`|同时删除声明的命名卷，数据不可从容器恢复|
|GPU|`docker run --gpus all image nvidia-smi`|向容器暴露 GPU|
|GPU 检查|`nvidia-smi / torch.cuda.is_available()`|输出驱动状态或布尔值|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。
### 镜像、容器与数据状态（Images, Containers, and Data State）
- **镜像（Image）**：只读文件系统模板；重新构建镜像不会自动替换正在运行的旧容器。
- **容器（Container）**：镜像的运行实例；`stop` 后可再次 `start`，`rm` 会删除容器可写层。
- **命名卷（Named Volume）**：由 Docker 管理，适合数据库等长期数据；`docker compose down` 默认保留，`down -v` 才会删除。
- **绑定挂载（Bind Mount）**：直接映射明确的主机路径，适合开发代码和用户可见文件；主机移动或权限变化会影响容器。
- **主进程（PID 1）**：容器在主进程退出后停止；服务必须以前台方式运行并正确处理终止信号。
### 构建与就绪（Build and Readiness）

- `docker build -t app:demo .` 中的点是构建上下文；`.dockerignore` 与 Git 忽略规则独立。先复制依赖清单、再复制源码有利于复用依赖层缓存。
- `RUN` 在构建时执行，`CMD` 指定容器默认入口，`USER` 决定运行用户，`EXPOSE` 不负责发布宿主端口；多阶段只复制必要产物，仍需兼容运行时与系统库。
- `depends_on: condition: service_healthy` 等待启动时健康条件，不负责运行期业务重试；`pg_isready` 不是业务表和权限测试。
- 完整示例：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用#9. 现成镜像跑通了，怎样交付自己的程序|构建、权限与秘密边界]]；[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用#8. 服务启动了，不代表依赖已经准备好|Compose 探测和就绪]]。

### 发布门禁与回滚（Release Gates and Rollback）

- 检查状态必须明确 passed；失败、跳过、取消和缺失都不能直接放行。Job 的排列顺序不是依赖，GitHub Actions 使用 `needs` 表达必要前置。
- 测试证据绑定具体镜像 digest；测试通过后推进同一产物，不在生产重新构建。配置、数据库与模型/索引版本也要记录。
- 回退镜像不能恢复被删数据或撤销外部通知；数据库迁移保留新旧代码兼容窗口。Compose up 不自动提供灰度、零停机或自动回滚。
- 详细例子：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/05-发布与恢复：让每次变更都有退路#1. 构建成功，只说明拿到了产物|门禁代码]]；[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/05-发布与恢复：让每次变更都有退路#2. 名字没变，不代表运行的内容没变|制品推进与回滚边界]]。

### 网络与服务名（Networking and Service Names）
- **`HOST:CONTAINER`**：`-p 8000:8080` 表示访问宿主机 8000 会转发到容器 8080；应用仍需在容器内监听 `0.0.0.0:8080`。
- **服务间通信**：Compose 服务通过服务名和容器端口访问，例如 `http://api:8000`；容器中的 `localhost` 只代表该容器自身。
- **最小暴露**：数据库等内部服务通常只加入 Compose 网络，不映射到公网；确需本机访问时绑定 `127.0.0.1`。
### Docker Desktop 与命令行对照（Docker Desktop and CLI Mapping）

|功能（Operation）|实际写法（Command Usage）|返回值与状态变化|
|---|---|---|
|查看 Containers 页面|`docker ps -a`|列出运行与停止的容器|
|点击 Start/Stop|`docker start / docker stop`|切换容器运行状态，不删除对象|
|点击 Delete|`docker rm`|删除容器；是否保留数据取决于卷|
|查看 Logs|`docker logs -f`|读取标准输出与错误日志|
|查看 Inspect|`docker inspect`|返回端口、挂载、网络和环境配置|
|查看 Images 页面|`docker image ls`|列出本地镜像|
|查看 Volumes 页面|`docker volume ls`|列出命名卷|

### 最小 Compose 生命周期（Minimal Compose Lifecycle）
```bash
docker compose config
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 app
docker compose down
# 命令会创建或移除容器与网络；具体输出取决于 compose.yaml 和运行环境。
```
### 调试与安全边界（Debugging and Security Boundaries）
- **容器立即退出**：先看 `docker logs` 和 `docker inspect` 的退出码，再确认入口命令、配置文件、权限和依赖服务。
- **端口无法访问**：依次核对容器状态、应用监听地址、容器端口、宿主机映射端口和防火墙。
- **数据“消失”**：检查实际挂载点和卷名；不要在未备份数据库前运行 `down -v`、`volume rm` 或清理命令。
- **镜像更新不生效**：重新构建并重新创建容器；只重启旧容器仍使用旧镜像配置。
- **秘密管理**：不要把密钥写入 Dockerfile、镜像层、Compose 文件或日志；使用未提交的环境文件或秘密管理服务，并限制文件权限。
- **镜像安全**：固定可信基础镜像版本，以非 root 用户运行，减少安装包与开放端口，并在发布前扫描漏洞。
## Kubernetes 服务与排错（Kubernetes Services and Diagnosis）

`kubectl` 是独立客户端，不是 Python 包。以下查询会访问所选集群；先确认 context 和 Namespace，不在不明环境中执行写入或删除。

|功能（Operation）|实际写法（Command Usage）|返回值与状态变化|
|---|---|---|
|确认目标|`kubectl config current-context`|读取本地当前context，不切换集群|
|对象状态|`kubectl -n learning get deployment,pods,service`|列出副本、Pod状态与访问入口|
|首个失败边界|`kubectl -n learning describe pod POD_NAME`|查看调度、镜像、挂载或探针事件；替换实际Pod名|
|服务实际后端|`kubectl -n learning get endpointslices -l kubernetes.io/service-name=recall-web`|查看Service关联端点；还需检查就绪条件|
|上一实例日志|`kubectl -n learning logs POD_NAME --previous`|读取可用的前一次容器日志，可能不存在|
|更新进展|`kubectl -n learning rollout status deployment/recall-web --timeout=60s`|等待完成或超时，不自动回滚|

Startup 保护慢初始化，Readiness 控制是否接服务流量，Liveness 判断是否需重启；探针不检查答案质量。Service selector 必须匹配 Pod 标签，Service port 与容器 targetPort 不要混淆。Secret 编码不是加密；PVC 持久化不是备份。

```yaml
# 仅滚动策略片段，需嵌入Deployment spec，不单独执行。
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxSurge: 1
    maxUnavailable: 0
# 状态目标：先增加新副本再缩旧副本；额外GPU不足时可能卡住。
# 终止中的旧副本也可能暂时占资源，不能把该配置当绝对峰值资源上限。
```

完整清单与推演：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/02-Kubernetes：让副本、流量与更新持续协调|Kubernetes 部署、存储、探针与GPU调度]]。

## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，确认数据、损失和指标链路正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：冻结随机行为、关闭梯度、统一预处理并验证输出 schema。
- **性能（Performance）**：先测量数据加载、计算、通信与后处理，再针对瓶颈优化。
- **上线（Production）**：增加输入校验、超时、批处理、监控、回滚和隐私保护。
## 常见错误与排查（Common Errors and Troubleshooting）
- **维度错误**：记录每个关键张量的 `shape/dtype/device`，按模块契约逐层核对。
- **训练不稳定**：检查输入归一化、标签范围、损失配对、学习率、梯度范数和 NaN/Inf。
- **指标虚高**：排查数据泄漏、重复样本、错误划分、阈值选择和只看单一平均指标。
- **推理漂移**：确保训练与服务使用同一 tokenizer、类别表、归一化统计和模型版本。
- **资源泄漏**：及时关闭文件、图像、客户端与进程；长任务持续观察 CPU/GPU/内存。
- **版本漂移**：固定主要依赖并以官方迁移说明处理弃用，不静默忽略警告。
## 相关详细笔记（Detailed Notes）
- [[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/01-换一台机器仍能运行：文件、Git与GPU环境#4. 路径对了，还要确认谁在执行 Python|Python环境与重建]]
- [[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/00-可复现工程与验证知识笔记|01-Git、Linux 与 GPU 工程环境（Git, Linux, and GPU Environments）]]
- [[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|Docker Desktop、容器、存储、网络与 Compose]]
## 用差异定位回归（Regression Diagnosis）

`git diff -- path` 比较工作区与暂存区，`git diff --cached -- path` 比较暂存区与 HEAD；二者不展示未跟踪文件正文。`git log --oneline -- path` 帮助找到影响此路径的提交，但“改过这里”不是故障证据。先固定输入、预期和环境，再用最小复现验证，最后保留回归测试；不要为诊断直接丢弃未提交工作。

详细学习：[[Notes/软件工程（Software Engineering）/工程基础与测试（Engineering Foundations and Testing）/工程起步与可复现执行/01-换一台机器仍能运行：文件、Git与GPU环境#3. 先固定“跑的是哪份代码”：Git 的三个位置|Git 差异、运行环境与回归证据]]。

## 官方参考（Official References）
- [Docker Compose 参考](https://docs.docker.com/compose/compose-file/)
- [pip-tools 官方文档](https://pip-tools.readthedocs.io/en/stable/)
- [pip freeze 官方文档](https://pip.pypa.io/en/stable/cli/pip_freeze/)
