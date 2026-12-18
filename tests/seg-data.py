"""Render fictional business cards and train against their visible pixels only."""
from collections import Counter
import json
from pathlib import Path
import random
import sys

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / ".cache" / "card-seg" / "data"
CLUTTER = "--clutter" in sys.argv
if CLUTTER:
    ROOT = ROOT.parent / "clutter"
CW, CH = 640, 360
PALETTE = [(70, 30, 20), (49, 67, 20), (85, 25, 57), (24, 23, 24), (90, 47, 10), (72, 68, 66)]
FONT = cv2.FONT_HERSHEY_SIMPLEX


def put(img, value, x, y, size, color, bold=1, width=550):
    scale = min(size, width / cv2.getTextSize(value, FONT, 1, bold)[0][0])
    cv2.putText(img, value, (x, y), FONT, scale, color, bold, cv2.LINE_AA)


def stock(rng, noise):
    dark = rng.choice(PALETTE)
    tint = tuple(rng.randint(217, 255) for _ in range(3)) if rng.random() < .3 else (252, 252, 252)
    bg, fg = (dark, tint) if rng.random() < .25 else (tint, dark)
    accent = tuple(rng.randint(10, 220) for _ in range(3))
    card = np.full((CH, CW, 3), bg, np.uint8)
    if CLUTTER and rng.random() < .75:
        # Teach the network that a large graphic or a two-tone background can still be one card.
        if rng.random() < .4:
            card[:] = tuple(rng.randint(25, 235) for _ in range(3))
        if rng.random() < .55:
            for _ in range(rng.randint(1, 3)):
                cv2.circle(card, (rng.randint(0, CW), rng.randint(0, CH)), rng.randint(35, 210), accent, -1)
        else:
            card[rng.randint(85, 225):] = rng.choice([dark, accent])
        if rng.random() < .3:
            cv2.rectangle(card, (10, 10), (CW-11, CH-11), fg, 6)
    style = rng.randrange(6)
    if style == 0:
        card[:rng.randint(7, 39)] = accent
    elif style == 1:
        card[:, :rng.randint(7, 32)] = accent
    elif style == 2:
        card[:, 448:] = accent
    elif style == 3:
        cv2.circle(card, (620, 10), rng.randint(80, 168), accent, -1)
    name = rng.choice(["Ravi Hill", "Jun Ito", "Emil Bowen", "Alex Woods", "MARIA KIM", "Mei Wong", "Jane Flores"])
    brand = rng.choice(["Lumen Press", "Studio Fern", "Atlas & Co", "Greenline", "Baker One", "ORBIT LAB"])
    role = rng.choice(["Designer", "Client Advisor", "Partner", "Editor", "Account Executive"])
    first, second = (name, brand) if rng.random() < .5 else (brand, name)
    x = rng.randint(38, 92)
    if style > 3 and rng.random() < .45:
        x = rng.randint(165, 210)
    y = rng.randint(77, 113)
    width = 425 - x
    put(card, first, x, y, rng.uniform(1.15, 1.85), fg, rng.randint(2, 4), width)
    put(card, second, x, y + 50, rng.uniform(.8, 1.22), fg, 2, width)
    if rng.random() < .85:
        put(card, role, x, y + 87, .78, fg, 2, width)
    put(card, "hello@studio.example", x, 263, rng.uniform(.65, .96), fg, 2, width)
    put(card, "+1 415 555 01%02d" % rng.randrange(100), x, 304, .8, fg, 2, width)
    if x < 150 and rng.random() < .45:
        # A finder-pattern texture, not an encoded contact.
        qr = noise.integers(0, 2, (29, 29), dtype=np.uint8) * 255
        for a, b in [(0, 0), (0, 22), (22, 0)]:
            for k, v in enumerate([0, 255, 0]):
                qr[a+k:a+7-k, b+k:b+7-k] = v
        pixels = cv2.resize(np.pad(qr, 2, constant_values=255), (158, 158), interpolation=cv2.INTER_NEAREST)
        top = rng.randint(58, 174)
        card[top:top+158, 456:614] = pixels[:, :, None]
    elif x > 150 or rng.random() < .7:
        cv2.circle(card, (81 if x > 150 else 533, 163), 44, accent, -1)
    if CLUTTER and rng.random() < .26:
        card = cv2.flip(card, -1)
    return card


def surface(w, h, rng, noise):
    base = rng.randint(38, 215)
    color = np.array([base - rng.randint(0, 36), base, base + rng.randint(0, 33)])
    kind = rng.choice(["flat", "wood", "paper", "stone", "plain"])
    grain = 37 if kind == "stone" else 5
    texture = noise.normal(0, rng.uniform(1, 14), (grain, 6)).astype(np.float32)
    if kind == "wood":
        texture = noise.normal(0, 8, (h, 4)).astype(np.float32)
    texture = cv2.resize(texture, (w, h), interpolation=cv2.INTER_CUBIC)
    img = np.clip(color + texture[:, :, None], 0, 255).astype(np.uint8)
    if kind == "paper":
        margin = rng.randint(5, 43)
        img[margin:-margin, margin:-margin] = rng.randint(210, 251)
        for y in range(margin + 22, h-margin-6, rng.randint(12, 21)):
            put(img, "   ".join(["Sample report dated 2026. Please review next week."]*2),
                margin+8, y, .34, (98, 94, 91), width=w-2*margin-21)
    return img


def geometry(kind, rng):
    if kind == "empty":
        return []
    if kind == "single":
        layout = [(0, 0, rng.uniform(-35, 35))]
    elif kind == "grid":
        dx, dy = rng.uniform(1.04, 1.25), rng.uniform(.60, .85)
        layout = [(x*dx, y*dy, rng.uniform(-3, 3)) for x in (-.5, .5) for y in (-.5, .5)]
    else:
        if kind == "apart":
            dx, dy, a = rng.uniform(1.10, 1.45), rng.uniform(-.45, .45), 18
        elif kind == "touch":
            dx, dy, a = rng.uniform(.99, 1.03), rng.uniform(-.18, .18), 0
        else:
            dx, dy, a = rng.uniform(.43, .81), rng.uniform(.07, .40), 24
        if rng.random() < .24:
            dx, dy = dy*1.65, dx*.58
        dy *= rng.choice([-1, 1])
        positions = [-1, 0, 1] if kind == "triple" else [-.5, .5]
        layout = [(v*dx, v*dy, rng.uniform(-a, a)) for v in positions]
        rng.shuffle(layout)
    rotation = rng.uniform(-12, 12) + (90 if rng.random() < .1 else 0)
    k = rng.uniform(.50, .645)
    corners = np.array([[-.5, -k/2], [.5, -k/2], [.5, k/2], [-.5, k/2]], np.float32)
    tilt = rng.uniform(0, .047) if kind != "touch" else 0
    def rotate(angle):
        return cv2.getRotationMatrix2D((0, 0), angle, 1)[:, :2]
    quads = []
    for x, y, angle in layout:
        delta = np.array([rng.uniform(-tilt, tilt) for _ in range(8)]).reshape(4, 2)
        quad = (corners @ rotate(angle) + [x, y] + delta) @ rotate(rotation)
        quads.append(quad)
    return np.array(quads, np.float32)


def clutter(img, rng):
    """Generic desk objects, including cropped objects. None should get a card label."""
    h, w = img.shape[:2]
    for _ in range(rng.randint(1, 4)):
        x, y = rng.randint(0, w), rng.randint(0, h)
        size = rng.randint(65, 184)
        dark = rng.choice(PALETTE)
        cream = (237, 245, 246)
        kind = rng.choice(["mug", "sticky", "phone", "pad", "laptop", "ticket", "coin"])
        if kind in ("mug", "coin"):
            r = size//2
            cv2.ellipse(img, (x+r, y), (r//3, r//4), 0, 0, 360, cream, 7)
            for scale, color in zip([1, .91, .85, .68], [cream, dark, (100, 137, 157), (29, 48, 75)]):
                cv2.circle(img, (x, y), round(r*scale), color, -1)
            continue
        ratio = {"sticky": 1., "pad": 1.38, "laptop": .63, "phone": 2.1, "ticket": 2.68}[kind]
        a = size * (2 if kind in ("laptop", "pad") else 1)
        b = round(a * ratio)
        item = np.full((b, a, 3), rng.choice([(110, 222, 252), (160, 220, 170)]) if kind == "sticky" else cream, np.uint8)
        if kind == "phone":
            item[:] = dark
            item[6:-9, 6:-6] = rng.choice([(51, 51, 48), (99, 49, 99)])
            put(item, "10:58", 13, 39, .55, cream, 1, a-26)
        elif kind == "laptop":
            item[:] = (182, 177, 173)
            for j in range(9, b*2//3, 22):
                for i in range(8, a-19, 23):
                    cv2.rectangle(item, (i,j), (i+19,j+17), dark, -1)
            cv2.rectangle(item, (a//3,b*3//4), (a*2//3,b-4), dark)
        elif kind == "sticky":
            for j in range(22, b-9, 27):
                if rng.random() < .7:
                    put(item, rng.choice(["Call!", "5pm", "Notes", "14/04"]), 9, j, .55, dark, 1, a-20)
        else:
            for j in range(21, b-8, 13):
                put(item, "Item  /  0123   --------  $9.97", 8, j, .33, dark, 1, a-16)
        transform = cv2.getRotationMatrix2D((a/2, b/2), rng.uniform(-45,45), 1)
        transform[:, 2] += np.float32([x-a/2, y-b/2])
        cv2.warpAffine(item, transform, (w,h), dst=img, borderMode=cv2.BORDER_TRANSPARENT)


def render(kind, rng, noise):
    w, h = 640, rng.choice([390, 435, 480, 560, 620])
    if rng.random() < .18:
        w, h = h, w
    img = surface(w, h, rng, noise)
    if CLUTTER and (kind == "empty" or rng.random() < .8):
        clutter(img, rng)
    labels = np.zeros((h, w), np.uint8)
    if kind != "empty":
        q = geometry(kind, rng)
        q -= q.min(axis=(0, 1))
        scale = np.min([w, h] / q.max(axis=(0, 1))) * rng.uniform(.69 if len(q)==1 else .77, .97)
        q *= scale
        q += ([w, h] - q.max(axis=(0, 1))) * [rng.uniform(.2, .8), rng.uniform(.2, .8)]
        src = np.float32([[0, 0], [CW-1, 0], [CW-1, CH-1], [0, CH-1]])
        for index, quad in enumerate(q, 1):
            pts = np.rint(quad).astype(np.int32)
            mask = cv2.fillConvexPoly(np.zeros_like(labels), pts, 255)
            shade = cv2.fillConvexPoly(np.zeros_like(labels), pts + (rng.randint(-3, 5), rng.randint(1, 8)), rng.randint(20, 120))
            shade = cv2.GaussianBlur(shade, (13, 13), rng.uniform(.65, 4.5))
            img = cv2.multiply(img, cv2.cvtColor(255-shade, cv2.COLOR_GRAY2BGR), scale=1/255)
            card = cv2.warpPerspective(stock(rng, noise), cv2.getPerspectiveTransform(src, quad),
                                       (w, h), borderMode=cv2.BORDER_REPLICATE)
            cv2.copyTo(card, mask, img)
            # The exact same raster drives paint and ownership. Last visible card wins.
            labels[mask != 0] = index
    light = cv2.resize(noise.uniform(.68, 1.18, (2, 2)).astype(np.float32), (w, h))
    img = np.clip(img * light[:, :, None] + noise.normal(0, rng.uniform(.4, 4), (h, w, 1)), 0, 255).astype(np.uint8)
    if rng.random() < .45:
        img = cv2.GaussianBlur(img, (3, 3), rng.uniform(.35, .95))
    return img, labels, q if kind != "empty" else []


def polygons(labels, quads):
    """Reject disjoint islands, holes or severely hidden cards instead of merging them."""
    h, w = labels.shape
    rows = []
    for i, quad in enumerate(quads, 1):
        mask = (labels == i).astype(np.uint8)
        if mask.sum() < max(.42*cv2.contourArea(quad), .025*w*h):
            return None
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if len(contours) != 1:
            return None
        points = contours[0][:, 0, :]
        coords = (points + .25) / [w, h]
        values = [f"{v:.7f}" for v in coords.ravel()]
        # Verify lossless recovery even after serializing as a YOLO polygon.
        restored = (np.float32(values).reshape(-1, 2)*[w, h]).astype(np.int32)
        if not np.array_equal(mask, cv2.fillPoly(np.zeros_like(mask), [restored], 1)):
            return None
        rows.append("0 " + " ".join(values))
    return rows


def generate(split, count, seed):
    rng = random.Random(seed)
    noise = np.random.default_rng(seed)
    for name in ["images", "labels", "masks"]:
        (ROOT/name/split).mkdir(parents=True, exist_ok=True)
    counts = Counter()
    instances = 0
    for i in range(count):
        weights = [11, 9, 5, 38, 13, 5, 19] if CLUTTER else [13, 15, 8, 37, 14, 8, 5]
        kind = rng.choices(["single", "apart", "touch", "overlap", "triple", "grid", "empty"], weights)[0]
        for attempt in range(40):
            img, mask, cards = render(kind, rng, noise)
            rows = polygons(mask, cards)
            if rows is not None:
                break
        else:
            raise RuntimeError(f"Could not render {kind}")
        key = f"{i:05d}"
        assert cv2.imwrite(str(ROOT/"images"/split/(key+".jpg")), img, [cv2.IMWRITE_JPEG_QUALITY, rng.randint(68, 98)])
        assert cv2.imwrite(str(ROOT/"masks"/split/(key+".png")), mask)
        (ROOT/"labels"/split/(key+".txt")).write_text("\n".join(rows))
        counts[kind] += 1
        instances += len(cards)
    print(split, dict(counts), "verified instances:", instances)


if __name__ == "__main__":
    cv2.setNumThreads(1)
    if CLUTTER:
        generate("train", 384, 4540)
        generate("val", 72, 12342)
    else:
        generate("train", 768, 1103)
        generate("val", 96, 7312)
    config = {"path": str(ROOT), "train": "images/train", "val": "images/val", "names": ["card"]}
    (ROOT/"cards.yaml").write_text(json.dumps(config, indent=2))
