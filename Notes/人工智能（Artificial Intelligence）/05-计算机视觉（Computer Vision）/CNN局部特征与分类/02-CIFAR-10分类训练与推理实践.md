---
title: CIFAR-10分类训练与推理实践
status: published
created: 2026-10-18
tags:
  - computer-vision/image-classification
---
# CIFAR-10分类训练与推理实践

按概念查阅：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN局部特征与分类/00-CNN分类与特征知识笔记|CNN分类与特征知识笔记]]。本篇保留问题推导与具体过程。

我们已经会算卷积和池化，但一个网络能输出十个数，不等于它能识别十类图片。这篇把问题接到真实实验：**怎样让模型学、怎样判断它有没有学会、怎样把正确的那份模型重新加载出来？**

主线是：固定数据划分和类别顺序 → 建立小模型 → 训练集更新参数 → 验证集选择权重 → 决策结束后测试 → 使用相同预处理预测新图片。不要一开始就追求漂亮准确率，先让每一步有可检查的输入输出。

卷积形状还不熟时，先看[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN局部特征与分类/01-卷积、池化与图像分类网络|卷积、池化与图像分类网络]]。这里不重新讲所有优化器，但会保留完整项目入口，不要求从其他笔记拼凑才能开始。

## 1. 先约定数据和实验边界

CIFAR-10是十类彩色小图片：50,000张官方训练图和10,000张官方测试图，每张32×32、RGB三通道。每类分别有5,000张训练图和1,000张测试图。类别顺序为airplane、automobile、bird、cat、deer、dog、frog、horse、ship、truck。

我们从官方训练集再分出5,000张作为验证集（Validation Set）：它们不用于参数更新，而用于选择哪个训练轮次的权重。官方测试集（Test Set）留到模型和超参数已经确定后再检查。验证集决定方向，测试集评估最终选择；不能每看一次测试结果就继续调参，却仍称测试完全独立。

一条样本经转换后是`(image, label)`：`image`形状`[3,32,32]`，标签是0～9的整数。数据加载器把若干样本拼为`images:[N,3,32,32]`和`labels:[N]`。模型输出`[N,10]`的未归一化类别分数（Logits），交叉熵将它与整数标签比较，产生一个标量损失。

最小基线先只用`ToTensor()`：对这里的PIL图像把像素从uint8的0～255转换到浮点0～1，并把通道放到前面。它不是任何输入类型都无条件除255的通用规则。后续要加标准化或增强时，必须记录训练与推理契约，不能偷偷改变其中一边。

### 先确认拿到的图片与标签是什么

数据集对象有两层表示：`.data`是原始像素数组，`dataset[i]`则是“取一张图，再执行transform”后的样本。它们轴顺序不同不是数据坏了，而是存储格式与模型接口不同。

```python
from torchvision.datasets import CIFAR10
from torchvision.transforms import ToTensor

dataset = CIFAR10(root="data", train=True, transform=ToTensor(), download=False)
print(dataset.data.shape, dataset.data.dtype)
# 输出: (50000, 32, 32, 3) uint8；存储格式是NHWC。
print(len(dataset.targets), len(dataset.classes))  # 输出: 50000 10
print(dataset.class_to_idx)
# 输出: {'airplane': 0, 'automobile': 1, 'bird': 2, 'cat': 3, 'deer': 4,
#        'dog': 5, 'frog': 6, 'horse': 7, 'ship': 8, 'truck': 9}
image, label = dataset[0]
print(tuple(image.shape), image.dtype)
# 输出: (3, 32, 32) torch.float32；取样后变为CHW。
print(dataset.classes[label])  # 输出模式: 当前标签对应的英文类别名，例如frog。
assert 0 <= label < 10
assert 0.0 <= image.min().item() <= image.max().item() <= 1.0
# 结果: 检查样本接口和值域；不会更新任何模型参数。
# 副作用: 读取已准备的本地CIFAR-10；不存在时抛错，不自动下载。
```

以上形状对应官方训练集，具体类别名由选中的样本决定。数据读取需要torchvision与其图像/数组依赖兼容；不要把后文纯张量烟雾测试通过误当成这一读取路径也通过。

> [!question] 理解检查
> 验证集准确率最高的轮次是第8轮，测试集最高的轮次是第12轮。最终应该选哪一份？

> [!answer]- 展开答案
> 按事先规定的验证规则选第8轮。不能用测试结果倒过来选择第12轮，否则测试参与了模型决策。正常流程不应逐轮查看测试集。

## 2. 先建一个能看清每层尺寸的小模型

我们沿用两次卷积、两次池化的结构。`32→30→15→13→6`不是背诵数字：3×3无补边卷积减少2，2×2步长2池化向下取整减半。第二次池化输入13，只能保留6个完整窗口。

|步骤|每张图的形状|传给下一步什么|
|---|---|---|
|RGB输入|3×32×32|三个颜色平面|
|3×3卷积、ReLU|6×30×30|六种局部响应|
|2×2池化|6×15×15|较粗空间响应|
|3×3卷积、ReLU|16×13×13|组合后的响应|
|2×2池化|16×6×6|分类所用特征|
|展平、线性层|576→120→84→10|十类Logits|

这一基线共81,302个参数。第一层必须是`Conv2d(3,6,3)`，不是把RGB误写成单通道。末尾没有Softmax，因为`CrossEntropyLoss`接收Logits并在内部完成相应的对数概率运算。

![[Attachments/Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/CNN局部特征与分类/02-CIFAR-10分类训练与推理实践/02-CIFAR-10分类训练与推理实践-20261018000000002.svg]]

图：按箭头从上排左侧读到右侧，再接下排分类头。每个方框给出对应输出，批次轴没有在展平时被压掉。这是与下面代码一致的原创基线结构图。

## 3. 先做离线检查，再接真实数据

把下一节完整代码保存为`train_cifar.py`，先运行`--mode smoke`。它只创建四张全0的教学输入，检查模型输出、损失和一次反向传播，不读取或下载CIFAR数据，不保存模型。

```bash
python train_cifar.py --mode smoke
# 期望输出: logits=(4, 10) loss_shape=() parameters=81302 gradients_finite=True
# 结果: 仅接口与梯度链检查，不是分类准确率验证。
```

如果这里就失败，先查模型、标签类型和设备；不需要先下载50,000张图片才能发现形状问题。通过烟雾测试（Smoke Test，快速检查主要路径是否连通）后，再准备真实实验。

最小目录是`train_cifar.py`、自己指定的`data/`和一个尚不存在的输出目录。代码依赖PyTorch、torchvision；单图推理还使用Pillow。选择互相兼容的torch/torchvision版本，记录实际环境和设备，不把“装最新版本”当成兼容保证。模型不需要下载预训练权重。

## 4. 完整入口：训练、选模、保存和回放

以下代码中，训练模式只访问官方训练集；测试模式只加载已经选定的检查点。下载需要显式`--download`；输出目录已存在时拒绝覆盖。默认5轮是验证流程的起点，不是达标轮次或性能承诺。

```python
from pathlib import Path
import argparse
import json
import random
import time

import torch
from torch import nn
from torch.utils.data import DataLoader, Subset


class BaselineCNN(nn.Module):
    def __init__(self, num_classes=10):
        super().__init__()
        self.conv1 = nn.Conv2d(3, 6, 3)
        self.conv2 = nn.Conv2d(6, 16, 3)
        self.pool = nn.MaxPool2d(2, 2)
        self.fc1 = nn.Linear(16 * 6 * 6, 120)
        self.fc2 = nn.Linear(120, 84)
        self.output = nn.Linear(84, num_classes)

    def forward(self, images):
        x = self.pool(torch.relu(self.conv1(images)))
        x = self.pool(torch.relu(self.conv2(x)))
        x = torch.flatten(x, start_dim=1)  # 保留实际批次大小，不写死128。
        x = torch.relu(self.fc1(x))
        x = torch.relu(self.fc2(x))
        return self.output(x)


def run_epoch(model, loader, device, optimizer=None):
    training = optimizer is not None
    model.train(training)  # 验证不能继续使用训练模式。
    loss_sum = correct = seen = 0
    criterion = nn.CrossEntropyLoss()
    context = torch.enable_grad() if training else torch.inference_mode()
    with context:
        for images, labels in loader:
            images = images.to(device, non_blocking=device.type == "cuda")
            labels = labels.to(device, non_blocking=device.type == "cuda")
            if training:
                optimizer.zero_grad(set_to_none=True)
            logits = model(images)
            loss = criterion(logits, labels)
            if not torch.isfinite(loss).item():
                raise RuntimeError("non-finite loss; stop and inspect input/gradients")
            if training:
                loss.backward()
                optimizer.step()
            n = labels.size(0)
            # 最后不足一批时仍按样本计数，不能平均各批准确率。
            loss_sum += loss.item() * n
            correct += (logits.argmax(1) == labels).sum().item()
            seen += n
    if seen == 0:
        raise ValueError("empty loader")
    return {"loss": loss_sum / seen, "accuracy": correct / seen}


def smoke():
    model = BaselineCNN()
    logits = model(torch.zeros(4, 3, 32, 32))
    loss = nn.CrossEntropyLoss()(logits, torch.tensor([0, 1, 2, 3]))
    loss.backward()
    finite = all(p.grad is not None and torch.isfinite(p.grad).all().item()
                 for p in model.parameters())
    count = sum(p.numel() for p in model.parameters())
    print(f"logits={tuple(logits.shape)} loss_shape={tuple(loss.shape)} "
          f"parameters={count} gradients_finite={finite}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["smoke", "train", "test", "predict"], default="smoke")
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--out", type=Path, default=Path("runs/cifar-baseline"))
    parser.add_argument("--checkpoint", type=Path)
    parser.add_argument("--image", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--epochs", type=int, default=5)
    parser.add_argument("--batch-size", type=int, default=128)
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", default="cpu")
    args = parser.parse_args()
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if args.mode == "smoke":
        smoke()
        return
    if args.batch_size < 1 or args.workers < 0 or args.epochs < 1 or args.lr <= 0:
        parser.error("batch-size/epochs/lr must be positive; workers >= 0")
    device = torch.device(args.device)
    if device.type == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA is unavailable; choose cpu or a supported device")

    # 离线smoke不依赖torchvision的数据读取链；真实数据在这里才导入。
    import torchvision
    from torchvision import transforms
    from torchvision.datasets import CIFAR10
    transform = transforms.ToTensor()
    loader_options = {"batch_size": args.batch_size, "num_workers": args.workers,
                      "pin_memory": device.type == "cuda"}
    model = BaselineCNN().to(device)

    if args.mode == "train":
        if args.out.exists():
            raise FileExistsError(f"choose a new output directory: {args.out}")
        dataset = CIFAR10(args.data, train=True, transform=transform, download=args.download)
        # 数据集顺序固定，保存实际索引，比只记一个seed更易追溯。
        split = torch.randperm(len(dataset), generator=torch.Generator().manual_seed(args.seed))
        val_ids, train_ids = split[:5000].tolist(), split[5000:].tolist()
        train_loader = DataLoader(Subset(dataset, train_ids), shuffle=True,
                                  generator=torch.Generator().manual_seed(args.seed + 1),
                                  **loader_options)
        val_loader = DataLoader(Subset(dataset, val_ids), shuffle=False, **loader_options)
        optimizer = torch.optim.Adam(model.parameters(), lr=args.lr)
        args.out.mkdir(parents=True, exist_ok=False)
        config = {"seed": args.seed, "epochs": args.epochs, "lr": args.lr,
                  "batch_size": args.batch_size, "workers": args.workers,
                  "device": str(device), "torch": str(torch.__version__),
                  "torchvision": str(torchvision.__version__),
                  "classes": dataset.classes, "transform": "RGB32-ToTensor-v1"}
        (args.out / "config.json").write_text(json.dumps(config, indent=2), encoding="utf-8")
        (args.out / "split.json").write_text(json.dumps({"train": train_ids, "val": val_ids}),
                                             encoding="utf-8")
        best = -1.0
        for epoch in range(1, args.epochs + 1):
            if device.type == "cuda":
                torch.cuda.synchronize(device)
            start = time.perf_counter()
            train = run_epoch(model, train_loader, device, optimizer)
            val = run_epoch(model, val_loader, device)
            if device.type == "cuda":
                torch.cuda.synchronize(device)
            record = {"epoch": epoch, "train": train, "val": val,
                      "seconds_train_plus_val": time.perf_counter() - start}
            print(json.dumps(record))
            with (args.out / "metrics.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps(record) + "\n")
            if val["accuracy"] > best:
                best = val["accuracy"]
                # 保存CPU权重方便跨设备加载；这里只保证推理回放，不冒充精确续训。
                torch.save({"model": {k: v.detach().cpu().clone() for k, v in model.state_dict().items()},
                            "classes": dataset.classes, "transform": config["transform"],
                            "epoch": epoch, "val_accuracy": best}, args.out / "best.pt")
        return

    if args.checkpoint is None:
        parser.error("test/predict requires --checkpoint")
    # 只加载自己信任的文件；weights_only降低风险，不是恶意文件安全认证。
    state = torch.load(args.checkpoint, map_location="cpu", weights_only=True)
    if state["transform"] != "RGB32-ToTensor-v1" or len(state["classes"]) != 10:
        raise ValueError("checkpoint input/classes contract mismatch")
    model.load_state_dict(state["model"])
    model.eval()
    if args.mode == "test":
        test = CIFAR10(args.data, train=False, transform=transform, download=args.download)
        if test.classes != state["classes"]:
            raise ValueError("class order mismatch")
        print(json.dumps({"test": run_epoch(model, DataLoader(test, shuffle=False, **loader_options), device),
                          "selected_epoch": state["epoch"]}))
    else:
        if args.image is None:
            parser.error("predict requires --image")
        from PIL import Image
        with Image.open(args.image) as image:
            image = image.convert("RGB")
            if image.size != (32, 32):
                raise ValueError("expected 32x32; define and validate a resize policy before using other sizes")
            inputs = transform(image).unsqueeze(0).to(device)
        with torch.inference_mode():
            scores = model(inputs).softmax(1)[0]
        index = int(scores.argmax().item())
        print(json.dumps({"class_index": index, "class_name": state["classes"][index],
                          "softmax_score": float(scores[index].item())}))


if __name__ == "__main__":
    main()  # 多进程加载时保护入口；默认workers=0先建立简单基线。
# 输出模式: smoke输出固定形状与参数量；train逐轮输出JSON并写config/split/metrics/best.pt。
# test输出测试指标；predict输出类别与softmax分数。真实指标取决于数据、设备和训练结果。
```

## 5. 怎样运行，怎样判断跑的是正确流程

第一次下载由你显式选择；已经有CIFAR文件时不加`--download`。脚本不会获取课程专有数据或预训练权重。

```bash
python train_cifar.py --mode train --data data --out runs/cifar-001 --epochs 5 --download
# 副作用: 若数据缺失则下载CIFAR-10；创建新的实验目录，不覆盖已有同名目录。
# 输出模式: 每轮一条JSON，train与val各有loss/accuracy，并有训练加验证总耗时。

python train_cifar.py --mode test --data data --checkpoint runs/cifar-001/best.pt
# 输出模式: {"test": {"loss": ..., "accuracy": ...}, "selected_epoch": ...}
# 结果: 此步不更新参数；只在最终方案确定后执行，不用它反复选配置。

python train_cifar.py --mode predict --checkpoint runs/cifar-001/best.pt --image sample32.png
# 输出模式: {"class_index": ..., "class_name": "...", "softmax_score": ...}
# 边界: sample32.png需自行提供；要求RGB转换后32×32，拒绝无说明地改变图像尺寸。
```

`--device cuda`才启用可用CUDA设备；默认CPU便于先排查。批次大小128不是所有设备都合适，显存不足可以减小；`workers=0`避免一开始引入多进程问题。`pin_memory`和`non_blocking`只是传输选项，不能据此保证计算与传输完全重叠。代码计时把训练和验证算在一起，CUDA前后同步；这不是排除预热和数据加载后的纯推理基准。

训练的loss和accuracy按样本加权，最后一批不足128也不会失真。训练准确率是参数不断变化期间收集的值，验证准确率来自该轮结束的模型且处于评估状态，两者并非完全相同的测量条件。

例如只用六张教学图片检查统计规则，第一批4张全对，最后一批2张全错：

|批次|图片数|预测正确数|批准确率|
|---|---:|---:|---:|
|第一批|4|4|100%|
|最后一批|2|0|0%|
|按图片汇总|6|4|4/6≈66.67%|

直接平均两个批准确率得到50%，等于让最后两张图与前四张图拥有相同的总权重。正确做法是先累加正确数与样本数，再相除；也等价于按各批样本数加权。这里只解释统计，不是CIFAR实测。当前代码的普通交叉熵也是每批样本均值，所以用`loss.item()*n`恢复该批损失总和；若改成类别加权、忽略部分标签或逐像素损失，要重新核对分母，不能无条件继续乘原始图片数。

保存的`best.pt`可回放推理，但没有优化器状态、调度器、完整随机状态等，**不能宣称精确断点续训**。需要续训时按[[Notes/人工智能（Artificial Intelligence）/04-深度学习（Deep Learning）/PyTorch 训练与扩展/05-检查点恢复与推理|检查点恢复与推理]]扩展；不要将“重新加载权重继续优化”与“恢复原训练过程”混同。

## 6. 结果反常时，先定位数据和决策边界

训练很准而验证很差，先确认是否存在过拟合、预处理差异或划分问题。模型末尾有无多加Softmax？标签是不是整数且类别顺序一致？预测图片是否来自CIFAR分布？这些比盲目加层更值得先查。

随机种子和索引有助于复现，但不保证不同硬件、不同版本位级相同。固定索引的随机划分也不是严格分层抽样；需要统计各类数量，必要时设计分层划分，并重新保存索引，不能暗中更换验证集。

除了总准确率，还应记录每类命中和混淆矩阵（Confusion Matrix）：行是真实类别、列是预测类别，每格统计误分到哪类。检查十张图片只是理解数据，不能替代10,000张测试集评估。Softmax分数也不是经过校准的“真实正确概率”；分布外图片可能错误且高分。

### 总分相同，错法可能不同

假设六张教学图片属于三类。模型答对四张，准确率是2/3，但这还没告诉我们“哪两类容易混”。把每条预测投入“真实类别行、预测类别列”，对角线就是答对次数，非对角线才是要排查的混淆。下面用整数标签演示，不把它冒充CIFAR实测。

```python
import torch

def confusion_counts(targets, predictions, num_classes):
    # 转到CPU只为统一统计位置；这里接收类别ID，不接收概率矩阵。
    targets = targets.detach().to(device="cpu")
    predictions = predictions.detach().to(device="cpu")
    if targets.ndim != 1 or predictions.shape != targets.shape:
        raise ValueError("targets and predictions must have matching 1D shapes")
    if targets.dtype != torch.long or predictions.dtype != torch.long:
        raise TypeError("class IDs must be torch.long")
    if num_classes <= 0:
        raise ValueError("num_classes must be positive")
    if ((targets < 0) | (targets >= num_classes)).any():
        raise ValueError("target outside class range")
    if ((predictions < 0) | (predictions >= num_classes)).any():
        raise ValueError("prediction outside class range")
    # 行号*C+列号把二维格子编号；bincount统计每格被投入多少次。
    cell_ids = targets * num_classes + predictions
    return torch.bincount(cell_ids, minlength=num_classes**2).reshape(num_classes, num_classes)

targets = torch.tensor([0, 0, 1, 1, 2, 2])
predictions = torch.tensor([0, 1, 1, 1, 0, 2])
matrix = confusion_counts(targets, predictions, 3)
print(matrix.tolist())  # 输出: [[1, 1, 0], [0, 2, 0], [1, 0, 1]]
print(round(matrix.diag().sum().item() / matrix.sum().item(), 4))
# 输出: 0.6667；四次正确/六张图。
support = matrix.sum(dim=1)
recall = matrix.diag().float() / support.clamp_min(1)
print(recall.tolist())  # 输出: [0.5, 1.0, 0.5]
# 没有真实样本的类别不能解释为召回率0，必须另标“没有评价样本”。
print((support > 0).tolist())  # 输出: [True, True, True]
```

接到真实评估时，在`model.eval()`与`torch.inference_mode()`内，对每批`logits.argmax(dim=1)`和真实标签调用这个函数，把10×10计数矩阵相加。不要平均各批的召回率：最后一批大小可能不同，各批类别数量也不同。先累加整数计数，最后再除以全体真实样本数；总样本数为0时应报错，而不是生成一个看似正常的准确率。

如果发现cat经常被判为dog，就回看对应图片、尺寸、遮挡和标签，而不是仅把模型加宽。也可以把一张图的预测分数排序，检查第二候选是否接近第一候选；但高分并不能替代人工核对。

```python
import torch

logits = torch.tensor([[1., 4., 2.]])  # 三类教学分数，不是已训练模型的输出。
scores, indices = logits.softmax(dim=1).topk(2, dim=1)
print(indices.tolist())                 # 输出: [[1, 2]]
print(round(scores.sum().item(), 4))     # 输出: 0.9580
# 结果: 按分数选出两个候选；两个概率之和小于1，因为还剩第0类。
```

> [!question] 理解检查
> 同一个best.pt在新脚本中准确率大降，为什么要先查预处理和类别顺序？

> [!answer]- 展开答案
> 权重只说明学到了什么映射，不负责恢复外部输入和标签约定。RGB/BGR、0～1/0～255、标准化、resize、类别ID顺序变化都会改变预测解释；加层不能修复这些契约错误。

## 7. 怎样改进，才知道到底是哪一步有用

### 先用更小的结构检查另一种分类头

前面的完整基线使用展平后的576个数；如果只想验证“每个通道全局平均后也能接分类头”，可以用下面的小模型。它保留源实践中的GAP示例作用，但不与基线的训练指标混为一谈。

```python
import torch
from torch import nn

model = nn.Sequential(
    nn.Conv2d(3, 8, kernel_size=3, padding=1), nn.ReLU(),
    nn.AdaptiveAvgPool2d((1, 1)), nn.Flatten(start_dim=1), nn.Linear(8, 10),
)
images = torch.zeros(4, 3, 32, 32)
labels = torch.tensor([0, 1, 2, 3])
logits = model(images)
loss = nn.CrossEntropyLoss()(logits, labels)
print(tuple(logits.shape), tuple(loss.shape))  # 输出: (4, 10) ()
# 结果: 8张空间响应图各压为一个数，再映射到10类；未训练，不证明准确率。
```

### 容量增加后，必须重新检查泛化

来源实验曾记录：基线Adam、学习率1e-3、100轮，第1轮loss约1.59926、训练准确率约41%，第5轮loss约1.09832、训练准确率约61%，96～100轮loss约0.29～0.31、训练准确率约89%～90%，单轮约29～38秒，测试准确率约57%。这些是历史来源报告，不是本笔记实测或保证输出。

另一组改动同时把通道6/16扩大为32/128、隐藏层120/84扩大为2048/2048，加入两处`Dropout(0.5)`，学习率改成1e-4，并报告测试准确率93%。缺少完整日志、种子和预处理记录，不能证明“加宽与Dropout一定把57%提高到93%”。仍保留其结构作为对照假设：

```python
import torch
from torch import nn

class WiderCNN(nn.Module):
    def __init__(self, num_classes=10):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(3, 32, 3), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 128, 3), nn.ReLU(), nn.MaxPool2d(2),
        )
        self.head = nn.Sequential(
            nn.Flatten(start_dim=1), nn.Linear(128 * 6 * 6, 2048),
            nn.ReLU(), nn.Dropout(0.5), nn.Linear(2048, 2048),
            nn.ReLU(), nn.Dropout(0.5), nn.Linear(2048, num_classes),
        )

    def forward(self, images):
        return self.head(self.features(images))

with torch.inference_mode():
    print(tuple(WiderCNN().eval()(torch.zeros(4, 3, 32, 32)).shape))
# 输出: (4, 10)；只是结构验证，不是93%准确率的复现。
```

更可靠的改进顺序：先固定训练/验证划分和基线；再单独比较训练集统计量标准化、只作用于训练集的裁剪/翻转、权重衰减、Dropout、学习率调度、BatchNorm或残差结构。消融实验（Ablation Study）就是在控制其他条件时改变一个因素，帮助判断贡献；多种设置可交互，必要时再做组合对照。增强语义必须合理，不是任何翻转都安全。

如果为训练和验证设置不同变换，不能让两个`Subset`共享一个随后被改写`transform`的同一Dataset对象；应创建两个不同Dataset实例，共用保存的索引。否则以为只增强训练数据，实际上验证也会随机变化。

如果换成预训练骨干，优先遵守该权重要求的预处理，而不是沿用此处最小基线的ToTensor。标签平滑也是可单独比较的正则选项：它把训练目标从“唯一类别概率1”改为留出少量质量给其他类别，可能减少过度自信，但需通过验证集判断是否适合。不要同时改结构、预处理、标签目标和学习率后再将收益归因给单个因素。

每次实验保留：数据版本与划分、变换、类别映射、模型与参数量、损失、优化器、学习率/调度、权重衰减、批次、轮数、种子、软件硬件、每轮指标、最佳选择规则、错误样本和检查点。扩大模型可能更过拟合，不能仅凭训练集涨分宣布改进。

## 8. 独立完成一次可信的实验

先跑smoke，再在自己准备的数据上完成训练和验证选模。加载best.pt，对十张自己检查过的32×32图像预测，记录真实标签、预测、分数和至少一个错误；最终配置确定后评估测试集。没有错误样本时，不要捏造，扩大检查范围并说明样本选择。

> [!question] 综合检查
> 加宽网络、加增强和改学习率后验证准确率升了，能说Dropout是主要原因吗？

> [!answer]- 展开答案
> 不能。多个因素同时改变，归因不成立。保留相同划分和评价规则，逐项对照，并记录随机波动；测试集不用于决定哪种配置最好。

## 参考资料

- [CIFAR-10原始数据集说明](https://www.cs.toronto.edu/~kriz/cifar.html)
- [torchvision CIFAR10接口](https://docs.pytorch.org/vision/stable/generated/torchvision.datasets.CIFAR10.html)

完整数据训练、GPU耗时与实际准确率必须由运行证据证明；文中的历史指标不能作为本次验证结果。
