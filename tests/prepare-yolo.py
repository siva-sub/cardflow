"""Convert the existing private COCO cache to YOLO detection data. No network access."""

from collections import defaultdict
import json
from pathlib import Path
import shutil
from math import isfinite

ROOT = Path(__file__).resolve().parents[1] / ".cache"
CLASSES = ["company", "position", "name", "address", "email", "phone", "website"]


def convert(box, width, height):
    x, y, w, h = box
    if not all(isfinite(n) for n in box) or width <= 0 or height <= 0:
        raise ValueError("Invalid coordinates or image dimensions")
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(width, x + w), min(height, y + h)
    if x1 <= x0 or y1 <= y0:
        return None
    return (
        (x0 + x1) / (2 * width), (y0 + y1) / (2 * height),
        (x1 - x0) / width, (y1 - y0) / height,
    )


def prepare(split, dest):
    source = ROOT / "kaggle" / split
    data = json.loads((source / "merged_annotations.coco.json").read_bytes())
    classes = {c["id"]: CLASSES.index(c["name"]) for c in data["categories"]}
    by_image = defaultdict(list)
    for a in data["annotations"]:
        by_image[a["image_id"]].append(a)
    images = dest / "images" / split
    labels = dest / "labels" / split
    for folder in (images, labels):
        folder.mkdir(parents=True, exist_ok=True)
    count = 0
    # Sequential filenames keep original names out of training logs.
    for i, image in enumerate(data["images"]):
        original = source / Path(image["file_name"]).name
        rows = []
        for a in by_image.pop(image["id"], []):
            box = convert(a["bbox"], image["width"], image["height"])
            if box:
                label = classes[a["category_id"]]
                rows.append(str(label) + " " + " ".join(f"{v:.9f}" for v in box) + "\n")
        count += len(rows)
        shutil.copyfile(original, images / f"{i:05d}.jpg")
        (labels / f"{i:05d}.txt").write_text("".join(rows), encoding="utf-8")
    if by_image:
        raise ValueError("Found boxes with no matching image")
    print(split, len(data["images"]), "images,", count, "usable boxes")


if __name__ == "__main__":
    dest = ROOT / "yolo-fields"
    for split in ("train", "valid"):
        prepare(split, dest)
    config = {"path": str(dest), "train": "images/train", "val": "images/valid", "names": CLASSES}
    # JSON is a YAML subset. Quote paths including spaces and non-ASCII characters.
    (dest / "fields.yaml").write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
