# YOLOv8 Custom Detection Project Template

This is a minimal, data-free starting point. It does not include private images, labels, or model weights.

## 1. Prepare the environment

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip freeze > requirements.lock.txt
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

The first use of an official weight name may download that weight. For controlled or offline environments, provide an explicit local weight path.

## 4. Run dependency-free tests

```bash
python -m unittest discover -s tests -v
```

These tests only verify local parameter and label validation. They do not train a model or claim GPU/runtime compatibility.
