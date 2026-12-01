---
title: 从原始样本到训练批次：Tokenizer、Datasets与Trainer
tags: [nlp, hugging-face, data-pipeline]
---
# 从原始样本到训练批次：Tokenizer、Datasets与Trainer

客户留言“包裹三天没有更新”，人工标成“物流查询”。现在我们有一张留言表，希望模型学会分类。表里有文字，模型却要数字；留言长短不同，批次却要规则张量；表里还有用户ID，它对排查问题有用，却不该直接传给模型。怎样把这些要求接起来？

先记住一条实际执行线：**确定样本与标签 → 隔离训练和验证 → 编码文字 → 组批时补齐 → 模型计算损失 → 更新参数 → 用独立数据评估。** 本篇沿这张表展开，不把每个类拆成孤立的API清单。

必要前置是“模型有参数，训练通过损失更新参数”。如何加载同一套模型与分词器，见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/01-从模型目录到预测结果：Hugging Face加载与任务接口|从模型目录到预测结果]]。这里重点是数据怎样抵达模型，而不是重新讲反向传播。

## 1. 先确定一行代表什么，再决定怎样切分

设业务固定三类：`0=物流查询`、`1=售后申请`、`2=其他`。本例退款请求属于售后申请，与前篇三分类映射一致。一条记录含`id,text,label,user_id`：样本ID用于追溯，文字是待分类输入，标签是监督答案，用户ID用于防止同一用户的相似留言跨集合泄漏。标签数字本身没有含义，必须与模型配置中的标签映射一致。

Datasets库的`Dataset`可以理解成一张带类型信息的数据表；`DatasetDict`是几张表的名字到对象的映射，例如`train`与`validation`。它们不是模型，也不会自动判断哪一列是正确答案。

下面是**依赖Datasets的真实接口示例**，只建内存数据，不下载资料：

```python
from datasets import Dataset

raw = Dataset.from_dict({
    "id": ["m1", "m2", "m3"],
    "text": ["包裹三天没有更新", "我要申请退款", "谢谢"],
    "label": [0, 1, 2],
    "user_id": ["u1", "u2", "u3"],
})
print(raw[0]["text"])  # 输出: 包裹三天没有更新
print(raw[:2]["label"])  # 输出: [0, 1]
# 结果: raw[0]是单行字典；raw[:2]是每列两个值的字典，不是两个字典的列表。
```

`Dataset.from_dict()`要求各列行数一致。已有本地文件可用`load_dataset("csv", data_files=..., split="train")`加载；`"csv"`是读取格式，`data_files`指文件，`split`选划分。Hub仓库还可能有多个配置，由`name`选择；不指定`split`时通常返回划分字典而不是单张表。换成Hub仓库ID可能下载并缓存。选外部数据前先看数据集卡（Dataset Card）、样本预览、字段、语言、许可证和划分来源，而不是只看名字是否像自己的任务。

切分为什么应当在前面？如果同一用户两条近乎相同的留言分别进训练和验证，模型可能靠记忆取得高分。应先决定按用户、会话、文档还是时间隔离，再编码各集合。固定的预训练分词器分别处理集合不会学习验证集；但自行训练词表、拟合统计阈值、挑选特征等步骤只能用训练部分拟合。

`raw.train_test_split(test_size=1, seed=42)`会把这三行分成两行与一行，返回`train/test`两张表；这个小例只解释接口，不足以评估三分类。`seed`控制随机选择，不替代保存实际样本ID。`stratify_by_column`用于分层抽样，其列类型与每类数量必须满足接口要求（常见分类列用`ClassLabel`）；分层不等于按用户分组，同一用户不能因追求类别均衡而跨集合。

过滤则解决“哪些行不该进入后续处理”：`raw.filter(lambda row: bool(row["text"].strip()))`保留非空留言；函数每次返回一个真假值。过滤规则和各集合被删除的数量也要记录，不能为了验证分数更高专门删掉困难样本。

## 2. 文字变成编号后，长度问题才真正出现

分词器（Tokenizer）依据已保存的词表、规范化与子词规则，把文本变成词元ID。它不是把字符随意编号：ID必须与模型嵌入表对应。`AutoTokenizer.from_pretrained(local_dir, local_files_only=True)`从完整本地制品加载这些规则；缺文件应修复制品，不能随便换一份词表。

一次调用常返回：`input_ids`保存编号，`attention_mask`标出有效位置，某些模型还有`token_type_ids`区分文本对。标准填充掩码通常以1表示有效、0表示填充；不要把这一约定搬到所有注意力API，它们的布尔或加性掩码可能采用其他语义。

两条留言编码后若分别有5个和9个词元，单独存储没有问题；要堆成`[2,L]`的矩形张量时，就必须补齐短句。**截断（Truncation）删除超出预算的信息；填充（Padding）补出位置方便组批。它们不是同一动作。**

先用不依赖框架的例子看数据怎样变化；数字是教学ID，不是某个真实分词器的输出：

```python
def pad_or_truncate(ids, max_length, pad_id):
    if isinstance(max_length, bool) or not isinstance(max_length, int) or max_length <= 0:
        raise ValueError("max_length必须是正整数")
    kept = list(ids[:max_length])
    missing = max_length - len(kept)
    return kept + [pad_id] * missing, [1] * len(kept) + [0] * missing

print(pad_or_truncate([7, 8, 9], 5, 0))
# 输出: ([7, 8, 9, 0, 0], [1, 1, 1, 0, 0])
# 边界: max_length=0会抛ValueError；长于上限的尾部被删除。
```

这段只演示右截断与右填充，不处理特殊词元。真实`pad_id`必须取分词器定义，不能默认0；特殊词元也会占长度预算。`padding_side`和`truncation_side`决定左右侧策略，生成模型还可能要求特定填充侧；“所有任务都右填充”不是通用结论。

|调用参数|输入含义|怎样改变结果|
|---|---|---|
|`text`、`text_pair`|单文本或等长文本批次；可配文本对|决定编码一段还是两段，文本对要考虑双方长度|
|`truncation=True`、`max_length=128`|启用截断、限制总词元长度|超预算内容不再进入模型；`max_length`不是自动发现的最佳值|
|`padding=False`|暂不补齐|便于先保存各自长度，稍后动态组批|
|`padding=True`或`"longest"`|补到本次调用最长样本|不同批次长度可以不同|
|`padding="max_length"`|补到指定长度或模型默认上限|形状稳定，但短句可能浪费大量位置|
|`return_tensors="pt"`或`"np"`|要求张量/数组输出|变长序列要先补齐；后端支持以所用版本为准|
|`pad_to_multiple_of=8`等|长度补到某倍数|可能适合特定硬件，也增加填充；需实测，不保证更快|

`tokenizer.decode(ids, skip_special_tokens=True)`可恢复可读文本，但规范化、空白处理和未知符号可能使它不与原文逐字符相等。需要定位原文时不能只靠解码后重新搜索。

## 3. 标签在原文上，怎样找到对应词元

留言分类每条只有一个标签；如果以后要标出留言中的地点，标签就落在词或字符位置上。词元切分可能把一个词拆成几个子词，因此“第3个词的标签”不能直接放到“第3个词元”。

快速分词器（Fast Tokenizer）提供对齐信息：`return_offsets_mapping=True`返回各词元对应输入文本的字符区间，通常按左闭右开`[start,end)`理解。`word_ids()`则把词元映射回原词编号，特殊词元通常是`None`。预先按词切好的输入要指定`is_split_into_words=True`；此时偏移可能是相对每个原词的位置，不可直接当成整段文档坐标。

看一个**人工给定对齐结果的纯Python例子**：第一个词拆成两个子词，第二个词一个子词；标签7、3仅作示意。

```python
word_ids = [None, 0, 0, 1, None]
word_labels = [7, 3]
labels = []
previous = None
for word_id in word_ids:
    # 本例只监督每个原词的第一个子词，其余位置交给损失忽略。
    labels.append(-100 if word_id is None or word_id == previous else word_labels[word_id])
    previous = word_id
print(labels)  # 输出: [-100, 7, -100, 3, -100]
```

`-100`不是词表ID，而是常见交叉熵损失的忽略标签约定，须确认当前损失确实采用它。也可以监督所有子词，但BIO实体标签不能总是原样复制：后续子词可能要从`B-`改成`I-`。逐词元任务组批通常用`DataCollatorForTokenClassification`补齐标签并设置忽略值；文本分类的单个标签不需要补成序列。

文本对还需用`sequence_ids()`区分词元来自第一段、第二段还是特殊位置，尤其问答任务不能把问题中的位置当成上下文答案。偏移只提供坐标，不负责判断答案是否真的存在。

### 后半段不能扔掉时：滑窗与行数一起改变

长留言/长文档超预算时，简单截断会丢掉后半段。`return_overflowing_tokens=True`配合`max_length`和`stride`可返回重叠窗口；`stride`是相邻窗口重叠的词元数，不是每次向前跳多少字符。重叠必须小于可用窗口空间，文本对的截断策略也要明确，例如只截第二段。

此时一条原始记录可能变成三行窗口。`overflow_to_sample_mapping`告诉我们每个窗口来自本次输入批次的哪条记录，利用它扩展样本ID和适用的标签。不能只把输入变成三行，却保留一行标签；`map(batched=True)`允许输入N行、输出M行，但最终每列都必须有M行。删除未扩展的原列，或按来源映射同步重建这些列。

窗口标签也不是机械复制：整段留言的类别是否适用于每个片段，要看业务；问答窗口不含答案时应按任务约定处理无答案标签。推理时多个窗口结果还要按原始ID聚合，不能把窗口数量当作独立文档数量。[批量映射说明](https://huggingface.co/docs/datasets/en/about_map_batch)与[问答对齐示例](https://huggingface.co/learn/llm-course/en/chapter7/7)展示了这两个接口边界。

> [!question] 理解检查
> 为什么一条长文变成三个窗口后，只复制`input_ids`而不处理样本ID和标签会出错？

> [!answer]- 参考答案
> 表格各列行数会不一致，或标签与窗口错配。即使把标签重复三次消除了形状错误，也仍要判断该标签是否适用于每个窗口，并保存回到原文的身份。

### 看见两条记录怎样变成三行窗口

先不用真实分词器，用已给定的两条ID序列看清列与行。第一条m1有6个位置，第二条m2有2个位置；窗口最多4个位置，重叠1个位置。第一条得到两个窗口，第二条得到一个，输出因此是3行：

|窗口行|原始样本在输入批次的序号|来源ID|窗口内容|
|---|---:|---|---|
|0|0|m1|11、12、13、14|
|1|0|m1|14、15、16|
|2|1|m2|21、22|

第一条第二窗从原序列位置3开始，所以14重叠出现；步进是4−1=3，而不是stride=1。这些整数只是教学位置代号，不冒充留言的真实编码。真实Tokenizer还要为特殊Token及文本对预留空间；下面的4只表示本例内容窗口容量。

```python
records = [
    {"id": "m1", "input_ids": [11, 12, 13, 14, 15, 16], "label": 0},
    {"id": "m2", "input_ids": [21, 22], "label": 1},
]

def window_rows(records, capacity=4, overlap=1):
    if not (0 <= overlap < capacity):
        raise ValueError("要求0 <= overlap < capacity")
    windows, source_mapping = [], []
    for source_index, record in enumerate(records):
        ids = record["input_ids"]
        if not ids:
            raise ValueError("本示例拒绝空序列")
        start = 0
        while True:
            windows.append(ids[start:start+capacity])
            source_mapping.append(source_index)
            if start + capacity >= len(ids):
                break  # 已覆盖尾部，不再制造只有重复尾部的额外窗口。
            start += capacity - overlap
    return windows, source_mapping

windows, mapping = window_rows(records)
source_ids = [records[i]["id"] for i in mapping]
source_labels = [records[i]["label"] for i in mapping]
print(windows)
print(mapping, source_ids, source_labels)
# 输出:
# [[11, 12, 13, 14], [14, 15, 16], [21, 22]]
# [0, 0, 1] ['m1', 'm1', 'm2'] [0, 0, 1]
# 结果: source_labels只是原文标签的审计副本，不是已确认的窗口监督标签。
```

所有返回列现在都长3，但这只解决表格合同。换一种情况，若某条长留言的退款请求只在末尾，第一窗可能不支持整段的“退款”标签；不能因为`source_labels`成功重复就把它直接命名为训练`labels`。可按任务选择窗口级标注、整文聚合后监督，或明确的弱监督假设，并验证标签噪声。问答还需检查答案跨度是否完整落入窗口。

`mapping`中的0、1只在**本次输入批次**内有意义。下一次map调用也可能从0开始，所以追溯时必须结合这一批的真实ID生成`source_ids`。扩窗前按原文划分；预测后按原文ID聚合，评测仍以所声明的文档或窗口单位计数，不能让长文因窗口多而无意获得更大权重。

## 4. 从列式数据到一个真正可计算的批次

回到留言分类，暂不做滑窗。`map(batched=True)`收到的是“列名→值列表”，适合一次编码多条文字；数据整理器（Data Collator）收到的是“单条样本字典组成的列表”，负责本次取出的样本如何堆叠。前者加工数据，后者组织一次计算。

下面是**依赖已有本地tokenizer及第1节raw的框架片段**，没有完整模型训练：

```python
from transformers import DataCollatorWithPadding

def encode_rows(rows):
    return tokenizer(rows["text"], truncation=True, max_length=128, padding=False)

tokenized = raw.map(encode_rows, batched=True)
# 保留tokenized里的原文与ID供审计；给模型的副本只留有效字段。
allowed = set(tokenizer.model_input_names) | {"label"}
model_data = tokenized.remove_columns([
    name for name in tokenized.column_names if name not in allowed
])
collator = DataCollatorWithPadding(tokenizer=tokenizer, return_tensors="pt")
batch = collator([model_data[0], model_data[1]])
print(tuple(batch["input_ids"].shape))
print(tuple(batch["labels"].shape))
# 输出模式: (2, L)，L为这两条编码中的最长长度；(2,)。
# 状态变化: label被整理器改成模型常用的labels；原tokenized仍保留审计列。
```

这里的白名单针对标准文本分类模型；自定义模型要再对照`forward()`合同。不能把原始`text`、`user_id`、offsets或窗口来源映射一股脑送进模型。`DataCollatorWithPadding`并不承担任意审计列的清洗职责；直接给它含字符串的整行，张量转换可能失败。Trainer常会自动删除模型不用的Dataset列，但这不代表手动调用collator也有相同行为。

分类批次里`input_ids/attention_mask`通常是`[B,L]`，整数`labels`是`[B]`且范围为`0…C-1`。逐词元分类的labels才是`[B,L]`。填充掩码限制注意力读取，损失忽略标签限制哪些位置计入监督，两者不能互相替代。

动态填充只补当前批次，通常比所有样本固定补到512少做无效计算；但长短混批仍有浪费，形状变化和硬件实现也影响速度。可以按长度分组或使用适合硬件的倍数，在相同数据与任务质量条件下测吞吐，不把“少填充”直接等同于“必然更快”。

## 5. 数据保存下来，保存的究竟是哪一层

`with_format("torch", columns=[...])`改变取样时返回的类型和列，返回新Dataset对象；`set_format()`则修改当前对象的格式设置。它们不把底层Arrow存储重写成一堆PyTorch文件。对一条样本取张量时，输入是1维、分类标签是0维；还没有经过collator的批次轴。

处理好的Dataset/DatasetDict用`save_to_disk(path)`保存、`load_from_disk(path)`恢复，适合保留数据特征类型和划分结构。CSV/JSON更适合交换，不能指望它们保留所有类型与元数据。map缓存也不是永远可靠的实验档案：记录输入版本、变换参数、分词器版本与实际划分ID，保存到专用新目录，避免覆盖旧实验。内存构造的数据不一定天然有磁盘缓存文件。

如果数据大到不适合先完整准备，`load_dataset("json", data_files=..., split="train", streaming=True)`返回可迭代数据集（IterableDataset）。`next(iter(streamed))`开始逐条取样，不承诺普通Dataset的任意整数索引或可用`len()`。缓冲洗牌只在有限候选中重排，不等于全量随机排列；多设备/worker还要正确分片，避免各自反复读同一批样本。数据没有长度时，训练调度需要明确步数预算。流式读取减少前置下载/存储要求，不等于没有网络、缓存或随机状态。

## 6. 批次交出去以后：Trainer负责循环，不负责猜任务

训练管理器（Trainer）组织取批次、前向、损失、反向、参数更新以及评估和保存。`TrainingArguments`配置这些动作的节奏；构造Trainer不会训练，调用`train()`才开始。`processing_class=tokenizer`提供配套处理器，不会替你自动完成业务数据的分词、标签解释和泄漏检查。

我们的三分类任务模型接收`[B,L]`输入和`[B]`标签，返回`[B,3]`分数及标量损失。没有分类头的`AutoModel`通常只给隐藏表示，Trainer不会从几列文字猜出正确损失。自定义模型要明确损失与输出合同。

评估回调`compute_metrics`根据预测和真实标签算指标，与训练损失不是一回事。下面用固定分数验证“最高分对应哪个类别”，不需要训练出这些分数：

```python
from types import SimpleNamespace

def classification_metrics(result):
    scores, labels = result.predictions, result.label_ids
    if len(labels) == 0 or len(scores) != len(labels):
        raise ValueError("需要非空且一一对应的预测与标签")
    widths = {len(row) for row in scores}
    if len(widths) != 1 or next(iter(widths)) == 0:
        raise ValueError("需要等宽的[B,C]分数")
    predicted = [max(range(len(row)), key=lambda i: row[i]) for row in scores]
    return {"accuracy": sum(p == y for p, y in zip(predicted, labels)) / len(labels)}

example = SimpleNamespace(predictions=[[0.1, 0.9, 0.0], [0.8, 0.2, 0.0]], label_ids=[1, 1])
print(classification_metrics(example))  # 输出: {'accuracy': 0.5}
```

本回调限定二维单标签分类分数和一维整数标签；生产使用还应检查标签范围、非有限分数等输入。预测若是含额外输出的元组，先取真正的logits，不把元组整体交给它。多标签或生成任务要换对应指标，不能机械argmax。

### 看清更新步，不把两步运行当成训练成功

以下是**依赖已有模型与数据的训练生命周期片段**。前提是同一检查点的三分类`model/tokenizer`、已编码并筛选模型字段的独立`train_set/valid_set`以及所需依赖均已准备好。三条展示数据不能承担真实评估。

```python
from pathlib import Path
from transformers import Trainer, TrainingArguments, DataCollatorWithPadding

run_dir = Path("runs/classifier-smoke-01")
if run_dir.exists():
    raise FileExistsError("新实验使用新目录；续训另走恢复流程")

args = TrainingArguments(
    output_dir=str(run_dir),
    per_device_train_batch_size=2,
    per_device_eval_batch_size=2,
    gradient_accumulation_steps=2,
    learning_rate=2e-5,
    max_steps=2,
    eval_strategy="steps", eval_steps=1,
    save_strategy="steps", save_steps=1,
    report_to="none",
)
trainer = Trainer(
    model=model, args=args,
    train_dataset=train_set, eval_dataset=valid_set,
    processing_class=tokenizer,
    data_collator=DataCollatorWithPadding(tokenizer=tokenizer),
    compute_metrics=classification_metrics,
)
# 状态变化: 此时仅构造管理对象，还未更新模型。
trainer.train()
metrics = trainer.evaluate()
print(trainer.state.global_step)  # 正常完成且从零计步时，期望输出: 2
print(metrics)  # 输出模式: eval_loss、eval_accuracy等，数值依模型与数据而定。
trainer.save_model(str(run_dir / "final-model"))
# 副作用: train更新参数并按策略写检查点；save_model导出模型与配套处理器。
```

每设备一次2条、累积2次，单设备完整累积窗口处理4条再更新一次；多设备还涉及设备数和尾批。`max_steps=2`计优化器更新，不是两条样本、两个epoch或两次前向。`eval_steps/save_steps`也按更新节奏安排。两步可以检查管线，不证明模型学会任务；只需证明参数变化时一次更新已足够，不必执行这整个片段。

accuracy基于离散选择，不是直接反向传播的可微损失。重复用验证集调参后，最终结论还需要未参与选型的测试数据。若Trainer已管理累积、混合精度或分布式，外层不要再套一轮手动`backward/step`或DDP训练循环。

## 7. 中断后继续：模型制品不等于训练现场

`final-model`让别人加载当前权重做预测；完整训练检查点还需要优化器、调度器、随机状态和进度等。`save_only_model`等配置可能省去续训状态，因此“目录能加载”不足以证明可恢复同一条训练轨迹。

```python
# 另一次运行的依赖片段：先用匹配的模型、数据和配置建立trainer。
trainer.train(resume_from_checkpoint="runs/classifier-smoke-01/checkpoint-1")
# 状态变化: 恢复可用状态，继续到当前max_steps的累计上限。
# max_steps=2不是在已完成1步之后再加2步；缺少必需文件会失败。
```

恢复前对照数据版本、划分、分词器、标签映射与训练预算；worker、样本顺序和分布式环境变化都可能使轨迹不再逐位一致。保存恢复一致性可以用未收敛模型验证，不需要先训练到高准确率。

> [!question] 理解检查
> 训练中断后只恢复权重，再随机重划训练和验证集，能称作“原实验续训”吗？

> [!answer]- 参考答案
> 不能。优化状态和数据身份都可能改变；这最多是从一组已有权重开始的新实验。续训要恢复并记录相关状态，测试集隔离也不能因恢复而失效。

## 8. 报错时按数据流找第一次违约

|现象|先检查什么|为什么从这里查|
|---|---|---|
|`ArrowInvalid`、列行数不等|批量map返回列与保留旧列的行数|滑窗改变了样本数，常有一列还停在旧数量|
|collator转换字符串失败|审计列是否进入模型副本|保留原文有用，但原文不应被强行变成整数张量|
|模型缺字段或收到未知参数|`forward()`合同与batch键|分词器、整理器和模型不是任意组合|
|loss类型/形状错误|labels是`[B]`还是`[B,L]`，dtype和取值范围|输入补齐正确不等于监督目标正确|
|内存或显存突然增加|本批长度、长短混合及pad倍数|平均文本短不能保证每批都短|
|指标异常好|重复样本、同用户/文档跨集合|程序能跑不代表评估独立|
|离线环境失效|模型、分词器、处理后数据是否齐备|只保存权重不等于保存整个输入与执行合同|

> [!question] 综合练习
> 给你`id,text,label,user_id`四列CSV，怎样证明模型没有利用“同一用户在训练集出现过”取得虚高分数，又能追溯一条错分结果？

> [!answer]- 参考答案与验收
> 先按唯一user_id分组切分，再用组ID过滤原表；保存划分ID清单与版本，确认集合交集为空。各划分用固定tokenizer编码，审计副本保留原文和ID，模型副本只留输入与标签，collator动态补齐。验收一批输入与mask同形、分类labels为[B]且范围合法；预测通过保存的身份映射回原文。没有真实运行和独立评估，不声称模型质量已经达标。

## 参考与验证边界

- [Tokenizer与位置对齐API](https://huggingface.co/docs/transformers/en/main_classes/tokenizer)
- [Datasets数据处理](https://huggingface.co/docs/datasets/en/process)
- [数据整理器](https://huggingface.co/docs/transformers/en/main_classes/data_collator)
- [Trainer接口与训练状态](https://huggingface.co/docs/transformers/en/main_classes/trainer)

接口参数应与本机安装版本核对。固定ID、标签对齐和指标例解释局部机制；框架片段需要匹配的制品与环境，不构成可直接运行的完整训练项目。实际分词结果、指标与恢复行为须按所用环境验证。

## 本主题知识笔记

[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|语料、模型制品与任务评测知识笔记]]按概念整理本主题；本讲义保留逐步解释与中间状态。
