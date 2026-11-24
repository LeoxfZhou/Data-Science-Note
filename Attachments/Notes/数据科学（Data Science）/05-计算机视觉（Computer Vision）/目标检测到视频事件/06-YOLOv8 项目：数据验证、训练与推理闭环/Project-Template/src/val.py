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

