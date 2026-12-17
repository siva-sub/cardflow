"""Prepare local evaluation data only. No third-party cards go into the site."""
from pathlib import Path
from zipfile import ZipFile
import json
import pymupdf

root = Path(".cache/kaggle")
with ZipFile(root / "business-card-dataset.zip") as z:
    for name in z.namelist():
        src = Path(name)
        if src.parent.name in ("train", "valid") and src.suffix in (".jpg", ".json"):
            dst = root / src.parent.name / src.name
            dst.parent.mkdir(exist_ok=True)
            dst.write_bytes(z.read(name))

with ZipFile(root / "doctor-business-card.zip") as z:
    doc = pymupdf.open(stream=z.read(z.namelist()[0]), filetype="pdf")
    for i, page in enumerate(doc):
        page.get_pixmap(dpi=165).save(root / f"page-{i}.png")
    # Page one: ten cards in a binder. Use the same fixed regions on each run.
    directory = root / "doctor"
    directory.mkdir(exist_ok=True)
    for i, (x0, x1) in enumerate([(5, 551), (593, 1122)]):
        for j, (y0, y1) in enumerate([(25, 355), (376, 687), (710, 1020), (1044, 1357), (1377, 1648)]):
            clip = pymupdf.Rect(x0, y0, x1, y1) * (72 / 165)
            pix = doc[0].get_pixmap(dpi=240, clip=clip)
            pix.save(directory / f"{2*j+i}.png")
