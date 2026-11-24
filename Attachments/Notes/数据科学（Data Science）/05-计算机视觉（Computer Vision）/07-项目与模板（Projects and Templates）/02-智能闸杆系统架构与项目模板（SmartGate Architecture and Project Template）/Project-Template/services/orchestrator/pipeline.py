from __future__ import annotations

from dataclasses import asdict
from math import isfinite

from services.detector_service.predictor import PlateDetector
from services.orchestrator.business_logic import decide_gate
from services.recognizer_service.ocr_engine import PlateRecognizer
from shared_utils.image_tool import decode_base64_image


class SmartGatePipeline:
    """本地组合管道；生产版可把两个适配器替换成 HTTP 客户端。"""

    def __init__(
        self,
        allowlist: set[str],
        minimum_confidence: float = 0.75,
        minimum_detection_confidence: float = 0.25,
    ) -> None:
        if not 0.0 <= minimum_detection_confidence <= 1.0:
            raise ValueError("minimum_detection_confidence must be in [0, 1]")
        self.detector = PlateDetector(mock=True)
        self.recognizer = PlateRecognizer(mock=True)
        self.allowlist = allowlist
        self.minimum_confidence = minimum_confidence
        self.minimum_detection_confidence = minimum_detection_confidence

    def run(self, image_base64: str) -> dict[str, object]:
        image = decode_base64_image(image_base64)
        detections = self.detector.predict(image)
        if not detections:
            return {"allow": False, "reason": "no_plate_detected", "plate_text": None}
        best = max(detections, key=lambda item: item.confidence)
        if not isfinite(best.confidence) or not 0.0 <= best.confidence <= 1.0:
            return {"allow": False, "reason": "invalid_detection", "plate_text": None}
        if best.confidence < self.minimum_detection_confidence:
            return {"allow": False, "reason": "low_detection_confidence", "plate_text": None}

        height, width = image.shape[:2]
        x1, y1, x2, y2 = best.xyxy
        x1, x2 = sorted((max(0, min(x1, width)), max(0, min(x2, width))))
        y1, y2 = sorted((max(0, min(y1, height)), max(0, min(y2, height))))
        if x2 <= x1 or y2 <= y1:
            return {"allow": False, "reason": "invalid_detection_box", "plate_text": None}
        crop = image[y1:y2, x1:x2]
        plate_text, ocr_confidence = self.recognizer.recognize(crop)
        decision = decide_gate(plate_text, ocr_confidence, self.allowlist, self.minimum_confidence)
        return {**asdict(decision), "plate_text": plate_text, "ocr_confidence": ocr_confidence}
