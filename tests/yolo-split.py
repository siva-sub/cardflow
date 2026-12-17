"""Group duplicate cards before comparing field detectors. Derivatives stay in .cache."""
import hashlib
import json
import random
import re
from pathlib import Path

import cv2
import numpy as np

CACHE = Path(__file__).resolve().parents[1] / ".cache"
DATA = CACHE / "yolo-fields"
RUN = CACHE / "yolo-compare"


def groups():
    records, links, keys, vectors = [], [], {}, []

    def root(i):
        while links[i] != i:
            links[i] = links[links[i]]
            i = links[i]
        return i

    def join(i, j):
        links[root(i)] = root(j)

    def register(i, key):
        join(i, keys.setdefault(key, i))

    for split in ("train", "valid"):
        src = CACHE / "kaggle"
        raw = json.loads((src / split / "merged_annotations.coco.json").read_bytes())
        for number, image in enumerate(raw["images"]):
            path = DATA / "images" / split / f"{number:05d}.jpg"
            i = len(records)
            links.append(i)
            records.append({"split": split, "id": image["id"], "number": number})
            register(i, ("stem", image["file_name"].split(".rf.")[0]))
            register(i, ("bytes", hashlib.sha256(path.read_bytes()).digest()))
            gray = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
            vec = cv2.resize(gray, (56, 56), interpolation=cv2.INTER_AREA).astype(np.float32).ravel()
            vec -= vec.mean()
            vectors.append(vec / max(1e-6, np.linalg.norm(vec)))
    matrix = np.stack(vectors)
    for i, j in zip(*np.where(np.triu(matrix @ matrix.T, k=1) > 0.85)):
        join(int(i), int(j))
    result = {}
    for i, record in enumerate(records):
        result.setdefault(root(i), []).append(record)
    return list(result.values())


def contact_keys(lines):
    # Secondary check after grouping by image: shared mailboxes and phone numbers
    # can cross the visual split even when the graphics are different.
    for line in lines:
        text = line["text"].lower()
        for mail in re.findall(r"[\w.+-]+@[\w.-]+\.\w{2,}", text):
            yield ("mail", mail)
        for num in re.findall(r"\d[\d ().+-]{6,}\d", text):
            digits = re.sub(r"\D", "", num)
            if len(digits) >= 9:
                yield ("phone", digits[-9:])


def exclude_known_contacts(train, dev, test):
    keys = {}
    for split in ("train", "valid"):
        scans = json.loads((CACHE / "kaggle" / f"{split}-ocr.json").read_bytes())
        for scan in scans:
            keys[split, scan["id"]] = set(contact_keys(scan["lines"]))

    def lookup(item):
        return keys[item["split"], item["id"]]

    seen = set().union(*map(lookup, train))
    print("Development cards sharing contact keys with training:", sum(bool(lookup(r) & seen) for r in dev))
    seen.update(*map(lookup, dev))
    clean = []
    for row in test:
        if not lookup(row) & seen:
            clean.append(row)
            seen.update(lookup(row))
    print("Excluded from final scoring due to shared contact keys:", len(test) - len(clean))
    return clean


def prepare():
    RUN.mkdir(exist_ok=True)
    rng = random.Random(9)
    original, pool = [], []
    for group in groups():
        valid = [r for r in group if r["split"] == "valid"]
        if valid:
            original.append(valid[0])
        else:
            pool.append(group)
    # Score one representative per group, not multiple near-identical crops.
    rng.shuffle(pool)
    test = original + [rng.choice(g) for g in pool[:32]]
    dev = [rng.choice(g) for g in pool[32:52]]
    train = []
    seen = set()
    for group in pool[52:]:
        for row in group:
            path = DATA / "images" / row["split"] / f"{row['number']:05d}.jpg"
            digest = hashlib.sha256(path.read_bytes()).digest()
            if digest not in seen:
                train.append(row)
                seen.add(digest)
    test = exclude_known_contacts(train, dev, test)
    parts = {"train": train, "val": dev, "test": test}
    (RUN / "splits.json").write_text(json.dumps(parts, indent=2))
    config = json.loads((DATA / "fields.yaml").read_bytes())
    for key, examples in parts.items():
        target = RUN / f"{key}.txt"
        paths = [DATA / "images" / r["split"] / f"{r['number']:05d}.jpg" for r in examples]
        target.write_text("".join(f"{p}\n" for p in paths))
        config[key] = str(target)
    (RUN / "cards.yaml").write_text(json.dumps(config, indent=2))
    print("Distinct groups:", len(pool) + len(original), "| Unique images:", {k: len(v) for k, v in parts.items()})


if __name__ == "__main__":
    prepare()
