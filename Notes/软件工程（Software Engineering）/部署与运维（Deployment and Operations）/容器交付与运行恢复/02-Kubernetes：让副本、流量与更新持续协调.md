---
title: Kubernetes：让副本、流量与更新持续协调
status: approved_new_library
created: 2026-10-15
---
# Kubernetes：让副本、流量与更新持续协调

## 一台机器能运行，下一步缺什么

上一节我们用镜像交付程序，用Compose连起服务和存储。现在资料查询服务有了更多用户：我们希望保留两个API副本，一个退出时另一个仍能接请求；更新版本时，也不想把全部服务一起停掉。

只在两台机器上各执行一次启动命令还不够。明天有一个实例退出了，谁发现、谁补回？新实例换了地址，客户端怎样找到它？程序启动了但模型还在加载，又能不能分配请求？

**Kubernetes**是持续协调工作负载的编排系统。你写下期望状态，它反复观察实际状态并尝试消除差异。这不是替你修业务Bug、备份数据库或保证机器资源充足。下面先走通“声明副本→启动→稳定入口→就绪接流量”，再看配置、存储和更新的约束。

必要前置只需理解镜像、进程、端口和挂载；不熟悉时回看[[Notes/软件工程（Software Engineering）/部署与运维（Deployment and Operations）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|容器与Compose]]。本篇清单未在真实集群执行。

## 1. 写下两个副本，谁把它变成现实

**集群（Cluster）**包含负责协调的控制平面，以及实际执行工作的节点。终端中的`kubectl`是API客户端，不是另一个容器引擎。

你提交清单后，API Server先处理身份、权限和资源规则检查。控制器（Controller）观察被接受的对象，调度器（Scheduler）为待运行实例挑选合适节点，节点上的kubelet再配合容器运行时启动和监测。这些动作不是一个瞬间完成的同步函数：声明成功只是开始，后面仍可能资源不足、拉取失败或初始化失败。

Kubernetes实际调度的基本单元是**Pod**：一起放到同一节点的一组容器，共享网络视图并可共享声明的卷。本篇先用一个Pod装一个Web容器。以后若加同Pod辅助容器，它们通常可以通过localhost通信；不同Pod的localhost则不是彼此。

我们不希望每次失败都手工创建Pod，于是交给**Deployment**管理可替换的服务副本。它下面的**副本集（ReplicaSet）**负责维持一组Pod的目标数量；Deployment再管理这些副本集，实现版本更新。例如更新镜像时，可以逐步增加新版本副本集的数量、减少旧版本的数量，而不是一次停掉全部Pod。坏Pod被替换时创建的是新Pod，不是把旧进程、旧内存和旧可写层搬到另一台机器。

```text
desired replicas: 2 -> controller observes actual replicas: 1
                   -> create replacement Pod
                   -> scheduler selects an eligible node
                   -> kubelet starts containers -> application initializes
# 结果：声明触发协调尝试；初始化成功和就绪仍需另外验证。
```

**命名空间（Namespace）**为对象提供命名和管理范围，例如教学对象放在`learning`中。它不是自动完成的租户隔离：权限、网络与数据访问仍要单独设计。

> [!question] 理解检查
> 清单写了两个副本，却暂时只有一个就绪，是不是说明控制器没有工作？

> [!answer]- 参考答案
> 未必。控制器可能已经创建替代Pod，但调度、拉镜像或初始化还未成功。应查实际状态和事件，不能把期望数量当即时结果。

## 2. Pod会替换，访问入口不能跟着手工改

客户端若记住某个Pod IP，替换后就可能访问旧地址。**Service**提供相对稳定的服务名与端口，再把访问关联到合适后端。它用标签选择Pod，不是看到Deployment同名就自动关联。

这把两项责任分开了：Deployment维护副本；Service提供访问抽象。创建Service既不会加载模型，也不会自动开通公网HTTPS。常见的`ClusterIP`主要供集群内访问；外部入口还需LoadBalancer、Ingress或Gateway及其实际实现。

先不用昂贵模型，用Nginx验证这条关系。以下保存为`demo.yaml`：假设已有`learning`命名空间、集群允许该镜像和资源配置。应用清单会创建资源、可能拉取镜像，本篇没有执行。标签和资源数值用于教学；生产版本应使用已验证、扫描的固定版本或内容摘要。

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: recall-web
  namespace: learning
spec:
  replicas: 2
  selector:
    matchLabels:
      app: recall-web
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1        # 允许额外副本，不会凭空增加节点资源。
      maxUnavailable: 0 # 不主动降低可用数，不是绝对零中断保证。
  template:
    metadata:
      labels:
        app: recall-web # 同时满足Deployment选择器和下面的Service选择器。
    spec:
      containers:
        - name: web
          image: nginx:alpine
          ports:
            - name: http
              containerPort: 80
          resources:
            requests: {cpu: 100m, memory: 64Mi}
            limits: {cpu: 500m, memory: 128Mi}
          readinessProbe:
            httpGet: {path: /, port: http}
            periodSeconds: 5
            timeoutSeconds: 1
            failureThreshold: 3
---
apiVersion: v1
kind: Service
metadata:
  name: recall-web
  namespace: learning
spec:
  type: ClusterIP
  selector:
    app: recall-web
  ports:
    - name: http
      port: 8080
      targetPort: http
# 状态目标：Service的8080指向被选Pod的http端口，即80。
# 两个就绪副本是期望，不是已经运行的输出；实际名称/IP由集群决定。
```

读这份清单时先抓住一条线：`metadata.name`标识对象，`spec`声明目标，`template`提供新Pod模板。Deployment的`selector`要匹配模板标签；Service的`selector`再找到这些Pod。`containerPort`只是端口声明，不能让没监听的应用开始监听。

同命名空间的客户端通常访问`http://recall-web:8080`，Service把流量关联到Pod的80端口。跨命名空间可使用`recall-web.learning`等集群DNS名称；笔记本通常不能直接解析它。这也不是Docker的“宿主端口:容器端口”：8080是Service端口，不意味着每个宿主都公开监听8080。

> [!question] 理解检查
> Pod都Running，但Service的标签写成`app: other`。多开几个相同Pod能修好吗？

> [!answer]- 参考答案
> 不能。选择条件仍不匹配。先查标签、EndpointSlice里的端点和就绪条件，再查端口、DNS与网络规则；扩副本不修复错误的选择关系。

## 3. 进程已启动，为什么还不能接请求

把Nginx换成模型服务后，HTTP进程可能先启动，再加载权重、分配显存并预热。此时端口可连接，却未必能生成答案。因此需要**探针（Probe）**：由kubelet按配置重复检查，用结果控制不同动作。

不要先背三种名字，先问失败后希望做什么：

|眼前问题|对应检查|失败后的主要用途|
|---|---|---|
|仍在正常初始化，应该再等吗|启动探针（Startup Probe）|成功前暂缓另外两种探针；达到失败阈值后触发容器重启处理|
|现在不适合接流量，但未必需要重启|就绪探针（Readiness Probe）|让Pod不再成为通常的就绪服务后端，不直接重启|
|进程无法推进，重启可能帮助恢复|存活探针（Liveness Probe）|达到失败阈值后触发容器重启处理|

假设模型加载要两分钟，却用十秒就失败的存活检查覆盖初始化，它可能每次还没加载完就被杀掉。下面的启动检查给初始化约30次、每次间隔10秒的窗口；这不是精确保证第300秒重启的业务计时器。

```yaml
# 真实模型容器的片段，不是独立资源，也不能套用到Nginx。
# 应用须实现这些路径，在8000监听，并根据实际状态返回结果。
startupProbe:
  httpGet: {path: /startup, port: 8000}
  periodSeconds: 10
  failureThreshold: 30
readinessProbe:
  httpGet: {path: /ready, port: 8000}
  periodSeconds: 5
  failureThreshold: 2
livenessProbe:
  httpGet: {path: /live, port: 8000}
  periodSeconds: 10
  failureThreshold: 3
# 状态变化：启动探针成功后进入常态检查；具体结果由应用状态决定。
```

`periodSeconds`控制间隔，`failureThreshold`规定连续失败阈值；`timeoutSeconds`可限制一次检查等待，前面Nginx示例显式设为1秒。不同服务要按实测初始化和响应时间配置，而不是照抄教学数字。

`/ready`不能永远返回成功，应反映真实加载和接流量能力。临时数据库故障如果被当作所有API的存活失败，反复重启API也修不好数据库，反而放大故障。检查应便宜且可预测，不每五秒跑昂贵生成；HTTP状态也不能证明回答事实正确。

摘除后端有传播延迟，不保证撤销已在途请求。服务终止时仍须停止接新请求，在合理宽限内排空已有工作，不能把探针当完整优雅退出方案。[官方探针说明](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)可用于核对实际版本行为。

> [!question] 理解检查
> 数据库短暂断开，但API事件循环正常。为什么“暂时不接业务”可能比“马上重启”更合适？

> [!answer]- 参考答案
> 故障位于外部依赖，重启本进程未必有帮助；就绪策略可以暂缓新请求，同时按应用契约恢复连接。是否允许降级还要看业务，不能让探针替代该判断。

## 4. 换Pod以后，哪些东西不能跟着消失

现在副本可以替换了，必须继续追问：地址、密码、模型文件和用户数据分别从哪里来？把它们全写进镜像，会混淆可交付程序与运行状态。

**ConfigMap**保存非秘密配置；**Secret**提供秘密数据的资源和分发机制。base64只是编码，不是加密；仍需最小权限、存储保护与日志脱敏，真实令牌不得写入Git清单。

配置也有更新边界：环境变量注入通常固定在进程启动时，更新配置对象不会自动改掉已有进程的环境；文件挂载要考虑传播和应用重新读取。不能只看ConfigMap新值就声称业务已切换。

再看文件：容器可写层不是长期存储。`emptyDir`随Pod存在，在同Pod的容器重启间可以保留，Pod删除后则不能靠它恢复。需要持久数据时，**PV（PersistentVolume）**表示存储资源，**PVC（PersistentVolumeClaim）**表示应用对容量和访问方式的申请，**StorageClass**描述动态供应策略等。申请绑定后，Pod通过挂载路径使用它。

```yaml
# Pod spec片段，前提是model-cache PVC已经存在并具有所需模型文件。
volumes:
  - name: weights
    persistentVolumeClaim:
      claimName: model-cache
containers:
  - name: inference
    image: registry.example.invalid/team/model:approved # 占位，必须换成真实已批准镜像。
    volumeMounts:
      - name: weights
        mountPath: /models
        readOnly: true
# 结果：把已有存储提供给/models读取；不会自动下载权重、创建PVC或加载模型。
```

多个副本共享前检查存储驱动、访问模式和并发能力。`ReadWriteOnce`通常限制单节点读写，不等于只允许一个Pod；跨节点副本可能等待卷挂载。缓存权重和保存用户资料也不是同一项需求。

持久化仍不等于备份：删除PVC后底层数据是否保留取决于回收策略等，误覆盖也能破坏持久数据。数据库需自己的状态管理与恢复设计，不能把上面的无状态Web副本清单当数据库高可用方案。

> [!question] 理解检查
> 容器重启后emptyDir文件还在，能推断新Pod也读得到吗？

> [!answer]- 参考答案
> 不能。容器重启与Pod替换不是一个生命周期；后者需要重新考虑存储身份、挂载和恢复。

## 5. 声明了资源，为什么仍在Pending

清单中的`requests`是调度和资源分配的重要依据，`limits`约束使用。`100m`是0.1 CPU；`64Mi`是64×1024×1024字节。CPU限额可能导致节流，内存超限可能被OOM终止。这里的资源数量不是模型batch size，也不会因副本数增加而自动扩充硬件。

对GPU模型，还要让集群真正认识设备。传统设备插件（Device Plugin）路线需要节点驱动、容器运行支持及相应插件，暴露`nvidia.com/gpu`等可调度资源。只贴“有GPU”标签不会分配设备。

```yaml
# 真实容器的resources片段，假设已有相应NVIDIA设备插件与可用硬件。
resources:
  requests:
    cpu: "2"
    memory: 8Gi
  limits:
    cpu: "4"
    memory: 16Gi
    nvidia.com/gpu: 1
# 状态目标：申请一个已暴露GPU；若无满足条件的设备，可能保持Pending。
# GPU仅写limits时request默认取相同值；两处都写时GPU值必须相等。
```

普通整卡扩展资源按整数申请，不能自行写0.5获得半张卡；共享或分区须按平台配置。申请到一张卡也不证明显存足够装下模型。节点标签筛选硬件类型；**污点（Taint）**排斥不符合条件的Pod，**容忍（Toleration）**解除对应排斥，但不保证调度到某台机器。GPU数量满足，内存、标签或卷约束仍可能不满足。[GPU调度依据](https://kubernetes.io/docs/tasks/manage-gpus/scheduling-gpus/)适用于这里的传统插件路线。

### 稳态够用，不等于升级时够用

假设两张可用卡已经运行两个副本，每个占一张。更新配置允许`maxSurge: 1`，同时`maxUnavailable: 0`要求不主动降低可用数。新版本想先启动第三个副本，却没有第三张卡；旧版本又要等新副本可用才能缩减，于是更新可能停住。

`maxSurge`是允许额外副本，不是赠送硬件。可以预留更新容量，或者明确接受暂时减少可用副本；代价要结合业务决定。终止中的Pod还可能暂时占资源，峰值不能仅按稳态数量估算。

更新进展超时也不等于自动回滚成功。回退Pod模板不会自动还原数据库迁移、外部配置或用户数据；镜像与模型权重必须版本配对，不能回滚程序却继续挂载已覆盖的新权重。[Deployment更新说明](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)区分了目标配置与实际进展。

> [!question] 理解检查
> 为解决缺GPU，把maxUnavailable从0放宽后，最重要的新风险是什么？

> [!answer]- 参考答案
> 可能先减少旧可用副本来释放资源，因此容量和可用性会暂时下降；仍需验证剩余服务能否承载流量，不能只看更新终于开始了。

## 6. 顺着首次失败的边界验证

操作前先看context和命名空间，避免查错或改错集群。以下只查询自己测试资源，不创建工作负载；`POD_NAME`要替换为实际名称，日志可能包含敏感信息。

```bash
kubectl config current-context
# 输出模式：当前连接上下文；先确认是预期测试集群。
kubectl -n learning get deployment,pods,service
# 输出模式：期望/就绪副本、Pod状态、服务入口。
kubectl -n learning describe pod POD_NAME
# 输出模式：调度、镜像、挂载、探针等状态和事件。
kubectl -n learning get endpointslices -l kubernetes.io/service-name=recall-web
# 输出模式：实际后端及条件；没有匹配就绪端点时先查选择与就绪。
kubectl -n learning logs POD_NAME --previous
# 输出模式：上一容器实例日志；不存在或已丢失时可能报错。
kubectl -n learning rollout status deployment/recall-web --timeout=60s
# 输出模式：完成或等待超时；超时不代表已经回滚。
```

|看到的状态|先定位哪一步|
|---|---|
|Pending|调度资源、选择约束、卷绑定|
|ImagePullBackOff|镜像地址、拉取凭据、网络|
|CrashLoopBackOff|退出原因、上一实例日志|
|Running但不Ready|模型加载状态、探针路径与返回值|
|Ready但访问失败|Service选择器、端口、EndpointSlice、DNS、网络策略|

验收应逐层递进：YAML可解析→API接受→Pod运行→探针就绪→客户端访问→业务结果正确。前一项不能替代后一项，尤其是HTTP成功不等于模型回答正确。这里没有完整生产TLS、外部入口、监控和备份方案；这些必须另行配置与验证。

> [!question] 综合迁移题
> 一个模型Pod显示Ready，查询却返回错误事实。应优先调整探针，还是检查模型业务评测？

> [!answer]- 参考答案
> 先分开证据：Ready说明配置的接流量条件通过，不能证明事实质量。需检查输入、模型/权重版本、检索证据和评测；若探针误报加载完成也要修，但不能让昂贵问答代替所有健康检查。


## 从每Pod的50请求每秒，到真正可用的副本

现在假设应用已部署，四个Pod各承接约80请求/秒。目标是把每个副本的平均请求速率降到50附近。先明确三个对象：应用上报请求计数，采集链把计数变化换算成速率，水平Pod自动扩缩器（HPA）读取指标并调整Deployment的期望副本数。指标叫QPS并不说明它来自哪里，也不证明请求工作量相同。

在指标齐全、忽略其他控制限制的教学条件下：

|中间状态|计算或含义|
|---|---|
|当前副本与平均速率|4个、80请求/秒/Pod|
|与目标的比例|80÷50=1.6|
|基本建议|向上取整4×1.6，得到7个|
|假设总流量不变并均匀分配|320÷7≈45.7请求/秒/Pod|

不是“超过阈值就加一个”。也不能因最后一行低于50，就断言下一轮一定缩容：采样时刻、取整、容差和稳定策略都会影响动作。若数据库已经饱和，增加应用副本甚至可能增加连接争用。

下面是`autoscaling/v2`的**配置示例，不是完整部署模板，未向集群提交**。前置条件是同命名空间存在名为`assistant-api`的Deployment，以及已接通的自定义指标API；适配器必须能为被选中的Pod提供`requests_per_second`，单位与采样窗口需一致。仅安装资源Metrics Server并不会自动产生这个业务指标。

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: assistant-api
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: assistant-api
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Pods
      pods:
        metric:
          name: requests_per_second
        target:
          type: AverageValue
          averageValue: "50"
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
# 状态变化：若在满足前置条件的集群应用，会声明上述扩缩容控制对象；
# 不保证立刻得到7个Ready Pod，也没有实现“低于20持续五分钟才缩容”。
```

这里50是目标平均值，300是缩容稳定窗口，2与10是容量边界；它们解决不同问题。控制器在缩容窗口考虑近期较高的副本建议，避免负载短暂下降时立即收缩。若业务真的要求独立20/50阈值，需要另行设计并验证控制策略，不能把现有字段重命名解释成已经实现。[HPA官方算法、指标与行为配置](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)，2026-11-19核对；目标集群仍需确认API和适配器能力。

实践验证应沿因果链推进：先确认请求计数及速率单位；再确认HPA能读到每个目标Pod的指标；观察期望副本改变后是否有资源可调度；检查新Pod加载完成、Ready且接到流量；最后比较相同请求分布下的排队、失败、尾延迟和总成本。低负载、负载突增、指标断供、冷启动慢、外部配额耗尽及缩容时有在途请求分别测试。缺指标不当作零流量，期望数增加不当作就绪容量增加。

缩容还需服务停止接新请求、在途调用和后台任务的退出/恢复策略；任务领取与重试要防重复副作用。提前为促销预留容量是另一项调度决策，不能声称这段响应式配置已具备负载预测。上述是实施与检查方法，没有实际集群、性能或成本改善证明。

> [!question] 指标与行为
> 四个Pod平均40请求/秒，目标50，基本建议是多少？这是否证明“必须低于20才缩容”？

> [!answer]- 参考答案
> ceil(4×40/50)=4，取整后没有减少；它不支持20阈值的说法。若平均30，基本建议是3，但是否实际缩容仍要结合稳定策略等条件。

### 副本已经就绪，谁决定服务之间怎样调用

入口网关 (Ingress Gateway) 可以决定外部请求进入哪个服务。订单服务随后调用库存服务，这一跳发生在集群内部，通常不再经过入口网关。如果多个语言编写的服务都需要相同的连接加密、超时和流量分配规则，可以由服务网格 (Service Mesh) 统一下发这些规则。

以边车代理 (Sidecar Proxy) 模式为例，控制平面 (Control Plane) 把路由和安全配置下发给代理，数据平面 (Data Plane) 中的代理按已收到的配置转发实际请求。图中虚线表示配置分发，实线表示一次业务调用。

```mermaid
flowchart LR
    C["网格控制平面"] -.-> A["订单侧代理"]
    C -.-> B["库存侧代理"]
    O["订单服务"] --> A --> B --> I["库存服务"]
```

代理可以识别连接失败，却无法仅凭断连判断库存是否已扣减。写操作能否重试仍取决于业务的幂等合同。引入网格前应衡量代理带来的延迟、资源消耗和排障成本；每个 Pod 配置边车只是其中一种部署方式。[Istio 架构说明](https://istio.io/latest/docs/ops/deployment/architecture/)

## 进一步核对

- [Service及服务端口](https://kubernetes.io/docs/concepts/services-networking/service/)
- [ConfigMap配置](https://kubernetes.io/docs/concepts/configuration/configmap/)
- [Secret安全边界](https://kubernetes.io/docs/concepts/configuration/secret/)
- [持久卷与访问模式](https://kubernetes.io/docs/concepts/storage/persistent-volumes/)
- [CPU与内存资源](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)

本篇基于apps/v1 Deployment与v1 Service解释机制；GPU插件、存储驱动、准入策略和版本能力需要按目标集群确认。不把本地静态检查写成部署成功。
