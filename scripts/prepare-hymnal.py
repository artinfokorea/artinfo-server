"""Prepare an official hymn PPTX ZIP for S3, using LibreOffice, pypdfium2 and Pillow.

Usage: python3 scripts/prepare-hymnal.py collection.zip output_directory
The directory gets one folder per hymn, plus catalog.json after all 645 pass.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from xml.etree import ElementTree
from zipfile import ZipFile

import pypdfium2 as pdfium


def render_pdf(path, prefix):
    with pdfium.PdfDocument(path) as pdf:
        for index in range(len(pdf)):
            page = pdf[index]
            bitmap = page.render(scale=1920 / max(page.get_size()), rev_byteorder=True)
            try:
                image = bitmap.to_pil()
                if max(image.size) != 1920:
                    raise ValueError(f"Unexpected slide size: {image.size}")
                image.save(f"{prefix}-{index + 1:03}.png", compress_level=1)
            finally:
                bitmap.close()
                page.close()


def render(batch):
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        decks = []
        for folder in batch:
            deck = work / f"{folder.name}.pptx"
            deck.symlink_to((folder / "original.pptx").resolve())
            decks.append(deck)
        subprocess.run(["soffice", "-env:UserInstallation=" + (work / "profile").as_uri(),
                        "--headless", "--convert-to", "pdf:impress_pdf_Export",
                        "--outdir", tmp, *decks], check=True, stdout=subprocess.DEVNULL)
        for folder, deck in zip(batch, decks):
            with ZipFile(deck) as pptx:
                root = ElementTree.fromstring(pptx.read("ppt/presentation.xml"))
                count = len(root.findall("{*}sldIdLst/{*}sldId"))
            render_pdf(work / f"{folder.name}.pdf", work / "page")
            pages = sorted(work.glob("page-*.png"), key=lambda p: int(p.stem.split("-")[1]))
            if len(pages) != count or not pages:
                raise ValueError(f"{deck.name}: expected {count} slides, found {len(pages)}")
            for index, page in enumerate(pages, 1):
                shutil.move(page, folder / f"{index:03}.png")
            (folder / "slides.json").write_text(json.dumps({"slideCount": count}) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("collection", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--workers", type=int, default=3)
    args = parser.parse_args()
    if args.output.exists() and any(args.output.iterdir()):
        parser.error("Choose an empty output directory for this edition")
    args.output.mkdir(parents=True, exist_ok=True)
    catalog = {}
    with ZipFile(args.collection, metadata_encoding="cp949") as archive:
        for item in archive.infolist():
            if not item.filename.lower().endswith(".pptx"):
                continue
            name = Path(item.filename).name
            match = re.fullmatch(r"(\d+)장\s*[.\-_]?\s*(.*?)\.pptx", name, re.I)
            if not match:
                raise ValueError(name)
            number, title = int(match[1]), match[2]
            if number in catalog:
                raise ValueError(f"Duplicate hymn {number}")
            catalog[number] = title
            folder = args.output / f"{number:03}"
            folder.mkdir(exist_ok=True)
            with archive.open(item) as source, (folder / "original.pptx").open("wb") as dest:
                shutil.copyfileobj(source, dest)
    if set(catalog) != set(range(1, 646)):
        raise ValueError("Expected exactly hymns 1–645")
    folders = [args.output / f"{n:03}" for n in sorted(catalog)]
    batches = [folders[i:i+10] for i in range(0, len(folders), 10)]
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for _ in pool.map(render, batches):
            pass
    entries = [{"number": int(f.name), "title": catalog[int(f.name)],
                **json.loads((f / "slides.json").read_text())} for f in folders]
    (args.output / "catalog.json").write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
