---
title: 从词频计数到TF-IDF文档表示
status: promoted
tags:
  - data-science/nlp
  - c-teacher
---
# 从词频计数到TF-IDF文档表示

我们已经把评论切成词，现在想判断两条评论谈的是不是同一件事。“耳机 配送 慢”和“配送 慢 慢”至少共享了配送与慢这两个线索。先不训练复杂模型：能不能给每篇评论列一张词频表，再把它们放到相同坐标上比较？

这就是本篇的主线：**词典固定坐标 → 词袋记录次数 → TF-IDF调整区分度 → 复用同一状态处理新评论。** 这些向量首先表示文档，不是每个词已经学到了语义。相同词越多并不必然意思越近，否定和语序仍可能改变含义。

前置只需会数词的次数。分词和位置保留见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/01-从原始文本到分词与实体边界#2. 分词：先决定要统计的单位|怎样确定处理单位]]。

## 1. 先统一坐标，否则两个数字无法比较

假设第一篇评论把“耳机”编号0，第二篇却把“配送”编号0，那么两个向量的第0项虽然能相加，却没有相同含义。词典（Dictionary）因此必须先保存一份稳定的`词→ID`映射，后续文档都用它。

Token ID只是位置编号：ID 3不表示比ID 1语义强三倍。一个词的独热向量（One-hot Vector）只在自己的坐标放1，其余是0。把文档里每次出现的词都按这个办法加一次，就得到词袋（Bag of Words，BoW）。

```python
from collections import Counter

vocabulary = {"耳机": 0, "配送": 1, "慢": 2}
tokens = ["配送", "慢", "慢"]
dense = [0] * len(vocabulary)
for token in tokens:
    dense[vocabulary[token]] += 1  # 每次出现都贡献一次one-hot。
sparse = [(index, count) for index, count in enumerate(dense) if count]
print(dense)
print(sparse)
print(Counter(["耳机", "不", "好"]) == Counter(["耳机", "好", "不"]))
# 输出:
# [0, 1, 2]
# [(1, 1), (2, 2)]
# True
```

最后一行故意交换词序，计数仍一样。这不是稀疏格式的错误，而是BoW本来就舍弃位置。词N-gram可以把相邻两个或多个词当特征，补回部分局部顺序，但会增加特征数，不能恢复任意长距离结构。

对文档$d$、词$t$，词袋坐标就是$x_{d,t}=\operatorname{count}(t,d)$。词表有十万个词、当前评论只出现十个不同词时，保存十万个值大多是在保存零。稀疏表示（Sparse Representation）只保存非零的`(ID, 次数)`，改变存储方式，不改变词袋的语义。空列表可以表示全零向量，但不能把它当成“有明确证据说明什么都不相关”。

## 2. 常见词出现很多次，为什么不一定重要

假设训练语料有三篇：

|文档|已经分好的词|
|---|---|
|A|耳机、配送、慢|
|B|耳机、音质、好|
|C|耳机、配送、快|

“耳机”出现于全部三篇，不太能区分哪一篇；“慢”只在A出现，更能指出这条评论特有的主题。词频（Term Frequency，TF）回答“在当前文档出现几次”，文档频率（Document Frequency，DF）回答“有几篇文档包含它”。一篇里写十次“慢”，DF仍只增加1。

逆文档频率（Inverse Document Frequency，IDF）把这种区分度变成权重。本篇采用Gensim默认权重的常用形式：

$$
\operatorname{idf}(t)=\log_2\frac{N}{\operatorname{df}(t)},\qquad
w_{d,t}=\operatorname{count}(t,d)\operatorname{idf}(t).
$$

$N$是拟合时训练文档数；$\operatorname{df}(t)$是其中包含词$t$的文档数。先算全局IDF，再乘当前文档计数：耳机为$\log_2(3/3)=0$，配送约0.585，慢约1.585。**这只是此权重方案的定义，不是所有TF-IDF库都有完全一样的平滑、对数底数与偏置。**

新评论是“配送 慢 慢”：未归一化权重约为`配送0.585、慢3.170`。为了不让长文仅凭次数整体较大占优，通常再除以向量长度：

$$
\widehat w_{d,t}=\frac{w_{d,t}}{\sqrt{\sum_j w_{d,j}^2}}.
$$

分母把各坐标平方求和后开根号，这就是L2范数。除完非零向量长度为1，保留各词权重比例；全零向量没有可除的长度，要单独返回空表示。下面用标准库手算，让每一步都可见。

```python
import math
from collections import Counter

train_docs = [["耳机", "配送", "慢"], ["耳机", "音质", "好"], ["耳机", "配送", "快"]]
df = Counter()
for document in train_docs:
    df.update(set(document))  # 同一文档重复出现，只为DF计一次。
idf = {word: math.log2(len(train_docs) / count) for word, count in df.items()}

def transform(tokens, idf):
    counts = Counter(tokens)
    weights = {word: count * idf[word] for word, count in counts.items()
               if word in idf and idf[word] != 0}
    norm = math.sqrt(sum(value ** 2 for value in weights.values()))
    return {word: value / norm for word, value in weights.items()} if norm else {}

print(round(idf["耳机"], 3), round(idf["配送"], 3), round(idf["慢"], 3))
vector = transform(["配送", "慢", "慢", "未知品牌"], idf)
print([(word, round(value, 4)) for word, value in vector.items()])
print(transform(["耳机", "未知品牌"], idf))
# 输出:
# 0.0 0.585 1.585
# [('配送', 0.1815), ('慢', 0.9834)]
# {}
```

未登录词（Out-of-vocabulary，OOV）没有训练词表坐标，本例忽略它；“耳机”则是有坐标、但IDF为0。两种原因都可能得到空结果，诊断时要分开。TF-IDF能提供词面区分度，却不自动理解同义表达：“延迟”和“慢”没有共享词面时不一定靠近。

> [!question] 理解检查
> 测试集中“慢”突然特别常见，能否为了让权重更合理，单独用测试集重新算一次IDF？

> [!answer]- 参考答案
> 不能作为同一固定模型的正常测试处理。这样改变了特征尺度并使用测试分布拟合状态。应复用训练IDF；若业务分布变了，作为新版本更新并重新评估，而非悄悄改测试流程。

### 2.1 有了向量，怎样比较两条评论

现在回到开头的问题：新评论Q“配送 慢 慢”更接近A“耳机 配送 慢”，还是C“耳机 配送 快”？先用**同一训练IDF**转换三者，而不是分别拟合三个词典。

余弦相似度 (Cosine Similarity) 比较两个非零向量的方向：

$$
\cos(q,d)=\frac{\sum_t q_t d_t}{\|q\|_2\|d\|_2}.
$$

分子叫点积 (Dot Product)：相同词坐标的两个权重相乘，再加起来。上节已经将每个非零向量归一化到长度1，所以此时分母为1，直接点积即可。下表只展开这三条文本的非零坐标；所有行仍属于完整训练词表，其余坐标为零。

|文本|配送|慢|快|
|---|---:|---:|---:|
|Q：配送 慢 慢|0.1815|0.9834|0|
|A：耳机 配送 慢|0.3462|0.9381|0|
|C：耳机 配送 快|0.3462|0|0.9381|

Q与A共享“配送”和“慢”，两项都贡献乘积；Q与C只有“配送”贡献乘积。“慢”与“快”位于不同坐标，不能因为都在各自稀疏列表的第二项就相乘。词典坐标的作用在这里真正体现出来。

```python
# 按本篇顺序执行，复用上节transform、idf与train_docs。
query_vector = transform(["配送", "慢", "慢"], idf)
a_vector = transform(train_docs[0], idf)
c_vector = transform(train_docs[2], idf)

def normalized_similarity(left, right):
    # 契约：输入来自同一坐标体系，且非空向量已做L2归一化。
    if not left or not right:
        return None  # 零向量的余弦未定义，不伪造“确认不相关”。
    return sum(value * right.get(word, 0.0) for word, value in left.items())

print(round(normalized_similarity(query_vector, a_vector), 4))
print(round(normalized_similarity(query_vector, c_vector), 4))
print(normalized_similarity(query_vector, transform(["未知品牌"], idf)))
# 期望输出: 0.9854；0.0628；None（各一行，浮点数取四位小数）。
```

A得分更高，只说明在此词面表示下更接近Q，不是“同一意思”的概率，也不是对现实配送状态的确认。本例非负权重使余弦在0到1之间；一般有正负坐标的向量，余弦范围是−1到1。词面得分为0也不代表语义必然无关。遇到空表示，应区分未知词与零IDF等原因，再选择补充信息、其他表示或明确报告无法按此特征比较。

> [!question] 换一个条件
> 将Q的每个词都重复两遍，仍用相同IDF与L2归一化，Q与A的余弦会变大吗？

> [!answer]- 参考答案
> 不会。全部原始权重同时乘2，向量长度也乘2，归一化后坐标不变。若只增加“慢”，相对比例会变化；不能把“重复任何词都不影响结果”当成结论。

## 3. 让Gensim保存同一套词典与统计

Gensim是处理语料和向量空间模型的库；它接收已经分好的词，不代替中文分词器。`Dictionary(documents)`输入“文档的可迭代对象”，每篇又是词的序列，保存映射和DF等状态。

同一份词典可以产生两种不同结果：`doc2idx`保留顺序及重复，未知词默认编号为-1；`doc2bow`合并同词次数，默认不扩词典并忽略未知词。`return_missing=True`额外返回未知词及其次数，便于追查空特征。

```python
from gensim.corpora import Dictionary

docs = [["耳机", "配送", "慢"], ["耳机", "音质", "好"], ["耳机", "配送", "快"]]
dictionary = Dictionary(docs)
query = ["配送", "慢", "慢", "未知品牌"]
ordered = dictionary.doc2idx(query, unknown_word_index=-1)
bow, missing = dictionary.doc2bow(query, allow_update=False, return_missing=True)
print(ordered)
print(sum(count for _, count in bow), missing)
print(dictionary[dictionary.token2id["配送"]])
# 输出模式: [<配送ID>, <慢ID>, <慢ID>, -1]
# 期望输出: 3 {'未知品牌': 1}
# 期望输出: 配送
# 状态变化: 查询未增加词表；具体ID不应手工猜测。
```

`allow_update=True`不只是允许新词，还会更新语料统计；不要在固定模型推理时误开。`token2id[word]`与`dictionary[id]`分别做正反向查询，查询不存在键要显式处理。也不要把`-1`直接送到以非负ID为契约的嵌入层，或误用Python负索引取最后一行。

`TfidfModel`学习IDF，然后`model[bow]`转换单篇，`model[corpus]`惰性转换语料。常用参数`normalize=True`让结果按长度归一化，`id2word`提供ID对应文字；显式传`dictionary=`时，模型可直接用词典里的DF，并忽略传入的`corpus`。二者不是同一个参数的别名。[Gensim TF-IDF接口](https://radimrehurek.com/gensim/models/tfidfmodel.html)

```python
from gensim.corpora import Dictionary
from gensim.models import TfidfModel

train_docs = [["耳机", "配送", "慢"], ["耳机", "音质", "好"], ["耳机", "配送", "快"]]
dictionary = Dictionary(train_docs)
corpus = [dictionary.doc2bow(doc) for doc in train_docs]
tfidf = TfidfModel(corpus=corpus, id2word=dictionary, normalize=True)
query_bow = dictionary.doc2bow(["配送", "慢", "慢", "未知品牌"])
weighted = tfidf[query_bow]
print(sorted((dictionary[index], round(weight, 4)) for index, weight in weighted))
# 期望输出: [('慢', 0.9834), ('配送', 0.1815)]
```

## 4. 过滤词典时，坐标也可能跟着变

为了去掉极低频噪声或几乎无处不在的词，可以调用`filter_extremes`。它是**原地修改**，不仅删除词，还会压缩编号间的空洞。假如原ID 5的词变成ID 3，旧BoW里的数字5就不能再按新词典解释。

因此顺序应是：训练文本建词典 → 按训练统计过滤 → 用最终词典重建BoW → 拟合TF-IDF → 固定词典和模型。只有有明确映射且验证过的迁移才能复用旧特征，初学时重新生成最清楚。

|参数|输入和作用|常见误会|
|---|---|---|
|`no_below`|至少出现于多少篇文档，整数|不是整个语料累计词频|
|`no_above`|最多覆盖的文档比例，例如0.9|不是绝对篇数，也不是词概率|
|`keep_n`|过滤后保留的词表规模上限；可设None保留全部通过者|小词表不自动代表质量高|

```python
from gensim.corpora import Dictionary

docs = [["公共词", "甲"], ["公共词", "乙"], ["公共词", "丙"]]
dictionary = Dictionary(docs)
old_size = len(dictionary)
dictionary.filter_extremes(no_below=2, no_above=0.9, keep_n=1000)
print(old_size, len(dictionary))
# 期望输出: 4 0
# 原因: 甲乙丙只出现1篇，公共词覆盖100%；两端过滤把所有词删光了。
```

空词表是阈值不适合这个小语料的结果，不是继续调模型就能修好的问题。默认阈值也不一定适合几篇教学样本，应显式选择并验证。

## 5. 保存的不是一份数字列表，而是一套解释数字的状态

只保存TF-IDF向量、不保存词典，未来无法可靠解释第几个坐标是什么。`save/load`恢复完整对象；`save_as_text`适合审计查看（另有文本加载接口），本例正式恢复用二进制对象配对保存。只加载可信制品，不把陌生人提供的模型文件当无害文本解析。

```python
from pathlib import Path
from tempfile import TemporaryDirectory
from gensim.corpora import Dictionary
from gensim.models import TfidfModel

train = [["耳机", "配送", "慢"], ["耳机", "音质", "好"], ["耳机", "配送", "快"]]
dictionary = Dictionary(train)
tfidf = TfidfModel(dictionary=dictionary, normalize=True)
query = ["配送", "慢", "慢", "未知品牌"]
before = dict(tfidf[dictionary.doc2bow(query)])
with TemporaryDirectory() as folder:
    base = Path(folder)
    dictionary.save(str(base / "dictionary.gensim"))
    tfidf.save(str(base / "tfidf.gensim"))
    dictionary.save_as_text(str(base / "dictionary.txt"))
    restored_dictionary = Dictionary.load(str(base / "dictionary.gensim"))
    restored_tfidf = TfidfModel.load(str(base / "tfidf.gensim"))
    after = dict(restored_tfidf[restored_dictionary.doc2bow(query)])
    print(restored_dictionary.token2id == dictionary.token2id)
    print(before.keys() == after.keys() and all(abs(before[k] - after[k]) < 1e-9 for k in before))
# 期望输出: True；True（两行）。
# 副作用: 在临时目录写制品并读取，退出时清理；正式交付应保存到版本化制品目录。
```

版本记录还应包含分词/清洗规则、词典哈希、过滤参数、IDF训练范围和库版本。否则词典看似同名，也可能已经被另一训练运行替换。

## 6. 数据大了，怎样避免一次装进内存

`model[corpus]`可以按需转换，但你在调用前先`list(全部语料)`，仍会把所有文档装进内存。另一个坑是生成器：建词典已经把它读完，第二遍生成BoW就没有数据了。

一个可重复迭代的对象应在每次`__iter__`里重新打开来源。下面用两行内存文本演示同样机制，生产环境可替换为每次重新打开UTF-8文件；词表和统计本身仍会占内存。

```python
class ReiterableTokens:
    def __init__(self, lines):
        self.lines = lines

    def __iter__(self):
        for line in self.lines:
            yield line.split()

documents = ReiterableTokens(("耳机 配送", "配送 慢"))
print(list(documents))
print(list(documents))
# 输出（两次相同）: [['耳机', '配送'], ['配送', '慢']]
# 结果: 每次迭代重新生成词序列；不是重复消费同一个生成器。
```

> [!question] 综合迁移
> 保存前后词典大小一样，但旧向量检索结果突然变了，应先检查什么？

> [!answer]- 参考答案
> 比较完整词↔ID映射，而不是只比大小；再核对分词规则、IDF和归一化配置。词表同样大仍可能交换坐标含义，过滤或重新训练后旧向量要重建或明确迁移。

排错顺序可以沿输入走：全空先查分词/OOV/IDF零权重；坐标异常查是否重建词典或启用更新；过滤后异常查旧BoW；内存上涨查列表化及词表规模。最后才检查下游模型，避免把特征管道错误误当成分类器能力差。

独立练习：用前三篇拟合、保存、加载，再转换第四篇；验收词表不增长、缺词有诊断、保存前后映射相同且浮点近似相同。加入“全是未知词”和“全是公共词”两例，分别解释为什么为空。

参考：[Dictionary](https://radimrehurek.com/gensim/corpora/dictionary.html)、[TF-IDF](https://radimrehurek.com/gensim/models/tfidfmodel.html)。上述接口参照4.3.3文档；不同权重配置应单独记录，不能仅凭“TF-IDF”名称认定数值相同。

## 双层阅读入口

按概念完整查阅：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/00-文本表示与分词知识笔记|文本表示与分词知识笔记]]。本讲保留相应机制的逐步解释与深入分支。
