---
title: 从句子到实体记录：HanLP本地与远程分析
status: promoted
tags:
  - nlp/hanlp
  - learning-tree
version_scope: HanLP 2.x；具体模型与服务合同需固定版本
---
# 从句子到实体记录：HanLP本地与远程分析

我们拿到一句“小王在上海创办了一家公司。”，想把其中的地点保存到数据库。字符串里确实有“上海”，但程序还不知道它是地点，也不知道以后另一句话里的哪些词是地点。

HanLP是一套语言分析工具与模型：把文本交进去，得到分词、词性、实体或句法标注。这篇先走通一条链：**选择标注任务→调用本地模型或远端服务→读懂返回结构→把位置对回原文→判断结果是否能用**。它不是生成式聊天接口，也不会因为识别出公司名称就自动证明这家公司真实存在。

必要前置是Python列表/字典、函数调用，以及HTTP请求会把数据发往服务端。分词和实体边界的原理可回看[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/文本输入与向量表示/01-从原始文本到分词与实体边界|从原始文本到分词与实体边界]]，不需要先学会训练NER模型。

概念查阅见[[Notes/人工智能（Artificial Intelligence）/06-自然语言处理与大模型（NLP and LLM）/语言分析工具与接口/00-HanLP语言分析与接口知识笔记|00-HanLP语言分析与接口知识笔记]]。

## 1. 先决定需要哪种标注，再决定在哪里算

**分词（Tokenization）**把句子分成词或其他处理单元，例如示意切分 `小王 / 在 / 上海 / 创办 / 了 / 一家 / 公司 / 。`。**命名实体识别（Named Entity Recognition, NER）**进一步找出有类型的片段，例如把“上海”标成地点。前者回答“分成哪些单元”，后者回答“哪一段是什么实体”；切分对了不等于实体判断一定正确。

如果还要知道每个词是名词还是动词，可使用**词性标注（Part-of-Speech Tagging, POS）**；如果要知道词之间的语法依赖，可用句法分析。任务各有输出，不应为了接口能返回很多字段就全部执行。

现在问题变成：谁来运行这些模型？

|方式|文本去了哪里|本机负责什么|拿到什么|
|---|---|---|---|
|本地 `hanlp`|进入本机加载的模型|权重、依赖、设备、内存、模型升级|任务相关列表或文档对象|
|`hanlp_restful` 客户端|经HTTP到服务端|地址、密钥、超时、结果检查|兼容字典的Document|
|裸HTTP|同样到服务端|自行构造请求并检查协议和结果|状态码、响应头、JSON|

后两行不是两种模型，只是同一远程边界的不同调用工具。客户端对象不装模型权重；它把请求包装后发出去。裸HTTP适合跨语言或需要直接控制协议的场景；已有官方客户端时通常少写一层手工封装。

本地推理更便于控制数据流，但“本地”不等于安装后永远离线：第一次加载可能下载模型及依赖资源，准备齐全后才能验证离线运行。也不保证本地更快：CPU、加载耗时、批量大小都会影响结果。远端可能硬件更强，但增加网络、服务可用性与配额依赖。

敏感文本发送前确认数据授权、服务保留政策与部署地区要求。密钥从环境或密钥管理系统读取，不写进笔记、日志和仓库；模型及服务的使用许可单独核对，不能把“公开可下载”理解为“任意商业使用”。

## 2. 先让远端知道要处理什么，再检查它到底返回了什么

安装发行包 `hanlp-restful` 后，Python导入名是 `hanlp_restful`；本地包 `hanlp` 是另一入口。以下是需要网络、服务权限与依赖的真实API示例，不是离线演示，也不承诺当前账户可用。

```python
import os
from hanlp_restful import HanLPClient

endpoint = os.environ.get("HANLP_ENDPOINT", "https://hanlp.hankcs.com/api")
auth = os.environ.get("HANLP_AUTH")
client = HanLPClient(endpoint, auth=auth, language="zh", timeout=60, verify=True)
# 此时只是保存客户端配置；parse才发送文本。
document = client.parse(
    text="小王在上海创办了一家公司。",
    tasks=["tok/fine", "ner/msra"],
)
print(type(document).__name__, list(document.keys()))
# 输出模式: Document及实际返回的任务字段列表；不能预先承诺实体预测。
# 副作用: 文本发往远端，可能消耗服务配额；任务是否可用取决于服务合同。
```

先理解参数的职责，再改它们：

- `url`是服务根地址，`auth`是该服务颁发的凭据，不是本地模型名。
- `language="zh"`选择中文；不指定时依客户端/服务默认设置。不能用它把不支持的语言“强行变成支持”。
- `timeout`控制请求等待，`verify=True`保持TLS证书校验；证书问题应查证书链和代理，不默认关闭校验。
- `text`可以是一段文本或句子列表。`tokens`是已经切分好的句子批次，即二维列表；应提供有效的文本或tokens，不传两个空值。这里选择text，让服务负责切分。
- `tasks`选择任务，依赖任务可能自动执行；`skip_tasks`排除任务，也可能影响分词粒度。名称和组合必须按服务能力确认，不随意删除NER依赖的分词结果。
- 返回的`Document`可按字段取值，但“存在这个字段”与“字段内部结构正确”仍是两层检查。

若要不用客户端，下面展示等价的HTTP入口。复用上块的`endpoint`和`auth`；`requests`需另行安装。这里明确检查内容类型和最小结构，避免把代理返回的HTML或错误对象当成标注结果。

```python
import requests

payload = {"text": "小王在上海创办了一家公司。", "tokens": None,
           "tasks": ["tok/fine", "ner/msra"], "skip_tasks": None, "language": "zh"}
# 这是所核对HanLP客户端的合同，不是所有API通用的鉴权规则。
headers = {"Authorization": f"Basic {auth}"} if auth else {}
response = requests.post(endpoint.rstrip("/") + "/parse", json=payload,
                         headers=headers, timeout=30)
response.raise_for_status()
media_type = response.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
if media_type != "application/json" and not media_type.endswith("+json"):
    raise ValueError("预期JSON响应，先排查服务地址或代理")
result = response.json()  # 声明JSON仍可能内容损坏；此处也可能解码失败。
required = ("tok/fine", "ner/msra")
if not isinstance(result, dict) or any(not isinstance(result.get(k), list) for k in required):
    raise ValueError("任务字段缺失或不是列表，不能继续当作实体结果")
print(list(result.keys()))
# 输出模式: 实际任务字段列表；仅通过最小结构检查，不证明NER预测正确。
# 副作用: 发出一次远程请求，可能消耗配额；本例没有自动重试。
```

这个检查器故意只接受本例约定的任务字段；换服务或任务时应同步改合同，不是看到字段不对就静默返回空实体。之后还要检查句子数量、每个实体的字段、标签及位置范围。HTTP 200仅是协议成功，不能替代这些检查。

> [!question] 理解检查
> 服务返回200，但没有`ner/msra`字段。能不能把它解释为“这句话没有实体”？

> [!answer]- 参考答案
> 不能。缺任务字段可能是任务没有执行或接口变更；“任务已执行且结果为空”必须由合法的返回结构表达，不能把解析失败当成业务结论。

## 3. 把模型留在本机后，多了哪些状态

本地入口 `hanlp.load(model_id_or_path)`根据模型标识或目录找到配置与权重，构造可调用组件。它可能读取缓存，也可能下载资源；不是每次调用都从头训练。通常在进程启动时加载，后续请求复用已加载对象，避免逐句付出加载成本。

以下保留真实分词与NER调用接口；需要安装`hanlp`及适用后端、准备模型资源。本例不代表已经验证模型效果。

```python
import hanlp

tokenizer = hanlp.load(hanlp.pretrained.tok.FINE_ELECTRA_SMALL_ZH)
sentences = ["小王在上海创办了一家公司。", "小王在上海工作。"]
token_batches = tokenizer(sentences)
print(type(token_batches).__name__, len(token_batches))
print(token_batches[0])
# 输出模式: list 2；第一句话的模型分词列表，实际边界依模型版本。
# 副作用: 加载权重并占用设备内存；首次可能联网下载并写入模型缓存。
```

列表外层对应句子，内层对应该句的tokens。接下来NER需要知道自己收到的是什么：有的接口接收原文，有的接收tokens；不能因为都叫NER就交换输入。

```python
# 依赖上一块的hanlp与token_batches；示范接收token批次的组件接口。
ner = hanlp.load(hanlp.pretrained.ner.MSRA_NER_ELECTRA_SMALL_ZH)
entities = ner(token_batches)
print(type(entities).__name__, len(entities))
# 输出模式: list 2；每句实体列表，所核对组件使用(文本, 标签, start, end)。
# 位置针对该组件输入token序列，end不包含在实体内；实际模型结果不是固定值。
# 副作用: 另载NER模型；这段展示接口串联，不保证该分词粒度下质量最优。
```

即使类型满足`List[List[str]]`，分词粒度也可能与NER训练输入不同。把“上海”作为一个词和拆成“上／海”，位置单位、序列长度和模型看到的输入都不同。排查时记录模型标识、输入粒度和标签体系，不能只看“调用没报错”。

若同时需要分词、POS、NER、句法，多任务学习（Multi-task Learning, MTL）模型可以共享编码，再由各任务输出头产生结果，减少重复做相似编码的开销。不过任务间存在依赖，不能认为各任务完全并行，也不能认为共享模型对每项任务都更准确；用业务样本分别评估。只需要实体时也不必为了“功能全”运行所有输出。

## 4. “上海在第2个位置”为什么还不能直接高亮原文

让我们暂时不用模型，用一个确定的教学标注把坐标说清。以零为起点，示意tokens里的“上海”位于索引2；原文里“小、王、在”占了前三个字符，所以“上海”从字符3开始，到5之前结束。**Token区间与字符区间不是同一种坐标。**

```python
text = "小王在上海创办了一家公司。"
tokens = ["小王", "在", "上海", "创办", "了", "一家", "公司", "。"]
entity = {"text": "上海", "label": "LOC", "token_start": 2, "token_end": 3,
          "char_start": 3, "char_end": 5, "model": "teaching-example"}
assert "".join(tokens[entity["token_start"]:entity["token_end"]]) == entity["text"]
assert text[entity["char_start"]:entity["char_end"]] == entity["text"]
print(entity["text"], entity["char_start"], entity["char_end"])
# 输出: 上海 3 5
# 结果: 两种坐标在这个人工例子里均回到上海；不是HanLP真实预测或通用坐标转换器。
```

区间统一采用左闭右开`[start, end)`，与Python切片一致。本例字符指Python字符串的Unicode码点，不是UTF-8字节，也不保证等于前端UTF-16索引。跨系统传输时要写清单位。

为什么不直接把前面tokens的长度加起来？本句恰好可以；但若原文含空格、模型规范化了字符、切句后丢失全文起点，累加就可能错位。应保留原文ID、句子起点、分词偏移及规范化映射，再转换；缺这些证据时不要伪造字符位置。重复出现的“上海”也不能靠一次`find`猜是哪一个。

应用自己的Schema至少约定实体文本、业务标签、坐标单位、起止边界、文档/句子身份和模型版本。供应商标签需要显式映射；未知标签报出待处理，不悄悄改成LOC。还应保留原始结果以便定位是模型预测错，还是适配器把位置转错。

> [!question] 理解检查
> 只在句首增加一个空格，原来的`char_start=3`还能直接沿用吗？

> [!answer]- 参考答案
> 不能，未清洗原文中的上海已整体后移。即便tokens没有变化，原文字符坐标也变了；必须依据新的偏移映射，而不是把token坐标当字符坐标。

## 5. 结果不好时，先找失败发生在哪一层

先区分“请求失败”和“请求成功但标注不对”，否则容易把连接问题误当成需要微调。

|现象|先查什么|为什么|
|---|---|---|
|无法连接或超时|地址、DNS、代理、TLS、服务状态与等待设置|模型可能根本没收到输入|
|401或403|凭据、身份与服务权限；按实际错误正文确认|重发同样的无效凭据通常无效|
|429|限流、当前配额、服务给出的重试条件|不能用无限重试解决资源限制|
|400或422|长度、语言、字段与JSON格式，查看脱敏错误|先修输入合同，不改模型|
|本地加载失败|依赖/后端版本、模型目录、缓存完整性、磁盘、下载网络|推理可能尚未开始|
|内存或显存不足|句长、批量、模型大小与设备|先缩小处理规模，不假定训练参数有错|
|字段正确但质量差|实际输入、分词粒度、标签映射、领域样本和人工参考|排除适配错误后才考虑换模型或微调|

超时后重发同一分析请求也可能重复计费或消耗配额，不是“只读分析就没有副作用”。本篇不提供自动重试循环。

批处理也要沿输入理解：十条短句与九条短句加一条长句，即便都叫batch=10，填充和内存开销可能不同。增大批次有时提高吞吐，但也可能增加延迟或OOM；先按句长分布测量，记录每秒处理量与单请求等待，而不是用固定批量证明所有部署更快。

## 6. 用十句话做一次有意义的对照

这是一项可选实践设计，不要求先训练或下载大模型才能理解本篇。

选择同一组十条非敏感句子，含无实体、重复实体、长短句和领域词。为每条写人工实体参考，再分别运行本地与REST：保留输入、任务、版本、返回原文和归一化结果。

比较四件事：请求成功率、Schema合法率、实体边界与标签正确性、延迟/吞吐。不能把“Schema合法率100%”当成“实体识别100%正确”。首次下载、模型加载和稳态推理分开计时，远端失败也要计入记录，不能只保留成功样本。

如果两端使用不同模型，结论只能是“这两个配置在这十句话上的差异”，不能归因为“本地比云端准”。十句适合发现接口和边界问题，不足以保证生产泛化；上线还要用覆盖业务分布的样本评估。

> [!question] 综合检查
> 两端实体文字相同，但高亮位置不同，你下一步会先重新训练吗？

> [!answer]- 参考答案
> 先核对原文版本、句子起点、tokens与字符坐标、左右边界以及适配器。模型可能已经识别对，错的是结果转成业务坐标的过程。只有排除这些后，才讨论模型质量。

## 一手参考与运行边界

- [HanLP官方教程](https://hanlp.hankcs.com/docs/tutorial.html)：部署入口与使用范围。
- [REST API](https://hanlp.hankcs.com/docs/api/restful.html)与[客户端实现](https://hanlp.hankcs.com/docs/_modules/hanlp_restful.html)：参数和传输合同。
- [分词模型](https://hanlp.hankcs.com/docs/api/hanlp/pretrained/tok.html)、[NER模型](https://hanlp.hankcs.com/docs/api/hanlp/pretrained/ner.html)与[实体输出实现](https://hanlp.hankcs.com/docs/_modules/hanlp/components/ner/transformer_ner.html)：标识与位置含义。

框架代码依赖具体版本、设备和服务权限。文档核对不等于已下载模型并实际调用成功；教学坐标示例只用于验证坐标含义，不证明HanLP模型效果。
