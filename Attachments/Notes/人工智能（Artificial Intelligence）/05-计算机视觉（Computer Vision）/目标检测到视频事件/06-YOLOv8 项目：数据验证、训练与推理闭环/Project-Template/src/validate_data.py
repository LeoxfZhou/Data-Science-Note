from __future__ import annotations

import argparse
from pathlib import Path

from src.common import positive_int


IMAGE_SUFFIXES = {".bmp", ".jpeg", ".jpg", ".png", ".tif", ".tiff", ".webp"}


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


def validate_dataset(root: Path, class_count: int) -> tuple[int, list[str]]:
    """Validate train/val file pairing and every YOLO label row."""
    validated_labels = 0
    errors: list[str] = []
    for split in ("train", "val"):
        image_dir = root / "images" / split
        label_dir = root / "labels" / split
        if not image_dir.is_dir() or not label_dir.is_dir():
            raise FileNotFoundError(f"missing images/labels directory for split: {split}")

        image_stems = {
            path.relative_to(image_dir).with_suffix("")
            for path in image_dir.rglob("*")
            if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES
        }
        if not image_stems:
            errors.append(f"{split}: no images found")
        label_paths = sorted(label_dir.rglob("*.txt"))
        label_stems = {path.relative_to(label_dir).with_suffix("") for path in label_paths}

        for stem in sorted(image_stems - label_stems):
            errors.append(f"{split}: image has no label file: {stem}")
        for stem in sorted(label_stems - image_stems):
            errors.append(f"{split}: label has no image file: {stem}")

        for path in label_paths:
            validated_labels += 1
            errors.extend(
                validate_label_text(
                    path.read_text(encoding="utf-8"),
                    class_count=class_count,
                    source=str(path),
                )
            )
    return validated_labels, errors


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Validate YOLO label files.")
    parser.add_argument("--root", required=True, help="Dataset root containing labels/train and labels/val")
    parser.add_argument("--class-count", required=True, type=positive_int)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    root = Path(args.root).expanduser().resolve()
    validated_labels, errors = validate_dataset(root, args.class_count)
    if validated_labels == 0:
        raise RuntimeError("no label files found; check whether empty-label images are represented as empty files")

    print(f"validated_labels={validated_labels}")
    print(f"errors={len(errors)}")
    if errors:
        print("\n".join(errors))
        raise SystemExit(1)


if __name__ == "__main__":
    main()

