#!/usr/bin/env python3
"""Compara texto y geometría de líneas entre dos PDF usando Poppler.

No es una comparación visual por píxeles ni sustituye la revisión en Word.
Requiere pdfinfo y pdftotext (paquete poppler-utils).
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


def run(command: list[str]) -> str:
    try:
        result = subprocess.run(command, capture_output=True, text=True, check=False)
    except FileNotFoundError as exc:
        raise RuntimeError(f"No se encontró {command[0]}; instala poppler-utils.") from exc
    if result.returncode:
        detail = result.stderr.strip() or f"código {result.returncode}"
        raise RuntimeError(f"Falló {' '.join(command[:2])}: {detail}")
    return result.stdout


def page_count(pdf: str) -> int:
    output = run(["pdfinfo", pdf])
    match = re.search(r"^Pages:\s+(\d+)\s*$", output, re.MULTILINE)
    if not match:
        raise RuntimeError(f"pdfinfo no informó el número de páginas para {pdf}")
    return int(match.group(1))


def normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def extract_lines(pdf: str, page: int) -> tuple[float, float, list[dict[str, Any]]]:
    output = run(["pdftotext", "-f", str(page), "-l", str(page), "-bbox-layout", pdf, "-"])
    try:
        root = ET.fromstring(output)
    except ET.ParseError as exc:
        raise RuntimeError(f"Poppler devolvió XML inválido para {pdf}, página {page}: {exc}") from exc
    page_node = next((node for node in root.iter() if node.tag.endswith("page")), None)
    if page_node is None:
        return 0.0, 0.0, []
    width = float(page_node.attrib.get("width", "0"))
    height = float(page_node.attrib.get("height", "0"))
    lines = []
    for node in page_node.iter():
        if not node.tag.endswith("line"):
            continue
        words = [child.text or "" for child in node.iter() if child.tag.endswith("word")]
        text = normalize(" ".join(words))
        if not text:
            continue
        lines.append({
            "text": text,
            "x": float(node.attrib.get("xMin", "0")),
            "y": float(node.attrib.get("yMin", "0")),
            "x_max": float(node.attrib.get("xMax", "0")),
            "y_max": float(node.attrib.get("yMax", "0")),
        })
    lines.sort(key=lambda line: (round(line["y"], 2), round(line["x"], 2), line["text"]))
    return width, height, lines


def compare_page(a: list[dict[str, Any]], b: list[dict[str, Any]],
                 size_a: tuple[float, float], size_b: tuple[float, float]) -> dict[str, Any]:
    by_text_a: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_text_b: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for line in a:
        by_text_a[line["text"]].append(line)
    for line in b:
        by_text_b[line["text"]].append(line)

    matched = sum((Counter(line["text"] for line in a) & Counter(line["text"] for line in b)).values())
    total_a, total_b = len(a), len(b)
    precision = matched / total_a if total_a else (1.0 if not total_b else 0.0)
    recall = matched / total_b if total_b else (1.0 if not total_a else 0.0)
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

    words_a = Counter(word for line in a for word in line["text"].split())
    words_b = Counter(word for line in b for word in line["text"].split())
    matched_words = sum((words_a & words_b).values())
    count_words_a, count_words_b = sum(words_a.values()), sum(words_b.values())
    word_precision = matched_words / count_words_a if count_words_a else (1.0 if not count_words_b else 0.0)
    word_recall = matched_words / count_words_b if count_words_b else (1.0 if not count_words_a else 0.0)
    word_f1 = 2 * word_precision * word_recall / (word_precision + word_recall) if word_precision + word_recall else 0.0

    width_a, height_a = size_a
    width_b, height_b = size_b
    distances = []
    for text in by_text_a.keys() & by_text_b.keys():
        left = sorted(by_text_a[text], key=lambda line: (line["y"], line["x"]))
        right = sorted(by_text_b[text], key=lambda line: (line["y"], line["x"]))
        for first, second in zip(left, right):
            dx = abs(first["x"] / width_a - second["x"] / width_b) if width_a and width_b else 0.0
            dy = abs(first["y"] / height_a - second["y"] / height_b) if height_a and height_b else 0.0
            distances.append((dx * dx + dy * dy) ** 0.5)
    mean_position_error = sum(distances) / len(distances) if distances else None
    return {
        "lines_a": total_a,
        "lines_b": total_b,
        "matched_lines": matched,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "words_a": count_words_a,
        "words_b": count_words_b,
        "matched_words": matched_words,
        "word_precision": word_precision,
        "word_recall": word_recall,
        "word_f1": word_f1,
        "mean_normalized_position_error": mean_position_error,
        "missing_from_b": total_a - matched,
        "missing_from_a": total_b - matched,
        "missing_examples_from_b": [
            text for text, count in (Counter(line["text"] for line in a) - Counter(line["text"] for line in b)).items()
            for _ in range(min(count, 2))
        ][:10],
        "missing_examples_from_a": [
            text for text, count in (Counter(line["text"] for line in b) - Counter(line["text"] for line in a)).items()
            for _ in range(min(count, 2))
        ][:10],
    }


def compare_pdfs(pdf_a: str, pdf_b: str) -> dict[str, Any]:
    pages_a, pages_b = page_count(pdf_a), page_count(pdf_b)
    pages = []
    for number in range(1, max(pages_a, pages_b) + 1):
        if number > pages_a or number > pages_b:
            pages.append({
                "page": number, "lines_a": 0, "lines_b": 0, "matched_lines": 0,
                "precision": 0.0, "recall": 0.0, "f1": 0.0,
                "words_a": 0, "words_b": 0, "matched_words": 0,
                "word_precision": 0.0, "word_recall": 0.0, "word_f1": 0.0,
                "mean_normalized_position_error": None,
                "missing_from_b": 0, "missing_from_a": 0,
                "missing_examples_from_b": [], "missing_examples_from_a": [],
                "page_missing_from": "a" if number > pages_a else "b",
            })
            continue
        width_a, height_a, lines_a = extract_lines(pdf_a, number)
        width_b, height_b, lines_b = extract_lines(pdf_b, number)
        pages.append(compare_page(lines_a, lines_b, (width_a, height_a), (width_b, height_b)) | {"page": number})

    total_a = sum(page["lines_a"] for page in pages)
    total_b = sum(page["lines_b"] for page in pages)
    matched = sum(page["matched_lines"] for page in pages)
    precision = matched / total_a if total_a else (1.0 if not total_b else 0.0)
    recall = matched / total_b if total_b else (1.0 if not total_a else 0.0)
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    total_words_a = sum(page["words_a"] for page in pages)
    total_words_b = sum(page["words_b"] for page in pages)
    matched_words = sum(page["matched_words"] for page in pages)
    word_precision = matched_words / total_words_a if total_words_a else (1.0 if not total_words_b else 0.0)
    word_recall = matched_words / total_words_b if total_words_b else (1.0 if not total_words_a else 0.0)
    word_f1 = 2 * word_precision * word_recall / (word_precision + word_recall) if word_precision + word_recall else 0.0
    position_values = [
        (page["mean_normalized_position_error"], page["matched_lines"])
        for page in pages if page["mean_normalized_position_error"] is not None
    ]
    position_error = (
        sum(value * count for value, count in position_values) /
        sum(count for _, count in position_values)
        if position_values else None
    )
    return {
        "pdf_a": str(Path(pdf_a)),
        "pdf_b": str(Path(pdf_b)),
        "pages_a": pages_a,
        "pages_b": pages_b,
        "page_count_equal": pages_a == pages_b,
        "lines_a": total_a,
        "lines_b": total_b,
        "matched_lines": matched,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "words_a": total_words_a,
        "words_b": total_words_b,
        "matched_words": matched_words,
        "word_precision": word_precision,
        "word_recall": word_recall,
        "word_f1": word_f1,
        "mean_normalized_position_error": position_error,
        "pages": pages,
        "note": "Comparación de texto extraído y posiciones de líneas; no mide diferencias visuales de fuentes, imágenes, colores ni trazos.",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf_a", help="PDF generado por MiConversorPDF")
    parser.add_argument("pdf_b", help="PDF de referencia (por ejemplo, exportado desde Word/LibreOffice)")
    parser.add_argument("--json", action="store_true", help="imprime el informe completo en JSON")
    args = parser.parse_args()
    try:
        report = compare_pdfs(args.pdf_a, args.pdf_b)
    except (RuntimeError, ValueError, OSError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0
    print(f"Páginas: generado {report['pages_a']} | referencia {report['pages_b']}")
    print(f"Líneas coincidentes: {report['matched_lines']}/{max(report['lines_a'], report['lines_b'], 1)}")
    print(f"Líneas F1: {report['f1']:.1%} | palabras F1: {report['word_f1']:.1%} (coinciden {report['matched_words']}/{max(report['words_a'], report['words_b'], 1)})")
    if report["mean_normalized_position_error"] is not None:
        print(f"Desplazamiento medio normalizado: {report['mean_normalized_position_error']:.4%} de la diagonal de página")
    for page in report["pages"]:
        if "page_missing_from" in page:
            print(f"  Página {page['page']}: falta en PDF {page['page_missing_from']}")
        else:
            error = page["mean_normalized_position_error"]
            position = f" | desplazamiento {error:.3%}" if error is not None else ""
            print(f"  Página {page['page']}: líneas {page['lines_a']}/{page['lines_b']} | F1 {page['f1']:.1%}{position}")
    print(report["note"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
