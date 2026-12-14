import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "herramientas" / "comparar_maquetacion.py"
SPEC = importlib.util.spec_from_file_location("comparar_maquetacion", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class LayoutComparisonTests(unittest.TestCase):
    def test_normalize_unicode_and_whitespace(self):
        self.assertEqual(MODULE.normalize("  ACCIÓN\u00a0  Niño  "), "acción niño")

    def test_compare_page_counts_duplicate_lines(self):
        line = {"text": "repetido", "x": 10.0, "y": 20.0}
        result = MODULE.compare_page([line, line.copy()], [line.copy()], (100, 200), (100, 200))
        self.assertEqual(result["matched_lines"], 1)
        self.assertEqual(result["precision"], 0.5)
        self.assertEqual(result["recall"], 1.0)

    def test_compare_page_position_is_normalized_to_page_size(self):
        a = [{"text": "línea", "x": 10.0, "y": 20.0}]
        b = [{"text": "línea", "x": 20.0, "y": 40.0}]
        result = MODULE.compare_page(a, b, (100, 200), (200, 400))
        self.assertAlmostEqual(result["mean_normalized_position_error"], 0.0)

    def test_report_includes_samples_of_unmatched_lines(self):
        a = [{"text": "solo en A", "x": 0.0, "y": 0.0}]
        b = [{"text": "solo en B", "x": 0.0, "y": 0.0}]
        result = MODULE.compare_page(a, b, (100, 200), (100, 200))
        self.assertEqual(result["missing_examples_from_b"], ["solo en A"])
        self.assertEqual(result["missing_examples_from_a"], ["solo en B"])

    def test_word_score_is_not_penalized_by_different_line_wrapping(self):
        a = [{"text": "hola mundo", "x": 0.0, "y": 0.0}]
        b = [{"text": "hola", "x": 0.0, "y": 0.0}, {"text": "mundo", "x": 0.0, "y": 10.0}]
        result = MODULE.compare_page(a, b, (100, 200), (100, 200))
        self.assertEqual(result["f1"], 0.0)
        self.assertEqual(result["word_f1"], 1.0)
        self.assertEqual(result["matched_words"], 2)

    def test_document_word_metrics_ignore_page_reflow(self):
        generated = [{"text": "texto que pasa", "x": 0.0, "y": 0.0}]
        reference = [{"text": "texto", "x": 0.0, "y": 0.0}, {"text": "que pasa", "x": 0.0, "y": 10.0}]
        result = MODULE.word_metrics(generated, reference)
        self.assertEqual(result["word_f1"], 1.0)
        self.assertEqual(result["matched_words"], 3)

    def test_empty_pages_are_perfectly_equal(self):
        result = MODULE.compare_page([], [], (100, 200), (100, 200))
        self.assertEqual(result["f1"], 1.0)
        self.assertIsNone(result["mean_normalized_position_error"])


if __name__ == "__main__":
    unittest.main()
