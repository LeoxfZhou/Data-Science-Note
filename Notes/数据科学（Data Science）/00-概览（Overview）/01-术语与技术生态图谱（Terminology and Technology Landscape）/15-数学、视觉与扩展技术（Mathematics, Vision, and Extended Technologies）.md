---
title: "数学、视觉与扩展技术（Mathematics, Vision, and Extended Technologies）"
tags:
  - data-science/terminology
status: published
c_teacher_version: "1.0"
detail_level: recall-guide
created: 2026-09-29
updated: 2026-09-29
---
# 数学、视觉与扩展技术（Mathematics, Vision, and Extended Technologies）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

适合已经接触过相关技术、需要恢复功能与操作思路的读者。前置是基本 Python 阅读能力；先读每节的场景与机制，再推演最小示例，完整实现沿小节末尾的详细笔记链接继续学习。

## Java、Spring Boot 与 Python AI 服务（Java, Spring Boot, and Python AI Services）

- Java 集合、异常、泛型和并发是 Spring 服务基础；Spring Boot 通过自动配置、依赖注入和约定减少服务初始化代码。
- Java AI 网关可负责认证、订单或企业业务，Python 服务负责模型、数据和推理。两者通过版本化 HTTP/gRPC 契约通信，不共享进程内对象。
- JPA 适合实体与关系映射，MyBatis 适合需要显式控制 SQL 的场景；选择取决于查询复杂度、团队习惯和可观测性要求。

Spring Boot 把配置和应用启动约定整合起来；Controller 接 HTTP，Service 承担业务，Repository/Mapper 访问数据。依赖注入让框架创建并连接对象，不需要每个调用点手动构造整套依赖。

**伪代码说明**：下面展示数据流，调用名是职责示意而非可直接运行的库 API；实际接口以对应详细笔记为准。

```text
# 伪代码：展示 Java/Python 服务边界，方法名为业务抽象。
request = controller.validate(http_request)
identity = auth.require_user(request)
result = python_ai_client.ask(question=request.question, user_id=identity.id)
return controller.to_response(result)
# 输出：按约定 Schema 返回结果；跨进程传输数据，不共享 Python 对象引用。
```

JPA 是对象与关系持久化规范，常用实现如 Hibernate；MyBatis 以 SQL 映射为核心。事务、连接池和 SQL 性能仍需要理解。当前库缺少独立 Spring Boot 教材，深入时优先使用 [Spring Boot 官方文档](https://docs.spring.io/spring-boot/)。

## Kubernetes 基础（Kubernetes Fundamentals）

- Pod 是调度单元，Deployment 管理无状态副本与滚动更新，Service 提供稳定访问，ConfigMap/Secret 注入配置，PersistentVolume 支撑持久数据。
- GPU 推理还涉及节点标签、设备插件、资源请求、模型加载时间、就绪检查和滚动升级容量。Kubernetes 解决编排问题，不自动解决模型质量和成本。

Pod 包含一起调度和共享部分环境的容器；Deployment 声明期望副本数并逐步替换；Service 提供稳定访问入口。先有可运行镜像，再谈如何在集群运行。

```yaml
# 简化真实清单：省略 Service；使用演示镜像，不包含持久数据。
apiVersion: apps/v1
kind: Deployment
metadata:
  name: recall-web
spec:
  replicas: 2
  selector:
    matchLabels: {app: recall-web}
  template:
    metadata:
      labels: {app: recall-web}
    spec:
      containers:
        - name: web
          image: nginx:alpine
# 状态目标：控制器协调期望的2个副本；调度失败/更新等期间实际数量和就绪数可能不同。
# 本例没有Service，未定义稳定的服务访问入口。
```

Secret 对象不是“默认已经端到端安全保管”的保证；还要配置访问控制与存储加密。生产服务需补资源请求、探针、版本固定及滚动策略。逐步讲义见[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/容器交付与运行恢复/02-Kubernetes：让副本、流量与更新持续协调|Kubernetes副本与流量协调]]。深入学习：[Kubernetes 概念](https://kubernetes.io/docs/concepts/)，容器前置见 [[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

详细学习：[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/容器交付与运行恢复/01-容器与Compose：从一个进程到多服务应用|01-Docker Desktop、容器、存储、网络与 Compose（Docker Desktop, Containers, Storage, Networks, and Compose）]]。

## 数学基础（Mathematical Foundations）

- 线性代数重点包括向量、矩阵乘法、线性变换、范数、特征分解和低秩近似；概率统计重点包括条件概率、期望、方差、最大似然、交叉熵、抽样与置信区间。
- 面试中应把公式与模型行为连接，例如点积注意力、余弦相似度、交叉熵和 LoRA 低秩分解。

向量表示对象，矩阵表示一组表示或线性变换；在可微、梯度非零且使用欧氏距离衡量方向时，梯度给出局部最速上升方向；概率和统计帮助判断观测结果是否可靠。先把公式接回输入输出，而不是单独背符号。

```python
# 简化真实代码：已 import numpy as np。
x = np.array([[1.0, 2.0]])
w = np.array([[2.0], [3.0]])
y = x @ w
print(y.tolist())  # 期望输出: [[8.0]]；(1, 2) @ (2, 1) -> (1, 1)
```

梯度下降用 $w \leftarrow w-\eta\nabla L(w)$：$w$ 为参数，$\eta$ 为学习率，$L$ 为损失。减去梯度只是局部下降策略，步长过大仍可能发散。详细学习：[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/线性代数与张量运算/00-线性代数与张量运算知识笔记|01-线性代数与张量运算（Linear Algebra and Tensor Operations）]]、[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/微积分与矩阵求导/00-微积分、梯度与矩阵求导知识笔记|02-微积分、梯度与矩阵求导（Calculus, Gradients, and Matrix Calculus）]]、[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/概率与随机变量/00-概率、随机变量与常见分布知识笔记|03-概率、随机变量与常见分布（Probability, Random Variables, and Distributions）]]。

详细学习：[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/线性代数与张量运算/00-线性代数与张量运算知识笔记|线性代数与张量运算（Linear Algebra and Tensor Operations）]]、[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/微积分与矩阵求导/00-微积分、梯度与矩阵求导知识笔记|微积分、梯度与矩阵求导（Calculus, Gradients, and Matrix Calculus）]]、[[Notes/数据科学（Data Science）/02-数学与统计基础（Mathematics and Statistics）/概率与随机变量/00-概率、随机变量与常见分布知识笔记|概率、随机变量与常见分布（Probability, Random Variables, and Distributions）]]。

## ViT 与扩展算法（Vision Transformer and Advanced Algorithms）

- ViT 把图像切成 Patch，映射为 Token 序列并使用 Transformer 编码。位置编码保留空间顺序，分类 Token 或池化表示用于分类。
- **思考：ViT 为什么通常更依赖数据或预训练？**
- **判断依据：**CNN 内置局部性和平移相关归纳偏置，ViT 的结构先验更弱，需要更多数据学习这些规律；大规模预训练后，ViT 可获得强表征能力。
- **相关笔记**：[[Notes/数据科学（Data Science）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]。

### 动态规划、图与并查集（Dynamic Programming, Graphs, and Disjoint Sets）
- 动态规划通过状态、转移和计算顺序复用重叠子问题；图算法处理节点关系与路径；并查集高效处理集合合并与连通查询；普通并查集不直接支持删边后的任意动态连通维护。
- **思考：什么时候使用动态规划？**
- **判断依据：**先定义能概括后续决策所需信息的状态、边界与合法依赖顺序，再复用子问题结果。优化型问题需要合适的最优子结构；计数或可达性DP并非在求最优值，不能把“最优”当作所有DP的必要目标。状态遗漏条件或依赖成环未处理时，缓存也不能修复错误转移。
- **相关笔记**：[[Notes/数据科学（Data Science）/01-编程基础（Programming）/基础数据结构与算法/00-基础数据结构与算法知识笔记#12. 并查集与持续合并]]、[[Notes/数据科学（Data Science）/01-编程基础（Programming）/基础数据结构与算法/04-图上的依赖、最短路径与最小连接]]、[[Notes/数据科学（Data Science）/01-编程基础（Programming）/基础数据结构与算法/00-基础数据结构与算法知识笔记#11. 回溯与其他设计范式]]。

详细学习：[[Notes/数据科学（Data Science）/04-深度学习（Deep Learning）/训练内存与分布式执行/02-训练系统验证：从梯度等价到DeepSpeed恢复|06-DeepSpeed 分布式训练、ZeRO 与性能评测（DeepSpeed Distributed Training, ZeRO, and Performance Evaluation）]]、[[Notes/数据科学（Data Science）/07-工程与部署（Engineering and Deployment）/模型制品与推理运行时/02-模型量化：从表示误差到容量与质量验收|02-模型量化、数值精度与内存权衡（Model Quantization, Numerical Precision, and Memory Trade-offs）]]。

## 复习与推演（Recall and Walkthrough）

> [!question] 1. Java 与 Python 服务能共享一个进程内对象吗？

> [!answer]- 参考答案
> 跨进程接口传递序列化数据及标识，不能把对象引用当跨服务契约。

> [!question] 2. Controller、Service、Repository 分别干什么？

> [!answer]- 参考答案
> 接收接口请求、执行业务规则、访问持久数据；具体项目可调整分层但职责要清楚。

> [!question] 3. Deployment 有两个 Pod 就自动有稳定访问入口吗？

> [!answer]- 参考答案
> 没有；通常还需 Service 及必要入口配置。

> [!question] 4. Kubernetes 能自动改善模型答案吗？

> [!answer]- 参考答案
> 不能；它管理部署与资源，模型质量需数据、评测和应用逻辑治理。

> [!question] 5. 矩阵乘法先看什么？

> [!answer]- 参考答案
> 先看内维是否匹配，再确认每个轴的语义，维度合法不等于业务含义正确。

> [!question] 6. 为什么负梯度方向仍可能让损失增大？

> [!answer]- 参考答案
> 梯度只描述当前位置附近的变化，不能保证任意大的步长都下降。例如损失 $L(w)=w^2$，在 $w=1$ 时梯度为 2；学习率 0.1 使 $w$ 变成 0.8、损失从 1 降到 0.64，但学习率 2 使 $w$ 变成 -3、损失反而升到 9。随机梯度噪声和数值误差也需另行检查。

> [!question] 7. ViT 的 Patch 和文本 Token 相同吗？

> [!answer]- 参考答案
> 都进入序列计算，但 Patch 来自图像区域，经投影形成表示；输入含义和预处理不同。

> [!question] 8. 动态规划只要缓存结果就够了吗？

> [!answer]- 参考答案
> 还需正确状态、转移、边界和计算顺序；错误状态即使缓存也得不到正确解。

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|图谱导航]]

核对依据（2026-09-29）：[Kubernetes Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)。用于核对本篇相关职责与简化调用，不表示覆盖所有版本和部署环境。
