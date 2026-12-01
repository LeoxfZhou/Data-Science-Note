from __future__ import annotations

from pathlib import Path


def require_file(path_text: str) -> Path:
    """Return a resolved file path or fail before loading a model."""
    path = Path(path_text).expanduser().resolve()
    if not path.is_file():
        raise FileNotFoundError(f"file does not exist: {path}")
    return path


def positive_int(value: str) -> int:
    """Parse a command-line value that must be greater than zero."""
    number = int(value)
    if number <= 0:
        raise ValueError("value must be a positive integer")
    return number


def probability(value: str) -> float:
    """Parse a value in the closed interval [0, 1]."""
    number = float(value)
    if not 0.0 <= number <= 1.0:
        raise ValueError("value must be in [0, 1]")
    return number

