---
title: 数字音频与FFmpeg预处理知识笔记
tags: [audio/fundamentals, engineering/ffmpeg]
---
# 数字音频与FFmpeg预处理知识笔记

本篇整理声音表示、媒体流、转换合同与输入验收，可独立查阅。逐步教学见[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/多模态输入与证据链/01-音视频输入：从媒体文件到可追溯样本#1. 声音如何进入计算机|01-音视频输入：从媒体文件到可追溯样本]]；视频抽帧与跨流时间见[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/多模态输入与证据链/00-视频采样与时间基准知识笔记|00-视频采样与时间基准知识笔记]]。这里准备模型输入，不讲语音识别模型内部算法。

## 1. 采样、量化与音频参数

数字音频 (Digital Audio) 用离散数值表示波形。采样 (Sampling) 离散化时间，在每个声道每隔1/f_s秒取值；量化 (Quantization) 把振幅映射到有限等级。样本正负表示相对中心的波形方向，不是有人说话与否。

|属性|含义|容易混淆的边界|
|---|---|---|
|采样率 (Sample Rate)|每声道每秒样本数，如16000 Hz|不是压缩码率，也不等于声音频率|
|位深 (Bit Depth)|整数PCM每样本的有效位数，如16位|不是声道数；存储宽度可能大于有效位数|
|采样格式 (Sample Format)|整数/浮点与内存布局，如s16、flt、fltp|编码器名pcm_s16le另含磁盘字节序语义|
|声道数 (Channels)|同一时刻有几路波形|立体声不是采样率翻倍|
|码率 (Bitrate)|每秒编码数据比特数|压缩码率不能只按采样率求出|

FFmpeg的`s16`表示有符号16位样本，`flt`是浮点样本，`fltp`的p表示各声道分别存放；交错布局则按时刻交替存各声道。内存样本格式与`pcm_s16le`这样的PCM编码名称不同，不能把后者直接当作`sample_fmt`值。[格式定义](https://ffmpeg.org/doxygen/trunk/group__lavu__sampfmts.html)

音频帧 (Audio Frame，在WAV计数语境下) 是同一采样时刻所有声道的一组样本，不是视频帧。双声道10秒、16 kHz共有160000个音频帧、320000个单声道样本值。若按16位紧密存放，每帧4字节。

未压缩、紧密存放的PCM负载：

$$B=f_s\times b\times C,\qquad S=B\times T/8.$$

B为bit/s，b为每样本存储位数，C为声道数，T为秒。手算16 kHz、16位、单声道10秒：256000 bit/s，320000字节；双声道则640000字节。WAV还有容器开销，不能把负载当作完整文件大小。24个有效位若用32位存储槽，体积按存储槽计算。

提高采样率产生更多采样点，不会恢复原录音已丢失的频率信息。许多自动语音识别 (Automatic Speech Recognition, ASR) 接口采用16 kHz单声道，但8/48 kHz或浮点输入也可能是具体模型合同；先查接口，不能把常见值当通用最优格式。

## 2. 容器、流与转码

容器 (Container) 组织轨道与元数据，例如MP4、MKV、WAV；媒体流 (Stream) 是其中一条音频、视频或字幕轨道；编码格式 (Codec) 规定样本怎样表示或压缩，如PCM、AAC、Opus。脉冲编码调制 (Pulse-code Modulation, PCM) 按序保存量化样本，不能恢复采集或此前有损编码已丢失的信息。

扩展名只是名称提示：WAV不必都是整数PCM，MP4不保证有音轨；改名不会解码或转换内容。一条典型转换链是：解封装取编码包→解码成样本→重采样/混声道等滤波→编码→封装。`-c copy`直接复制兼容编码包，不能同时对这条流改变采样率、声道或进行波形滤波。

## 3. 检查、选流与输出合同

FFprobe检查媒体信息，FFmpeg执行转换。前置是工具已安装、输入可读；命令是调用示例，不表示已对某段媒体执行。

```bash
ffprobe -v error \
  -show_entries format=duration,size:stream=index,codec_type,codec_name,sample_rate,sample_fmt,channels,channel_layout:stream_tags=language,title \
  -of json input.mp4
# 输出模式：JSON中的format、streams及可用tags；字段可能缺失。
# 结果：获得选流依据，不改变输入；打开失败要看退出码与错误日志。
```

`-v error`保留错误日志；`-show_entries`按节筛字段，冒号隔节；`-of json`选择结构化输出。`-select_streams a:0`可只查第一条音频流；检查成功但无匹配轨时不能伪造音频。语言/标题标签可能缺失或不准确，仍应抽听确认。[FFprobe文档](https://ffmpeg.org/ffprobe.html#Main-options)

```bash
ffmpeg -n -i input.mp4 -map 0:a:0 -vn \
  -c:a pcm_s16le -ar 16000 -ac 1 output.wav
# 状态变化：第一输入的第一音轨转为16 kHz、单声道、16位小端PCM WAV。
# 结果：无此轨或输出已存在时失败；真实时长、声音与完整性需另查。
```

`-map 0:a:0`中的首个0是输入编号，末个0是音轨内编号，不一定是全局流index 0。`-vn`排除视频，`-c:a`选音频编码器，`-ar`设输出采样率，`-ac`设输出声道。选项位置有意义；本例把转换选项放在输入之后、输出之前。`-n`拒绝覆盖；`-y`允许覆盖，仅在确认可重建的独立输出上使用。严格选流能尽早暴露无音轨错误；多语言时应根据检查结果选轨。[FFmpeg文档](https://ffmpeg.org/ffmpeg.html)

## 4. WAV参数、数据完整性与声音内容

`wave`标准库适合读取本例整数PCM WAV。Python 3.12起支持PCM子类型的扩展头；不能把一个版本的支持范围当作所有版本相同。下面用3.10+语法与长期支持的PCM读取接口；浮点WAV支持需另查所用版本。[Python 3.14说明](https://docs.python.org/3.14/library/wave.html)

```python
import wave

with wave.open("output.wav", "rb") as w:
    channels = w.getnchannels()
    width = w.getsampwidth()       # 每声道样本的字节宽度
    rate = w.getframerate()
    frames = w.getnframes()       # 头部声明的音频帧数，不乘声道
    duration = frames / rate
    print(channels, width, rate, frames, duration)
# 输出模式：1 2 16000 <声明帧数> <由帧数算出的秒数>。
# 结果：只读元数据；没有验证全部样本，也没有证明存在目标语音。
```

目标合同应核对channels=1、width=2、rate=16000、压缩标识与正时长。讲义中的`assert`适合练习，优化模式可能移除断言；实际外部输入检查应显式条件判断并报错。`getcomptype()`的NONE也不能独立替代所有编码与版本检查。

若需要核对数据截断，应分块`readframes(n)`累计实际字节，按每帧`channels×width`字节换算，比较声明帧数；它每次最多返回n帧，读取不足不能假装成功。文件头能读、时长为正，并不证明后半段数据还在。数据完整也不证明不是静音或错轨：还要抽听、看波形或峰值/RMS。峰值正常不证明语言正确，播放短片段也不等于全音频无错。

## 5. 预处理与时间追溯

重采样 (Resampling) 改变时间采样网格；混声道 (Downmixing) 合并不同波形。简单平均示意为x_m[n]=(x_L[n]+x_R[n])/2；若同一时刻两路为0.6与−0.6，平均为0。真实工具依布局和系数混合，反相抵消时需分别检查声道，不能只反复调音量。

响度归一化 (Loudness Normalization) 调整整体响度，不恢复削波峰值、丢失频率或所有噪声；过强降噪也可能损伤语音。重复有损转码会积累失真，原媒体保留，处理参数和版本可追溯。

每个切片保存源身份、所选流、实际起止时间、输出路径、采样率、声道、编码和变换规则。序号000只说明顺序，不说明起点。若局部零点确实对应源60秒且无变速或拼接，局部2.3秒映射为62.3秒；请求切60秒不等于已验证实际起点。变速、删段、不同流起点须保留比例或分段映射，不能统一只加偏移。详细对应见[[Notes/人工智能（Artificial Intelligence）/模型推理与应用系统（Inference and Application Systems）/多模态输入与证据链/01-音视频输入：从媒体文件到可追溯样本#14. 重采样、混声道、归一化与切片的边界|01-音视频输入：从媒体文件到可追溯样本]]。

## 6. 失败定位与独立练习

|表现|先查的边界|
|---|---|
|没有WAV|路径、退出码、容器是否可读、严格选流是否有匹配|
|时长为0或被截断|声明帧数、实际读取字节、源流与切片范围|
|参数正确但听不到语音|静音、错轨、反相抵消，再查语音活动检测是否误删|
|爆裂或明显失真|削波、样本解释、重复有损转码；回到原输入|
|ASR为空或质量低|先证明声音内容与模型输入合同，再查模型|
|结果覆盖或时间错位|输出路径与覆盖选项、实际时间映射，不能仅凭文件名|

练习用自己有权处理的短视频：保存流信息与选轨理由，生成独立WAV，读取参数并核对完整性与时长，抽听5–10秒，保存转换与切片记录。无音轨时停止是正确结论，不制造成功文件。合格证据包含输入、转换、格式与内容检查；这些命令示例不等于已经完成实操。
