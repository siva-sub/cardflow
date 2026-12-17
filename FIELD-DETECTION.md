# Does a visual detector help Cardflow choose fields?

This is an offline experiment, separate from the shipped scanner. The two detectors see the same business-card images and seven class labels. The field classifier and parsing rules receive the same OCR lines for every comparison. We compare using a name or title from the correct place on the card, not just whether a detector drew a good rectangle.

## What shipped

**YOLO11n as a second pass**. Running it alone selected fewer correct names than the text-based classifier. Running it on every card cost three complete contacts in the fictional controls. The guarded version kept all 24 controls correct and improved the number of correct names, companies and job titles on the 46 test cards. YOLO26n was faster but did not improve names over the refit baseline.

| Field method | Line labels /459 | Name /34 | Company /39 | Title /21 | Exact controls /24 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Refit text + geometry | 291 | 25 | 23 | 11 | 24 |
| YOLO11n boxes | 294 | 24 | 27 | 16 | 18 |
| YOLO11n hybrid on every card | 326 | 27 | 31 | 15 | 21 |
| **YOLO11n guarded hybrid** | **319** | **27** | **29** | **15** | **24** |
| YOLO26n boxes | 257 | 24 | 22 | 14 | 23 |
| YOLO26n hybrid on every card | 318 | 25 | 24 | 13 | 24 |
| YOLO26n guarded hybrid | 314 | 25 | 24 | 13 | 24 |

The second pass fixed three incorrect names and changed one previously correct name to an incorrect one. This is a small sample, not a guarantee. On six of the seven cards without annotated names it still supplied a name; incomplete annotations and false positives are both possible. The guard was added after seeing preliminary YOLO11n results on the larger, visually grouped split and fictional controls. The test images are held out of fitting, but this is not a blind evaluation on a second independent dataset.

The extra pass ran on 34 of 46 cards. It skips recognized identity documents, usable printed name labels, structured QR contacts, Han or Hangul text, fewer than two lines and records already containing name, company, title and a phone or email. It only changes name, company and title. Users can turn it off in Settings. The production release keeps the original v1.2 classifier weights for compatibility. The table instead uses the **refitted** classifier on both sides of the comparison to avoid training on test cards. `--shipped` runs a separate in-sample integration check; do not use that for reporting held-out accuracy.

| Detector | Stored size | Gzip size | Median additional time | p95 |
| --- | ---: | ---: | ---: | ---: |
| YOLO11n | 2,827,283 B | 2,303,721 B | 113.6 ms | 122.3 ms |
| YOLO26n | 2,658,897 B | 2,131,758 B | 96.1 ms | 102.8 ms |

87 timed calls per candidate after warm-up in headless Chromium 160 on an AMD Ryzen 7 6800H, ONNX Runtime Web 1.31.1. A physical phone may be slower. The shipped ONNX file is precached even when the switch is off. The editable model is not part of the PWA download.

## Decision rule

- A candidate must improve name selections on the held-out cards, not just overall line accuracy. Count newly correct names and previously correct names lost. A tie or a one-card gain in this small sample is not enough to justify a new default.
- Check that gains do not come at the expense of selecting companies or titles, or failing the known-text controls. Date and ID protections, printed name labels, manual edits and structured contact QR precedence remain in effect.
- Check the download and single-thread browser inference cost. Neither GPU training speed nor desktop inference estimates phone latency. Any production use also requires compatible distribution terms.

## Sampling and metrics

The original 720/16 Kaggle split has **three byte-identical overlaps** across partitions. The old classifier numbers are not an independent estimate. The scripts group images across both splits by original stem, SHA-256 and grayscale similarity above 0.85. Transitive matches stay together. This can group unrelated cards that share a template and cannot guarantee every variant is found.

There are 183 visual groups. We keep one representative from each of the 16 original validation groups and 32 seeded additional groups for the test. Another 20 groups supply one image each for checkpoint selection. An additional check found two of the 48 test candidates shared OCR email or phone keys with the other sets. Both were excluded, leaving **46 test cards**. One development card shared contact keys with training; development metrics are not reported as test results. The remaining 115 groups supply 426 byte-distinct training images. The baseline is refit from scratch on their 3,026 OCR lines and the same 131 LICA component lines as before. Production weights are never overwritten.

- **Name selection** checks whether the parsed name matches a line in the annotated name box after case, spacing and punctuation normalization. On 46 test cards, 39 have name boxes and 34 have a matching nonempty OCR line. These are region labels, not transcripts. A wrong spelling may still match, and selecting one line of a multi-line name can count. This is not a measure of whole-contact accuracy. Company and title use the same rule.
- **Line labels** include all 459 test lines. The target is the annotation covering the greatest share above half the OCR line area, or “other”. Both detector variants use a score threshold of 0.25 and require over half the line area to be covered. The best score × coverage selects the box. The boxes-only variant replaces the probabilities for the existing parser. The hybrid uses this strength as the weight of the box label, leaving unmatched text scores alone.
- **Exact controls** use 24 fictional cards (six people, four layouts). Require all five normalized fields: name, company, job title, phone and email. They use actual OCR with no contact QR overrides. They probe regressions, not natural-world accuracy.
- **Timing** includes preprocessing an already decoded image, detection, box decoding and suppression. Runs use the app’s own ONNX Runtime Web with one WASM thread in offline Chromium, excluding the first three warm-ups and initialization. Scores use the same weight-only 8-bit exports as the timing runs. Inference itself uses float operations.

## Modify the shipped model

`models/fields/trainable.npz` contains 499 numeric tensors from the selected checkpoint, without Python pickles, original filenames or optimizer state. [The architecture](https://github.com/ultralytics/ultralytics/blob/v8.4.33/ultralytics/cfg/models/11/yolo11.yaml) comes from the pinned Ultralytics package. To reconstruct the trainable model, use `restore()` in `tests/export-yolo.py` with `yolo11n` and the supplied state. To regenerate the browser export, use this command in the environment below:

```sh
python tests/export-yolo.py --restore yolo11n models/fields/trainable.npz
```

The result is `.cache/yolo-compare/yolo11n-restored.onnx`. Copy it to `models/fields/fields.onnx` and rebuild the site. Export metadata can differ across runs. Reconstructing from the included state produced identical output tensors to the original exported checkpoint on a fixed random input.

## Reproduce locally

Do not use real customer scans. Prepare the public Kaggle data, OCR files and LICA layouts as described in [the evaluation notes](EVALUATION.md#reproduce-local-training-optional). The browser benchmark also requires a production build and Chromium. All checkpoints, derived images, cached text and experiment outputs belong under the ignored `.cache` directory. The repository includes the training scripts, selected numeric state and production ONNX file, not raw checkpoints or card images from these datasets.

The comparison used Python 3.12, Ultralytics 8.4.33, PyTorch 2.8.0 with CUDA 12.8, torchvision 0.23.0, NumPy 2.2.6, OpenCV 4.12.0.88, ONNX 1.20.1, onnxslim 0.1.90 and ONNX Runtime 1.24.4 for export. Use a separate environment and an NVIDIA GPU. The browser test uses the project’s own ONNX Runtime Web package.

```sh
npm ci
npm run build
npx playwright install chromium --only-shell
python tests/prepare-yolo.py
python tests/yolo-split.py
```

Place the two official [Ultralytics release](https://github.com/ultralytics/assets/releases/tag/v8.4.0) weights in `.cache/yolo-compare/` and verify their SHA-256 hashes before loading. Use only trusted checkpoints.

| File | SHA-256 |
| --- | --- |
| [yolo11n.pt](https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo11n.pt) | `0ebbc80d4a7680d14987a577cd21342b65ecfd94632bd9a8da63ae6417644ee1` |
| [yolo26n.pt](https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt) | `9b09cc8bf347f0fc8a5f7657480587f25db09b34bf33b0652110fb03a8ad4fef` |

```sh
python tests/train-yolo.py yolo11n
python tests/train-yolo.py yolo26n
python tests/export-yolo.py yolo11n yolo26n
node tests/yolo-browser.js controls yolo11n yolo26n
node tests/compare-fields.js yolo11n yolo26n
```

Use a fresh experiment directory for repeat runs. The training scripts use 384 px inputs, batch 8, AdamW, seed 9 and up to 32 epochs. Checkpoints are selected on the validation images, never on the held-out cards. Letterboxing is reversed when assigning predictions to the original OCR lines. To keep browser inference private, the local harness loads the application on loopback and disconnects Chromium from the network before passing in card pixels and model bytes.

Review [Ultralytics licensing](https://www.ultralytics.com/license) before using the models in an app. This project uses the AGPL-3.0 license; third-party components retain their original terms.
