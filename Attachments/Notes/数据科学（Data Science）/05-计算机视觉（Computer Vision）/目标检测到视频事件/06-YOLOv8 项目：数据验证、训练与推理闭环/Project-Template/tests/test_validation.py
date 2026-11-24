import unittest

from src.common import positive_int, probability
from src.validate_data import validate_label_text


class ParameterValidationTests(unittest.TestCase):
    def test_positive_int(self) -> None:
        self.assertEqual(positive_int("8"), 8)
        with self.assertRaises(ValueError):
            positive_int("0")

    def test_probability(self) -> None:
        self.assertEqual(probability("0.25"), 0.25)
        with self.assertRaises(ValueError):
            probability("1.1")


class LabelValidationTests(unittest.TestCase):
    def test_valid_label(self) -> None:
        self.assertEqual(validate_label_text("0 0.5 0.4 0.2 0.1", 2), [])

    def test_invalid_label_reports_multiple_boundaries(self) -> None:
        errors = validate_label_text("2 1.2 0.4 0.0 0.1", 2, "sample.txt")
        self.assertEqual(len(errors), 3)
        self.assertTrue(all("sample.txt:1" in error for error in errors))


class ExtraBoundaryTests(unittest.TestCase):
    def test_nan_probability(self):
        with self.assertRaises(ValueError):
            probability("nan")

    def test_negative_image_empty_label(self):
        self.assertEqual(validate_label_text("", 2), [])

    def test_non_numeric(self):
        self.assertTrue(validate_label_text("x a 0.5 0.2 0.2", 2))

    def test_non_finite_coordinate(self):
        self.assertTrue(validate_label_text("0 nan 0.5 0.2 0.2", 2))

    def test_empty_split(self):
        import tempfile
        from pathlib import Path
        from src.validate_data import validate_dataset
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for kind in ("images", "labels"):
                for split in ("train", "val"):
                    (root / kind / split).mkdir(parents=True)
            count, errors = validate_dataset(root, 2)
            self.assertEqual(count, 0)
            self.assertEqual(len(errors), 2)

if __name__ == "__main__":
    unittest.main()

