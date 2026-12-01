# YOLOv8 Custom Detection Project Template

This is a minimal, data-free starting point. It does not include private images, labels, or model weights.

## 1. Prepare the environment

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip freeze > requirements.snapshot.txt
```

## 2. Prepare data

Copy `configs/data.example.yaml` to `configs/data.yaml`, replace the absolute dataset path and class names, then arrange images and YOLO labels as described in that file.

Validate labels before training:

```bash
python -m src.validate_data --root /ABSOLUTE/PATH/TO/DATASET --class-count 2
```

Expected success output:

```text
validated_labels=<number>
errors=0
```

## 3. Train, validate, and predict

```bash
python -m src.train --data configs/data.yaml --model yolov8n.pt --epochs 100 --batch 16 --device 0
python -m src.val --weights outputs/train/baseline/weights/best.pt --data configs/data.yaml
python -m src.predict --weights outputs/train/baseline/weights/best.pt --source /PATH/TO/IMAGE_OR_VIDEO
```

Prepare the local weight file yourself. The template rejects missing weights instead of downloading them. Prediction accepts one local image or video and exclusively creates a new output; an existing output raises FileExistsError. Failed inference can leave partial JSONL: inspect it and use a new output path for a retry.

## 4. Run dependency-free tests

```bash
python -m unittest discover -s tests -v
```

These tests only verify local parameter and label validation. They do not train a model or claim GPU/runtime compatibility.

## Verification boundary

Nine dependency-free tests cover parameters, labels and empty dataset splits. Training, GPU inference, and decoding are not executed by these tests. The package list is an environment snapshot, not a resolver lock; record Python/PyTorch/CUDA and use a dependency resolver to build a tested lock for deployment.

Labels are required even for negative images (empty files). This stricter policy makes missing annotation distinguishable from explicit negatives; it is not a claim that every YOLO loader requires empty files. The checker does not decode images, check box-edge bounds, detect duplicates or prove annotation correctness. Inspect samples and dataset splits separately.

Run training with a unique experiment name; exist_ok=False may increment the folder name. Use the actual printed output directory. JSONL preserves empty detections, a result ordinal and a null PTS; supply decoder timestamps before aligning video events.

