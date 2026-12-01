---
title: YOLOv8 项目：数据验证、训练与推理闭环
tags: [learning-tree/approved, c-teacher/1.0]
status: published
c_teacher_version: "1.0"
created: 2026-10-14
updated: 2026-10-14
---

# YOLOv8 项目：数据验证、训练与推理闭环


学习位置：前一篇 [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/05-视频检测：从逐帧结果到可复核事件|视频检测：从逐帧结果到可复核事件]]。只在需要时回看；本篇会就地提醒必需概念。

> [!note] 模板定位
> 这是一个可复制的最小项目骨架：先验证数据，再训练、验证、图片/视频推理并导出结构化结果。随文 `Project-Template/` 包含可独立执行的无模型边界测试；训练和推理仍依赖用户数据、权重、硬件与固定版本，不能把静态接口核对冒充端到端运行。

## 0. 先明确项目输入与最终产物

现在不用“先训练再看看”。我们为走廊里的自定义目标先写清类别，再验证标签，最后才让模型消耗算力。每个入口负责一个边界：格式错停在数据层，效果差回看评估，结果能追溯才进入事件层。烟雾/安全帽是教学类别示意，并不表示COCO预训练模型已支持它们。

输入包括带框图片、YOLO 标签、类别表和预训练权重；最小模板输出最佳权重、验证指标和可追溯 JSONL。预测图片/视频的可视化保存是可选项：调用框架时显式设置 `save=True` 并指定独立 `project`/`name`；当前模板没有默认开启，不能把JSONL存在当作已经生成了可视化。

```text
数据与标签 → validate_data.py
           → train.py → runs/.../weights/best.pt
best.pt + 验证集 → val.py → AP/P/R
best.pt + 图片/视频 → predict.py → detections.jsonl
```

> [!question] 理解检查
> 为什么训练前必须单独验证数据，而不是等训练报错？

> [!answer]- 参考答案
> 路径、类别越界和坐标错误可能使训练直接失败，也可能静默产生错误监督；先验证能把问题定位在数据边界。

## 1. 先准备一个能独立起步的项目

随笔记提供的正式模板位于：

[[Attachments/Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/06-YOLOv8 项目：数据验证、训练与推理闭环/Project-Template/README|项目模板使用说明]]。复制该说明所在的整个 `Project-Template/` 文件夹作为自己的项目，不要只复制下方节选代码。

```text
yolov8_project/
├── configs/
│   └── data.example.yaml      # 复制为 data.yaml，再改路径与类别
├── src/
│   ├── __init__.py
│   ├── common.py
│   ├── validate_data.py
│   ├── train.py
│   ├── val.py
│   └── predict.py
├── tests/
│   └── test_validation.py     # 不需权重即可运行
├── requirements.txt
└── README.md
```

数据放在模板外的独立目录，结构为 `images/{train,val}` 与 `labels/{train,val}`。这样模板本身不会意外携带私人图片、标签或大文件权重。

必须替换：`data.yaml` 的绝对路径与类别、训练权重、输入源和输出目录。建议记录 GPU、Ultralytics/PyTorch/CUDA 版本与随机种子。

复制后在项目根目录运行各入口，使`python -m src...`能找到包。数据检查器读取的是`--root`和`--class-count`，并不自动读取`data.yaml`；二者必须与训练配置中的`path`和`names`保持一致，否则可能检查了A目录却训练B目录。

```bash
python -m src.validate_data --root /ABSOLUTE/PATH/TO/DATASET --class-count 2
# 期望输出：validated_labels=<实际标签数>、errors=0；错误时输出原因并非零退出。
# 前置：替换路径；本例类别数2须与data.yaml一致，空负样本也需同名标签文件。
```

|入口|接收的上一步产物|交给下一步的内容|
|---|---|---|
|数据检查|独立数据根目录及类别数|格式错误清单；通过不等于框语义正确|
|训练|核验后的data.yaml和本地初始权重|实际实验目录中的best.pt、last.pt与配置/指标|
|验证|实际best.pt及同一评测配置|框级指标；还需逐类与事件层检查|
|推理|实际权重及一个本地图片/视频|逐结果JSONL；PTS仍需解码层补全|

示例中的`outputs/train/baseline`只是预期目录；同名实验可能递增，验证与推理都应接收本次实际输出。推理JSONL中的源文件名和权重名便于阅读，但不同目录可能重名；用于跨任务交付时还需数据身份与权重哈希清单。模板不凭文件名保证唯一来源，也不把未补时间戳的输出直接交给精确事件聚合。


> [!question] 理解检查
> 为什么不把所有路径直接写死在一个训练脚本里？

> [!answer]- 参考答案
> 配置与代码分离后，换数据或设备不必改核心逻辑，也更容易复现实验和审计差异。

## 2. 先检查标签能否教出正确的东西

`configs/data.yaml`：

```yaml
path: /ABSOLUTE/PATH/yolov8_project/data  # 必改
train: images/train
val: images/val
names:
  0: smoke
  1: helmet
```

每个标签文件一行一个框：

```text
class_id x_center_normalized y_center_normalized width_normalized height_normalized
```

例如：

```text
0 0.500000 0.400000 0.250000 0.300000
```

类别ID是非负整数且小于类别数；只有后四个归一化数在 $[0,1]$，宽高必须大于零。空标签明确代表已审核负样本。本模板要求负样本也有同名空文件，避免把漏标当背景，这比部分YOLO加载器的约定更严格。相邻视频帧应按完整视频划分 train/val，不能随机逐帧划分。

> [!question] 理解检查
> 图片尺寸不同，为什么归一化标签仍可共用同一格式？

> [!answer]- 参考答案
> 坐标和宽高除以各自图片尺寸后成为比例；加载时再按当前图片尺寸恢复。

## 3. 固定环境，再比较实验

`requirements.txt` 先声明直接依赖；第一次成功运行后再把确切版本导出保存：

```text
ultralytics
PyYAML
```

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip freeze > requirements.snapshot.txt
# 输出: .venv/ 与包含确切版本的 requirements.snapshot.txt
```

这里的pip freeze只是已安装包快照，不是声明直接依赖并由解析器生成的锁文件；不要承诺它跨系统完全复现。发布时用已测试的解析锁和平台记录。安装命令需要网络且会改变虚拟环境，本批不执行。

YOLOv8 权重名称与接口属于 Ultralytics 版本边界。升级依赖前应重新跑数据验证、单图推理与小规模验证，而不是默认兼容。

不安装模型依赖时，模板仍可使用 Python 标准库执行九个边界测试：

```bash
python -m unittest discover -s tests -v
# 期望输出: Ran 9 tests ... OK
```

> [!question] 理解检查
> 为什么 `requirements.txt` 只写库名还不足以复现实验？

> [!answer]- 参考答案
> 安装时间不同可能得到不同版本；经测试的依赖锁、Python/硬件和CUDA/PyTorch记录共同约束可复现性；随机种子也不保证跨平台逐位相同。

## 4. 公共路径与参数检查

`src/common.py`：

```python
from pathlib import Path


def require_file(path_text: str) -> Path:
    """返回已确认存在的文件，避免下游得到含糊的库内部异常。"""
    path = Path(path_text).expanduser().resolve()
    if not path.is_file():
        raise FileNotFoundError(f"文件不存在: {path}")
    return path


def positive_int(value: str) -> int:
    number = int(value)
    if number <= 0:
        raise ValueError("参数必须是正整数")
    return number


if __name__ == "__main__":
    print(positive_int("8"))  # 输出: 8
```

入口检查应在加载模型前完成，避免耗费显存后才发现输入路径错误。

> [!question] 理解检查
> 为什么路径错误应在模型加载前抛出？

> [!answer]- 参考答案
> 它能更快失败，并给出准确边界；否则初始化权重和设备只会增加等待与干扰信息。

## 5. 数据静态验证

标签校验的完整实现保存在模板中：它会汇总行号错误而不是在遇到第一个非数字时崩溃。下面复用同一解析函数，不平行维护一个行为不同的简版：

先看函数的返回约定：输入是一份标签文本和类别总数，输出是错误消息列表，而不是训练数据。每行先检查列数，再转换数字，最后检查类别与坐标范围；格式已经坏掉的行用 `continue` 跳过后续计算，避免无意义的连锁报错。合法行不增加错误，其他行仍继续检查，所以一次能收集多个修复点。

```python
def validate_label_text(text: str, class_count: int, source: str = "<memory>") -> list[str]:
    """Validate YOLO detection label rows without needing image libraries."""
    if class_count <= 0:
        raise ValueError("class_count must be positive")

    errors: list[str] = []
    for line_number, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped:
            continue

        parts = stripped.split()
        if len(parts) != 5:
            errors.append(f"{source}:{line_number}: expected 5 columns")
            continue

        try:
            class_id = int(parts[0])
            x, y, width, height = map(float, parts[1:])
        except ValueError:
            errors.append(f"{source}:{line_number}: non-numeric value")
            continue

        if not 0 <= class_id < class_count:
            errors.append(f"{source}:{line_number}: class id out of range: {class_id}")
        if not all(0.0 <= value <= 1.0 for value in (x, y, width, height)):
            errors.append(f"{source}:{line_number}: coordinates must be in [0, 1]")
        if width <= 0.0 or height <= 0.0:
            errors.append(f"{source}:{line_number}: width and height must be positive")
    return errors


print(validate_label_text("0 0.5 0.4 0.2 0.1", 2))  # 输出: []
print(len(validate_label_text("2 1.2 0.4 0.0 0.1", 2)))  # 输出: 3
```

空训练/验证划分、同名配对与标签行可由模板检查；零图片不能算“没报错所以通过”。完整检查还应验证图片可读取、图片/标签同名、类别分布、重复图片、空标签规则和跨划分近重复。

示例第二行返回3个错误，分别是类别ID越界、中心横坐标超过1、宽度为0。这个函数只检查各数字的范围，不保证由中心与宽高算出的四条边都在图内；若数据规范要求框完全位于图内，还要检查 `x±width/2` 与 `y±height/2`。是否允许截断目标及边界框越界，应先固定标注规则，再加对应检查，不能把这段最小校验误当成语义审核。

> [!question] 理解检查
> `errors=[]` 是否证明标注语义正确？

> [!answer]- 参考答案
> 只证明格式检查通过；框是否真正圈住目标、类别是否一致仍需可视化抽查和标注审核。

## 6. 训练入口

`src/train.py`：

```python
from __future__ import annotations

import argparse

from ultralytics import YOLO

from src.common import positive_int, require_file


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train a YOLOv8 detector.")
    parser.add_argument("--data", required=True, help="Path to data.yaml")
    parser.add_argument("--model", default="yolov8n.pt", help="Initial weight path or model name")
    parser.add_argument("--epochs", type=positive_int, default=100)
    parser.add_argument("--imgsz", type=positive_int, default=640)
    parser.add_argument("--batch", type=positive_int, default=16)
    parser.add_argument("--device", default="", help="Examples: 0, 0,1, cpu, or empty for framework choice")
    parser.add_argument("--project", default="outputs/train")
    parser.add_argument("--name", default="baseline")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data = require_file(args.data)
    weights = require_file(args.model)  # 本地文件先验存在，避免隐式下载。
    model = YOLO(str(weights))
    model.train(
        data=str(data),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=args.project,
        name=args.name,
        exist_ok=False,
        seed=42,
    )


if __name__ == "__main__":
    main()

# 输出模式: 生成权重、配置与指标；不预设训练效果。
```

```bash
python -m src.train --data configs/data.yaml --epochs 100 --batch 16 --device 0
# 输出模式: 每轮损失与验证指标；最终生成 best.pt。数值依数据和硬件变化。
```

|参数|输入含义与常用值|影响与边界|
|---|---|---|
|`model`|`yolov8n.pt` 等预训练权重|大模型通常更耗显存；自定义类别头会按数据配置适配|
|`epochs`|正整数，如 50～300|不是越多越好，关注验证集过拟合|
|`imgsz`|整数，如 640|大尺寸可能改善小目标，也增加计算和显存|
|`batch`|本模板只接受正整数；框架自动模式需另行适配|显存不足先减小；改变它可能影响优化动态|
|`device`|`0`、`0,1`、`cpu` 等|多卡行为依版本和启动方式核对|

> [!question] 理解检查
> 显存不足时，为什么先减 batch 比直接把图片缩得很小更稳妥？

> [!answer]- 参考答案
> 减 batch 主要改变并行样本数；大幅缩图可能直接抹掉小目标信息。仍需观察 batch 改变对优化和归一化的影响。

## 7. 验证入口与验收

`src/val.py`：

```python
from __future__ import annotations

import argparse

from ultralytics import YOLO

from src.common import positive_int, require_file


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Validate a trained YOLOv8 detector.")
    parser.add_argument("--weights", required=True)
    parser.add_argument("--data", required=True)
    parser.add_argument("--imgsz", type=positive_int, default=640)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    weights = require_file(args.weights)
    data = require_file(args.data)
    metrics = YOLO(str(weights)).val(data=str(data), imgsz=args.imgsz)
    print(f"mAP50={metrics.box.map50:.4f}")
    print(f"mAP50-95={metrics.box.map:.4f}")


if __name__ == "__main__":
    main()

# 输出模式: mAP50=<数值> 与 mAP50-95=<数值>。
```

除总 mAP，还要看逐类指标、混淆样本、空场景误报和业务事件层指标。权重、配置和输入文件先检查存在性；本地权重缺失会直接失败，模板不自动下载。正式对比应固定数据划分、输入尺寸和版本。

> [!question] 理解检查
> `best.pt` 为什么应按验证指标选，而不是训练损失最低？

> [!answer]- 参考答案
> 训练损失只衡量训练目标；验证指标更接近未见数据泛化，且与部署任务协议一致。

## 8. 图片/视频推理与 JSONL

`src/predict.py` 的核心：

```python
from __future__ import annotations

import argparse
import json
from pathlib import Path

from ultralytics import YOLO

from src.common import probability, require_file


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Predict and write one JSON line per input result.")
    parser.add_argument("--weights", required=True)
    parser.add_argument("--source", required=True)
    parser.add_argument("--conf", type=probability, default=0.25)
    parser.add_argument("--iou", type=probability, default=0.70)
    parser.add_argument("--output", default="outputs/predict/detections.jsonl")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    weights = require_file(args.weights)
    output = Path(args.output).expanduser().resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    source = require_file(args.source)  # 最小模板只接收一个本地图片/视频。
    with output.open("x", encoding="utf-8") as handle:
        model = YOLO(str(weights))
        for ordinal, result in enumerate(model.predict(
            source=str(source),
            conf=args.conf,
            iou=args.iou,
            stream=True,
            verbose=False,
        )):
            detections = []
            for xyxy, cls_id, score in zip(
                result.boxes.xyxy.cpu().tolist(),
                result.boxes.cls.cpu().tolist(),
                result.boxes.conf.cpu().tolist(),
            ):
                class_id = int(cls_id)
                detections.append(
                    {
                        "class_id": class_id,
                        "class_name": result.names[class_id],
                        "confidence": round(float(score), 6),
                        "bbox_format": "xyxy_pixels",
                        "bbox": [round(float(value), 2) for value in xyxy],
                    }
                )

            record = {
                "source": Path(result.path).name,
                "result_ordinal": ordinal,
                "frame_pts_s": None,  # 高层结果序号不是源PTS。
                "original_shape_hw": list(result.orig_shape),
                "model_weights": weights.name,
                "detections": detections,
            }
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")

    print(output)


if __name__ == "__main__":
    main()

# 输出模式: 新JSONL路径；每个输入结果一条，含空检测。失败时可能有部分文件。
```

视频精确时间戳不应由上述高层循环臆造；若下游需要音视频对齐，应由保留 PTS 的解码层提供 `frame_pts_s`。

> [!question] 理解检查
> 为什么即使 `detections=[]` 也要写出一条记录？

> [!answer]- 参考答案
> 它保留“该输入已成功处理但未过阈值”的事实，可与处理失败、输入遗漏区分。

### 从其他标注格式转来时，先画回原图

Pascal VOC常用XML保存类别名及像素角点；YOLO检测标签使用整数ID和归一化中心宽高。先建立唯一类别表，将角点换成中心与尺寸，再按原图宽高归一化，最后画回原图核对。VOC工具对坐标起点、闭区间边界可能有不同约定，不能盲目统一加1或减1；先选样本确认导出工具契约，再整批转换。转换不会替你判断标注语义是否正确。

```python
x1, y1, x2, y2 = 100, 50, 300, 150  # 已确认是连续边界、0起点的像素角点。
width, height = 400, 200
print(((x1 + x2) / 2 / width, (y1 + y2) / 2 / height,
       (x2 - x1) / width, (y2 - y1) / height))
# 输出: (0.5, 0.5, 0.5, 0.5)
```

## 9. 可选模块

- 断点续训：只在版本、数据和优化器状态兼容时使用 `resume`；
- 混合精度：降低显存并可能提速，但要监控数值稳定；
- 批量推理：提高吞吐，但可能增加单请求延迟；
- 跟踪：为跨帧实例分配 ID，不等于提高单帧检测精度；
- 导出 ONNX/TensorRT：属于部署链，必须重新验证数值与性能；
- 日志平台：不得上传私人数据、路径或密钥。

这些模块都不是最小训练闭环的必需条件。

> [!question] 理解检查
> 为什么不应在第一次基线训练就同时开启所有优化？

> [!answer]- 参考答案
> 变量过多会使失败难定位。先跑通最小闭环，再一次改变一个因素并保留对照。

## 10. 常见失败与排查顺序

1. 找不到图片/标签：检查 `data.yaml` 根目录和相对路径；
2. 类别越界：检查标签 ID 与 `names`；
3. CUDA 内存不足：先降 batch，再评估 `imgsz`、模型规模和混合精度；
4. mAP 异常高：查同视频帧或重复图片泄漏；
5. 现场误报：查类别定义、空场景负样本、域偏移和阈值；
6. 升级后字段变化：用锁定版本复现，再逐项迁移；
7. 输出被覆盖：预测用独占创建拒绝覆盖；训练`exist_ok=False`可能自动递增目录名，后续必须使用实际输出路径，不能死读baseline。
8. 程序中断留下JSONL：它可能只有前半段结果，必须有任务完成记录才能作为完整产物；重试用新路径，不静默覆盖证据。

> [!question] 理解检查
> 训练能运行但 mAP 接近零时，排查优先级是什么？

> [!answer]- 参考答案
> 先可视化标签与坐标、查类别映射和数据划分，再看损失、学习率和模型容量；不要先盲目增加 epochs。

## 11. 独立实操：完成一个可复现实验

用至少两个业务类别和独立验证视频完成：数据验证、基线训练、验证、图片推理、视频 JSONL 输出与十个失败样本复盘。

验收标准：从空环境依据 README 可重建；`best.pt`、已测试的依赖锁及环境快照、参数、指标和 JSONL 齐全；任一检测可回到输入；明确哪些步骤实际运行、哪些仅静态检查。

> [!question] 理解检查
> 为什么模板把不需要模型的标签测试与需要模型权重的训练、验证分开？

> [!answer]- 参考答案
> 数据格式和参数边界可以快速、确定地验证；模型训练需要数据、依赖和硬件。分层后，上游错误无需等到昂贵训练阶段才暴露，也不会把未运行的外部流程说成已验证。

## 参考资料

- [Ultralytics Train Mode](https://docs.ultralytics.com/modes/train/)
- [Ultralytics Validation Mode](https://docs.ultralytics.com/modes/val/)
- [Ultralytics Predict Mode](https://docs.ultralytics.com/modes/predict/)
- [Ultralytics Detection Datasets](https://docs.ultralytics.com/datasets/detect/)


