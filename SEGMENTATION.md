# Splitting overlapping business cards

In **Auto detect**, Cardflow now looks for every visible card in a photo or camera frame, including overlapping cards. A full-frame pass runs first, followed by a CLAHE contrast pass. When those views find nothing, the worker adds an unsharp pass, the edge fallback and finally a 3x3 tiled pass. The camera uses a light live view for quads and a full capture scan for cleaned masks; a capture scan adds 2x2 tiles when the tracked cards are small, so a dense pile is saved whole. Overlapped cards keep separate masks. Each card is cropped from its own visible pixels; the front card is not sent to OCR twice. A landscape photo can hold up to 32 cards and a camera batch up to 16.

**Layout → Overlap** remains available for a pile you want to inspect before saving. It shows one crop per detected card and waits for confirmation. The older edge detector rejects intersecting rectangles, which suppresses duplicate scans but can discard a second card when corners overlap. A mask keeps the visible L-shaped part of the rear card.

## Offline comparison

| Overlapping layouts | Scenes | Edges passed | First YOLO passed | Revised YOLO passed | Revised clean crops |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mirage set | 16 | 0 | 14 | 15 | 35/36 |
| Reversed stacks | 16 | 0 | 14 | 16 | 36/36 |
| Diagnostic challenge | 20 | 0 | 7 | 9 | 33/48 |
| Fresh audit | 20 | 0 | 10 | 15 | 39/45 |

Across the 72 overlapping scenes, 55 passed with the revised model and none with the edge detector. On the first 32 inputs, the previous Mirage run passed 5 without cleanup and 10 after resolving disputed pixels. All 56 original and reversed JPEGs matched the earlier test byte for byte.

The effect is uneven. The second run produced fewer extra crops on the diagnostic challenge but fewer individually clean overlap crops there (33 vs 36). On the fresh audit, both models produced 39 clean crops out of 45, but the revised model passed five more complete scenes. Across all four sets the revised model also passed 9/11 singles, 17/18 spaced groups and 4/8 touching groups.

**Why not auto-save?** The revised model returned candidates on 10/17 empty scenes, including 7/8 cluttered backgrounds in the audit. The edge method did this on 5/17. Review suggestions rather than treating each as a contact. If a crop contains somebody else’s details or an important field is covered, take another photo.

A scene passes only when **all** cards have distinct usable crops, with **no extra detections**. The crop must retain ≥90% of the visible card. At least 85% of the crop must belong to that card, with ≤5% belonging to any other cards combined. The scorer paints corners in stacking order on an 800 × 540 grid and uses one-to-one matching. Fully hidden pixels earn no credit and incur no penalty. A background-only scene passes if it yields no candidates.

The first set has four backgrounds, 40 JPEGs and 80 fictional cards. The next 16 JPEGs reverse the stacking order and change placement and angles for 36 cards. These are the same inputs used to test Mirage. A separate renderer made a 42-scene challenge with 84 cards, projective transforms and desk objects. This exposed false detections and motivated a second training pass, so the challenge is no longer a blind test. A third renderer supplied a fresh audit of 20 overlapping scenes (45 cards) and eight backgrounds without cards. Neither model trained on the test images, and the audit was not used for threshold tuning or checkpoint selection.

On the first 40 images, median warm detection was 231 ms for segmentation (p95 276 ms) versus 207 ms for edges (p95 278 ms), measured with the original synthetic-only graph. This was Chromium 160 on Linux, Ryzen 7 6800H, ONNX Runtime Web 1.31.1, one WASM thread, offline. The shipped 1.8 fine-tuned graph is 3,098,122 bytes (2,520,662 bytes with gzip); browser ORT on a loaded shared machine measured 418 ms median and 450 ms p95 per 384 view ([EVALUATION.md](EVALUATION.md#segmentation-fine-tune)). Initializing ORT and the original model from bytes took 627 ms in the first run. The median excludes three warm-ups, startup, JPEG decoding, crop rendering, OCR and QR. The review worker starts afresh for each photo and releases its heap before OCR.

The benchmark isolates boundary detection. The baseline calls `locate(image, null, false)`, not QR recovery, the manual grid or a whole-photo fallback. The comparison measures the deployed, packed model with the same `tensorFor` and `decodeCardMasks` functions used by the worker. This is not an accuracy estimate for photos from real phone cameras. Several scenes reuse the same card designs, and neither method can reconstruct a covered email or QR code.

## From visible pixels to contacts

The [renderer](tests/seg-data.py) generates synthetic stock, names, reserved contact details and decorative textures. The same raster paints the card and replaces the owner ID of each covered pixel. Each instance is converted to a polygon and filled again after coordinate serialization. The generator rejects the scene if **any** pixel differs, or if a card breaks into islands, has a hole or is too heavily covered. The source labels are exact. The model consumes resized images and downsampled masks and is not pixel-perfect.

The original [training split](tests/train-seg.py) contains 768 images with 1,579 instances, including 42 empty scenes. The 96-image validation split has 197 instances. Both were generated locally with different random seeds. The 1.7 model was trained on synthetic cards only; the shipped 1.8 real-card fine-tune is described in [EVALUATION.md](EVALUATION.md#segmentation-fine-tune). Ultralytics YOLO11n-seg uses a 384 × 384 letterboxed image, one class, batch 12 and AdamW. The 18-epoch run used a GeForce RTX 2050. Its best validation checkpoint scored 0.971 mask mAP50–95 on synthetic validation data. These validation metrics were used for selection before opening the browser test sets.

The second pass adds 384 new training images (662 visible cards) and 72 validation images (155 cards). It starts from the first run’s best checkpoint and freezes the first ten modules for seven epochs. New synthetic examples include phones, mugs, laptops, sticky notes, tickets, two-tone layouts and large graphics. Its best checkpoint scored 0.932 mask mAP50–95 on the different, more cluttered validation set. There are 1,152 training images in total. The 168 validation images are not part of that count.

The shipped model (run e12) fine-tunes that refit checkpoint on 1,047 images for 12 epochs at 384 × 384, batch 12, AdamW, adding the 171 clean real-card training sides, synthetic composites on real desks and EATEN sprites; no holdout side or holdout scene was used for training or selection. On the refined 14-scene holdout it scored 0.575 mAP50, 0.614 recall and 0.71 exact scenes, against 0.129 / 0.204 / 0.29 for the synthetic-only model. A final all-data run (1,708 images including 135 hard-negative crops) and a 0.5 weight average with e12 were also evaluated; they tied e12 (0.588 versus 0.575 mAP50, 0.365 versus 0.369 mAP50-95, same recall and exact scenes, one extra false positive on the exact set), so e12 stayed as the best validated precision and mAP50-95 balance. The EATEN ablation, all-data/soup comparison and the failed tiled/flip presets are in [EVALUATION.md](EVALUATION.md#segmentation-fine-tune).

The 1.9.0 sprint tested higher-resolution and dense-focused models: a 512 YOLO11n-seg trained on 2,379 images (including dense 151307 frames, 401 hard negatives and dense composites), a dense-fix 384 fine-tune from 4 verified dense frames and 56% negatives, and a soup. None beat e12 on the clean holdout: their tolerant counts were 25/4/19, 33/4/11 and 31/1/13 (TP/FP/FN), while e12 stayed at 36/6/8. Dense labels were found to help only when balanced against positives; the shipped weights are unchanged.

For 1.9.0 the still/upload path runs e12 at 384 and decodes proposals at confidence 0.30 before accepting a cluster at 0.35, which recovers weak-view fragments (tolerant 36 TP / 6 FP on the holdout, 15 TP on `144822` versus 10 before). A 512 export of the same e12 weights is used as the live fallback when the 384 primary finds nothing; it found 1-2 cards on the low-contrast 153156 frames and the 153505 close-up that the 384 replay missed. Capture scans default to 384 so overlap masks remain reliable, are retried with 512 only when the 384 scan finds no card, and fall back to the tracked live quad when no capture mask exists. The 512 export is 1.9x slower per view (401 ms versus 210 ms quiet browser median). Full plain plus CLAHE is the default; tiles remain a fallback only, and flip TTA is off. The e12-at-512 export and full 1.9.0 evaluation are in [EVALUATION.md](EVALUATION.md#190-improvement-sprint).

Proposals are decoded at confidence 0.30 for stills (0.40 live) and a cluster must reach 0.35 to be accepted (0.40 live). In 1.9.1 a conservative false-positive screen runs after the score cut. It computes mask shape, size, border, luma, dark, saturation and edge features from the work image and drops clear non-cards: dark clothing, edge-on stacks, tiny border clutter, patterned garment patches, fragments and unconfirmed single-view fragments in busy scans. It was tuned only on training scenes, dense frames, card-free backgrounds and hard-negative crops; on the 26-photo holdout it removed all five unmatched false positives and both duplicate fragments without losing a covered card or changing the six missed cards. The optional logistic verifier is off by default. The screen costs 21-92 ms per scan in the worker; edge-fallback cards are never screened. Details and limits are in [EVALUATION.md](EVALUATION.md#191-false-positive-screen-matching-at-scale-and-pile-capture).

The 1.10.0 sprint tested whether higher-resolution or tiled inference could lift dense and occluded recall. It did not ship a change: e12-384 keeps 35 rows / 34 covered / 1 FP / 10 FN on the 14-photo holdout, while e12-512 reaches 41 / 37 / 4 / 7 at about 1.6x worker time and extra FPs on 144822 and 150936; 512 plus 3x3 tiles reaches 54 / 38 / 7 / 6 with 9 duplicates and 5.5 s on 144822; e12-640 and 768 cover all GT in a wrapper but add 12-13 FPs and close the worker page (likely prototype memory), and the 640 wrapper is the only setting that sees the thin top-edge `side-0043` strip on 144536. A simulated 512 dense-only recipe with three additional false-positive rules (144822 17 rows / 16 covered / 1 unmatched FP / 4 FN) is documented as the first dense follow-up; it needs train-only rule validation and card-quality changes. No model was retrained in 1.10.0; the shipped weights and the 384/512 exports are unchanged. Details: [EVALUATION.md](EVALUATION.md#1100-targeted-hard-card-ocr-dense-recall-evaluation-and-visual-duplicate-tags) and section 12 of the [research notes](docs/CARD-TRAINING-RESEARCH.md).

The [decoder](src/card-masks.js) suppresses duplicate boxes at IoU above 0.55 and applies caller caps (12 for a layout crop, 32 for a photo and 16 for a live camera batch). A pixel belongs to the highest positive mask logit inside the candidate boxes. The scanner [straightens the crop](src/card-crop.js) at the photo’s resolution and masks out the other pixels. Nothing is selected by default. Only selected crops enter persistent storage, QR decoding and OCR. This model never predicts a name, email or phone number. The [field model](FIELD-DETECTION.md) still handles that separate task.

## Reproduce or modify

The browser build uses `models/segments/cards.onnx`. The matching `models/segments/trainable.npz` stores the numeric parameters and buffers, without a Python pickle, optimizer or source images. The [exporter](tests/export-seg.py) rebuilds the trainable model from the [Ultralytics architecture](https://github.com/ultralytics/ultralytics/blob/v8.4.33/ultralytics/cfg/models/11/yolo11-seg.yaml) and loads the archive with `allow_pickle=False`. Convolution kernels use per-output-channel signed 8-bit storage. The browser still computes in floating point.

Restoring the 561 numeric tensors and exporting again produced identical detection and prototype tensors for three fixed random inputs in ONNX Runtime CPU. Export timestamps can change a file’s digest even if the outputs match.

| Artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `cards.onnx` | 3,098,122 | `74081fb9915418697e2a1f496995cf8f646a48d9cf2edf33dc69a9c605dc92d3` |
| `trainable.npz` | 5,437,841 | `4ddbc047e5f3730ff01f7ab204a723938f876596b817db2c802b3327d143388e` |
| `cards-512.onnx` | 3,145,268 | `fe58379b3d259fb749ed82f41aa6d63c8d0b7621e7cd801e77daa90618a8719c` |
| `trainable-512.npz` | 5,437,841 | `4ddbc047e5f3730ff01f7ab204a723938f876596b817db2c802b3327d143388e` |

For browser testing, use Node.js 24, Chromium, and Liberation fonts for the challenge scenes. Both sets of scripts run from the project root. The browser harness starts a loopback server, waits for the service worker, then disconnects Chromium before passing in model bytes and images.

```sh
npm ci
npx playwright install chromium --only-shell
npm run build
npm test
node tests/overlap.js
node tests/seg-benchmark.js
```

The last command writes the summary and per-frame data to `.cache/card-seg/evaluated/`. To regenerate the graph from source, use an isolated Python 3.12 environment with these versions:

```sh
python -m pip install ultralytics==8.4.33 torch==2.8.0 torchvision==0.23.0 numpy==2.2.6 opencv-python==4.12.0.88 onnx==1.20.1 onnxslim==0.1.90 onnxruntime==1.24.4
python tests/export-seg.py --restore models/segments/trainable.npz
node tests/seg-benchmark.js .cache/card-seg/restored.onnx
```

To train from the original pretrained weights instead, use a fresh experiment directory and a CUDA-capable NVIDIA GPU. The second checkpoint is only for the automatic mixed precision self-test. [The training script](tests/train-seg.py) checks both official release digests before loading.

```sh
mkdir -p .cache/card-seg
curl -fL https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo11n-seg.pt -o .cache/card-seg/yolo11n-seg.pt
curl -fL https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt -o .cache/card-seg/yolo26n.pt
python tests/seg-data.py
python tests/train-seg.py
python tests/export-seg.py
node tests/seg-benchmark.js .cache/card-seg/cards.onnx --first
python tests/seg-data.py --clutter
python tests/train-seg.py --clutter
python tests/export-seg.py --clutter
node tests/seg-benchmark.js .cache/card-seg/refit/cards.onnx
```

Keep the packed graph and numeric state together when replacing a model. Only the graph is copied into the app. The modified YOLO model and code are provided under [AGPL-3.0](LICENSE).
