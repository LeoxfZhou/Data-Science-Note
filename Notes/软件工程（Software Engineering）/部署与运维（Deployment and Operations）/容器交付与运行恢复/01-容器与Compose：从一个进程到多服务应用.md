---
title: 容器与Compose：从一个进程到多服务应用
status: approved_new_library
created: 2026-10-15
---
# 容器与Compose：从一个进程到多服务应用

概念整理与跨讲定位：[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/00-交付安全与运行恢复知识笔记|00-交付安全与运行恢复知识笔记]]。本讲保留逐步推演与具体接口示例。

## 先解决“换台机器为什么不能运行”

你写好了一个资料查询服务：Python程序接收问题，数据库保存资料，Redis保存临时状态。在自己电脑上运行正常，把源码发给同事，却可能出现三个不同问题：Python包版本不同、缺少系统动态库、数据库地址还是你电脑上的地址。

只复制源码没有交付完整运行条件。但把整台电脑复制给同事也不合适：里面有无关软件、个人文件和密码。我们需要把**应用需要的运行文件**整理成可重复使用的产物，同时让**每次运行产生的数据和环境配置**有明确归属。

本篇沿这个问题逐步走：先运行一个小服务，观察进程、端口和数据在哪里；再把几个服务连起来；最后把自己的程序构建成可以交付的镜像。你只需会打开终端、切换目录，知道HTTP服务会监听一个端口，不必先掌握Linux内核原理。

## 1. 先把模板和这一次运行分开

**镜像（Image）**是应用文件和启动配置的只读模板。**容器（Container）**是根据镜像创建的运行实例：有自己的进程、文件系统视图和运行配置。同一镜像可以启动两个容器，两次运行不会因此共用所有内存和临时文件。

比如同事和你都用同一份服务镜像：程序文件可以相同，但你们运行时连接哪个数据库、使用哪个密钥、产生什么上传文件，仍由各自运行环境决定。镜像解决了一部分环境差异，不自动解决这些配置和状态问题。

这里也能区分三个容易混淆的工具：Python虚拟环境主要隔离解释器入口和Python包；容器进一步组织用户空间的程序、系统库及隔离视图；虚拟机则有自己的操作系统内核。Linux容器仍需要Linux内核，macOS上的Docker Desktop通常借助受管理的Linux虚拟机提供该环境。CPU架构、驱动和设备也不是镜像凭空提供的。

所以“同一镜像”不是“任意电脑保证运行”。在带GPU的服务中，容器里的框架仍需与运行平台的驱动和设备支持兼容。

### 谁真正执行你的命令

终端里的`docker`是命令行客户端（CLI），负责把请求发给后台的Docker Engine。Engine管理镜像、容器、网络和卷。Docker Desktop提供本地使用这些组件的环境和界面；镜像仓库（Registry）则负责保存和分发镜像，不是运行你的服务的那台机器。

先做只读检查，不急着拉镜像：

```bash
docker version
# 输出模式：Client描述客户端；Server描述当前连接的Engine。
docker info
# 输出模式：Engine信息；连接失败说明还不能创建容器。
docker compose version
# 输出模式：Compose客户端插件版本；它也不证明业务服务健康。
```

如果`docker --version`能输出版本，但`docker info`连接失败，先检查Engine是否启动、当前客户端是否指向正确环境。CLI装好了，不代表后台执行者已经就绪；也不要因此先重装业务程序。

> [!question] 理解检查
> 两个人使用同一镜像，一个能连数据库、另一个不能。为什么不能立即断言镜像损坏？

> [!answer]- 参考答案
> 镜像只固定部分运行文件。数据库地址、网络、身份凭据和挂载配置可能不同；先定位失败在进程启动、网络连接还是授权阶段，再判断镜像问题。

## 2. 打印完就退出，为什么也是成功

先让容器只完成一件事：打印安装说明。

```bash
docker run --name cteacher-hello hello-world
# 输入：hello-world镜像；--name给本次实例一个方便查询的名字。
# 状态变化：镜像缺失时可能联网拉取；创建新容器，启动其主进程。
# 输出模式：安装说明；程序打印完成后结束，不持续提供服务。
```

`run`创建新实例，不是反复唤醒同一个实例。同名对象已存在时，应先检查它的用途，不为了重跑例子自动删除。

接着看三个不同证据：

```bash
docker ps
# 输出模式：仅运行中的容器，通常看不到已经结束的hello-world。
docker ps -a
# 输出模式：含停止的容器；正常完成时cteacher-hello显示Exited (0)。
docker logs cteacher-hello
# 输出模式：已记录的标准输出/错误；读取日志不会重新执行程序。
```

容器围绕主进程的生命周期运行。程序打印完退出，容器也停止；它不是需要永远“开机”的完整电脑。`Created`表示创建后尚未启动，`Running`表示主进程正在运行，`Exited`表示进程已结束。退出码0通常表示程序正常完成；非零退出需要结合日志和终止原因判断。

`Restarting`表示重启策略在反复拉起进程；`Healthy/Unhealthy`是额外健康检查的结果。进程存在和健康检查通过不是同一条证据。

对于持续服务，主进程应保持前台运行并正确处理终止信号。`-d`只是让Docker客户端不一直占着你的终端，不能让一个已经结束的业务进程继续活着。

## 3. 进程运行了，浏览器怎样找到它

现在把一次性打印换成Nginx，它是接收HTTP请求并提供网页等内容的软件。容器内Nginx默认监听80端口，但浏览器访问的是宿主电脑的地址，需要一条转发入口。

```bash
docker run --name cteacher-web -d -p 127.0.0.1:8080:80 nginx:alpine
# -d：后台运行；成功时打印容器ID，不给出固定ID。
# -p：宿主回环地址的8080转发到容器80；仅供本机访问。
# 副作用：可能下载镜像，创建容器并占用宿主8080端口。
```

这条访问链是：浏览器请求`http://127.0.0.1:8080` → Docker发布的宿主入口8080 → 容器内80 → Nginx。**端口发布（Port Publishing）**改变访问路径，不负责启动应用、给文件持久化或自动配置HTTPS。

如果8080被占用，可以选择另一个宿主端口，但容器里的Nginx仍监听80。所以`8081:80`改变入口，`8081:81`则把请求送往另一个容器端口；那里没有应用监听就不会得到网页。

```bash
docker port cteacher-web
# 期望模式：80/tcp映射到127.0.0.1:8080。
docker inspect --format '{{.Name}} {{.State.Status}}' cteacher-web
# 期望输出（容器仍运行时）：/cteacher-web running
docker logs --tail=30 cteacher-web
# 输出模式：最近日志；是否有访问记录取决于实际请求。
lsof -nP -iTCP:8080 -sTCP:LISTEN
# 输出模式：宿主端口监听者；只读，不停止占用者。
```

自己的HTTP程序还必须监听容器网络可访问的地址。若只在容器内回环地址监听，即使发布端口也未必能从外部连接；常见服务会监听容器内`0.0.0.0`。这和宿主发布到`127.0.0.1`不冲突：一个决定容器内接收范围，一个限制宿主入口。

> [!question] 理解检查
> 把宿主8080换成8081后，为什么既不需要改Nginx文件，也不应顺手把右边80改成81？

> [!answer]- 参考答案
> 改的是宿主入口，容器应用仍在80监听。转发必须指向真实监听点；端口数字相同不是要求，访问链能对上才是要求。

## 4. 停止同一实例和重新创建实例不是一回事

服务升级前，先弄清数据归谁。镜像是只读模板，程序运行时新增的文件通常写入该容器的**可写层（Writable Layer）**，除非对应路径已经挂到其他存储。

```bash
docker stop cteacher-web
# 状态变化：请求主进程停止，容器配置和可写层仍保留。
docker start cteacher-web
# 状态变化：启动原有实例，不按新镜像创建另一个实例。
```

停止会结束进程；再次启动并不恢复原进程的内存。默认停止信号通常为`SIGTERM`，应用可利用等待期收尾，超过期限则可能被强制终止；镜像或启动配置可以改变停止信号。文件是否已正确持久化仍取决于应用，不能把“卷还在”当作事务已经提交。[Docker停止语义](https://docs.docker.com/reference/cli/docker/container/stop/)。

因此，普通停止再启动通常不会丢掉可写层里的文件；删除容器后再用同一镜像创建新容器，则不能从镜像恢复那些运行时新增文件。应用自己启动时清空目录、使用内存数据库或写错路径，也可能造成数据消失，不能全归因于Docker。

删除命令只作为辨认风险的例子，不是本篇要求现在执行的步骤：

```bash
# 仅当已确认这就是不含唯一数据的教学容器，并且它已停止，才考虑执行：
docker rm cteacher-web
# 状态变化：删除此容器及其可写层；不等于删除nginx镜像。
# 删除前应检查挂载和实际写入路径；本笔记没有执行该命令。
```

一个实用判断是：准备删除的到底是进程实例，还是数据本身？“镜像还在”只能重建原始程序，不等于保存了数据库和上传文件。

## 5. 让数据的寿命超过容器

现在让服务的程序可替换，但资料必须保留。**挂载（Mount）**把一块存储接到容器内某个路径。应用仍按文件路径读写，例如`/data`；但这个路径背后不再一定是容器可写层。

常见选择有三个，区别是数据由谁管理、活多久：

- 命名卷（Named Volume）：Docker管理的独立存储，有稳定名称，容器重建后可再次挂载；适合数据库状态。
- 绑定挂载（Bind Mount）：直接使用明确的宿主路径；适合开发源码和配置，但容器可能修改宿主文件，也依赖宿主目录位置与权限。
- tmpfs：内存中的临时挂载，适合不需要持久化的临时数据；停止后不能依靠它恢复。

最容易弄错的不是卷名字，而是**应用是否真的写到挂载点**。给`/data`挂卷，应用却把数据库写到`/app/db`，后者仍可能跟着容器删除。

```bash
# 参数片段示意，不是独立命令；应附加到对应docker run调用。
# --mount type=volume,src=app-data,dst=/data
# 结果：容器/data对应名为app-data的卷。
# --mount type=bind,src=/absolute/demo-data,dst=/data,readonly
# 结果：宿主已有教学目录只读映射为/data；真实路径必须先确认。
```

只读绑定能限制容器通过该挂载修改文件，但不自动解决整个应用的权限问题。用户标识（User ID，UID）和组标识（Group ID，GID）是系统判断文件权限时使用的数字身份；用户名相同，不代表数字身份相同。容器运行用户的UID/GID与挂载权限也要匹配，遇到`Permission denied`先查路径、用户和权限，不直接改成root。

### 跟踪同一份文件：它究竟属于哪个对象

假设镜像中没有`receipt.txt`，应用把文本`order-17`写入`/data/receipt.txt`，写入已成功完成。下面比较三种部署选择；各行是独立情境，属于状态推演，不是执行记录。为看清存储寿命，先假设应用启动时不会自行删除或覆盖该文件。

| 后续动作 | `/data`没有挂载 | `/data`挂载命名卷`app-data` |
|---|---|---|
| 停止后再启动原容器 | 原可写层还在，仍能读到`order-17` | 原卷还在且挂载不变，仍能读到`order-17` |
| 删除原容器，再从同一镜像创建新容器 | 新可写层没有这次写入，文件不在 | 若原卷保留且重新挂到`/data`，仍能读到`order-17` |
| 新容器改挂一个空卷`app-data-v2` | 此时已经改变为使用卷，应按右列判断 | 当前路径看不到原文件；原`app-data`中的文件可能仍完好 |

顺着第二行推导：镜像只能提供初始文件，旧容器的运行时写入没有反向写回镜像；命名卷则把文件保存在独立对象里，因此新容器要找回文件，需要重新建立“这个卷→这个路径”的挂载关系。第三行进一步说明，**读不到不等于已经删除**：先查当前挂载指向哪里，再判断数据是否丢失，不急于创建或覆盖数据。

这里的`app-data`代表实际卷身份。Compose下实际名称可能带项目名前缀；更换项目名后，配置中同样的短名未必指向同一个卷。另一个边界是：非空卷挂到已有目录时会遮住该目录原有内容；空卷默认还可能接收镜像目标目录的初始文件。上表特意假设镜像中不存在`receipt.txt`，避免把初始文件误认成恢复的业务数据。[Docker卷生命周期与挂载说明](https://docs.docker.com/engine/storage/volumes/)。

卷仍然不是备份。程序把正确数据覆盖为错误数据、卷被误删或磁盘故障时，独立于容器也救不了数据。备份要另存可恢复副本，并实际演练恢复。

> [!question] 理解检查
> 重建服务后文件不见了，但命名卷还存在。下一步为什么应检查“写入路径与挂载点”，而不是立即重新拉镜像？

> [!answer]- 参考答案
> 应用可能从没写进该卷，或新容器挂了另一个卷/另一个路径。镜像只提供原始程序，不能补回写在旧可写层里的文件。

## 6. API说localhost，究竟指谁

单服务能访问以后，我们把数据库放进另一个容器。API中的`localhost`指API自己的网络视图，不是数据库容器，也不是你的宿主电脑。把数据库地址写成`localhost:5432`，相当于在API自己这里找数据库。

应让两个服务加入同一合适网络，通过服务名和容器端口通信。例如Compose网络中，数据库服务名为`db`，API使用`db:5432`。这种容器间访问通常不需要先把数据库端口发布到宿主。

这里有两条独立访问链：用户从宿主入口进入API；API在内部网络访问数据库。不要为了第二条链随意把数据库暴露到外部网络。容器IP重建后可能变化，也不应把它当长期配置。

Docker Desktop访问宿主服务常用`host.docker.internal`；普通Linux环境要核对实际网络支持，不能把这个名字当所有环境都成立的协议。更重要的是先画清调用方和被调用方分别在哪个网络视图里。

到这里，我们已经知道实例、端口、数据和依赖的职责。下一步才需要Compose：把这些创建条件写成一份能重复读取的应用声明，而不是每次手工回忆一长串命令。

## 7. 不再手工记住每个容器：用Compose声明应用

**Docker Compose**读取YAML文件，把服务、网络与卷作为同一个应用管理。它接收的是“希望如何运行”的声明，不是一个已经运行的程序。执行`up`时才按配置拉取或构建镜像、准备资源并启动相应实例。

先用Nginx和Redis搭一个小实验。两者分别证明网络入口和数据持久化；这里的Nginx没有业务代码调用Redis，因此不能把“两个都启动了”当作完整RAG集成通过。

在一个只用于本练习的目录保存`compose.yaml`：

```yaml
services:
  web:
    image: nginx:alpine
    ports:
      - "127.0.0.1:8081:80"  # 避开前面单容器的8080，只供本机访问。
    depends_on:
      - cache                # 只表达启动顺序，本例web不真正使用cache。
  cache:
    image: redis:7-alpine
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redis_data:/data
volumes:
  redis_data: {}
# 状态目标：两个服务、项目默认网络、一个命名卷；并非已创建结果。
```

`services`里的名字是应用内的服务标识；`image`选择模板，`ports`发布入口，`command`覆盖镜像默认命令。本例开启Redis的追加日志持久化，数据写入`/data`，而该路径挂到了命名卷。

两处`volumes`并不重复：顶层声明资源，服务内声明“谁使用它、挂到哪里”。实际卷名通常带项目名前缀；更换项目名或目录后，如果创建了新卷，看到空数据库并不代表旧卷被删除。生产数据不能靠猜卷名认领。

在同一练习目录执行下面命令才会操作这个项目：

```bash
docker compose config --quiet
# 期望：配置有效时退出码0；不创建容器。普通config可能展开秘密，勿公开输出。
docker compose up -d
# 副作用：可能联网下载，创建或协调容器、网络和卷；后台运行。
docker compose ps
# 输出模式：web/cache状态及web的8081->80映射。
docker compose logs --tail=100
# 输出模式：各服务最近日志；具体内容取决于实际启动结果。
docker compose exec -T cache redis-cli SET cteacher:key persisted
# 期望输出：OK；只向本教学Redis写测试键。
docker compose exec -T cache redis-cli GET cteacher:key
# 期望输出：persisted。
```

`exec`在已有运行容器内执行命令；`-T`不分配伪终端，适合这类批量命令；`redis-cli`是镜像里的Redis客户端。若启动尚未完成，先查状态与日志，不能把预期输出写成实际成功。

再用`docker compose exec -T web getent hosts cache`检查服务名解析，预期得到地址与名称。若该镜像没有`getent`，是诊断工具缺失，不直接证明DNS失效；可用`docker network ls`找到本项目网络，再用`docker network inspect 精确网络名`检查成员。网络成员检查也不等于已经验证实际业务连接。

### 修改配置以后，为什么start不够

`stop`停止已有容器中的主进程，`start`重新启动同一组容器对象；`up -d`读取当前声明，必要时创建或重建。修改端口后只执行`start`，并没有要求重新创建端口配置。

下面的生命周期练习只能针对自己的教学项目，不能在未知生产目录执行：

```bash
docker compose stop
docker compose start
docker compose exec -T cache redis-cli GET cteacher:key
# 期望输出：persisted；停止/启动仍使用原有实例与卷。
docker compose down
# 副作用：停止并删除本项目服务容器及非external网络；默认保留命名卷。
docker compose up -d
docker compose exec -T cache redis-cli GET cteacher:key
# 在同一项目、同一卷且正常持久化前提下，期望输出：persisted。
```

`down -v`还会移除声明的非external命名卷及附着的匿名卷，不是普通收尾。被声明为`external`的卷和网络不由`down`删除。匿名卷即使被普通`down`保留下来，也没有稳定名称供下次`up`自动重用；需要稳定恢复时明确使用命名卷或绑定路径。[命令删除范围](https://docs.docker.com/reference/cli/docker/compose/down/)应在操作前核对。

> [!question] 理解检查
> 修改端口后start没有变化，改用up又发现数据为空。为什么应分别检查容器配置和项目卷身份？

> [!answer]- 参考答案
> start复用旧配置；up才可能重建。数据是否保留取决于新实例是否挂到原来的卷、路径是否正确，而不是是否使用了同一个镜像标签。

### 从两个服务扩大到Dify：页面正常为什么仍可能无法检索

把刚才的Web与缓存例子换成自托管知识问答平台。用户上传一份虚构政策后，页面提示上传成功，但知识库一直显示处理中。上传只证明某个入口收到了文件，尚不能证明后台已解析、嵌入并发布索引。沿任务流检查比反复刷新页面更有效。

|职责层|接收与产生什么|当前现象应检查什么|
|---|---|---|
|入口与Web|浏览器请求、页面和反向代理|入口地址、端口、代理与静态资源|
|API与关系数据库|身份、应用配置、文档任务及持久元数据|请求是否成功登记、业务错误、迁移及权限|
|队列与Worker|待处理任务→解析、切块、嵌入和状态更新|是否入队、积压、第一条失败及重试状态|
|模型接入与插件运行层|文本/消息→向量或生成结果|实际调用方、端点、凭据、模型与输出类型|
|向量存储|块身份与向量→候选|写入与查询配置、版本及过滤条件|
|代码隔离与外部请求代理|受限代码/网络请求→结果或拒绝|允许范围与失败日志；隔离不是内容正确性证明|

这是职责图谱，不是固定服务清单。具体部署可能采用PostgreSQL等关系存储、Redis队列/缓存，以及不同向量后端；服务名、默认组件和启动依赖随版本变化，以锁定版本的Compose文件为准。Worker需要继续调用嵌入服务：聊天模型能响应，仍不能证明嵌入模型可用。API日志没有错误，也不表示异步任务成功。

假设Ollama在Mac宿主机，平台在Docker Desktop容器中。宿主终端的`localhost:11434`与容器自己的同名地址不是同一个目标；容器可按Desktop环境使用`host.docker.internal:11434`。先找出真正发请求的是API、Worker还是插件组件，再从它的网络环境检查DNS、监听、防火墙与协议，不能只测宿主终端。也不要为连通性直接扩大到公网监听；生成、嵌入、OCR和插件均须检查数据外发与权限。

平台启动前先确认发行版本、配置模板、密钥和挂载，再在该版本的Compose目录理解以下调用。这里只展示用法，未启动真实平台：

```bash
docker compose config --quiet
# 结果：校验合并后的配置；成功通常不输出正文，不验证模型可用。
docker compose pull
# 副作用：按配置访问镜像仓库并下载，占用磁盘。
docker compose up -d
# 副作用：创建或更新服务；命令完成不等于知识库已可用。
docker compose ps --all
docker compose logs --tail=100
# 输出模式：服务状态与近期日志；按任务身份追查首次错误，日志须脱敏。
docker compose stop
# 副作用：停止本项目容器，保留容器与挂载数据，不恢复进程内存。
```

不同服务的预期终态不同：持续服务应存活并满足就绪条件，一次性初始化任务成功退出可能是正常完成，不能见到Exited就全部重启。官方当前部署说明也区分这两种情况；具体初始化任务仍按目标版本核对。[Dify部署与升级入口](https://docs.dify.ai/en/self-host/deploy/quick-start/docker-compose)。

停止后镜像和数据仍占磁盘是正常保留；前节的`down`/`down -v`区别同样适用，手工删除绑定的`volumes`目录也可能丢失唯一数据。升级前保存可恢复的数据和配置，核对迁移说明；改向量后端名称不会自动搬迁旧索引。`.env`、管理员密码与Provider密钥保持私有，备份存在还需确认能恢复。自托管增加控制与维护责任，调用云模型或插件时仍可能外发数据，不等于离线或天然安全。

### Coze Studio：主页打开后，还缺哪一步

仍使用虚构海星咖啡资料，假设要把会员编号问答放在自己的机器上。选择Coze Studio后，先搭好平台，再配置模型和知识能力；这与在云端工作空间里直接选择已提供的模型不同。下面保留官方macOS/Linux快速入口，展示调用与副作用，不是本机实测记录。需要已有Docker及Compose、运行中的Docker服务、网络和独立实验目录；生产部署先锁定版本、核对其配置与Makefile，不直接追随移动中的main分支。

```bash
git clone https://github.com/coze-dev/coze-studio.git
# 状态变化：联网下载源码到新coze-studio目录；已有同名目录时不要覆盖。
cd coze-studio
make web
# 状态变化：运行该仓库定义的任务，可能拉取/构建镜像并创建、启动服务。
# 输出模式：构建及容器日志；命令返回或Started字样不是知识问答验收。
```

[官方仓库的快速开始与配置入口](https://github.com/coze-dev/coze-studio)当前列出注册、管理端模型配置和访问平台的步骤；管理端配置模型的入口注明镜像版本至少0.5.0。实际地址、端口和配置方式仍跟随目标发行版，不能把新管理页面套到旧部署。模型配置必须在构建可用的Agent/工作流之前完成，不必误解成平台主页启动前已经验证了模型请求。

|观察到的中间状态|能说明什么|下一步验证|
|---|---|---|
|浏览器能打开主页|前端和入口路径至少部分可用|账号与资源权限是否正确|
|能创建Agent但没有可选模型|平台对象可建立，不代表生成能力已配置|模型供应商、端点、凭据和模型配置|
|普通问候能回答|一次生成请求走通|上传资料的解析、嵌入、索引与检索路径|
|检索返回会员HX|有候选返回，尚未证明最终回答使用了它|实际上下文、引用和无依据问题的处理|

上传、光学字符识别（Optical Character Recognition, OCR）、对象存储和插件可能需要额外组件或第三方凭据，逐项按启用功能检查。不要用开放全部网络、关闭鉴权或反复重建卷来修复缺配置。

公开服务前要分清风险对应的入口：开放注册决定谁能进入；代码节点的Python环境决定能执行什么；监听地址决定网络可达范围；SSRF涉及服务器替调用者访问哪些地址；横向越权涉及A用户能否读取或修改B用户资源。仅隐藏页面不能替代服务端资源授权，仅部署在容器里也不能证明代码与网络已隔离。按实际功能实施网络限制、最小执行权限、资源归属检查及密钥保护，不能把这一清单当作已完成安全审计。

把云端流程迁到Studio时，应比较模型ID、知识库、插件、节点类型、发布渠道、身份系统和API字段。云端可用的内置资源不一定在本地已安装或已授权；界面相似不意味着能力完全相同。

> [!question] 理解检查
> 主页和普通问候都正常，但上传政策后一直无法检索。此时应先重新安装平台吗？

> [!answer]- 参考答案
> 不应先重装。普通问候只验证生成路径；先沿上传、解析、嵌入、索引和检索的任务状态与日志定位失败，检查相应组件及凭据。保留原数据和错误证据。

## 8. 服务启动了，不代表依赖已经准备好

回到真正的API与数据库：数据库进程可能已经存在，但还在初始化。仅让数据库先启动，不能保证API随后能执行SQL。

**健康检查（Health Check）**是定期执行指定命令并记录结果。检查什么，就只能证明什么。Compose的`service_healthy`可以把依赖的健康状态作为启动门槛；应用运行后的连接丢失、重试和降级仍是另一回事。

先看一个配置片段，稍后第9节会构建其中的`cteacher-api:demo`：

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_USER: app
      POSTGRES_DB: app
      POSTGRES_PASSWORD: ${DEMO_DB_PASSWORD:?provide password securely}
    volumes:
      - db_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB"]
      interval: 5s
      timeout: 3s
      retries: 5
      start_period: 20s
  api:
    image: cteacher-api:demo
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "127.0.0.1:8082:8000"
volumes:
  db_data: {}
# 前提：已构建教学API镜像，并通过安全方式提供本地教学密码。
# 状态目标：等待db健康条件，再启动api；数据库没有发布宿主端口。
```

`interval`控制检查间隔，`timeout`限制一次等待，`retries`控制连续失败判定，`start_period`给初始化宽限。`$$`保留美元符号给容器内Shell展开，而不在宿主提前替换。

`pg_isready`判断服务器是否接受连接，不证明密码正确、所需表存在或事务可以提交。第9节的教学API也不实际查询数据库，所以这个组合只演示启动门槛，不能伪称数据库业务验收。

运行时还要区分**存活（Liveness）**和**就绪（Readiness）**：前者问进程是否还能推进，后者问现在是否适合接业务流量。临时断开远端数据库，重启所有API并不能修好数据库；把全部依赖都当存活条件，反而可能引发连锁重启。不要让探测写业务数据或每几秒跑一次昂贵生成。

普通Compose健康状态变成unhealthy，不自动等于按重启策略重启容器；重启策略主要响应进程退出。`depends_on`也不是请求级恢复器。详见[启动依赖说明](https://docs.docker.com/compose/how-tos/startup-order/)；新旧版本并行时，数据库迁移应作为受控步骤，而非每个副本启动时争抢改表。

> [!question] 理解检查
> API启动时数据库健康，一小时后数据库故障，为什么不应只等Compose“重新健康”来恢复业务？

> [!answer]- 参考答案
> 启动门槛不管理之后每个请求。应用仍需超时、安全重试、就绪或降级策略，并观察数据库是否真正恢复业务能力。

## 9. 现成镜像跑通了，怎样交付自己的程序

前面的Nginx与Redis来自现成镜像。自己的源码需要一份构建配方，即**Dockerfile**。构建产生镜像；启动镜像中的默认命令才产生服务。这两个时间点不要混在一起。

先准备一个只用标准库的`app.py`。它的职责仅是根据路径返回JSON，方便检查启动、监听与响应，不是生产Web服务器。

```python
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        ok = self.path == "/healthz"
        body = b'{"status":"ok"}' if ok else b'{"error":"not_found"}'
        self.send_response(200 if ok else 404)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
# 副作用：直接运行时常驻监听8000；本段不连接模型或数据库。
# 期望响应：GET /healthz -> 200及{"status":"ok"}；其他路径 -> 404。
```

在独立练习目录放这份文件、`Dockerfile`、`.dockerignore`和`requirements.txt`。后者当前只需注释`# 本例只使用Python标准库`；真实项目换成经过测试的依赖锁定结果。

**构建上下文（Build Context）**是构建器可读取的输入文件集合。`docker build ... .`末尾的点表示当前目录，不是整台电脑。不要把Vault或主目录作为本练习上下文。

```dockerfile
FROM python:3.12-slim-bookworm AS builder
WORKDIR /build
RUN python -m venv /opt/venv
COPY requirements.txt ./requirements.txt
RUN /opt/venv/bin/pip install --no-cache-dir -r requirements.txt

FROM python:3.12-slim-bookworm AS runtime
ENV PATH="/opt/venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY --from=builder /opt/venv /opt/venv
COPY app.py ./app.py
USER 10001:10001
EXPOSE 8000
CMD ["python", "app.py"]
# 结果：构建产出运行镜像，不启动HTTP服务。
```

顺着数据走：`FROM`选择基础环境；`WORKDIR`确定工作目录；`COPY`从构建输入复制文件；`RUN`在构建时执行安装。先复制较少变化的依赖清单，再复制源码，更有机会复用依赖构建缓存。

第二个`FROM`开始独立阶段，`COPY --from=builder`只取需要的产物。这叫**多阶段构建（Multi-stage Build）**。当前纯标准库例子用单阶段也能实现，不能宣称这样必定更小；它演示的是构建环境与运行产物的交接。[多阶段机制](https://docs.docker.com/build/building/multi-stage/)不替你保证ABI兼容：复制虚拟环境仍需Python路径、系统动态库和运行架构匹配。

`USER`让应用以非root的数字UID/GID运行；`EXPOSE`说明端口，不发布宿主入口；JSON形式的`CMD`直接启动Python，不额外包Shell。主进程仍需正确处理停止和清理，Dockerfile格式正确不能证明应用能优雅结束。

`.dockerignore`写在上下文根目录，它和Git忽略规则互不代替：

```text
.git
.venv
__pycache__
.env
.env.*
*.pem
data/
# 结果：这些匹配项从构建上下文排除；不是撤销已经泄露的旧镜像秘密。
```

不要先COPY密钥再在后续层删除，旧层可能保留它；运行时环境变量覆盖也不会抹掉历史文件。构建凭据使用合适的Secret机制并避免日志泄露；运行凭据从受控配置注入。若已泄露，还需轮换凭据，不只是重建干净镜像。

```bash
docker build -t cteacher-api:demo .
# 副作用：读取本练习上下文，可能下载基础镜像，产出镜像并占用磁盘。
docker run --name cteacher-api -d --read-only -p 127.0.0.1:8082:8000 cteacher-api:demo
# 副作用：启动教学服务，根文件系统只读；同名或端口冲突时先检查，不自动删对象。
curl --fail http://127.0.0.1:8082/healthz
# 期望响应正文：{"status":"ok"}
docker exec cteacher-api id -u
# 期望输出：10001；核对实际运行用户。
docker stop cteacher-api
# 状态变化：停止服务，保留容器与镜像以便检查。
```

先做单容器练习，再试第8节组合，避免8082同时被两组服务占用。`--read-only`只读根文件系统不是“任何服务都不能写文件”；有真实临时或持久写入需求时，显式规划tmpfs/卷与权限。镜像标签可能被重新指向，正式发布需记录内容摘要（digest）和适用架构；固定摘要仍需定期安全更新与重新验证。

> [!question] 理解检查
> Dockerfile构建成功、写了EXPOSE，为什么还不能说API可用？

> [!answer]- 参考答案
> 构建只证明配方产出镜像。启动命令、应用监听、端口发布、权限和响应还没验证；EXPOSE不替代发布端口，也不执行服务。

## 10. 出错时先定位哪条边界断了

按已经走过的执行顺序排查：Engine → 配置 → 进程 → 监听与转发 → 挂载 → 依赖 → 业务。这样是在寻找第一处失败，不是把最后一条报错当根因。

|现象|先找哪条证据|不要急着做什么|
|---|---|---|
|Cannot connect to daemon|docker info及目标环境|重装业务镜像|
|端口已占用|docker ps的Ports、lsof监听者|杀掉未知进程|
|Restarting|服务日志首个错误、退出状态|无限重启掩盖配置错误|
|拉取超时后No such image|最早的拉取错误|把连锁错误当另一个独立问题|
|Permission denied|挂载来源、实际用户、路径权限|直接切回root|
|重建后没数据|卷身份、挂载点、真实写入路径|删除卷后重新初始化|

`docker inspect`可以看对象详细配置，但其中可能有敏感环境变量，不要直接贴到公开问题中。`docker stats`观察资源使用；Docker Desktop内存吃紧时，先确认哪些容器和本地模型占用资源，而不是仅凭“服务都Running”判断容量足够。

运行陌生Compose前检查高权限设置：`privileged`、Docker socket挂载、宿主敏感路径、host网络、设备映射以及向所有接口发布的数据库或模型端口。Docker socket可调用Engine管理能力，不是普通只读日志文件。非root、可信镜像和最小开放面都是防线，但不能替代输入权限和秘密管理。

## 11. 用证据完成这一轮练习

第一次走完后，应保留四类证据，而不是只截图“Up”：

1. `hello-world`正常退出的状态和日志：证明一次性任务完成不等于服务失败。
2. Nginx端口与访问结果：说明宿主入口、容器监听及回环绑定。
3. Compose的Redis测试键在普通down/up后仍存在：说明同项目命名卷的恢复；同时说明Nginx并未查询Redis。
4. 自建API的响应、实际UID及失败路径：说明镜像构建与运行验收是两步。

停止教学服务时先确认当前目录与对象名称。Compose使用`stop`可以保留现场；若确需`down`，先确认没有唯一数据只在可写层。不把`down -v`、模糊删除或忽略所有错误的清理脚本当作默认收尾。测试卷可以继续保留，删除前单独检查精确卷名、备份和数据价值。

> [!question] 综合迁移题
> 同一镜像换到另一台机器，HTTP正常但查不到旧资料，最少要核对哪三类状态？

> [!answer]- 参考答案
> 核对运行配置和所连数据库，挂载的卷/外部存储身份与路径，以及数据是否真正备份并迁移。HTTP可用只证明入口链的一部分，镜像不会自动携带运行后的资料。

接下来跨机器维护副本，需要另外理解调度和持续协调；上线新版本，还要验证同一制品、兼容数据与回退策略。这些不是继续加几条docker命令就自动获得的能力。

## 参考依据

- [Docker架构与对象](https://docs.docker.com/get-started/docker-overview/)
- [docker run：创建实例及参数](https://docs.docker.com/reference/cli/docker/container/run/)
- [Docker Compose网络](https://docs.docker.com/compose/how-tos/networking/)
- [Compose启动顺序](https://docs.docker.com/compose/how-tos/startup-order/)
- [Compose down的删除范围](https://docs.docker.com/reference/cli/docker/compose/down/)
- [多阶段构建](https://docs.docker.com/build/building/multi-stage/)

本文容器命令未在本机实际执行；实际输出取决于Engine、镜像版本、网络与权限。示例已做语法检查及隔离Handler路径测试，这不代替真实容器运行验证。
