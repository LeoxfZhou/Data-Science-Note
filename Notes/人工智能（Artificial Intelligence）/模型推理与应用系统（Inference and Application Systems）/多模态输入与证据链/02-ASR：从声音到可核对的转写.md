---
title: "ASR：从声音到可核对的转写"
status: approved
tags:
  - c-teacher/1.0
  - learning-tree/approved
created: 2026-10-13
updated: 2026-10-13
---
# ASR：从声音到可核对的转写

## 0. 先把这一段路走清楚

上一站已经准备好可听的WAV。现在假设录音里说的是“消防通道不畅通”，模型却漏了一个“不”。文件合法、句子通顺，结论仍完全反了。语音识别不能只追求“返回了一段文字”，还要能回放核对它到底听到了什么。

本篇沿**音频 → 识别片段 → 原始转写 → 字词与时间检查 → 错误分析**走一遍。先认识识别器干什么，再分别看两种本地工具，最后公平比较；不是先背一串模型名字。

必要前置只有采样率、声道和PCM的含义，可在[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/多模态输入与证据链/01-音视频输入：从媒体文件到可追溯样本|音视频输入]]找到。示例统一用现场短句，真实音频、模型资源和云端授权须另备。输出最后交给[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/多模态输入与证据链/04-多源结果：统一身份、时间与证据合同|统一证据合同]]，不会直接变成现场结论。

概念查阅见[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/多模态输入与证据链/00-ASR转写与评估知识笔记|00-ASR转写与评估知识笔记]]。

## 1. ASR 到底解决什么问题

自动语音识别（Automatic Speech Recognition, ASR）把音频波形转换为文字及可选时间信息。最小输入是音频；输出可以只有全文，也可以包含语言、分段时间戳、词级时间戳、置信信息和模型元数据。

```text
音频波形
  ↓ 音频解码与标准化
样本序列
  ↓ 特征提取或神经网络前端
声学表示
  ↓ 模型推理与解码
文字 token / 字词序列
  ↓ 分段、标点与结果封装
全文 + 时间戳 + 元数据
```

ASR 与以下任务不同：

- **语音活动检测（Voice Activity Detection, VAD）**：判断哪些时间段含有人声，不负责可靠写出内容；
- **说话人分离（Speaker Diarization）**：判断“谁在什么时候说话”，不等于知道说了什么；
- **语音翻译（Speech Translation）**：把语音内容输出为另一种语言，不是逐字转写；
- **文本润色**：改善可读性，但可能改变事实，不能覆盖原始 ASR。

> [!question] 理解检查
> VAD 删除静音后为什么仍不能替代 ASR？

> [!answer]- 参考答案
> 语音活动检测（VAD）判断哪些时间段包含语音，输出的是语音区间，而不是字词。例如它可以返回“1.2～2.8 秒有人说话”，却不能告诉你说的是“同意”还是“不同意”；那是语音识别（ASR）的工作。VAD 也不等于检测所有声音，音乐和机器噪声不应仅因有声就被判为语音。

## 2. 四种运行方式先分清

|方式|模型和计算在哪里|输入方式|输出时机|主要边界|
|---|---|---|---|---|
|本地离线识别|本机或私有服务器|完整文件或本地流|本地计算后返回|隐私较强，但受 CPU/GPU 和模型大小限制|
|在线云端识别|厂商服务器|上传文件、HTTP 或 WebSocket 音频帧|同步、流式或任务轮询|需要网络、鉴权、配额与数据授权|
|批量识别（Batch ASR）|本地或云端|完整音频或长任务|处理完成后得到结果|适合归档音频和高吞吐|
|流式识别（Streaming ASR）|本地或云端|连续音频小块|不断返回部分与最终结果|关注首字延迟、分帧和结果修订|

部分结果（Partial Result）可能随着后续上下文被改写；最终结果（Final Result）才适合作为该段的稳定文本。流式程序若只保存屏幕上最后一行，可能丢失之前已经确认的段落。

## 3. 输入与输出契约

### 3.1 输入契约

模型可能自己调用 FFmpeg 解码多种格式，但为了公平比较和排错，推荐先准备一个共同基线：

```text
容器：WAV
编码：未压缩 PCM
采样格式：16-bit signed little-endian
采样率：16000 Hz
声道：1
内容：非空、可听、含目标语言
```

“推荐共同基线”不等于所有引擎的强制唯一输入；应以当前引擎文档为准。比较两个引擎时若分别使用不同裁剪、降噪或声道，最终差异不能只归因于模型。

### 3.2 输出契约

不同引擎字段名不同，先保留原始响应，再映射到自己的统一结构：

```json
{
  "schema_version": "1.0",
  "source_audio": "audio.wav",
  "engine": "faster-whisper",
  "model": "small",
  "language": "zh",
  "audio_duration_seconds": 42.3,
  "elapsed_seconds": 31.8,
  "segments": [
    {
      "id": 0,
      "start": 0.0,
      "end": 3.2,
      "text": "示例转写文本"
    }
  ],
  "text": "示例转写文本"
}
```

示例中的文字和数值只展示结构，不是实际识别结果。`text` 应由 `segments` 按顺序拼接；原始结果不能被大模型润色后再标成 ASR 输出。

### 3.3 时间戳的三个边界

- **片段级时间戳（Segment Timestamp）**：一整段文字对应的起止时间；
- **词级时间戳（Word Timestamp）**：单词或 token 对应的更细时间；
- **源时间戳（Source Timeline）**：结果在原始视频或完整录音中的绝对位置。

切片识别时，只有局部零点已对应实际源起点且未变速或拼接，才可作简单偏移回写：

$$
t_{source}=t_{chunk\ start}+t_{local}
$$

若自行删除静音并拼接，要保存分段时间映射；引擎已还原到输入时间轴时不要重复加VAD偏移。词级时间仍是估计，需要回听核对。

只知道“返回文本”还不够：输入是一长串样本，识别器要积累上下文，才能决定一段话何时结束。先用Vosk观察这个有状态过程，再看另一个工具怎样把计算延迟到遍历结果时。

## 4. Vosk：分块送入传统离线识别器

Vosk 是离线语音识别工具包。Python 接口中的关键对象是：

- `Model`：加载可复用的声学/语言模型资源；一次音频会话的识别进度由识别器维护；
- `KaldiRecognizer`：接收采样率和连续 PCM 字节，维护当前识别会话；
- `AcceptWaveform(data)`：输入一块音频字节，返回是否形成可取出的稳定结果；
- `Result()`：读取刚完成的稳定段；
- `PartialResult()`：读取尚可能变化的临时结果；
- `FinalResult()`：输入结束后冲刷剩余内容。

|API|参数及含义|常用值或默认值|输出或状态变化|作用|
|---|---|---|---|---|
|`Model(...)`|模型目录或语言标识|本地中文模型目录|模型进入内存|提供识别参数|
|`KaldiRecognizer(model, rate)`|模型和实际采样率|`16000`|创建有状态会话|接收连续音频|
|`SetWords(enabled)`|是否返回词级信息|`True`/`False`|改变后续 JSON 字段|需要时间信息时开启|
|`AcceptWaveform(data)`|PCM 字节块|如每次 `4000` 帧|更新会话并返回布尔值|判断是否形成稳定段|
|`FinalResult()`|无|输入结束时调用一次|返回剩余最终 JSON|避免丢失尾段|

```python
from __future__ import annotations

import json
from pathlib import Path
import wave

from vosk import KaldiRecognizer, Model


def transcribe_with_vosk(audio_path: Path, model_path: Path) -> list[dict]:
    """输入 16-bit 单声道 PCM WAV，返回所有稳定段。"""
    results: list[dict] = []

    with wave.open(str(audio_path), "rb") as wav_file:
        # 先在模型前验证格式，错误会停在最接近原因的位置。
        if wav_file.getnchannels() != 1:
            raise ValueError("Vosk 示例要求单声道 WAV")
        if wav_file.getsampwidth() != 2:
            raise ValueError("Vosk 示例要求 16-bit PCM")
        if wav_file.getcomptype() != "NONE":
            raise ValueError("WAV 内部必须是未压缩 PCM")

        recognizer = KaldiRecognizer(Model(str(model_path)), wav_file.getframerate())
        recognizer.SetWords(True)

        while True:
            data = wav_file.readframes(4000)
            if not data:
                break
            if recognizer.AcceptWaveform(data):
                result = json.loads(recognizer.Result())
                if result.get("text", "").strip():
                    results.append(result)

        # 循环结束后仍要冲刷最后一个未封口片段。
        final_result = json.loads(recognizer.FinalResult())
        if final_result.get("text", "").strip():
            results.append(final_result)

    return results


segments = transcribe_with_vosk(
    Path("audio.wav"),
    Path("models/vosk-model-cn"),
)
print(len(segments))

# 输出模式：非负整数，表示保存的非空稳定段数。
# 外部依赖：需要已安装 vosk、有效本地模型和真实 audio.wav；本文只做静态检查。
```

不能只保存 `FinalResult()`：前面多次 `Result()` 可能已经返回完整段落，最后结果只包含尚未冲刷的剩余内容。

> [!question] 理解检查
> `AcceptWaveform(data)` 返回 `False` 是否表示这块音频没有被处理？

> [!answer]- 参考答案
> 不是。识别器已经更新内部状态；`False` 只表示当前还没有形成可取出的稳定段，此时可以读取可能变化的部分结果。

## 5. faster-whisper：生成器、VAD 与时间戳

Whisper 是把语音转为文字的模型系列；faster-whisper 是它的一种推理实现，使用 CTranslate2 这个执行训练后模型的推理引擎来完成计算。可以把模型理解为“学到的识别能力”，把推理实现理解为“怎样在这台机器上执行它”，两者不是同一层对象。`WhisperModel(...)` 负责加载模型和选择设备/计算类型；`transcribe(...)` 接收音频与解码参数，返回 `segments` 和 `info`。

一个容易忽略的边界是：`segments` 是惰性生成器（Lazy Generator）。调用 `transcribe()` 后，真正的识别工作会在遍历生成器时发生。若只打印生成器对象或没有循环，可能误以为模型已经完成。

|API/参数|参数及含义|常用值|输出或状态变化|作用|
|---|---|---|---|---|
|`WhisperModel(model, device, compute_type)`|模型标识、执行设备、计算精度|CPU 可尝试 `int8`；CUDA 组合需按兼容性核对|加载权重并占用内存/显存|建立推理器|
|`transcribe(audio, language=...)`|音频路径和语言|已知中文可用 `zh`；未知可检测|返回生成器与元数据|执行转写入口|
|`vad_filter`|是否先过滤无语音片段|`True`/`False`|改变送入识别的时间段|减少长静音，但过强可能漏字|
|`word_timestamps`|是否生成词级时间|`True`/`False`|每段增加 `words`|字幕或精细对齐|
|`beam_size`|解码保留的候选宽度|按速度/质量实验|改变搜索量与结果|不是越大必然越好|

```python
from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path
from time import perf_counter

from faster_whisper import WhisperModel


def transcribe_with_faster_whisper(audio_path: Path) -> dict:
    # 这是每次调用都新建模型的教学函数；服务中应在初始化阶段复用模型。
    model = WhisperModel(
        "small",
        device="cpu",
        compute_type="int8",
        cpu_threads=4,
    )

    started = perf_counter()
    segment_generator, info = model.transcribe(
        str(audio_path),
        language="zh",
        vad_filter=True,
        word_timestamps=True,
    )

    # 消费完生成器，同时保留当前版本Segment数据类的全部返回字段。
    raw_segments = [asdict(segment) for segment in segment_generator]
    # 统一层可裁字段，但不覆盖上面的原始层；保留text原空白避免词边界粘连。
    segments = [
        {"id": item["id"], "start": item["start"], "end": item["end"],
         "text": item["text"], "words": item["words"] or []}
        for item in raw_segments
        if item["text"].strip()
    ]
    elapsed = perf_counter() - started

    return {
        "engine": "faster-whisper",
        "model": "small",
        "language": info.language,
        "audio_duration_seconds": info.duration,
        "elapsed_seconds": elapsed,
        "raw_engine_segments": raw_segments,
        "raw_engine_info": asdict(info),
        "segments": segments,
        "text": "".join(item["text"] for item in segments),
    }


result = transcribe_with_faster_whisper(Path("audio.wav"))
Path("transcript_bundle.json").write_text(
    json.dumps(result, ensure_ascii=False, indent=2),
    encoding="utf-8",
)
print(result["language"], len(result["segments"]))

# 输出模式：<检测或指定语言> <非负片段数>，并生成 transcript_bundle.json。
# 外部依赖：首次运行可能下载模型；输出文字和时间取决于真实音频，本文只做静态检查。
```

本例按当前官方源码的Segment/TranscriptionInfo数据类用`dataclasses.asdict`保存字段；旧版若返回其他对象需按其公开结构适配，不能假定所有版本相同。原始层保留空段、原空白、词和诊断字段，统一层另作筛选。原始指引擎返回数据，不是对音频真实性的保证；模型与包版本、输入身份还应写入运行清单。[接口依据](https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/transcribe.py)

计时从调用transcribe之前到生成器消费及列表封装结束，不含模型加载和文件保存；不能称纯模型算子时间，也不能称完整端到端时间。入口可先完成解码等工作，主要识别在迭代继续。

VAD 能降低静音带来的计算和幻觉，但阈值过严可能删掉轻声、句首或短词。发现漏字时，应对同一音频关闭 VAD 或放宽参数做对照，而不是直接把缺失内容补进原始结果。

> [!question] 理解检查
> 为什么 `model.transcribe(...)` 已经返回后，计时仍必须覆盖遍历 `segments` 的过程？

> [!answer]- 参考答案
> `segments` 是惰性生成器，主要推理在遍历时才执行。若在遍历前停止计时，会把实际识别耗时漏掉，得到虚假的性能结果。

## 6. 在线 ASR：服务契约与隐私边界

在线 ASR 把音频传给第三方或组织内服务。它的调用契约通常包括：

1. 选择正确产品：实时听写、录音文件转写和会议转写可能是不同接口；
2. 使用匹配的 App ID、Key、Secret 或 Token；
3. 按要求发送采样率、编码、声道和帧状态；
4. 处理同步响应、WebSocket 增量结果或异步任务轮询；
5. 保存脱敏后的错误码、请求 ID 和原始响应；
6. 把厂商字段映射为统一 JSON，并记录接口名称和版本。

```bash
# 真实密钥只放环境变量，不写进脚本、笔记、截图或 Git。
export ASR_APP_ID='真实值'
export ASR_API_KEY='真实值'
export ASR_API_SECRET='真实值'

# 输出：export 成功通常没有控制台输出；后续客户端从进程环境读取。
```

上传现场录音、会议、身份信息或生物特征数据前，必须确认授权、数据驻留、保留期限和组织政策。在线效果更好或更快也不自动消除隐私边界。

两种工具都给出了文字，现在才轮到问“谁听得更准”。先拿同一段原声的人工参考作尺子，而不是按句子是否流畅打分。

## 7. CER、WER 与编辑距离

评估需要人工参考文本（Reference）和模型假设文本（Hypothesis）。按语音识别评测惯例，以参考文本为基准：把参考变为假设需要的替换数为 `S`，参考中漏掉的项计删除 `D`，假设额外出现的项计插入 `I`。下面算法求总编辑距离；反向变换总数相同，但插入和删除的名字会互换，不能混用。

字符错误率（Character Error Rate, CER）以参考字符数 `N` 为分母：

$$
\mathrm{CER}=\frac{S+D+I}{N}
$$

词错误率（Word Error Rate, WER）使用同样公式，但单位是词。中文没有天然空格分词，因此必须记录采用“按字符”还是某个固定分词器；不同分词规则的 WER 不能直接比较。

先用开头那句话看含义：参考是“消防通道不畅通”，识别成“消防通道畅通”，7个参考字中漏了1个“不”，所以字符错误率是 `1/7`，约14.3%。这个分数只计算字面编辑次数，不知道一个否定词已经把意思反过来了。

下面再用“道”被写成“到”的例子验证替换错误。算法不靠肉眼判断，而是逐个比较两个字符串的前缀：把前 `i` 个参考字变成前 `j` 个识别字，最后一步只能是删除、插入，或者匹配/替换。动态规划（Dynamic Programming）把更短前缀的答案保存下来，从三个可能的最后动作中选代价最小的。代码只保留上一行和当前行，不需要保存整张表。

```python
def edit_distance(reference: list[str], hypothesis: list[str]) -> int:
    """动态规划计算最少插入、删除和替换次数。"""
    # 空参考变成前j个识别字需要插入j次，这是第一行的起点。
    previous = list(range(len(hypothesis) + 1))

    for ref_index, ref_item in enumerate(reference, start=1):
        current = [ref_index]  # 前i个参考字变成空串，需要删除i次。
        for hyp_index, hyp_item in enumerate(hypothesis, start=1):
            substitution_cost = 0 if ref_item == hyp_item else 1
            current.append(
                min(
                    previous[hyp_index] + 1,             # 删除参考项
                    current[hyp_index - 1] + 1,          # 插入假设项
                    previous[hyp_index - 1] + substitution_cost,  # 匹配或替换当前字
                )
            )
        previous = current  # 当前参考前缀已算完，下一轮以它为上一行。

    return previous[-1]


reference = list("消防通道畅通")
hypothesis = list("消防通到畅通")
errors = edit_distance(reference, hypothesis)
cer = errors / len(reference)

print(errors)          # 输出: 1
print(round(cer, 4))   # 输出: 0.1667
```

该函数返回最小操作总数，不返回S/D/I的具体对齐；若要分类错误，还需保存动态规划回溯。参考为空时不能直接除以0：空参考且有输出单独计静音幻觉，二者都空单独计正确空输出。插入很多时CER/WER可以超过1，不要强行截断。

多段汇总要明确权重：参考10字错1字与参考100字错1字，总CER是2/110≈1.82%；简单平均两段的10%和1%则为5.5%，不是同一指标。空参考另行约定；以下是手算，不是实测引擎效果。

文本归一化会显著影响指标。应提前固定是否去标点、统一全半角、数字写法、大小写和空白；不能为了某个模型得分更好而事后改变规则。CER/WER 也无法表达“否定词错一个比语气词错一个更危险”，因此还需要关键实体和高风险字段核对。

> [!question] 理解检查
> 两个团队都报告 CER 为 5%，为什么仍可能无法直接比较？

> [!answer]- 参考答案
> 他们可能使用不同数据、人工参考、文本归一化、标点处理或字符集合。指标名称相同不等于评估契约相同。

## 8. 时间、实时因子与公平比较

实时因子（Real-time Factor, RTF）衡量处理速度：

$$
\mathrm{RTF}=\frac{\text{processing time}}{\text{audio duration}}
$$

- `RTF < 1`：平均处理速度快于音频实时播放；
- `RTF = 1`：处理 10 秒音频约需 10 秒；
- `RTF > 1`：处理速度慢于实时播放。

RTF是平均处理速度，不是首字等待时间。一个引擎收完120秒录音后再花30秒处理，RTF仍为0.25，但用户并没有实时看到文字；流式体验还要单独测首段延迟和持续输出间隔。

```python
audio_duration_seconds = 120.0
elapsed_seconds = 30.0
rtf = elapsed_seconds / audio_duration_seconds

print(rtf)  # 输出: 0.25
```

公平比较至少固定：

- 同一个音频字节或同一预处理产物；
- 同一语言设置、VAD 策略和输出粒度；
- 相同硬件、线程/设备配置和冷启动定义；
- 相同人工参考和归一化规则；
- 分开记录模型加载时间、首段延迟、纯推理时间和总耗时；
- 同时报质量、速度、内存/显存、费用和隐私边界。

大模型不一定在每段音频上都更准确，也不一定值得更高延迟和资源。结论必须来自当前数据而不是模型大小。

## 9. 错误分析比一个总分更重要

至少单独检查以下类别：

|错误类别|为什么重要|检查方法|
|---|---|---|
|专业词和专有名词|通用语言概率可能把生词改成熟词|建立术语清单并逐项对照音频|
|人名、地名、设施名|实体错误会改变事件对象|与可靠来源和原声核对|
|数字、单位、日期|一个字符可能改变数量级或时间|保留原声定位和人工复核|
|否定词|“有”与“没有”语义相反|单列高风险字段，禁止自动润色覆盖|
|分段与时间戳|影响字幕、检索和证据回放|检查单调性、重叠和源时间偏移|
|静音幻觉|模型可能在无语音处生成常见句子|用 VAD、波形和人工听取交叉核对|
|漏字|强 VAD、噪声或轻声可能删除内容|关闭/放宽 VAD 做同输入对照|

原始转写、清理文本和最终回答必须是三个不同制品。整理可以加标点、去口头重复或标记 `[待确认]`，但不能把未经音频支持的新事实写回 `transcript_raw.json`。

> [!question] 理解检查
> 为什么总 CER 更低的模型仍可能不适合高风险业务？

> [!answer]- 参考答案
> CER 对字符一视同仁。模型可能少错大量普通字，却恰好错了数字、否定词或关键实体；业务风险需要类别化和字段级评估。

## 10. 常见失败与诊断树

```text
没有结果
├── 音频是否存在、非空且可听？
├── 格式是否满足引擎契约？
├── 模型资源是否完整、语言是否匹配？
├── 是否真正遍历了惰性 segments？
├── VAD 是否删除了全部内容？
└── 在线服务是否鉴权、限流或任务仍未完成？

结果不准
├── 是否选错音轨或语言？
├── 噪声、削波、混响和远场是否严重？
├── 专业词是否超出模型语言分布？
├── 文本归一化与人工参考是否一致？
└── 是否把后处理改写误当成原始识别？
```

出现问题时保留：输入哈希/路径、音频元数据、模型名与版本、参数、设备、耗时、原始响应和错误信息。只保存最终文本会让问题无法复现。

## 11. 独立练习：比较两个 ASR 基线

选择一段 20–60 秒且允许处理的语音，完成：

1. 建立并验证共同 WAV 输入；
2. 人工听写参考文本，不把参考交给识别器；
3. 用 Vosk、faster-whisper 或一个获准在线服务中的任意两种识别；
4. 全部转换为同一 JSON Schema；
5. 记录音频时长、处理耗时和 RTF；
6. 固定同一归一化规则计算 CER；
7. 单独标记专业词、实体、数字、否定词、时间戳和幻觉错误；
8. 给出选择结论，并写明隐私、资源和费用边界。

> [!success]- 验收条件
> 两个引擎必须使用相同音频和人工参考；原始结果保持不变；结论同时包含质量、速度、资源、隐私和失败证据。若模型未能运行，应准确记录第一失败边界，不能编造转写与分数。

## 12. 参考资料与版本边界

- [Vosk 安装与用法](https://alphacephei.com/vosk/install)
- [Vosk Python 官方示例](https://github.com/alphacep/vosk-api/blob/master/python/example/test_simple.py)
- [faster-whisper 官方仓库](https://github.com/SYSTRAN/faster-whisper)
- [OpenAI Whisper 官方仓库](https://github.com/openai/whisper)

模型名、计算类型、VAD 默认值和在线厂商协议会变化。使用时应锁定包版本、记录模型制品，并以当前官方接口为准。本文的稳定部分是输入/输出契约、原始证据保留、公平评估和第一失败边界。

## 验证与使用边界

短小确定性代码可据输出理解机制；外部模型、网络服务、真实音视频转换和GPU示例未在本机运行，不把静态检查当成集成验证。涉及文件写入的示例只在新建工作副本目录使用，不覆盖原始证据。
