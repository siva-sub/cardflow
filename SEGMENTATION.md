# Splitting overlapping business cards

Choose **Layout → Overlap** to review a photo before saving. The regular edge detector rejects intersecting rectangles, which is useful for suppressing duplicate scans. It also means it can discard a second card when the corners overlap. A mask can keep the visible L-shaped part of the rear card without sending the front card to OCR twice.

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

On the first 40 images, median warm detection was 231 ms for segmentation (p95 276 ms) versus 207 ms for edges (p95 278 ms). This was Chromium 160 on Linux, Ryzen 7 6800H, ONNX Runtime Web 1.31.1, one WASM thread, offline. The 3,097,791-byte graph compressed to 2,514,529 bytes with gzip. Initializing ORT and the model from bytes took 627 ms in this run. The median excludes three warm-ups, startup, JPEG decoding, crop rendering, OCR and QR. The review worker starts afresh for each photo and releases its heap before OCR.

The benchmark isolates boundary detection. The baseline calls `locate(image, null, false)`, not QR recovery, the manual grid or a whole-photo fallback. The comparison measures the deployed, packed model with the same `tensorFor` and `decodeCardMasks` functions used by the worker. This is not an accuracy estimate for photos from real phone cameras. Several scenes reuse the same card designs, and neither method can reconstruct a covered email or QR code.

## From visible pixels to contacts

The [renderer](tests/seg-data.py) generates synthetic stock, names, reserved contact details and decorative textures. The same raster paints the card and replaces the owner ID of each covered pixel. Each instance is converted to a polygon and filled again after coordinate serialization. The generator rejects the scene if **any** pixel differs, or if a card breaks into islands, has a hole or is too heavily covered. The source labels are exact. The model consumes resized images and downsampled masks and is not pixel-perfect.

The [training split](tests/train-seg.py) contains 768 images with 1,579 instances, including 42 empty scenes. The 96-image validation split has 197 instances. Both were generated locally with different random seeds. No personal scans were used for fine-tuning. Ultralytics YOLO11n-seg uses a 384 × 384 letterboxed image, one class, batch 12 and AdamW. The 18-epoch run used a GeForce RTX 2050. Its best validation checkpoint scored 0.971 mask mAP50–95 on synthetic validation data. These validation metrics were used for selection before opening the browser test sets.

The second pass adds 384 new training images (662 visible cards) and 72 validation images (155 cards). It starts from the first run’s best checkpoint and freezes the first ten modules for seven epochs. New synthetic examples include phones, mugs, laptops, sticky notes, tickets, two-tone layouts and large graphics. Its best checkpoint scored 0.932 mask mAP50–95 on the different, more cluttered validation set. There are 1,152 training images in total. The 168 validation images are not part of that count.

The [decoder](src/card-masks.js) filters scores below 0.40, suppresses duplicate boxes at IoU above 0.55 and caps output at 12. A pixel belongs to the highest positive mask logit inside the candidate boxes. The scanner [straightens the crop](src/card-crop.js) at the photo’s resolution and masks out the other pixels. Nothing is selected by default. Only selected crops enter persistent storage, QR decoding and OCR. This model never predicts a name, email or phone number. The [field model](FIELD-DETECTION.md) still handles that separate task.

## Reproduce or modify

The browser build uses `models/segments/cards.onnx`. The matching `models/segments/trainable.npz` stores the numeric parameters and buffers, without a Python pickle, optimizer or source images. The [exporter](tests/export-seg.py) rebuilds the trainable model from the [Ultralytics architecture](https://github.com/ultralytics/ultralytics/blob/v8.4.33/ultralytics/cfg/models/11/yolo11-seg.yaml) and loads the archive with `allow_pickle=False`. Convolution kernels use per-output-channel signed 8-bit storage. The browser still computes in floating point.

Restoring the 561 numeric tensors and exporting again produced identical detection and prototype tensors for three fixed random inputs in ONNX Runtime CPU. Export timestamps can change a file’s digest even if the outputs match.

| Artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `cards.onnx` | 3,097,791 | `14c56097540b0e481225a9947d96fc58eea0c23434403540e1c1525238a8f54c` |
| `trainable.npz` | 5,440,133 | `9c02b68e0616ae55c3df9dd3e30a8dbeab4b539a59e9ac2a96ab961eded56604` |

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
