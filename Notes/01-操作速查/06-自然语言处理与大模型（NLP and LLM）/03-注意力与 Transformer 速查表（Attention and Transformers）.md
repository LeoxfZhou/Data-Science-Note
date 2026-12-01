---
title: "注意力与 Transformer 速查表（Attention and Transformers Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - nlp/transformer
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11+；PyTorch/Hugging Face 配套稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-10-02
verified_at: 2026-10-02
---
# 注意力与 Transformer 速查表（Attention and Transformers Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
文本流水线必须保存分词器、词表、特殊 token、最大长度、标签映射和评估脚本；训练与推理完全复用。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点做最小验证，不默认逐块运行；本页预期输出不是本机实测记录。
## 缩放点积注意力（Scaled Dot-product Attention）
注意力按查询与键的匹配度汇总值；大白话：当前 token 给其他位置打分，再按分数加权取信息。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|投影|`Q=XWq; K=XWk; V=XWv`|返回查询、键、值|
|分数|`Q @ K.transpose(-2,-1) / sqrt(dk)`|返回注意力 logits|
|掩码|`scores.masked_fill(mask,float("-inf"))`|返回新分数；带下划线masked_fill_才原地修改|
|权重|`softmax(scores,dim=-1)`|返回和为 1 的权重|
|汇总|`weights @ V`|返回上下文|
|官方实现|`F.scaled_dot_product_attention(q,k,v,attn_mask=None,is_causal=False)`|返回注意力输出|
|多头|`nn.MultiheadAttention(embed_dim,num_heads,batch_first=True)`|先构造模块；调用后返回输出和可选权重|
|因果掩码|`上三角未来位置为不可见`|阻止自回归泄漏|

### 参数与边界（Parameters and Boundaries）
- 常见分头输入Q为(B,H,L,dk)、K为(B,H,S,dk)、V为(B,H,S,dv)，分数为(B,H,L,S)，输出为(B,H,L,dv)。交叉注意力的L和S不必相等；默认缩放按Q/K的dk而非dv。
- 布尔掩码方向必须按接口区分：masked_fill和MultiheadAttention的True表示屏蔽，SDPA的True表示允许参与。浮点掩码则加到分数，通常可见位置0、屏蔽位置负无穷；不能把0/1浮点当布尔屏蔽。
- SDPA按dropout_p执行Dropout，调用者评估时须显式传0.0，外层eval不会替函数改参数。Softmax归一化是在Dropout之前；Dropout后权重和未必为1。例中默认dropout_p=0，数字为手算近似，float32转列表可能显示更长尾数。

### 组合示例（Combined Example）
```python
import torch
import torch.nn.functional as F
q=k=v=torch.tensor([[[[1.,0.],[0.,1.]]]])
y=F.scaled_dot_product_attention(q,k,v)
print(tuple(y.shape))
print(torch.round(y[0,0],decimals=3).tolist())
# 期望输出:
# (1, 1, 2, 2)
# 约 [[0.670, 0.330], [0.330, 0.670]]（浮点tolist可能显示更多尾数）
```
## Transformer 模块（Transformer Blocks）
残差路径、归一化、注意力与前馈网络构成基本块。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|编码层|`nn.TransformerEncoderLayer(d_model,nhead,batch_first=True)`|返回模块|
|编码堆栈|`nn.TransformerEncoder(layer,num_layers)`|返回编码器|
|解码层|`nn.TransformerDecoderLayer(d_model,nhead,batch_first=True)`|返回模块|
|完整模块|`nn.Transformer(d_model,nhead,...)`|返回编码器-解码器|
|前馈|`Linear(d,4d) -> GELU -> Linear(4d,d)`|返回同维表示|
|层归一|`nn.LayerNorm(d_model)`|返回同形状 Tensor|
|残差|`x=x+sublayer(x)`|保持形状并改善梯度流|
|位置编码|`正弦/学习/旋转位置编码`|向顺序注入位置信息|
|padding mask|src_key_padding_mask shape `(N,S)`|True 位置被忽略|

### 参数与边界（Parameters and Boundaries）
- nn模块构造与前向调用分开；MultiheadAttention调用mha(q,k,v)返回(output,weights)，need_weights=False时第二项为None。默认权重跨头平均，若需(B,H,L,S)须average_attn_weights=False。
- d_model必须能被nhead整除；PyTorch原生Transformer模块不自动添加词嵌入、位置编码或词表输出头。表中4d和GELU是常见设计示意，不是EncoderLayer所有默认值；显式设置dim_feedforward和activation。
- src_key_padding_mask只阻止读取无效键，不保证padding查询行输出为零；池化/损失仍须屏蔽。残差两路须轴语义一致，不能将意外广播当正确连接。norm_first控制归一化位置，不改变这些合同。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
layer=nn.TransformerEncoderLayer(16,4,batch_first=True)
x=torch.randn(2,5,16); y=layer(x)
print(tuple(y.shape))
# 期望输出:
# (2, 5, 16)
```
## 长序列、缓存与调试（Long Context, Cache, and Debugging）
标准注意力对序列长度的矩阵成本为平方级；缓存只避免重复计算过去 K/V。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|KV Cache|`每层保存历史 key/value`|自回归每步追加并返回缓存|
|Flash Attention|`融合内核计算精确注意力`|减少中间显存，受 dtype/设备约束|
|局部注意力|`每位置只看窗口`|降低长序列成本|
|RoPE|`对 Q/K 施加旋转位置变换`|注入相对位置信息|
|ALiBi|`注意力分数加距离偏置`|无需位置嵌入表|
|梯度检查点|`torch.utils.checkpoint.checkpoint(fn,*args)`|用额外计算换激活显存|
|检查权重|`need_weights=True`|返回注意力权重但可能禁用最快路径|
|掩码检查|`验证每行至少一个可见 key`|避免 softmax 全 `-inf` 产生 NaN|
|形状约定|`明确 batch/head/sequence/dim 顺序`|避免静默广播|

额外检查：NumPy 多维数组 `.T` 会反转全部轴；只交换最后两个轴应明确使用 `swapaxes(-1, -2)`。FlashAttention 需要跨块维护统一的 Softmax 状态，不能把各块独立归一化后相加；KV 分页则属于缓存布局管理，不是改变 Softmax 的数学定义。FFN 的逐位置共享只针对同一层各位置，SwiGLU 的门控分支也不能漏算为普通两矩阵 FFN。

### 参数与边界（Parameters and Boundaries）
- 缓存需匹配同一模型、层、请求历史和位置编号；拼接历史K/V后查询长度可能为1、键长为历史长度，因果对齐不能盲目套方阵上三角。按绝对位置构造可见性，核对所用接口非方阵is_causal对齐定义。
- KV缓存减少历史重复计算，但每个新查询仍读取历史键；总内存还含权重、激活、分配器和工作区。FlashAttention的精确指数学目标不作稀疏近似，不保证浮点逐位相同或任意设备都走融合核。
- 梯度检查点重算需保持相关随机与外部状态合同；有副作用的fn可能被重复调用，use_reentrant等选项按版本显式选择。全不可见行无合法Softmax分布，不能依赖不同内核的零值或NaN表现当作正确处理。

### 组合示例（Combined Example）
```python
import torch
S=4
mask=torch.triu(torch.ones(S,S,dtype=torch.bool),diagonal=1)
print(mask.int().tolist())
# 此处True/1是“屏蔽未来”的掩码；若传给SDPA的布尔attn_mask，应取~mask。
# 期望输出:
# [[0, 1, 1, 1], [0, 0, 1, 1], [0, 0, 0, 1], [0, 0, 0, 0]]
```
## 结构选择与缓存估算（Architecture and Cache Budget）

- **位置**：RoPE 旋转 Q/K，ALiBi 在分数中加距离偏置；能计算远位置不代表能理解长文本。
- **缓存**：普通同宽 K/V 按 `2 × batch × length × layers × kv_heads × head_dim × bytes` 估算；GQA 减少 K/V 头。MLA 应按潜在表示和位置键估算。
- **执行**：FlashAttention 跨块维护最大值、指数和与加权和，减少中间矩阵读写；不是每块独立 Softmax，也未将全注意力算术量变成线性。
- **FFN 容量**：MoE 只调用选定专家，但所有专家权重仍须可访问；检查负载、溢出和通信，不能用激活参数代替总显存预算。

```python
# 单请求 4096 Token、32 层、2 个 KV 头、每头 128 维、每元素 2 字节。
# 首个 2 表示 K 和 V；不含权重、分页与运行时工作区。
cache_bytes = 2 * 1 * 4096 * 32 * 2 * 128 * 2
print(cache_bytes / 1024**3)  # 输出：0.125（GiB）
```

机制与数值验证：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/长上下文与稀疏计算/01-长对话怎样继续读：位置表示与KV缓存|现代注意力、KV 压缩与长上下文（Modern Attention, KV Compression, and Long Context）]]；[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/长上下文与稀疏计算/03-参数很多却不全算：混合专家与路由|混合专家模型与稀疏路由（Mixture of Experts and Sparse Routing）]]。


## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，排查数据、损失和指标链路；小样本过拟合不证明全流程正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：按任务设置eval及梯度模式，统一预处理与输出schema；SDPA函数的Dropout仍须显式控制。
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
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/00-序列状态与Transformer知识笔记|序列状态与Transformer知识笔记]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN骨干结构与取舍/02-深层网络怎样保留与复用信息|07-SENet 通道注意力与特征重标定（SENet Channel Attention and Feature Recalibration）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/02-从固定摘要到按需读取的序列生成|Seq2Seq 与注意力机制]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|Transformer 架构与注意力]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/01-Transformer 架构与注意力|01-Transformer 架构与注意力（Transformer Architecture and Attention）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Transformer实现与训练生成/01-把注意力接成可组合的编码器|Transformer PyTorch 核心组件实现]]、[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/Transformer实现与训练生成/02-把编码器和解码器接成训练与生成|Transformer PyTorch 模型组装与执行流]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/04-从评论特征到fastText分类结果|FastText 文本分类与词向量]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型|04-NLP 迁移学习（NLP Transfer Learning）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/01-从固定词向量到上下文表示：ELMo与BERT|05-BERT 原理与模型族（BERT Principles and Family）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/01-从固定词向量到上下文表示：ELMo与BERT|06-ELMo 上下文词表示（ELMo Contextual Embeddings）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/02-从下一词预测到上下文学习：GPT与空白填充|07-GPT 模型演进（GPT Model Evolution）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型|08-BERT、GPT 与 ELMo 对比（BERT, GPT, and ELMo Comparison）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|Hugging Face Transformers]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/03-注意力 Seq2Seq 机器翻译（Attention Seq2Seq Translation）|03-注意力 Seq2Seq 机器翻译（Attention Seq2Seq Translation）]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/04-Transformer 机器翻译（Transformer Machine Translation）|04-Transformer 机器翻译（Transformer Machine Translation）]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/05-Transformer 语言模型（Transformer Language Model）|05-Transformer 语言模型（Transformer Language Model）]]
## 官方参考（Official References）
- [Hugging Face Tokenizer 文档](https://huggingface.co/docs/transformers/main_classes/tokenizer)

- [SDPA掩码与Dropout合同](https://docs.pytorch.org/docs/2.15/generated/torch.nn.functional.scaled_dot_product_attention.html)
- [多头注意力返回值与掩码](https://docs.pytorch.org/docs/2.15/generated/torch.nn.MultiheadAttention.html)
