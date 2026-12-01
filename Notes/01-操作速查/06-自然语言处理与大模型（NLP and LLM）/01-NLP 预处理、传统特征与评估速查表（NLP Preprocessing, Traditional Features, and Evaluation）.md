---
title: "NLP 预处理、传统特征与评估速查表（NLP Preprocessing, Traditional Features, and Evaluation Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - nlp/fundamentals
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "Python 3.11+；Jieba 0.42.x；Gensim 4.x；HanLP 2.x；spaCy 3.x；fastText 0.9.x；WordCloud 1.9.x"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# NLP 预处理、传统特征与评估速查表（NLP Preprocessing, Traditional Features, and Evaluation Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
文本流水线必须保存分词器、词表、特殊 token、最大长度、标签映射和评估脚本；训练与推理完全复用。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行；本页预期输出不是本机实测记录。
## 2. 包级安装与导入索引（Package Installation and Import Index）
### 2.1 Jieba 中文分词（Jieba Chinese Segmentation）
- **安装包（Distribution）**：`jieba`。
- **导入模块（Import Module）**：`jieba`、`jieba.analyse`、`jieba.posseg`。
- **安装命令（Installation）**：`python -m pip install jieba`。
- **用途（Purpose）**：中文分词、关键词提取与词性标注。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/01-从原始文本到分词与实体边界|02-Jieba 中文分词、词典、关键词与词性（Jieba Tokenization and Keywords）]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|精确模式|`jieba.lcut(text, cut_all=False)`|返回词列表，适合正文分析|
|全模式|`jieba.lcut(text, cut_all=True)`|返回所有可能词，结果可能重叠|
|搜索模式|`jieba.lcut_for_search(text)`|返回更细粒度词列表，适合搜索索引|
|加载词典|`jieba.load_userdict(path)`|原地更新当前分词器词典；文件 I/O|
|动态加词|`jieba.add_word(word, freq=None, tag=None)`|原地加入词及可选词频、词性|
|动态删词|`jieba.del_word(word)`|将该词频设为0并影响强制拆分，不只针对用户词条|
|调整切分|`jieba.suggest_freq(segment, tune=True)`|返回建议频率；`tune=True` 时修改词典|
|TF-IDF 关键词|`jieba.analyse.extract_tags(text, topK=20, withWeight=False)`|返回关键词列表或 `(词, 权重)` 列表|
|TextRank 关键词|`jieba.analyse.textrank(text, topK=20, withWeight=False)`|返回关键词列表或带权重列表|
|词性标注|`jieba.posseg.lcut(text)`|返回含 `word`、`flag` 的词对列表|
|启用并行|`jieba.enable_parallel(processnum)`|创建多进程加速默认分词器；Windows 不支持|
|关闭并行|`jieba.disable_parallel()`|终止 Jieba 并行进程|

```python
import jieba
import jieba.analyse
import jieba.posseg as pseg

text = "自然语言处理可以帮助机器理解文本"
print(jieba.lcut(text))
print(jieba.lcut_for_search("自然语言处理"))
jieba.add_word("大语言模型", freq=10000, tag="n")
print(jieba.lcut("大语言模型正在发展"))
print(jieba.analyse.extract_tags(text, topK=2))
print([(item.word, item.flag) for item in pseg.lcut("机器学习")])

# 输出模式（依赖实际词典、HMM与IDF；以下为结构示意，不是固定切词验收值）:
# ['自然语言', '处理', '可以', '帮助', '机器', '理解', '文本']
# 搜索模式在精确切词基础上补部分短词；不保证整个输入作为一个词出现。
# ['大语言模型', '正在', '发展']
# ['自然语言', '文本']
# [('机器', 'n'), ('学习', 'v')]
```
- **停用词边界（Stop-word Boundary）**：`jieba.lcut()` 不会自动删除停用词；应在分词后用集合过滤。`extract_tags()` 与 `textrank()` 可分别通过对应分析器设置停用词文件。
- **状态边界（State Boundary）**：`load_userdict()`、`add_word()`、`del_word()` 和 `suggest_freq(..., tune=True)` 会修改进程内分词器状态，独立`jieba.Tokenizer()`可隔离实例词频，但不能保证HMM强制拆分、关键词分析器等全局状态全部隔离；严格测试须同时核对分析器及进程边界。
- **并行边界（Parallel Boundary）**：并行模式依赖 `fork`，只支持 POSIX 系统，短文本可能因进程通信反而更慢。
### 2.2 Gensim 主题与向量工具（Gensim Topic and Vector Tools）
- **安装包（Distribution）**：`gensim`。
- **导入模块（Import Module）**：`gensim`。
- **安装命令（Installation）**：`python -m pip install --upgrade gensim`。
- **用途（Purpose）**：词典、词袋（Bag of Words, BoW）、TF-IDF、Word2Vec 与相似度检索。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/02-从词频计数到TF-IDF文档表示|03-Gensim 词典、词袋与 TF-IDF（Gensim Dictionary, BoW, and TF-IDF）]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|建立词典|`corpora.Dictionary(tokenized_docs)`|返回词典并分配 token ID|
|转词袋|`dictionary.doc2bow(tokens)`|返回稀疏 `(token_id, count)` 列表|
|过滤词表|`dictionary.filter_extremes(no_below=5, no_above=0.5)`|原地删除低频或过高频 token 并重排 ID|
|训练 TF-IDF|`models.TfidfModel(corpus)`|返回已拟合转换模型|
|转换语料|`tfidf[corpus]`|惰性返回稀疏 TF-IDF 向量|
|训练 Word2Vec|`models.Word2Vec(sentences, vector_size=100, window=5, min_count=5)`|返回模型；训练耗时且结果受随机性影响|
|近邻查询|`model.wv.most_similar(word, topn=10)`|返回 `(词, 余弦相似度)` 列表|

```python
from gensim import corpora, models

docs = [["机器", "学习"], ["机器", "翻译"]]
dictionary = corpora.Dictionary(docs)
corpus = [dictionary.doc2bow(doc) for doc in docs]
tfidf = models.TfidfModel(corpus)
print(len(dictionary), corpus[0])  # 输出: 3 [(0, 1), (1, 1)]
print(len(list(tfidf[corpus])))  # 输出: 2
```
- **边界（Boundary）**：`filter_extremes()` 会修改词典并改变 ID；持久化模型时必须同时保存匹配的词典和预处理规则。
### 2.3 HanLP 本地与 RESTful（HanLP Native and RESTful）
- **安装包（Distribution）**：本地推理使用 `hanlp`，云端客户端使用 `hanlp-restful`。
- **导入模块（Import Module）**：本地包使用`hanlp`；REST客户端从`hanlp_restful`导入`HanLPClient`，两者命名空间不同。
- **安装命令（Installation）**：`python -m pip install hanlp`；REST 客户端为 `python -m pip install hanlp-restful`。
- **用途（Purpose）**：分词、词性、命名实体识别、依存句法与多任务 NLP。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/语言分析工具与接口/00-HanLP语言分析与接口知识笔记|HanLP 本地推理与 RESTful 调用]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|加载本地模型|`hanlp.load(model_id_or_path)`|首次可能下载模型；返回可调用组件|
|本地推理|`component(text_or_texts)`|返回任务相关字典、列表或文档对象|
|创建 REST 客户端|`HanLPClient(url, auth=token, language='zh')`|返回远程客户端，不立即请求|
|REST 解析|`client.parse(text, tasks=[...])`|发起网络请求并返回文档结果|

```python
import hanlp
import os
from hanlp_restful import HanLPClient

print(isinstance(hanlp.__version__, str))  # 输出: True
client = HanLPClient("https://www.hanlp.com/api", auth=os.environ["HANLP_AUTH"], language="zh")
# result = client.parse("自然语言处理", tasks=["tok/fine", "pos"])
# 状态变化: 创建客户端，未发解析请求；若缺HANLP_AUTH，读取环境变量时抛KeyError。
# 网络请求依赖有效令牌、额度和服务可用性，不提供固定输出。
```
- **安全边界（Security Boundary）**：真实令牌必须来自环境变量；本地 `hanlp.load()` 可能下载大型模型，生产环境应固定模型版本与缓存目录。
### 2.4 spaCy 工业 NLP 流水线（spaCy Industrial NLP Pipeline）
- **安装包（Distribution）**：`spacy`；语言模型是单独分发包。
- **导入模块（Import Module）**：`spacy`。
- **安装命令（Installation）**：`python -m pip install spacy`，随后按任务安装官方语言模型。
- **用途（Purpose）**：高性能分词、词性、实体、依存分析与可组合流水线。
- **正式笔记（Detailed Note）**：[[Work/03-工程学习（Engineering Learning）/技术练习（Technical Exercises）/自然语言处理（NLP）/04-Transformer 机器翻译（Transformer Machine Translation）|04-Transformer 机器翻译（Transformer Machine Translation）]] 中的工具对照。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|空白语言对象|`spacy.blank('en')`|返回无统计组件的 `Language`|
|处理文本|`nlp(text)`|返回 `Doc`|
|批处理|`nlp.pipe(texts, batch_size=128)`|惰性返回 `Doc` 迭代器|
|查看组件|`nlp.pipe_names`|返回流水线组件名列表|
|禁用组件|`nlp.select_pipes(disable=[...])`|返回上下文管理器，临时改变启用状态|

```python
import spacy

nlp = spacy.blank("en")
doc = nlp("Data science works.")
print([token.text for token in doc])  # 输出: ['Data', 'science', 'works', '.']
```
- **边界（Boundary）**：`spacy.blank()`默认不含已训练的分析流水线；统计词性/实体/依存通常需要相应模型，也可显式加入规则组件，不能认为空白对象自动具有这些分析结果。
### 2.5 fastText 词向量与文本分类（fastText Embeddings and Classification）
- **安装包（Distribution）**：`fasttext`。
- **导入模块（Import Module）**：`fasttext`。
- **安装命令（Installation）**：`python -m pip install fasttext`。
- **用途（Purpose）**：子词词向量、监督文本分类和模型量化。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/04-从评论特征到fastText分类结果|FastText 文本分类与词向量]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|监督训练|`fasttext.train_supervised(input=path, epoch=5, lr=0.1)`|读取训练文件并返回模型|
|无监督训练|`fasttext.train_unsupervised(input=path, model='skipgram')`|返回词向量模型|
|预测|`model.predict(text, k=1, threshold=0.0)`|返回标签元组与概率数组|
|词向量|`model.get_word_vector(word)`|返回固定维度 NumPy 数组|
|保存|`model.save_model(path)`|写入二进制模型文件|

```python
import fasttext

# model = fasttext.train_supervised(input="train.txt", epoch=5)
# labels, probabilities = model.predict("这部电影很好", k=1)
# 状态变化: 当前只导入模块，两行调用被注释；若启用训练则读取文件、计算并返回模型。
# 预测返回标签与概率；中文应先按训练时相同规则分词并用空格分隔，不能假设库自动中文切词。
```
- **输入格式（Input Format）**：监督训练每行必须包含形如 `__label__positive 文本内容` 的标签；换行代表样本边界。
### 2.6 WordCloud 词云（WordCloud）
- **安装包（Distribution）**：`wordcloud`。
- **导入模块（Import Module）**：`wordcloud`。
- **安装命令（Installation）**：`python -m pip install wordcloud`。
- **用途（Purpose）**：按词频生成可视化词云；中文通常需要显式字体路径。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/语料质量与任务评测/01-从评论表到数据决策：文本语料探索与泄漏检查|01-文本语料探索性分析（Exploratory Text Corpus Analysis）]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|由文本生成|`WordCloud(...).generate(text)`|拟合词频并返回自身|
|由频率生成|`WordCloud(...).generate_from_frequencies(freq)`|按给定频率更新布局并返回自身|
|转数组|`cloud.to_array()`|返回图像数组，通道取决于mode；RGB为3、RGBA为4|
|保存图片|`cloud.to_file(path)`|写文件并返回自身|

```python
from wordcloud import WordCloud

cloud = WordCloud(width=200, height=100, background_color="white").generate("data science data")
print(cloud.width, cloud.height)  # 输出: 200 100
```
- **边界（Boundary）**：中文文本应先分词并用空格连接；缺少可显示中文的 `font_path` 时可能出现方框或空白。
## 清洗、切分与规范化（Cleaning and Tokenization）
清洗只移除与任务确认无关的噪声；不要盲目删除大小写、标点、数字或否定词。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|Unicode 规范化|`unicodedata.normalize('NFKC',text)`|返回规范化字符串|
|正则替换|`re.sub(pattern,repl,text)`|返回新字符串|
|空白折叠|`' '.join(text.split())`|返回单空格文本|
|句子切分|`nltk.sent_tokenize(text)`|返回句子列表|
|英文词元|`nltk.word_tokenize(text)`|返回 token 列表|
|中文分词|`jieba.lcut(text)`|返回词列表|
|spaCy 流水线|`nlp(text)`|返回 Doc|
|词形还原|`token.lemma_`|返回词元字符串|
|停用词|`token.is_stop`|返回布尔值|
|批量处理|`nlp.pipe(texts,batch_size=...)`|返回 Doc 迭代器|

### 参数与边界（Parameters and Boundaries）
- NFKC可能合并全角与兼容字符，空白折叠会改变字符偏移；若后续需要实体位置，须保留原文和偏移映射。正则\w并不等于语言学上的词边界。
- NLTK切句/分词依赖对应语言资源，缺少时可能报LookupError，不默认联网下载。lemma_依赖已配置的词形还原组件；空白spaCy对象不自动产生所有语言分析。
- 中文分词不等于模型子词编码；停用词/否定词过滤是否合适取决于任务，训练与推理须复用同一规则。

### 组合示例（Combined Example）
```python
import re, unicodedata
text="Ａ  data\n science! "
clean=" ".join(unicodedata.normalize("NFKC",text).split())
print(clean)
print(re.findall(r"\w+",clean))
# 期望输出:
# A data science!
# ['A', 'data', 'science']
```
## 传统特征与相似度（Traditional Features and Similarity）
稀疏特征是强基线，尤其适合中小规模分类与检索。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|词袋|`CountVectorizer(min_df=1,ngram_range=(1,1))`|返回稀疏计数矩阵|
|TF-IDF|`TfidfVectorizer(ngram_range=(1,2),sublinear_tf=False)`|返回稀疏权重矩阵|
|哈希特征|`HashingVectorizer(n_features=2**20)`|无状态固定维稀疏矩阵|
|字符 n-gram|`TfidfVectorizer(analyzer='char_wb',ngram_range=(3,5))`|返回字符特征|
|余弦相似|`cosine_similarity(A,B)`|返回两两相似矩阵|
|欧氏距离|`pairwise_distances(A,B,metric='euclidean')`|返回距离矩阵|
|BM25|`BM25Okapi(corpus_tokens)`|返回词法相关性对象|
|倒排索引|`term -> sorted document ids`|返回按词查文档的数据结构|

### 参数与边界（Parameters and Boundaries）
- sklearn表中Vectorizer写法先构造对象，fit_transform训练语料才得到矩阵；验证/测试只transform，避免词表和IDF泄漏。默认词元规则可能忽略单字符，不会自动正确切中文。
- HashingVectorizer无需拟合词表，但有哈希冲突、通常无可逆特征名，默认还可能使用正负号；它不自动计算IDF。空词表会报错，未知词忽略后可能得到零向量，零向量的数学余弦无定义，库的约定返回值须另辨。
- Gensim过滤词典后须重新生成匹配ID的词袋与模型；BM25Okapi来自rank_bm25，分数不是概率，查询和语料必须使用相同切词规则。大规模两两相似矩阵可能稠密占用内存。

### 组合示例（Combined Example）
```python
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
X=TfidfVectorizer().fit_transform(["deep learning","deep model","database"] )
print(X.shape)
print(round(cosine_similarity(X[:1],X[1:2])[0,0],3))
# 期望输出:
# (3, 4)
# 0.366
```
## 评估与错误分析（Evaluation and Error Analysis）
切分单位应与真实泛化边界一致，例如按用户、文档、时间或来源分组。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|分类 F1|`f1_score(y,p,average='macro')`|返回宏平均 F1|
|序列准确率|`逐 token 正确数/有效 token 数`|返回比例并忽略 padding|
|NER span F1|`seqeval.metrics.f1_score(y,p)`|按实体边界与类型返回 F1|
|BLEU|`sacrebleu.corpus_bleu(hypotheses,references)`|返回机器翻译分数|
|ROUGE|`evaluate.load('rouge').compute(...)`|默认返回各ROUGE类型的聚合F值|
|困惑度|`exp(mean token NLL)`|返回正数，越低通常越好|
|编辑距离|`rapidfuzz.distance.Levenshtein.distance(a,b)`|返回编辑次数|
|分层报告|`按长度、类别、来源和置信度分桶`|返回每桶指标|
|混淆样本|`筛选 y!=pred 并保留概率`|返回错误分析表|

### 参数与边界（Parameters and Boundaries）
- macro F1先逐类计算再平均，micro按全局计数汇总；缺失类别、zero_division和标签集合须固定。本例两类F1各2/3、一类为1，所以宏平均7/9≈0.778。
- Token准确率不能替代实体跨度F1；BIO/BIOES标签方案、非法转移和seqeval严格模式会影响结果。SacreBLEU的references按参考集合组织，例如单参考为[reference_sentences]；记录分词与评测签名。
- evaluate的ROUGE通常返回聚合F值而非单纯召回率；分词、大小写、词干和句子分隔影响结果，中文不能直接假设英文默认分词适用。
- 困惑度用自然对数NLL求exp，按有效预测Token总数加权；不能直接平均不同长度批次的PPL。仅在相同分词、评测数据与上下文合同下比较，普通遮盖模型的伪困惑度另定义。

### 组合示例（Combined Example）
```python
from sklearn.metrics import f1_score
y=[0,0,1,2]; p=[0,1,1,2]
print(round(f1_score(y,p,average="macro"),3))
# 期望输出:
# 0.778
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
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/00-文本表示与分词知识笔记|对应知识笔记与讲义入口]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/任务契约与学习路线/00-NLP任务与模型选择知识笔记|自然语言处理概览]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/01-从原始文本到分词与实体边界|NLP 预处理与信息抽取]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/01-从原始文本到分词与实体边界|Jieba 中文分词、词典、关键词与词性]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/02-从词频计数到TF-IDF文档表示|Gensim 词典、词袋与 TF-IDF]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/03-从上下文预测学到词向量|文本向量表示与 Word2Vec]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/04-从评论特征到fastText分类结果|FastText 文本分类与词向量]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/语言分析工具与接口/00-HanLP语言分析与接口知识笔记|HanLP 本地推理与 RESTful 调用]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/语料质量与任务评测/01-从评论表到数据决策：文本语料探索与泄漏检查|文本语料探索性分析]]
- [[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/语料质量与任务评测/03-分数究竟证明了什么：NLP任务基准与评测合同|NLP 标准数据集与任务基准]]
## 官方参考（Official References）
- [Hugging Face Tokenizer 文档](https://huggingface.co/docs/transformers/main_classes/tokenizer)
- [Jieba 官方仓库](https://github.com/fxsjy/jieba)
- [Gensim 官方文档](https://radimrehurek.com/gensim/)
- [HanLP 安装文档](https://hanlp.hankcs.com/docs/install.html)
- [spaCy 使用文档](https://spacy.io/usage)
- [fastText Python 模块文档](https://fasttext.cc/docs/en/python-module.html)
- [WordCloud 官方仓库](https://github.com/amueller/word_cloud)

- [Jieba动态词频实现](https://github.com/fxsjy/jieba/blob/master/jieba/__init__.py)
- [evaluate ROUGE返回值实现](https://huggingface.co/spaces/evaluate-metric/rouge/blob/main/rouge.py)
