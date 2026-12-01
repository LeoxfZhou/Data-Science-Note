---
title: 从模型目录到预测结果：Hugging Face加载与任务接口
tags: [nlp, hugging-face, model-artifacts]
---
# 从模型目录到预测结果：Hugging Face加载与任务接口

客户写：“包裹三天没有更新。”你希望程序把这条留言分到“物流查询”，而不是生成一段安慰的话。网上有许多预训练模型，但下载成功以后，究竟该把文字交给谁，又从哪里拿到类别？

先把过程想成四步：**拿对一套模型文件 → 把文字变成模型认识的编号 → 计算任务分数 → 按训练时的标签含义解释结果。** 任一步错了，都可能出现“程序不报错，结果却不可信”。本篇沿这条链理解Hugging Face接口，再检查怎样把同一套能力保存到另一台机器。

必要前置只到“张量保存数字，模型用参数计算输出”。预训练怎样迁移到分类任务，见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型|任务迁移]]；这里不重复训练原理。

## 1. 拿到的不是一个权重文件

Hugging Face是一个生态，不是一个函数库。**Hub**是模型和数据等资源的托管平台；**Transformers**提供模型实现、加载及执行接口；**Tokenizer（分词器）**负责文本与词元编号之间的转换，相关底层工具包括Tokenizers库；**Datasets**管理数据表、划分和变换。Accelerate帮助组织设备执行，PEFT提供参数高效微调方法，它们不替你决定业务标签。

![[Attachments/Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/01-从模型目录到预测结果：Hugging Face加载与任务接口/01-从模型目录到预测结果：Hugging Face加载与任务接口-2026082011500002.png]]

*图1：一条常见数据处理链。箭头表示样本经编码交给模型，不表示必须使用Datasets才能推理，也没有画出训练所需的标签、优化器和评估。*

模型检查点（Checkpoint）保存某个训练时刻的模型状态及配套资源。用来推理的目录与完整续训检查点不是同一承诺：后者还可能包含优化器、随机状态及数据进度。

|文件或资源|为什么需要|只检查“存在”还不够的原因|
|---|---|---|
|配置，如`config.json`|重建层数、宽度、任务头等结构|必须与权重尺寸和加载类匹配|
|权重文件|恢复学到的参数|随机初始化结构也能前向，但没有这些已学参数|
|分片及索引|大权重拆分存储；`weight_map`指明参数在哪一片|有索引不等于所有分片都已下载|
|Tokenizer词表、规则、特殊Token|把文字转换为训练时的ID|换词表后，同一ID可能代表不同文字|
|标签映射、预处理及聊天模板|规定输出索引、输入角色与格式|不能凭`LABEL_1`猜“物流查询”|
|生成配置（若提供）|保存生成默认参数|不是训练权重；本次显式参数还可能覆盖默认值|

文件组合随模型和版本变化，不要求每个仓库都有同一套文件名。聊天模板可能在分词器配置或独立文件里；多模态模型还可能需要处理器（Processor）组织图像、音频与文本。

```python
# 简化索引，只检查需要哪些分片，不下载或加载模型。
weight_map = {
    "model.embed_tokens.weight": "model-00001-of-00002.safetensors",
    "model.layers.0.self_attn.q_proj.weight": "model-00002-of-00002.safetensors",
}
required_files = sorted(set(weight_map.values()))
print(required_files)
# 输出: ['model-00001-of-00002.safetensors', 'model-00002-of-00002.safetensors']
```

`safetensors`是一种张量存储格式，不是“整个仓库都可信”的证书。`trust_remote_code=True`允许执行自定义代码；需要时先审查代码和来源、固定版本，不把它作为所有加载报错的万能修复。

## 2. 同一个主干，为什么得到不同输出

架构（Architecture）是网络怎样连接；权重是连接中已经学到的数字；任务头（Task Head）把主干表示变成当前任务的输出。三者不能混为一谈。

客户留言分类需要每条留言一组类别分数；找出留言中的地名，需要每个词元一组标签分数；生成回复，则需要下一词元的词表分数。于是Auto类不仅要识别架构，还要选择相应任务接口。

|Auto类|主要输入|常见输出与用途|
|---|---|---|
|`AutoModel`|编码后的输入张量|隐藏状态，如`last_hidden_state`；用于特征或自定义头|
|`AutoModelForSequenceClassification`|输入及可选类别标签|每样本类别`logits`，适配标签时可有`loss`|
|`AutoModelForTokenClassification`|输入及逐位置标签|每词元类别分数，适合实体/词性标注|
|`AutoModelForQuestionAnswering`|问题与上下文的联合编码|答案起点、终点分数，适合抽取片段|
|`AutoModelForCausalLM`|已知前缀|下一词元分数，可通过`generate()`逐步生成|
|`AutoModelForSeq2SeqLM`|源序列及必要的解码输入|解码词表分数/生成序列，适合翻译、摘要等|

“Auto”表示依据配置选择兼容实现，不是自动理解业务。基座BERT没有你的三分类训练结果；加上三类输出头，往往只是新建了尚未学会分类的参数。

下面是**依赖Transformers的结构片段**。配置在本地构造，不下载检查点；随机模型只用于观察接口，不用于语义预测。

```python
from transformers import AutoConfig, AutoModel

config = AutoConfig.for_model(
    "bert", vocab_size=32, hidden_size=16,
    num_hidden_layers=1, num_attention_heads=2, intermediate_size=32,
)
random_model = AutoModel.from_config(config)
print(config.model_type, config.hidden_size)  # 期望输出: bert 16
# 状态变化: 创建小型随机初始化网络；没有加载预训练权重，没有训练。
```

相反，`from_pretrained(local_dir)`加载指定目录的配置与权重；传Hub ID时可能联网并写缓存。对于新的三分类头，`num_labels=3`只规定输出宽度。加载警告中的“新初始化参数”需要检查，不能把“对象创建成功”当成“分类能力已获得”。

如果分类头是新初始化的，还要决定哪些参数参与学习。固定主干仅训练头部、解冻部分层、全量微调是不同适配策略；数据规模、领域差异与资源决定从哪一种开始，加载接口不会替你选择。

冻结参数不等于把主干变成固定函数：`requires_grad=False`不清除旧梯度，不关闭Dropout，也不阻止训练态BatchNorm更新缓冲区；`eval()`改变层行为但不关闭自动微分。若训练头部而主干完全冻结、输入不需梯度，可只在主干前向使用`no_grad()`，头部仍需记录图。主干前有可训练映射或内部有Adapter时不能照搬。解冻后还须把参数交给优化器，并检查调度器；仅改变布尔值不会自动登记新参数。实际单步验证见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/预训练表示与任务迁移/03-把预训练能力迁移到任务：冻结、微调与选型#3. 参数、模式与梯度图分别控制什么|参数、模式与状态]]及该篇第4节。

> [!question] 理解检查
> 随机模型与加载预训练权重的模型输出形状完全相同，能否互换？

> [!answer]- 展开答案
> 不能。形状只说明接口兼容，不说明参数学到了什么。分类头也必须匹配任务及标签；同为三维输出，不保证三个位置含义相同。

## 3. 先用管线走通，再拆开看每一步

推理管线`pipeline()`把预处理、模型前向和后处理包在一起。**第一次调用`pipeline(...)`是在构造对象，之后把文字传给这个对象才是在请求预测。** 它适合标准任务的快速检查，不替你训练新任务，也不自动提供业务规则。

下例的`model`与`tokenizer`须已从可信、匹配的本地已微调三分类目录加载。这里是使用片段，不能单独复制后立即运行。

```python
from transformers import pipeline

classifier = pipeline(
    task="text-classification",
    model=model, tokenizer=tokenizer,
    device="cpu",
)
results = classifier(["包裹三天没有更新", "能退货吗"], truncation=True)
print(results)
# 输出模式: [{'label': '<检查点标签>', 'score': <浮点数>}, ...]
# 验收: 两条输入对应两项结果，标签由已核对的id2label解释。
# 这里只调用既有模型；不会因为提供了这些留言而执行训练。
```

构造时几个参数分别控制不同层，不必每次全部填写：

|参数|含义与常用选择|需要留意|
|---|---|---|
|`task`|任务字符串，如`text-classification`|决定处理流程；受所装版本支持范围限制|
|`model`|Hub ID、本地目录或模型对象|不要依赖随版本变化的默认模型|
|`tokenizer`/`processor`|配套输入处理器|编号、特殊Token和模板须匹配|
|`device`|如`cpu`、`cuda:0`、`mps`|本例单设备；设备需实际可用|
|`dtype`|数值类型或`auto`|影响内存与计算，不自动保证硬件支持或质量|
|`revision`|远程分支、标签或提交哈希|要可复现时固定具体提交，并保留依赖版本|
|`device_map`|模块设备映射，如`auto`|主要用于分配模型，不与`device`同时指定|
|`trust_remote_code`|是否允许自定义代码|安全决定，不是普通兼容性开关|

返回`score`也不代表经过校准的真实正确率。单标签分类管线通常把分数变成概率式输出，但含义仍受模型目标与后处理影响；不能仅凭接近1就跳过评测。

## 4. 拆开管线：文字、张量、分数和标签

为了知道错误发生在哪一步，我们用同样两条留言走低层接口。代码前提是可信本地目录`./artifacts/service_classifier`已经包含配套Tokenizer、三分类权重及正确标签映射；没有这些文件时应失败，不自动下载一个不相关模型代替。

```python
import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification

local_dir = "./artifacts/service_classifier"
tokenizer = AutoTokenizer.from_pretrained(local_dir, local_files_only=True)
model = AutoModelForSequenceClassification.from_pretrained(
    local_dir, local_files_only=True,
)
model.to("cpu")
model.eval()  # 切换Dropout等模块行为；不是关闭梯度记录的同义词。

texts = ["包裹三天没有更新", "能退货吗"]
batch = tokenizer(texts, padding=True, truncation=True, max_length=128,
                  return_tensors="pt")
with torch.inference_mode():
    output = model(**batch)
predicted_ids = output.logits.argmax(dim=-1).tolist()
labels = [model.config.id2label[i] for i in predicted_ids]
print(tuple(batch["input_ids"].shape), tuple(output.logits.shape))
print(labels)
# 输出模式: (2, <本批补齐长度>) (2, 3)，随后是两项业务标签。
# 前提: 本地模型确实是三分类；具体预测不能由此片段预先保证。
```

Tokenizer返回的`input_ids`通常为整数张量`[B,L]`，表示每个位置的编号；`attention_mask`同样为`[B,L]`，指出有效位置；部分模型还有`token_type_ids`区分输入片段。`model(**batch)`把这些字段按名称交给`forward()`，不是把字典当成一个普通位置参数。

这里`B=2`，`L`取本批补齐长度，类别数`C=3`。分类输出是`[B,C]`，不是每个位置一组分类。原始分数（Logits）还没归一化：单标签互斥类别通常用Softmax比较；独立多标签通常逐类Sigmoid后按阈值决策。二者都可能输出`[2,3]`，所以必须检查训练目标、`problem_type`与标签编码，不能靠形状猜任务。

上例只取单标签最大分数的位置，因此不必先做Softmax；如果要与pipeline的`score`对照，就必须使用相同激活和后处理。把`LABEL_1`改名成“物流查询”之前，先核对训练时的映射，不能按自己的期望改含义。

输入与模型需要满足实际设备约定。此处均在CPU；搬到单GPU时模型和输入都要搬。分片或卸载模型另有设备调度合同，不应再照抄对整个模型`.to(...)`的单设备做法。

### 先用两行分数，看清后处理改变了什么

把模型暂时当成已经完成前向计算的部件。假设两条留言得到下面的人工分数，列顺序由训练标签表固定：0物流查询、1售后申请、2其他。这些数不是某个真实模型对原句的预测。

|输入|物流查询|售后申请|其他|
|---|---:|---:|---:|
|包裹三天没有更新|2|1|0|
|能退货吗|0|3|1|

单标签任务每行只选一个位置，得到ID 0和1；再通过标签表解释为物流查询和售后申请。Softmax保持每行分数的大小顺序，因此选最大项前不必先计算它。若需要概率式输出，则要按整行归一化，而不是沿批次把两条留言放在一起计算。

```python
from math import exp

logits = [[2.0, 1.0, 0.0], [0.0, 3.0, 1.0]]
id2label = {0: "物流查询", 1: "售后申请", 2: "其他"}

def softmax_row(row):
    shifted = [exp(value - max(row)) for value in row]
    total = sum(shifted)
    return [value / total for value in shifted]

predicted = [max(range(len(row)), key=row.__getitem__) for row in logits]
probabilities = [softmax_row(row) for row in logits]
print(predicted)
print([id2label[i] for i in predicted])
print([[round(p, 4) for p in row] for row in probabilities])
# 输出:
# [0, 1]
# ['物流查询', '售后申请']
# [[0.6652, 0.2447, 0.09], [0.042, 0.8438, 0.1142]]
# 结果: 只做人工logits后处理，没有加载Tokenizer或模型。
```

第一条最高分经Softmax约为0.6652，不等于已证明现实中有66.52%的判断正确。若只把`id2label[0]`和`id2label[1]`交换，同样两个ID就会被解释成相反的业务标签；张量尺寸、概率与程序是否报错都不会提醒你。

多标签任务的决策不同：假设两列代表可以同时成立的“物流问题”和“包装问题”，分数[2,1]逐项Sigmoid约为[0.8808,0.7311]。阈值0.7会保留两个标签，阈值0.8只保留第一个；取argmax则永远最多保留一个。这说明任务目标、标签定义和阈值必须一同确认，不能直接把单标签片段复制到多标签任务。

## 5. 换任务时，哪些合同也必须跟着换

Hugging Face不把所有任务统一成“输入字符串、返回类别”。下表是职责速查，**不是承诺这些任务名在每个版本都可直接传给`pipeline()`**。

|任务|输入与结果|不能误读的地方|
|---|---|---|
|特征提取|文本→词元隐藏向量，常见批量形状近似`[B,L,H]`|还可能含特殊与填充位置；不自动得到合适的句向量|
|掩码填词|含模型掩码Token的文本→候选词、分数和补全文本|需要掩码语言模型，不是普通续写|
|实体标注|文本→词元/实体标签、分数、字符区间|子词是否合并取决于`aggregation_strategy`等规则|
|抽取式问答|问题与上下文→上下文片段及其边界|不是自由生成答案，跨Token到字符需要正确对齐|
|摘要|原文→较短文本|输入截断可能丢证据；生成模型和快捷管线是两件事|
|文本生成|前缀→生成文本或ID序列|采样、停止条件、是否返回原提示都会改变结果|

例如问题“公司在哪里成立？”与上下文“这家公司于2024年在上海成立。”必须分别编码。任务头给起点和终点分数；后处理需约束片段在上下文内、终点不早于起点、满足长度限制，并把Token位置还原成字符区间，而不是分别取两个最大值就结束。

保留一段**版本限定的抽取式问答使用片段**：Transformers v5.0.0源码注册了`question-answering`。`qa_model`和`qa_tokenizer`须预先加载匹配的已微调模型；其他版本先检查任务是否仍被注册。

```python
from transformers import pipeline

qa = pipeline("question-answering", model=qa_model,
              tokenizer=qa_tokenizer, device="cpu")
context = "这家公司于2024年在上海成立。"
answer = qa(question="公司在哪里成立？", context=context)
print({k: answer[k] for k in ("answer", "score", "start", "end")})
# 输出模式: {'answer': '<所选片段>', 'score': <浮点数>, 'start': <起点>, 'end': <终点>}
# 验收: context[answer['start']:answer['end']] == answer['answer']。
# 接口成功不保证选中“上海”；语义正确性需要另行评估。
```

当前文档的任务列表与部分历史介绍文字不完全一致；v5.0.0注册表没有`summarization`。摘要知识没有因此消失，可以使用与检查点匹配的生成模型及`generate()`，再解码、评估；不要把旧`summary_text`后处理字段当成所有生成模型的统一返回值。固定版本的注册表、实际安装版本与模型说明比搜索到的一段旧示例更可靠。

> [!question] 理解检查
> 模型确实支持摘要，但`pipeline("summarization")`报任务不支持，应该先重新训练模型吗？

> [!answer]- 展开答案
> 不应该。先检查库版本和任务注册，这是入口兼容问题。模型的生成能力与某版封装是否提供该任务名不同；改用匹配的低层生成接口后，再验证输入与输出。

## 6. 把这一套能力带到另一台机器

缓存是加载时存放资源的地方，不天然等于完整部署包。当前电脑可能从旧缓存补齐缺件，而新机器没有。要验证可交付，应保存明确的目录、版本和标签映射，检查分片齐全，再从该目录离线重载。

下面复用第4节对象，仅演示模型制品保存；它不是训练恢复实验。目标目录已存在时先停止，避免覆盖别的成果。

```python
from pathlib import Path
from transformers import AutoTokenizer, AutoModelForSequenceClassification

export_dir = Path("./artifacts/service_classifier_export")
if export_dir.exists():
    raise FileExistsError("目标已存在，请选择新的导出目录")
tokenizer.save_pretrained(export_dir)
model.save_pretrained(export_dir, safe_serialization=True)
restored_tokenizer = AutoTokenizer.from_pretrained(export_dir, local_files_only=True)
restored_model = AutoModelForSequenceClassification.from_pretrained(
    export_dir, local_files_only=True,
)
print(restored_model.config.id2label == model.config.id2label)
# 期望输出: True；只验证映射保留，不等于全部预测一致性已验证。
# 副作用: 在新导出目录写Tokenizer、配置、权重等；不会保存完整优化器状态。
```

`local_files_only=True`让对应加载调用不去Hub下载；它不是阻止任意自定义代码联网的安全沙箱。更强的离线验收还应使用隔离缓存和网络限制，明确哪些文件来自交付目录。先前用过某模型，不证明当前导出包完整。

再给同一组输入比较编码字段、标签映射及预测；有随机模块时先切换评估模式，记录设备、精度与依赖版本。数值可能存在平台误差，按预先定义的容差检查，而不是凭一次输出相同断言所有环境逐位一致。

## 7. 出问题时，从最早失败的环节查

1. 加载失败：先查架构是否支持、配置尺寸、完整分片和所需处理器，不先开启远程代码。
2. 加载成功但输出异常：核对Tokenizer、特殊Token、模板和`id2label`，查看截断后实际输入。
3. 新任务头警告：确认是否在有意新建任务，以及后续是否训练；不要忽略后直接宣称模型可用。
4. 设备错误：打印参与运算张量的设备；单设备与分片推理采用各自合同。
5. 内存不足：查看批量、输入长度、精度和生成长度。加大批次并不保证更快；变长填充、CPU与在线低延迟负载都可能使它更慢。
6. 离线失败：检查本地完整性及是否曾依赖隐藏缓存，不能把暂时联网修好当成交付完成。

综合练习：选择一个已有、可信的分类检查点，对相同留言分别使用pipeline和低层调用。记录模型ID/固定revision、依赖版本、设备、输入字段和标签映射；先验证两条路径预处理一致，再对比标签与分数。不要求为了本练习训练新模型。

> [!question] 综合迁移
> 两条路径标签不同，但都用了“同名模型”。下一步应先比较什么？

> [!answer]- 展开答案
> 比较实际revision、Tokenizer、截断和补齐、模型模式、任务激活与标签映射。模型名称相同不等于执行合同相同；先找到最早不同的中间结果，再判断是否是模型质量问题。

## 依据与验证边界

- [Auto类](https://huggingface.co/docs/transformers/en/model_doc/auto)、[模型加载与保存](https://huggingface.co/docs/transformers/en/main_classes/model)。
- [Pipeline接口](https://huggingface.co/docs/transformers/en/main_classes/pipelines)、[v5.0.0任务注册源码](https://github.com/huggingface/transformers/blob/v5.0.0/src/transformers/pipelines/__init__.py)。

本文代码分为独立纯Python示例与注明前提的框架片段，不承诺未准备制品时可直接运行。框架片段依赖匹配制品，固定版本说明不代表该版本是当前最新版本。

## 本主题知识笔记

[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/模型制品与数据执行/00-语料、模型制品与任务评测知识笔记|语料、模型制品与任务评测知识笔记]]按概念整理本主题；本讲义保留逐步解释与中间状态。
