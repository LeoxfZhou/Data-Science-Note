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

