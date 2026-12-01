---
title: "数据预处理与特征工程速查表（Data Preprocessing and Feature Engineering Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - machine-learning
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "scikit-learn 1.5–1.9；以当前稳定版官方文档为准"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# 数据预处理与特征工程速查表（Data Preprocessing and Feature Engineering Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
安装：`python -m pip install scikit-learn`；常用导入：`import sklearn`。训练集拟合一切有状态变换，验证/测试集只调用 `transform`/`predict`。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级依赖后应重新运行示例与测试。
### scikit-learn 包信息（scikit-learn Package Metadata）
- **安装包（Distribution）**：`scikit-learn`。
- **导入模块（Import Module）**：`sklearn`。
- **安装命令（Installation）**：`python -m pip install -U scikit-learn`。
- **用途（Purpose）**：预处理、特征工程、经典机器学习模型、评估、模型选择与流水线。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/机器学习任务与实验设计/00-机器学习任务与可信实验知识笔记]]。

```python
from sklearn.preprocessing import StandardScaler

scaled = StandardScaler().fit_transform([[1.0], [3.0]])
print(scaled.ravel().tolist())  # 输出: [-1.0, 1.0]
```
- **版本边界（Version Boundary）**：持久化的 sklearn 模型不保证跨版本兼容；训练与加载环境应固定相同依赖版本。
## 数据拆分与泄漏防护（Splitting and Leakage Prevention）
先拆分再拟合预处理器；时间数据不得随机打乱未来到过去。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|随机拆分|`train_test_split(X, y, test_size=.2, stratify=y, random_state=42)`|返回训练/测试数组|
|K 折|`KFold(n_splits=5, shuffle=True, random_state=42)`|返回索引划分器|
|分层 K 折|`StratifiedKFold(n_splits=5, shuffle=True, random_state=42)`|保持类别比例|
|分组 K 折|`GroupKFold(n_splits=5)`|同一组不跨训练验证|
|时间序列拆分|`TimeSeriesSplit(n_splits=5)`|返回时间有序划分|
|交叉验证预测|`cross_val_predict(estimator, X, y, cv=5)`|返回每样本折外预测|
|学习曲线|`learning_curve(estimator, X, y, cv=5)`|返回训练规模和分数矩阵|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
from sklearn.model_selection import train_test_split
X = [[i] for i in range(10)]; y = [0]*5 + [1]*5
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=.2, stratify=y, random_state=42)
print(len(X_train), len(X_test), sum(y_test))
# 期望输出:
# 8 2 1
```
## 缺失值与缩放（Imputation and Scaling）
树模型通常不需要缩放；距离、梯度和正则化模型通常需要。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|简单填补|`SimpleImputer(strategy='median')`|返回填补器；fit 学习统计量|
|迭代填补|`IterativeImputer(...)`|实验性多变量填补器|
|缺失指示|`MissingIndicator(features='missing-only')`|返回缺失布尔特征|
|标准化|`StandardScaler()`|构造缩放器；fit学习均值/方差，transform返回缩放数组|
|区间缩放|`MinMaxScaler(feature_range=(0,1))`|缩放到训练集范围|
|稳健缩放|`RobustScaler()`|使用中位数与四分位距|
|单位范数|`Normalizer(norm='l2')`|逐样本缩放，无需学习统计量|
|幂变换|`PowerTransformer(method='yeo-johnson')`|减少偏态并可标准化|
|分位数变换|`QuantileTransformer(output_distribution='normal')`|映射经验分布|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import numpy as np
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
X = np.array([[1., np.nan], [3., 4.], [5., 8.]])
filled = SimpleImputer(strategy="median").fit_transform(X)
scaled = StandardScaler().fit_transform(filled)
print(filled.tolist())
print(np.round(scaled.mean(axis=0), 7).tolist())
# 期望输出:
# [[1.0, 6.0], [3.0, 4.0], [5.0, 8.0]]
# [0.0, 0.0]
```
## 类别、文本与组合特征（Categorical, Text, and Composition）
未知类别策略必须在训练时定义。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|独热编码|`OneHotEncoder(handle_unknown='ignore', sparse_output=True)`|构造编码器；fit_transform/transform返回稀疏矩阵|
|序数编码|`OrdinalEncoder(handle_unknown='use_encoded_value', unknown_value=-1)`|构造编码器；fit_transform/transform返回数值数组|
|标签编码|`LabelEncoder()`|用于目标y；fit学习类别，transform返回整数标签|
|词袋|`CountVectorizer(ngram_range=(1,1), min_df=1)`|构造向量器；fit_transform/transform返回稀疏计数矩阵|
|TF-IDF|`TfidfVectorizer(ngram_range=(1,2), max_features=None)`|构造向量器；fit_transform/transform返回稀疏权重矩阵|
|列级变换|`ColumnTransformer(transformers, remainder='drop')`|构造列变换器；fit_transform/transform执行并拼接|
|多项式特征|`PolynomialFeatures(degree=2, include_bias=False)`|构造变换器；transform生成幂次及交互特征|
|自定义变换|`FunctionTransformer(func, validate=False)`|返回可放进 Pipeline 的变换器|
|特征联合|`FeatureUnion(transformer_list)`|横向拼接多个变换输出|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
X = pd.DataFrame({"age": [20, 40], "city": ["A", "B"]})
prep = ColumnTransformer([("num", StandardScaler(), ["age"]), ("cat", OneHotEncoder(sparse_output=False), ["city"])])
print(prep.fit_transform(X).tolist())
# 期望输出:
# [[-1.0, 1.0, 0.0], [1.0, 0.0, 1.0]]
```
## 特征选择与不平衡（Feature Selection and Imbalance）
特征选择必须在交叉验证内部拟合；重采样也只作用于训练折。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|低方差过滤|`VarianceThreshold(threshold=0)`|返回保留特征的变换器|
|单变量选择|`SelectKBest(score_func=f_classif, k=10)`|构造选择器；fit评分，transform保留选中列|
|模型选择|`SelectFromModel(estimator, threshold='median')`|按模型重要性选特征|
|递归消除|`RFE(estimator, n_features_to_select=...)`|迭代删除较弱特征|
|类别权重|`class_weight='balanced'`|按频率反比调整损失权重|
|样本权重|`estimator.fit(X, y, sample_weight=w)`|影响训练目标，返回已拟合模型|
|随机过采样|`RandomOverSampler(random_state=42)`|imblearn采样器；fit_resample返回重采样X、y|
|SMOTE|`SMOTE(random_state=42)`|fit_resample合成少数类样本；只用于训练折|
|随机欠采样|`RandomUnderSampler(random_state=42)`|fit_resample返回欠采样X、y，不删除源文件|

### 参数与边界（Parameters and Boundaries）
- **输入检查（Input Validation）**：先确认类型、形状、编码、空值与取值范围。
- **副作用（Side Effect）**：区分返回新对象、原地修改与外部状态变更。
- **失败处理（Failure Handling）**：捕获具体异常并保留足够上下文，不用空的 `except` 吞掉错误。

### 组合示例（Combined Example）
```python
import numpy as np
from sklearn.feature_selection import VarianceThreshold
X = np.array([[1, 0, 3], [1, 2, 4], [1, 4, 5]])
sel = VarianceThreshold()
print(sel.fit_transform(X).tolist())
print(sel.get_support().tolist())
# 期望输出:
# [[0, 3], [2, 4], [4, 5]]
# [False, True, True]
```
## 预处理状态与输出检查

- 构造器返回对象，不是数据；`fit`保存状态，`transform`使用状态，`fit_transform`在训练侧生成特征。目标编码等可能内部交叉拟合，不保证等同于fit后transform。
- `StandardScaler`使用总体方差约定；稀疏矩阵不要默认居中。`MinMaxScaler`对新样本可能输出训练范围之外的值，是否clip应明确。
- `SimpleImputer`遇到全空列时检查策略与`keep_empty_features`；不能假设所有列一定保留。`IterativeImputer`需先启用对应实验接口。
- `OneHotEncoder(handle_unknown='ignore')`将未知类别编码为该特征组全0；与drop配合可能和基准类混淆，不等于模型理解了新类别。
- `ColumnTransformer`按分支顺序拼接；最终是否稀疏还受`sparse_threshold`影响，不能仅凭某一分支判断。用`get_feature_names_out()`核对列语义。
- 搜索器包住完整预处理与模型Pipeline，才能在搜索的每折重新拟合变换；模型内部CV并不自动重拟合外层缩放器。

机制与完整例子：[[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/数据预处理与特征工程/00-数据预处理与特征工程知识笔记|00-数据预处理与特征工程知识笔记]]。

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
- [[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/机器学习任务与实验设计/02-实验分数怎样才可信：时间、状态与对照|实验流程与数据泄漏]]
- [[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/数据预处理与特征工程/00-数据预处理与特征工程知识笔记|数据预处理与特征工程]]
- [[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/神经网络怎样学习/07-从预测到可信分数：分类、回归与评估边界|分类与回归评估]]、[[Notes/人工智能（Artificial Intelligence）/03-机器学习（Machine Learning）/机器学习任务与实验设计/03-怎样选模型并解释结果：搜索、曲线与特征依赖|调参、曲线与解释]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/NumPy数组与数值计算/00-NumPy数组与数据布局知识笔记|NumPy数组与数值计算]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/00-Pandas表格与数据处理知识笔记|Pandas表格与数据处理]]
- [[Notes/数据科学（Data Science）/数据处理与分析（Data Processing and Analysis）/Pandas表格与数据处理/00-Pandas表格与数据处理知识笔记|Pandas表格与数据处理]]
## 官方参考（Official References）
- [scikit-learn 用户指南](https://scikit-learn.org/stable/user_guide)
