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


if __name__ == "__main__":
    unittest.main()
