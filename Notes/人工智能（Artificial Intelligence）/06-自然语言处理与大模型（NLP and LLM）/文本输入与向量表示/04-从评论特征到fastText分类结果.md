---
title: 从评论特征到fastText分类结果
status: promoted
created: "2026-10-19"
tags:
  - data-science/nlp
---
# 从评论特征到fastText分类结果

客服收到“耳机 配送 很 慢，包装 也 破了”，希望自动分给物流和包装问题队列。这里的目标不是生成回复，也不是找相似词，而是从一段文字返回一个或多个业务标签。

fastText提供轻量的监督文本分类（Supervised Text Classification）：读取带标签样本，把词及可选短语片段变成向量，汇总后判断标签。我们沿这条评论走完**准备样本→提取特征→得到分数→选择标签→检查效果→保存部署**。词向量无监督训练是同一库的另一种任务，详见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/03-从上下文预测学到词向量#5. 完整词没见过，能不能借字符片段？|词向量与字符片段]]，不是本篇训练目标。

## 1. 先决定答案可以有几个，再写训练文件

若业务只允许一个“主要问题”，可以把每条评论标成一个互斥类别；若物流慢、包装破损都要处理，就必须允许多标签（Multi-label）。这是业务契约，不是等模型预测后再随意选的展示方式。本篇采用多标签问题分类。

fastText训练文件使用UTF-8，一行一条样本，标签默认以`__label__`开头；标签与已经分好的文本词元之间用ASCII空格分隔：

```text
__label__logistics 耳机 配送 很 慢
__label__packaging 包装 破损
__label__logistics __label__packaging 耳机 配送 慢 包装 也 破了
```

这三行说明数据格式，不是足够训练可靠分类器的数据集。fastText不会自动理解中文分词边界；整句中文不加空格时，可能被看作一个长词。它按特定ASCII分隔字节处理，而不是Python所有Unicode空白。训练和预测必须复用同一预处理规则，不能训练分成词、预测突然按字切。

下面是自己的输入检查器，不冒充fastText内部解析器。它要求上游已把分隔符规范成单个ASCII空格，并拒绝空标签、重复标签、空正文和多行输入，避免格式错误悄悄变成训练样本。

```python
def parse_line(line):
    # 本接口接收“已去掉行结束符的一条记录”，不接收整份文件。
    if not isinstance(line, str) or not line:
        raise ValueError("需要非空单行字符串")
    if any(ch.isspace() and ch != " " for ch in line) or "\x00" in line:
        raise ValueError("先统一分隔符，并去掉行结束符")
    fields = line.split(" ")
    if any(not field for field in fields):
        raise ValueError("字段之间只能有一个空格，不能有首尾空格")
    labels = [f for f in fields if f.startswith("__label__")]
    tokens = [f for f in fields if not f.startswith("__label__")]
    if not labels or any(f == "__label__" for f in labels):
        raise ValueError("缺少有效标签名")
    if len(set(labels)) != len(labels) or not tokens:
        raise ValueError("标签重复或文本为空")
    return labels, tokens

labels, tokens = parse_line("__label__logistics __label__packaging 配送 慢 包装 破了")
print(labels)  # 输出: ['__label__logistics', '__label__packaging']
print(tokens)  # 输出: ['配送', '慢', '包装', '破了']
```

每条记录还应在训练文件之外保留订单、用户、来源和时间，方便切分与回查，不把这些身份信息无意写进公开模型。重复评论、同一订单的改写不能跨训练与测试泄漏。面向未来评论可使用时间切分；需要评估新用户则考虑用户分组。文件前80%/后20%不天然错误，也不天然正确：只有顺序确实对应所需评估场景时才有意义。人工确定的清洗规则可以预先定义，**从数据学习的词表、统计或规则选择**则不能偷看测试集。

## 2. 先汇总词，再解释为什么短语特征有帮助

分类器先为每次出现的输入特征查向量，再平均成一条评论的隐藏表示（Hidden Representation）$h$。这里“隐藏”只是模型内部的数值摘要，不代表深层推理。

设特征出现列表为$F(x)$，向量维度为$d$，特征$f$查到$e_f\in\mathbb R^d$：

$$
h(x)=\frac1{|F(x)|}\sum_{f\in F(x)}e_f.
$$

列表保留重复次数。“慢 慢 配送”中慢出现两次，就贡献两次。把它先去重成集合会改变模型输入。随后输出层用每个标签的向量给$h$打分；官方fastText此处没有独立偏置参数，不把通用线性层的$+b$硬写成库的实际结构。

```python
from math import exp

# 人工两维坐标，只展示数据流，不声称两个维度各有真实业务含义。
features = [[1.0, 0.0], [1.0, 0.0], [0.0, 1.0]]
h = [sum(row[j] for row in features) / len(features) for j in range(2)]
weights = [[3.0, 0.0], [0.0, 3.0]]  # 物流、包装的输出行。
scores = [sum(a*b for a, b in zip(row, h)) for row in weights]
probabilities = [1/(1+exp(-s)) for s in scores]
print([round(v, 3) for v in h])  # 输出: [0.667, 0.333]
print(scores)  # 输出: [2.0, 1.0]
print([round(p, 4) for p in probabilities])  # 输出: [0.8808, 0.7311]
# 结果: 独立Sigmoid允许两个标签同时高分；这不是实际训练结果。
```

只平均单词会丢顺序。例如英文`not good`中，两个词分别提供线索，却没有专门代表“not紧挨着good”的参数。词N元组（Word N-gram）补上连续词组合；`wordNgrams=2`加入相邻双词特征，不是把每个词拆成两个字。

```python
tokens = ["not", "good", "service"]
bigrams = list(zip(tokens, tokens[1:]))
print(bigrams)  # 输出: [('not', 'good'), ('good', 'service')]
# 结果: 额外保留局部邻接顺序；真实fastText把组合哈希成特征ID，不直接存这些tuple。
```

字符N元组（Character N-gram）则处理一个词内部的拼写片段，参数是`minn/maxn`，有利于共享词形和罕见词信号。它与词N-gram作用不同。监督分类默认`wordNgrams=1`、`minn=maxn=0`，因此默认并没有启用字符子词。英文词缀的有效长度不能未经评估照搬中文；固定哈希桶的碰撞还可能让不相干片段共享参数。

> [!question] 理解检查
> 加入bigram后，是否已经能可靠理解“虽然之前不太好，但这次完全没有问题”这样的长距离转折？

> [!answer]- 参考答案
> 不能保证。bigram增加相邻两词的信号，最后仍做汇总，没有显式建立整句长距离关系。它能改善部分局部顺序错误，但不等于获得上下文模型的组合能力。

![[Attachments/Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/04-从评论特征到fastText分类结果/04-从评论特征到fastText分类结果-20260813120000127.png]]

*分类器结构：每次出现的词/启用的N-gram特征查表，汇总为h后交给输出层。它是浅层特征汇总，不是Transformer；重复特征计次，标签是否互斥由loss决定。*

## 3. 分数怎样变成一个或多个标签？

单标签任务可用Softmax：所有类别一起归一化，总和为1，表达互斥竞争。标签很多时可考虑层次Softmax（Hierarchical Softmax，HS），通过树组织输出；训练已知目标路径可省计算，Top-k预测仍须搜索，并非永远只走一条路径。

本篇的物流、包装可以同时成立，因此使用一对其余（One-vs-All，OVA）：每个标签独立判断“有/没有”。上一节的0.8808与0.7311之和大于1是允许的。概率输出也不保证已校准：分数0.8不能未经验证就解释成实际事件80%正确。树路径、损失和OVA区别可深入[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/03-从上下文预测学到词向量#4. 词表很大时：少抽一些对比题，还是沿树做判断？|输出目标机制]]。

预测时有两个不同限制：`k`规定最多返回几个最高分标签；`threshold`过滤低于指定分数的标签。比如上节两个分数，`k=2,threshold=0.8`只留下物流；`k=1,threshold=0.5`也只返回物流，但原因是数量限制。提高阈值可以减少误报，同时漏掉更多真实问题。

不应在测试集上反复挑阈值。先在验证集按误报/漏报成本选择，再用未参与选择的测试集报告结果。没有标签返回时，应明确“低置信/需人工处理”，而不是自动当“没有任何问题”。

## 4. 用同一套文件契约训练并恢复模型

先准备`data/train.txt`与`data/valid.txt`，格式来自第1节，分词规则固定。下面调用会真的读取文件、训练并保存模型，不会替你生成有效语料。本段是接口示例，不以三行教学样本冒充训练集。

```python
from pathlib import Path
import fasttext

train_path = Path("data/train.txt")
valid_path = Path("data/valid.txt")
if not train_path.is_file() or not valid_path.is_file():
    raise FileNotFoundError("先准备已切分、预分词的训练和验证文件")
output = Path("outputs/comment_classifier")
output.mkdir(parents=True, exist_ok=False)  # 已存在则停止，不覆盖之前的实验。

model = fasttext.train_supervised(
    input=str(train_path), loss="ova", lr=0.2, epoch=20,
    dim=100, wordNgrams=2, minn=0, maxn=0, thread=4,
)
labels, probabilities = model.predict("耳机 配送 慢 包装 也 破了", k=2, threshold=0.2)
print(labels)
print(probabilities)
# 输出模式: 标签tuple及同序概率数组；可能少于2个，标签和分数取决于训练结果。
count, precision, recall = model.test(str(valid_path), k=2, threshold=0.2)
print(count, precision, recall)
# 输出结构: 评估样本数、聚合Precision、聚合Recall，不把第二项笼统叫准确率。
path = output / "comments.bin"
model.save_model(str(path))
loaded = fasttext.load_model(str(path))
# 副作用: 创建独立实验目录、训练并写入comments.bin；loaded恢复同一模型。
# 结果: loaded是恢复的分类模型；质量分数须由实际语料评测取得。
```

`lr`是学习率，过大可能不稳定；`epoch`控制遍历次数，训练损失下降不证明泛化改善；`dim`控制隐藏向量长度，增大会增加内存与计算。`thread`影响速度和运行差异，不把日志中的每秒词数当跨硬件固定输出。要比较字符子词，可另开实验只把`minn/maxn`改为适合数据的范围，而不是同时改全部参数后无法归因。

`train_supervised`返回模型对象；`predict`接收单行字符串，也能接收字符串列表，批量时结果会增加样本这一层；`test`读取标注文件；`save_model/load_model`负责二进制模型保存恢复。模型文件不包含你的全部业务预处理代码、数据来源和阈值决策，因此这些配置也要一起版本化。加载后用固定少量样本核对预测一致性，再接入服务。

## 5. 看懂P与R：返回得少，也会改变分母

精确率（Precision）问“返回的标签里有多少正确”；召回率（Recall）问“真实应有的标签找回多少”。对一条样本，预测集合为$P$、真实标签集合为$G$：

$$
\mathrm{Precision}=\frac{|P\cap G|}{|P|},\qquad
\mathrm{Recall}=\frac{|P\cap G|}{|G|}.
$$

只有确实返回$k$个时，前者分母才可写成$k$。阈值过滤可能使返回不足$k$；没有预测时精确率分母为0，必须声明软件或报告的约定。fastText的`test`聚合实际预测数和正确数，不能一律按“样本数×k”计算，也不是逐样本Precision简单平均。

```python
gold = [{"logistics", "packaging"}, {"logistics"}]
predicted = [{"logistics"}, {"logistics", "packaging"}]
correct = sum(len(g & p) for g, p in zip(gold, predicted))
pred_count = sum(map(len, predicted))
gold_count = sum(map(len, gold))
precision = correct / pred_count if pred_count else 0.0
recall = correct / gold_count if gold_count else 0.0
print(correct, pred_count, gold_count)  # 输出: 2 3 3
print(round(precision, 3), round(recall, 3))  # 输出: 0.667 0.667
# 结果: k=2但第一条只返回1个，不能把Precision分母写成2×2=4。
# 约定: 这个教学计算器的零分母返回0；不是宣称所有库版本都采用此约定。
```

单标签、每条恰好返回一个标签且统计范围相同时，P@1与Accuracy数值可相同；多标签就不应这么叫。还应报告逐标签指标：Micro-F1把决策汇总后算F1，Macro-F1先逐标签计算再平均，更容易暴露少数类退化。F1是精确率和召回率的调和平均，不能代替查看究竟漏了什么。

把错误按高频/低频标签、短/长评论、OOV和语言切片。若字符片段提高总分却损害关键短词类别，要检查分词粒度、片段长度与哈希冲突；不能因为总体变好就忽略业务关键错误。词向量近邻好看也不能代替分类评估。

> [!question] 理解检查
> 阈值调高后P变高、R变低，是模型一定变好了，还是一种不同取舍？

> [!answer]- 参考答案
> 是取舍：筛掉低分标签，可能少误报但多漏报。应结合业务成本、返回覆盖率与关键标签切片判断。只报告P会隐藏被放弃的问题。

## 6. 模型很小，是否就可以直接部署？

fastText适合CPU资源、延迟和内存受限的分类基线；它不是跨度抽取、证据引用或多步推理系统。长距离否定、指代和同词异义仍可能失败，必要时与上下文模型比较。业务需要“为什么判这个标签”的可追溯证据时，分类分数本身也不是原文证据。

量化（Quantization）用更紧凑的参数表示减少存储。fastText提供监督模型压缩接口，但不能假设压缩后预测完全不变。为了可回退，应从原模型加载另一个对象再量化：

```python
from pathlib import Path
import fasttext

original = Path("outputs/comment_classifier/comments.bin")
quantized_path = original.with_name("comments.ftz")
if quantized_path.exists():
    raise FileExistsError("量化输出已存在，请使用新的实验目录")
compressed = fasttext.load_model(str(original))
compressed.quantize(input="data/train.txt", retrain=True)
print(compressed.test("data/valid.txt", k=2, threshold=0.2))
# 输出结构: (样本数, Precision, Recall)；与量化前相同切分、k、threshold比较。
compressed.save_model(str(quantized_path))
# 副作用: 在内存中压缩并再训练，另存.ftz；不覆盖原.bin。
# 验收: 比较质量、文件体积、单条延迟和批量吞吐，不能只检查文件变小。
```

数据太小或参数配置不满足量化器要求可能失败，应保留原模型和错误记录；不为了让命令成功随便换掉评测集。自动调参也会对验证集过拟合，所以最终测试集继续隔离。

一轮可归因的实操顺序：固定切分与预处理→单词特征基线→仅增加词bigram→另测字符子词→调整学习率、轮数和维度→验证集选择阈值→最终测试→量化复测。单标签报告Accuracy/Macro-F1；多标签报告带k和阈值的P/R、Micro/Macro-F1。保存原始来源标识、处理版本、标签定义、训练配置、评估切片、模型文件与服务参数。用这份记录才能解释结果变化来自哪里。

> [!question] 综合迁移
> 线上把中文分词器换了，新模型文件没有变，能否直接沿用旧评测？

> [!answer]- 参考答案
> 不能。输入特征已经变化：完整词、词bigram与字符片段都可能不同。应先核对新旧样本的词元和覆盖率，再用固定评测集重测；模型哈希相同不表示整条预测链相同。

## 参考与验证边界

- [fastText Python接口](https://fasttext.cc/docs/en/python-module.html)
- [监督分类教程](https://fasttext.cc/docs/en/supervised-tutorial.html)
- [指标统计源码](https://github.com/facebookresearch/fastText/blob/main/src/meter.cc)
- [训练与预测实现](https://github.com/facebookresearch/fastText/blob/main/src/fasttext.cc)

固定数字是教学计算；训练、测试和量化依赖外部语料与库版本，不以语法通过冒充运行验证。

## 双层阅读入口

按概念完整查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/00-文本表示与分词知识笔记|文本表示与分词知识笔记]]。本讲保留相应机制的逐步解释与深入分支。
