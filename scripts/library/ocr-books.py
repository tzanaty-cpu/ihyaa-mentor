#!/usr/bin/env python3
"""OCR the scanned books into one text file per page.

Usage: python3 -I scripts/library/ocr-books.py [book ...]

Reads  private/books/raw/<book>.pdf
Writes private/books/ocr/<book>/<page>.txt and <page>.json ({model, conf, words})

Each page is rendered at 300 dpi in greyscale, 3% of each edge is cropped
(scanner edges produce stray characters), then OCR'd with two Tesseract
Arabic models: tessdata_best (private/books/tessdata) and the system's fast
model. The output with the higher mean word confidence is kept. Pages
already done are skipped, so the script can be stopped and rerun.

Needs: poppler-utils, tesseract-ocr, tesseract-ocr-ara, Pillow.
"""
import csv, json, os, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / "private" / "books"
RAW, OUT, BEST = ROOT / "raw", ROOT / "ocr", ROOT / "tessdata"
FAST = Path("/usr/share/tesseract-ocr/5/tessdata")
CROP = 0.03


def pages(pdf: Path) -> int:
    info = subprocess.run(["pdfinfo", str(pdf)], capture_output=True, text=True, check=True).stdout
    return int(next(l.split()[-1] for l in info.splitlines() if l.startswith("Pages:")))


def ocr(img: Path, tessdata: Path, base: Path):
    env = dict(os.environ, OMP_THREAD_LIMIT="1")
    subprocess.run(["tesseract", str(img), str(base), "--tessdata-dir", str(tessdata), "-l", "ara", "--psm", "4", "txt", "tsv"],
                   capture_output=True, env=env, check=True)
    confs = []
    with open(f"{base}.tsv", encoding="utf8") as f:
        for row in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            if row["level"] == "5" and row["text"].strip():
                confs.append(float(row["conf"]))
    text = Path(f"{base}.txt").read_text(encoding="utf8")
    return text, (sum(confs) / len(confs) if confs else 0.0), len(confs)


def one(job):
    book, page = job
    dest = OUT / book / f"{page:04d}.txt"
    if dest.exists():
        return
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        subprocess.run(["pdftoppm", "-r", "300", "-gray", "-png", "-f", str(page), "-l", str(page), "-singlefile",
                        str(RAW / f"{book}.pdf"), str(t / "p")], check=True)
        im = Image.open(t / "p.png")
        w, h = im.size
        im.crop((int(w * CROP), int(h * CROP), int(w * (1 - CROP)), int(h * (1 - CROP)))).save(t / "c.png")
        results = {m: ocr(t / "c.png", d, t / m) for m, d in (("best", BEST), ("fast", FAST))}
    model = max(results, key=lambda m: results[m][1])
    text, conf, words = results[model]
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.with_suffix(".json").write_text(json.dumps({"model": model, "conf": round(conf, 1), "words": words,
                                                     "other": {m: round(r[1], 1) for m, r in results.items()}}))
    dest.write_text(text, encoding="utf8")  # written last: its presence marks the page done


def main():
    books = sys.argv[1:] or sorted(p.stem for p in RAW.glob("*.pdf"))
    jobs = [(b, p) for b in books for p in range(1, pages(RAW / f"{b}.pdf") + 1)]
    with ProcessPoolExecutor(max_workers=os.cpu_count()) as pool:
        for i, _ in enumerate(pool.map(one, jobs, chunksize=2), 1):
            if i % 50 == 0 or i == len(jobs):
                print(f"{i}/{len(jobs)}", flush=True)


if __name__ == "__main__":
    main()
