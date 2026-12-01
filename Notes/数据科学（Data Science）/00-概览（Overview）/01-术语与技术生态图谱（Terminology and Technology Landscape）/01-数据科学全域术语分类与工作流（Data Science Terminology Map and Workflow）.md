---
title: 数据科学全域术语分类与工作流（Data Science Terminology Map and Workflow）
aliases:
  - 数据科学术语分类
  - Data Science Terminology Map
tags:
  - notes1.0/published
  - c-teacher/1.0
  - data-science/terminology
status: published
c_teacher_version: "1.0"
c_teacher_status: approved
detail_level: layered
created: 2026-09-21
updated: 2026-09-29
---
# 数据科学全域术语分类与工作流（Data Science Terminology Map and Workflow）

> [!note] 示例阅读边界
> 示例用于恢复操作思路，注明省略的导入、对象与配置；固定值是可推导的期望结果，外部服务/模型只给结果结构。代码已做静态检查，不表示已在本机运行框架、训练模型或启动服务。

## 0. 学习目标与路线（Learning Goal and Route）

这篇适合刚开始接触数据科学技术栈、经常看到一串工具名却不知道它们分别放在哪里的读者。第一次学习按 `1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9` 阅读。

学完后，你应该能够：
- 把一个术语放进编程、数据、数学、机器学习、深度学习、视觉、NLP 或工程层；
- 沿着数据科学项目追踪原始数据、训练状态、模型制品和在线请求；
- 区分语言、库、框架、平台、协议、运行时和服务；
- 解释为什么“模型效果好”仍不等于“系统可以上线”。

## 1. 数据科学（Data Science）：把问题变成可验证闭环

**重要度：核心高频。**

### 1.1 问题场景与大白话直觉

公司说“预测哪些用户会流失”，这句话还不能直接训练模型。必须先定义流失、找到上线时能拿到的数据、建立训练和测试规则、选择指标、部署预测接口，并观察上线后数据是否变化。

```text
业务目标
→ 数据采集与治理
→ 探索、清洗与特征/表示
→ 模型训练与验证
→ 离线评估与误差分析
→ 模型制品与推理
→ API / 批处理 / 流式服务
→ 监控、反馈与迭代
```

数据科学不是某个单独模型，而是把业务问题、数据、统计推断、计算模型和工程系统连成可验证闭环的工作方式。模型只是流水线中间的一台机器：原料不对、验收标准不清或上线后没人监控，模型再先进也可能失败。

## 2. 编程与软件工程层（Programming and Software Engineering）

**重要度：工作常用。**

|术语|负责什么|关键边界|
|---|---|---|
|编程语言（Programming Language）|定义表达计算逻辑的语法和运行语义，例如 Python、C++|不是具体业务程序|
|标准库（Standard Library）|随语言发行的通用模块|通常无需单独安装|
|第三方库（Third-party Library）|提供可复用能力，例如 NumPy、Pandas|通常由你的代码主动调用|
|框架（Framework）|规定应用结构和生命周期，并在适当时机调用用户代码|控制反转比普通库更明显|
|平台（Platform）|提供配置、管理、协作、发布和运营界面|通常包住多个框架或服务|
|协议（Protocol）|规定通信双方怎样交换消息|不是协议的某个 SDK 实现|
|运行时（Runtime）|真正加载并执行代码或模型|不等于调用它的客户端|

### 2.1 包、模块、环境与依赖

- **包（Package）**：可安装或可导入的一组代码；安装名和导入名可能不同。
- **模块（Module）**：一个可导入代码单元，常对应 `.py` 文件或扩展模块。
- **虚拟环境（Virtual Environment）**：隔离解释器和依赖版本的运行空间，不等于项目目录。
- **依赖（Dependency）**：项目运行或构建需要的外部软件。
- **版本约束（Version Constraint）**：声明允许的兼容范围，告诉解析工具哪些版本可选。
- **版本固定（Version Pinning）**：指定确定版本；完整锁定结果还需记录解析后的依赖与制品信息。范围约束本身不等于精确锁定。

工作中的典型链路是：项目声明依赖 → 环境安装依赖 → Python 导入模块 → 框架在运行时执行应用代码。

## 3. 数学与统计层（Mathematics and Statistics）

**重要度：工作常用；本批了解职责，不展开推导。**

|术语|负责什么|不等于什么|
|---|---|---|
|随机变量（Random Variable）|把随机结果映射成数值|不是随便变化的普通变量|
|概率分布（Probability Distribution）|描述各结果出现的概率规律|不是未经归一化的任意分数|
|期望（Expectation）|表示分布下的长期平均|不保证单次观测等于期望|
|方差（Variance）|描述数据围绕均值的离散程度|不直接表示预测误差方向|
|相关（Correlation）|描述变量共同变化程度|不自动证明因果关系|
|假设检验（Hypothesis Testing）|量化数据对统计假设的证据|不能证明假设绝对正确|
|梯度（Gradient）|由偏导数组成；在可微点且梯度非零时，其方向在欧氏单位方向中给出最大方向导数|不是模型参数，也不保证有限步长一定上升|
|优化（Optimization）|寻找使目标函数更优的参数|不保证统计泛化|

## 4. 数据与特征层（Data and Feature Layer）

**重要度：核心高频。**

- **样本（Sample）**：一条观测或任务实例；样本之间不保证独立。同一用户的多条记录、连续时间窗口可能相关，划分与评估要考虑这些关系。
- **特征（Feature）**：模型用来预测的输入描述。
- **标签（Label）**：监督学习希望预测的目标。
- **数据模式（Schema）**：字段、类型、必填关系和约束组成的数据合同。
- **数据清洗（Data Cleaning）**：处理缺失、重复、异常、格式和一致性问题。
- **特征工程（Feature Engineering）**：根据任务构造、选择或变换输入表示。
- **数据泄漏（Data Leakage）**：训练或模型选择不当地利用了验证、测试或部署时不可得的信息，造成评估偏乐观；例如提前用全量数据拟合预处理，或反复用测试结果调参。

```text
业务记录
→ Schema 检查
→ 清洗与去重
→ 特征或文本表示
→ 可训练样本 + 标签
→ 模型
```

这一层的输出决定模型究竟“看到了什么”。换模型不能自动修复错误标签、未来信息泄漏或训练/线上字段不一致。

### 从表格到特征：三个工具分别在哪一步

NumPy 用同类型多维数组做数值计算；Pandas 用有列名、索引的表格组织数据；scikit-learn 把预处理、拟合和预测组织成统一接口。它们不是三个可互换的数据分析模型。比如客户流失预测，先用 Pandas 检查重复客户和缺失列，再用预处理器生成数值特征，最后由模型预测。

按组汇总会减少行数；转为数组后列名等语义不再由数组自身保存。具体 Pandas 分组示例和数据读取见 [[12-Python、环境、数据处理与测试（Python, Environments, Data Processing, and Testing）#文件格式、流式处理与数据清洗（File Formats, Streaming, and Cleaning）|数据处理操作回忆]]；公式与矩阵的直觉见 [[15-数学、视觉与扩展技术（Mathematics, Vision, and Extended Technologies）]]。

## 5. 机器学习层（Machine Learning）

**重要度：核心高频。**

### 5.1 学习范式

- **监督学习（Supervised Learning）**：从带标签样本学习输入到目标的映射。
- **无监督学习（Unsupervised Learning）**：在没有目标标签时发现结构，例如聚类或降维。
- **自监督学习（Self-supervised Learning）**：从数据本身构造训练目标，例如遮盖词或下一 Token 预测。
- **强化学习（Reinforcement Learning）**：通过状态、动作和奖励学习决策策略。

### 5.2 训练、验证与泛化

- **训练集（Training Set）**用于拟合参数。
- **验证集（Validation Set）**用于选择模型、阈值和超参数。
- **测试集（Test Set）**在选择完成后估计最终泛化能力。
- **损失函数（Loss Function）**给训练提供可优化误差信号。
- **评估指标（Evaluation Metric）**按业务目标衡量效果，不一定适合直接求导。
- **过拟合（Overfitting）**表示模型记住训练细节，却不能泛化到新数据。

### Pipeline 不是模型，也不是第二份数据

scikit-learn 的 Pipeline 是把预处理器与最终估计器按顺序组合的对象。变换器先用 `fit()` 学习均值等状态，再用 `transform()` 转换；分类器用 `fit()` 学参数，用 `predict()` 返回类别。预测时必须复用训练状态，不能在测试集重新计算缩放均值。

```python
# 简化真实代码：已导入 make_pipeline、StandardScaler、LogisticRegression。
# X_train / X_test 为相同列顺序的数值特征矩阵，y_train 为训练标签。
pipeline = make_pipeline(StandardScaler(), LogisticRegression())
pipeline.fit(X_train, y_train)  # 状态: 先学习缩放规则，再训练分类器。
labels = pipeline.predict(X_test)  # 结果: 每个测试样本一个预测标签。
# 不给固定类别输出；它依赖训练数据和参数。测试数据不会参与 fit。
```

交叉验证（Cross-validation）是轮流用不同子集训练与验证；应把整条 Pipeline 交给验证器，让每一折只从该折训练数据学习预处理状态。它减少泄漏风险，但不能修复把标签信息提前写进特征的问题。详见 [[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/数据预处理与特征工程/00-数据预处理与特征工程知识笔记|02-数据预处理与特征工程（Data Preprocessing and Feature Engineering）]]。

## 6. 深度学习层（Deep Learning）

**重要度：核心高频。**

```text
Batch 输入
→ 层按当前权重前向计算
→ 预测与标签计算 Loss
→ 反向传播得到梯度
→ Optimizer 更新权重
→ 保存 Checkpoint
```

- **张量（Tensor）**：带形状、数据类型和设备信息的多维数组。
- **层（Layer）**：对输入张量执行参数化或固定变换的组件。
- **模型权重（Model Weights）**：训练学到的数值参数。
- **前向传播（Forward Propagation）**：用当前权重从输入计算输出。
- **反向传播（Backpropagation）**：沿计算图反向应用链式法则计算梯度。
- **优化器（Optimizer）**：根据梯度和内部状态更新权重。
- **批量（Batch）**：一次共同计算的一组样本。
- **检查点（Checkpoint）**：保存权重以及可选优化器、调度器和训练进度的恢复制品。

详细原理见 [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/01-神经网络怎样学习：从预测到反向传播|01-人工神经网络与前向传播（Artificial Neural Networks and Forward Propagation）]]、[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/01-神经网络怎样学习：从预测到反向传播#5. 怎样知道该改谁：沿计算过程传回梯度|04-反向传播与链式法则（Backpropagation and the Chain Rule）]] 和 [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/优化器与学习率调度|01-梯度下降、优化器与学习率调度（Gradient Descent, Optimizers, and Learning-rate Scheduling）]]。

## 7. 计算机视觉层（Computer Vision）

**重要度：工作常用；本批保留职责骨架。**

- **图像分类（Image Classification）**：给整张图像输出类别。
- **目标检测（Object Detection）**：输出对象类别及位置框。
- **语义分割（Semantic Segmentation）**：给每个像素分配语义类别。
- **实例分割（Instance Segmentation）**：在像素分类基础上区分同类对象实例。
- **主干网络（Backbone）**：提取多层视觉特征。
- **检测头（Detection Head）**：把特征转换为类别、边界框或其他任务输出。
- **非极大值抑制（Non-Maximum Suppression, NMS）**：移除指向同一对象的重复候选框。

## 8. NLP 与大模型层（NLP and LLM）

**重要度：核心高频；本批详细展开。**

```text
语言任务
→ 语料与标签
→ 清洗、Tokenization 与表示
→ 模型训练或预训练模型适配
→ 评估
→ 推理 / RAG / Agent
→ API 与业务应用
```

自然语言处理（Natural Language Processing, NLP）把文本、语音或语言结构转换为分类、序列标签、向量、结构化字段或新文本。大语言模型（Large Language Model, LLM）是其中一种强大的生成和表示模型，但 NLP 不等于 LLM，传统规则、统计模型和小型专用模型仍适合很多任务。

## 9. 工程、部署与安全层（Engineering, Deployment, and Security）

**重要度：核心高频。**

- **模型制品（Model Artifact）**：可加载、版本化和部署的权重、图、配置与词表集合。
- **模型格式（Model Format）**：规定模型结构和权重怎样序列化，例如 ONNX。
- **推理运行时（Inference Runtime）**：在具体硬件上加载并执行模型。
- **模型服务（Model Service）**：通过进程或网络接口提供推理能力。
- **应用服务（Application Service）**：在模型服务外增加业务校验、RAG、权限、工作流和结果格式。
- **容器（Container）**：隔离进程和依赖的可运行环境，不包含完整客体操作系统内核。
- **可观测性（Observability）**：使用日志、指标和追踪解释系统内部发生了什么。
- **认证（Authentication）**：确认“你是谁”。
- **授权（Authorization）**：确认“你能做什么”。

```text
客户端
→ 身份认证与权限检查
→ API Gateway / 应用服务
→ 模型服务 / 数据库 / 外部工具
→ 日志、指标、追踪与审计
```

安全不是最后追加的一层装饰。凭据、权限、输入验证和审计必须贯穿整个请求链。

## 10. 陌生术语分类法（Classification Rules）

1. 先问它是保存数据、执行计算、组织流程，还是规定通信。
2. 再问输入、输出和持久状态是什么。
3. 判断它位于客户端、应用、模型、存储还是基础设施层。
4. 问替换它会影响哪一层：换库、换模型、换协议和换平台影响范围不同。
5. 最后找易混淆对象，主动说明“它不是什么”。

## 11. 复习题（Review Questions）

> [!question] 1. 为什么数据科学不能被简单等同为训练模型？

> [!answer]- 参考答案
> 数据科学还包括业务定义、数据治理、评估、部署、监控和反馈。模型只负责其中的计算映射，无法独自保证数据正确、指标符合业务或线上系统稳定。

> [!question] 2. 库、框架和平台最关键的控制权区别是什么？

> [!answer]- 参考答案
> 使用库时通常是你的代码主动调用它；框架会控制主要生命周期并回调你的代码；平台还负责配置、权限、协作、发布和运营多个组件。

> [!question] 3. 虚拟环境为什么不等于项目目录？

> [!answer]- 参考答案
> 项目目录保存源码和配置，虚拟环境隔离解释器与依赖。两者可以放在一起，但职责不同，也可以一对多或位于不同路径。

> [!question] 4. 数据泄漏为什么不能靠换一个更强模型解决？

> [!answer]- 参考答案
> 泄漏发生在输入和评估设计层，模型已经看到了部署时不存在的信息。更强模型只会更好地利用泄漏，离线分数可能更虚高。

> [!question] 5. 损失函数和评估指标为什么可能不同？

> [!answer]- 参考答案
> 损失函数为训练提供调整参数的信号，指标负责验收。例如交叉熵随预测概率连续变化，便于求梯度；Accuracy 只看选中的类别是否正确，小幅改概率可能不改变它，所以不适合直接作为常规梯度训练目标。二者相关但职责不同。

> [!question] 6. 推理运行时和模型服务分别负责什么？

> [!answer]- 参考答案
> 运行时负责加载模型并在硬件上执行计算；模型服务把这种能力包装成可被其他进程或网络客户端调用的接口。

> [!question] 7. “模型服务返回正常”为什么仍不能证明应用可用？

> [!answer]- 参考答案
> 应用还可能在认证、输入校验、RAG、业务规则、结果格式或下游存储层失败。模型服务只是完整链路中的一层。

> [!question] 8. 认证和授权的顺序通常是什么？

> [!answer]- 参考答案
> 通常先认证确认主体身份，再根据主体、资源和动作做授权。知道“是谁”不代表自动拥有所有权限。

> [!question] 9. 面对陌生工具名，最快的三个判断问题是什么？

> [!answer]- 参考答案
> 先问它保存、执行、编排还是通信；再问输入输出与状态；最后问它位于哪一层以及替换它会影响什么。

> [!question] 10. 为什么上线后仍需监控数据漂移和系统指标？

> [!answer]- 参考答案
> 离线评估只描述过去样本和测试环境。上线后的输入分布、依赖服务、硬件负载和业务规则都可能变化，必须持续观察才能发现失效。

---

返回：[[Notes/数据科学（Data Science）/00-概览（Overview）/01-术语与技术生态图谱（Terminology and Technology Landscape）/00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）|00-数据科学术语与技术生态图谱导航（Data Science Terminology and Technology Landscape Index）]]

核对依据（2026-09-29）：[scikit-learn Pipeline](https://scikit-learn.org/stable/modules/compose.html)。用于核对本篇相关职责与简化调用，不表示覆盖所有版本和部署环境。
