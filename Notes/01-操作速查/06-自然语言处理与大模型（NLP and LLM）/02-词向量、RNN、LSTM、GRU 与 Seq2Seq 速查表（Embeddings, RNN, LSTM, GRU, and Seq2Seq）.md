---
title: "词向量、RNN、LSTM、GRU 与 Seq2Seq 速查表（Embeddings, RNN, LSTM, GRU, and Seq2Seq Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - nlp/sequence-models
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11+；PyTorch/Hugging Face 配套稳定版"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# 词向量、RNN、LSTM、GRU 与 Seq2Seq 速查表（Embeddings, RNN, LSTM, GRU, and Seq2Seq Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
文本流水线必须保存分词器、词表、特殊 token、最大长度、标签映射和评估脚本；训练与推理完全复用。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行；本页预期输出不是本机实测记录。
## 词向量与嵌入（Embeddings）
嵌入把离散 ID 映射为稠密向量；相近向量只表示训练目标下的相似。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|嵌入层|`nn.Embedding(vocab_size,dim,padding_idx=pad_id)`|输入 ID，返回 `(...,dim)`|
|预训练权重|`nn.Embedding.from_pretrained(weight,freeze=True)`|返回嵌入层|
|词袋嵌入|`nn.EmbeddingBag(num_embeddings,dim,mode='mean')`|直接归约变长集合|
|余弦相似|`F.cosine_similarity(a,b,dim=-1)`|返回去掉比较维的相似度|
|Word2Vec|`gensim.models.Word2Vec(sentences,vector_size=...)`|返回训练模型|
|FastText|`gensim.models.FastText(...)`|利用子词处理未登录词|
|padding|`pad_sequence(sequences,batch_first=True)`|返回补齐批张量|
|打包|`pack_padded_sequence(x,lengths,batch_first=True,enforce_sorted=False)`|返回 PackedSequence|

### 参数与边界（Parameters and Boundaries）
- Embedding输入整数ID须在词表范围内；padding_idx只控制该行的嵌入梯度，不自动屏蔽池化、注意力或后续循环状态。新建层的padding行默认零；加载或手工改写权重后不能保证仍零。
- EmbeddingBag构造后还需按输入形式传二维ID或一维ID与offsets；mean是袋内归约，不保留词序。FastText未登录词向量来自已学习子词组合，不保证语义可靠。
- pad_sequence和pack_padded_sequence来自torch.nn.utils.rnn。pack要求正长度、有效Token在前且右侧补齐；lengths若为Tensor须在CPU，不能大于真实时间轴。enforce_sorted=False可内部排序；输出需相应解包/还原，不能把PackedSequence当普通密集张量。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
emb=nn.Embedding(10,4,padding_idx=0)
x=torch.tensor([[1,2,0],[3,0,0]])
print(tuple(emb(x).shape))
print(emb(x)[0,2].tolist())
# 期望输出:
# (2, 3, 4)
# [0.0, 0.0, 0.0, 0.0]
```
## RNN、LSTM 与 GRU（Recurrent Networks）
循环网络按时间更新状态；LSTM/GRU 用门控缓解长依赖梯度问题。大白话：门决定记住、忘掉和输出什么。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|RNN|`nn.RNN(input_size,hidden_size,num_layers=1,batch_first=True)`|返回序列输出和 h_n|
|LSTM|`nn.LSTM(input_size,hidden_size,bidirectional=False)`|返回输出及 `(h_n,c_n)`|
|GRU|`nn.GRU(input_size,hidden_size,batch_first=True)`|返回输出和 h_n|
|双向|`bidirectional=True`|无投影时output最后维为`2*hidden_size`|
|层间 Dropout|`dropout=p`|仅多层循环层之间生效|
|初始状态|h0 shape `(layers*directions,N,H)`|传入或默认为零|
|裁剪梯度|`clip_grad_norm_(model.parameters(),max_norm)`|返回裁剪前范数|
|最后有效状态|`按方向与有效长度取终态`|需区分padding、打包与双向语义|

### 参数与边界（Parameters and Boundaries）
- 表中nn.RNN/LSTM/GRU先构造模块，调用后才返回状态。batch_first只改变输入/output的批量轴，不改变h_n/c_n；LSTM默认batch_first=False，不能照搬其他行默认值。
- 无投影时h_n为(layers*directions,N,H)，LSTM的c_n同形。proj_size>0时h宽为proj_size、c宽仍hidden_size；双向output末维为2*proj_size而非2*hidden_size。
- 双向output在最后位置的反向部分只读到原句右端，不等于两方向终态；取最后层h_n的两方向再拼接。普通padding输入也会更新状态，不能直接把h_n当最后有效Token状态；先正确pack或按任务屏蔽/索引。
- 层间dropout只作用于非末层的层间输出，单层无此效果；门控缓解而不保证消除梯度问题，双向不能偷看自回归目标的未知未来。

### 组合示例（Combined Example）
```python
import torch
from torch import nn
x=torch.randn(2,5,3)
rnn=nn.LSTM(3,4,batch_first=True,bidirectional=True)
out,(h,c)=rnn(x)
print(tuple(out.shape),tuple(h.shape),tuple(c.shape))
# 期望输出:
# (2, 5, 8) (2, 2, 4) (2, 2, 4)
```
## Seq2Seq、解码与评估（Seq2Seq and Decoding）
教师强制用于训练，推理时模型消费自身输出，存在暴露偏差。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|编码器|`encoder(src,lengths)`|返回上下文和状态|
|教师强制|`decoder_input=target[:,t-1]`|训练时使用真值前 token|
|贪心解码|`next_id=logits.argmax(-1)`|返回局部最高概率 token|
|束搜索|`保留 top-k 累计对数概率序列`|返回候选序列|
|长度惩罚|`score / length**alpha（示意，length>=1）`|按所用解码器定义调整长度偏好，并非统一公式|
|结束判断|`生成 eos 或达到 max_new_tokens`|停止当前序列|
|掩码损失|`CrossEntropyLoss(ignore_index=pad_id)`|padding 不计损失|
|注意力|`softmax(query·keys) @ values`|返回上下文向量|
|Scheduled Sampling|`按概率混用真值和模型输出`|缓解训练推理输入差异|

### 参数与边界（Parameters and Boundaries）
- **形状与类型（Shape and Type）**：在模块边界写明批次轴、特征轴、数据类型和返回结构。
- **训练与推理（Train and Inference）**：区分训练态、评估态、梯度记录和随机层行为。
- **资源与副作用（Resources and Side Effects）**：显式管理设备、显存、文件、网络和外部服务。
- **失败边界（Failure Boundary）**：对空输入、长度不齐、越界标签、数值溢出和版本差异给出检查。

### 组合示例（Combined Example）
```python
import torch
logits=torch.tensor([[[1.,3.],[4.,2.]]])
ids=logits.argmax(-1)
print(ids.tolist())
# 期望输出:
# [[1, 0]]
```
## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，排查数据、损失和指标链路；小样本能过拟合不证明全流程正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：按任务设置eval并关闭梯度，统一预处理与输出schema；eval不关闭所有随机源。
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
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/上下文读取与Transformer/00-序列状态与Transformer知识笔记|对应知识笔记与讲义入口]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/01-从循环状态到门控记忆与字符生成|01-循环神经网络、词嵌入与文本生成（RNN, Word Embedding, and Text Generation）]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/循环状态与结构化序列/02-从固定摘要到按需读取的序列生成|Seq2Seq 与注意力机制]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/04-从评论特征到fastText分类结果|FastText 文本分类与词向量]]
- [[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/03-注意力 Seq2Seq 机器翻译（Attention Seq2Seq Translation）|03-注意力 Seq2Seq 机器翻译（Attention Seq2Seq Translation）]]
## 官方参考（Official References）
- [Hugging Face Tokenizer 文档](https://huggingface.co/docs/transformers/main_classes/tokenizer)

- [LSTM输入、投影与双向终态](https://docs.pytorch.org/docs/2.15/generated/torch.nn.LSTM.html)
