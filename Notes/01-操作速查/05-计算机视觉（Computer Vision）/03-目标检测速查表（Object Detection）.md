---
title: "目标检测速查表（Object Detection Cheat Sheet）"
tags:
  - data-science/cheat-sheet
  - computer-vision/detection
status: published
detail_level: comprehensive-cheat-sheet
version_scope: "torchvision 检测模型配套 PyTorch；Ultralytics 8.x 接口需按官方版核对"
c_teacher_version: "1.0"
c_teacher_status: verified
updated: 2026-09-26
verified_at: 2026-09-26
---
# 目标检测速查表（Object Detection Cheat Sheet）
## 1. 安装、导入与版本范围（Setup and Version Scope）
检测输入涉及图像、框 `(x1,y1,x2,y2)`、类别和置信度；几何增强必须同步变换标注。
> [!important] 版本边界（Version Boundary）
> 本页只整理公开、稳定或长期常用的接口。版本敏感行为以 `version_scope` 和文末官方文档为准；升级后核对受影响接口，重要疑点再做最小验证，不默认逐块运行。下列输出是机制推导的预期，不是本机运行记录。
## 2. Ultralytics YOLO 包（Ultralytics YOLO Package）
- **安装包（Distribution）**：`ultralytics`。
- **导入模块（Import Module）**：`ultralytics`。
- **安装命令（Installation）**：`python -m pip install -U ultralytics`。
- **用途（Purpose）**：YOLO 模型训练、验证、预测、追踪和导出。
- **正式笔记（Detailed Note）**：[[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/06-YOLOv8 项目：数据验证、训练与推理闭环|01-YOLOv8 自定义目标检测项目模板（YOLOv8 Custom Detection Project Template）]]。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|加载模型|`YOLO(model_or_weights)`|读取配置/权重并返回模型；权重名可能触发下载|
|训练|`model.train(data=..., epochs=..., imgsz=...)`|执行训练并写运行目录|
|验证|`model.val(data=..., split='val')`|执行评估并返回指标对象|
|预测|`model.predict(source=..., conf=0.25, save=False)`|返回 Results 列表；`save=True` 写文件|
|追踪|`model.track(source=..., tracker=..., persist=True)`|返回Results；只有成功关联的跟踪结果才有有效轨迹ID|
|导出|`model.export(format='onnx', imgsz=640, dynamic=False)`|转换并写出模型文件|

```python
from ultralytics import YOLO

model = YOLO("yolov8n.yaml")  # 只构建网络结构，不下载预训练权重
print(model.task)  # 输出: detect
# train/predict/export 会读取数据、占用设备并可能写文件；结果随模型、输入和版本变化。
```
- **边界（Boundary）**：数据 YAML 的路径、类别数和标签 ID 必须一致；模型配置名与权重名的下载行为不同，自动下载前应确认网络与许可范围。
## 框、IoU 与后处理（Boxes, IoU, and Post-processing）
IoU 衡量交并比；NMS 删除与高分框高度重叠的重复预测。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|框转换|`box_convert(boxes,'xyxy','cxcywh')`|返回转换框 Tensor|
|框面积|`box_area(boxes)`|返回面积 Tensor|
|交并比|`box_iou(boxes1,boxes2)`|返回两两 IoU 矩阵|
|广义 IoU|`generalized_box_iou(boxes1,boxes2)`|返回 GIoU 矩阵|
|裁剪框|`clip_boxes_to_image(boxes,(H,W))`|返回边界内框|
|移除小框|`remove_small_boxes(boxes,min_size)`|返回保留索引|
|NMS|`nms(boxes,scores,iou_threshold)`|返回保留索引|
|批量 NMS|`batched_nms(boxes,scores,labels,threshold)`|按类别分组抑制|
|置信阈值|`scores>=threshold`|返回候选布尔掩码|

### 参数与边界（Parameters and Boundaries）
- 本节函数来自torchvision.ops。连续xyxy框通常满足x2>x1、y2>y1，面积不额外加1；box_iou对M与N个框返回(M,N)，不是逐行配对。
- clip只裁边界，可能产生零面积框；随后过滤无效框并用同一索引过滤类别/分数。NMS不考虑类别，batched_nms仅隔离给定组；拼多图时仅用类别ID会误跨图抑制，需先按图分开。
- NMS保留原输入索引，按分数依次抑制高IoU候选，不保证被删框真是重复目标；分数相同时跨设备选中结果可能不同。例中内框面积64、外框100，IoU=0.64，因此阈值0.5时保留[0,2]。

### 组合示例（Combined Example）
```python
import torch
from torchvision.ops import box_iou,nms
boxes=torch.tensor([[0.,0.,10.,10.],[1.,1.,9.,9.],[20.,20.,30.,30.]])
scores=torch.tensor([.9,.8,.7])
print(nms(boxes,scores,.5).tolist())
print(round(box_iou(boxes[:1],boxes[1:2]).item(),2))
# 期望输出:
# [0, 2]
# 0.64
```
## 检测模型与训练（Detection Models and Training）
两阶段先提出区域再分类/回归；单阶段直接在特征上预测。速度与精度取决于具体模型、尺度和部署环境，不由阶段数保证。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|Faster R-CNN|`fasterrcnn_resnet50_fpn(weights='DEFAULT')`|返回检测模型|
|RetinaNet|`retinanet_resnet50_fpn(weights='DEFAULT')`|返回焦点损失单阶段模型|
|FCOS|`fcos_resnet50_fpn(weights='DEFAULT')`|返回无锚框检测器|
|SSD|`ssdlite320_mobilenet_v3_large(...)`|返回轻量检测器|
|YOLOv8|`YOLO('yolov8n.pt')`|返回 Ultralytics 模型|
|训练调用|`model(images,targets)`|训练态返回损失字典|
|推理调用|`model(images)`|评估态返回 boxes/labels/scores 列表|
|替换类别头|`FastRCNNPredictor(in_features,num_classes)`|返回新预测头|
|冻结骨干|`trainable_backbone_layers=n`|控制可训练骨干阶段|

### 参数与边界（Parameters and Boundaries）
- model(images,targets)损失字典与model(images)预测字典列表指Torchvision检测器，不是Ultralytics通用合同。Faster R-CNN输入是逐图(C,H,W)浮点张量列表、范围[0,1]，允许不同尺寸；模型内部还会处理归一化与缩放。
- Faster R-CNN的num_classes包含背景0；本例3代表2个前景类别加背景，监督前景标签用1、2。空标注保留boxes形状(0,4)及labels形状(0,)，不能伪造背景框。
- weights=None不必然关闭骨干权重下载，示例同时设置weights_backbone=None。FastRCNNPredictor来自torchvision.models.detection.faster_rcnn，替换roi_heads.box_predictor后核对优化器。

### 组合示例（Combined Example）
```python
import torch
from torchvision.models.detection import fasterrcnn_resnet50_fpn
m=fasterrcnn_resnet50_fpn(weights=None,weights_backbone=None,num_classes=3)
print(m.roi_heads.box_predictor.cls_score.out_features)
# 期望输出:
# 3
```
## 数据、指标与部署（Data, Metrics, and Deployment）
mAP按约定对类别AP取平均；COCO常再平均IoU=0.50:0.05:0.95，而mAP@0.5只固定一个IoU阈值。不能省略评测协议或替代逐类错误分析。

|功能（Operation）|实际写法（Python Usage）|返回值与状态变化|
|---|---|---|
|目标字典|`{'boxes':FloatTensor[N,4],'labels':Int64Tensor[N]}`|返回单图监督结构|
|自定义合批|`collate_fn=lambda batch: tuple(zip(*batch))`|保留不同目标数量|
|COCO mAP|`MeanAveragePrecision(box_format='xyxy')`|累积后返回 map/map_50 等|
|精确率召回|`按置信阈值匹配预测与真值`|返回 PR 曲线|
|小中大目标|`按面积拆分 AP`|返回尺度分层表现|
|导出 ONNX|`torch.onnx.export(...,dynamic_axes=...)`|写模型文件|
|坐标还原|`先减padding，再除对应轴resize scale`|返回原图坐标|
|批量推理|`同尺寸 padding 后堆叠`|形成同形批次；吞吐收益需测量|
|跟踪|`检测框 + 运动/外观匹配`|返回跨帧 track id|

### 参数与边界（Parameters and Boundaries）
- 表中目标字典是类型示意，不可原样作为构造表达式运行；N表示单图目标数而非批大小。MeanAveragePrecision来自torchmetrics.detection，需按其接口update预测/真值再compute，不是torchvision函数。
- 计算AP需固定类别、IoU匹配、排序和一对一真值匹配规则；重复检出可成为FP，AP50与COCO AP50:95不是同一数值。无真值类别与最大检出数也按评测协议处理。
- 原图坐标公式为x=(x_input−pad_left)/scale_x、y=(y_input−pad_top)/scale_y，再裁到原图边界。先确认输出是否已经是原图坐标；框、掩码、类别与筛选索引要同步。
- padding合批是否提高吞吐取决于尺寸分布和设备；导出文件不证明动态形状、NMS和精度兼容。ONNX导出dynamic_shapes/dynamic_axes取决于导出器及版本，须核对并在目标运行时比对，不能只加参数就保证支持。

### 组合示例（Combined Example）
```python
import torch
target={"boxes":torch.tensor([[1.,2.,5.,8.]]),"labels":torch.tensor([1])}
print(tuple(target["boxes"].shape),target["labels"].dtype)
# 期望输出:
# (1, 4) torch.int64
```
## 高频工作模式（Common Workflows）
- **基线（Baseline）**：先用最小可解释模型和极小数据过拟合测试，排查数据、损失和指标链路；小样本能过拟合不证明全流程正确。
- **训练（Training）**：固定随机种子，记录数据版本、超参数、权重、指标与环境。
- **验证（Validation）**：验证集只用于选型与调参，最终测试集只评估一次。
- **推理（Inference）**：按任务设置eval并关闭梯度，统一预处理和输出schema；eval不自动关闭所有随机源。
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
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/00-目标检测基础知识笔记|对应知识笔记与讲义入口]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/01-目标检测：从图片到可解释的框|01-目标检测任务、范式与系统流程（Object Detection Tasks, Paradigms, and Pipeline）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/03-检测评估：从一次匹配到 AP 与业务指标|02-目标检测评估指标：IoU、Precision、Recall、AP 与 mAP（Object Detection Metrics）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/区域检测与像素分割/01-从候选区域到共享特征的两阶段检测|03-候选区域与选择性搜索（Region Proposals and Selective Search）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/02-框怎样学习与去重：锚框、回归与 NMS|04-锚框、样本匹配与边界框回归（Anchors, Label Assignment, and Box Regression）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/02-框怎样学习与去重：锚框、回归与 NMS|05-非极大值抑制与 Soft-NMS（Non-Maximum Suppression and Soft-NMS）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/区域检测与像素分割/01-从候选区域到共享特征的两阶段检测|06-R-CNN 系列两阶段检测器演化（Evolution of Two-stage R-CNN Detectors）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/01-从网格责任到多尺度密集预测|07-YOLOv1、YOLOv2 与 YOLOv3 演化（YOLOv1-v3 Evolution）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/02-检测结构与训练配方怎样协作|08-YOLOv4 架构、训练策略与检测头（YOLOv4 Architecture and Training）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测/YOLO密集预测与工程边界/03-YOLOv5训练到部署的一致性验证|09-YOLOv5 架构、训练与部署边界（YOLOv5 Architecture, Training, and Deployment）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/04-YOLOv8：从多尺度特征到类别和边界|10-YOLOv8 网络结构、标签分配与损失（YOLOv8 Architecture and Losses）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/区域检测与像素分割/02-从多尺度特征到对齐的像素分割|01-目标检测关联视觉模块：FCN、实例分割、RoIAlign 与 FPN（Related Vision Modules）]]
- [[Notes/人工智能（Artificial Intelligence）/05-计算机视觉（Computer Vision）/目标检测到视频事件/06-YOLOv8 项目：数据验证、训练与推理闭环|01-YOLOv8 自定义目标检测项目模板（YOLOv8 Custom Detection Project Template）]]
## 官方参考（Official References）
- [Ultralytics Python 使用文档](https://docs.ultralytics.com/usage/python/)
- [PyTorch 文档](https://docs.pytorch.org/docs/stable/)
- [Ultralytics 文档](https://docs.ultralytics.com/)

- [Faster R-CNN输入与背景类别合同](https://docs.pytorch.org/vision/main/models/generated/torchvision.models.detection.fasterrcnn_resnet50_fpn.html)
- [NMS与同分边界](https://docs.pytorch.org/vision/main/generated/torchvision.ops.nms.html)
