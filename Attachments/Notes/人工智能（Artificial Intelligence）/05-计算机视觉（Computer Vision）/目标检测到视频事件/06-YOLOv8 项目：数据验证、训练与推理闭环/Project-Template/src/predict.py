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

