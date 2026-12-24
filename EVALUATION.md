# Cardflow: evaluation and training notes

## What is trained

Cardflow uses [Indra Tiny v1](https://huggingface.co/datalab-to/indra-tiny/tree/v1) detector, recognizer and orientation weights unchanged, with browser-side preprocessing and CTC decoding based on [Indra](https://github.com/datalab-to/indra). The field model is a **separate** eight-way regularized linear classifier (seven fields plus other). It uses line geometry, word and digit patterns, domain overlap and role/company hints, not memorized names. The model is roughly 2 KB. Rules extract numbers, emails and domains, combine predictions with contact-like text, and give structured QR data priority. This is not fine-tuning the Indra character recognizer.

Research included [CardSnaply](https://github.com/ersamirdhakal/CardSnaply) for local contact storage and QR, [Scanner](https://github.com/MeredyddKJones/scanner) for batch camera workflows, and [doc-scanner](https://github.com/quannqit/doc-scanner) for edge geometry. Cardflow uses the last library plus its own multi-region selection and tracking. [Donut Bizcard](https://huggingface.co/AzironaZack/donut-base-bizcard_7) and [LayoutLMv2 business card](https://huggingface.co/annamalai-s/business_card_token_layoutlmv2_geons) each have over 800 MB of model weights; the latter is token classification, not an OCR replacement. No comparable accuracy benchmark was found for those checkpoints. No claim of comparative accuracy is made.

## Data

- [Business_card_dataset](https://www.kaggle.com/datasets/thitenguyen/business-card-dataset), LAM DUY, v1, Apache-2.0. The supplied archive SHA-256 `45cf2f19fafdc795efb5c84680ef859e1f38357a3f4486ecc4653b6a1fb43287` matched the Kaggle download. Only one copy was counted. Browser OCR produced 5,803 training lines from the 720 training images, including augmented variants. The 16 validation images were not used for training. Labels are COCO rectangles, not contact transcripts. An OCR line gets the label of the box covering the largest share above 50%, else `other`. Images are used as supplied, with no geometric preprocessing changing annotation coordinates.
- [LICA](https://huggingface.co/datasets/lica-world/lica-dataset), Lica World, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). All 28 business-card layouts in this public mixed-design sample supplied 131 additional manually tagged component lines. They were used for training, not as a test set. Counts include decorative text and both sides of templates. Text boxes were converted into approximate line geometry. No templates or images are bundled in the PWA.
- [Doctor Business card](https://www.kaggle.com/datasets/swastika3647/doctor-business-card), Swastika3647, CC0. This is a six-page PDF, not a labeled contact table. A separate spot check used ten manually bounded crops from the first page. It was not included in training.

## Real-card training sprint (1.8.0)

A private local dataset was built from 56 phone photos and four phone videos. It was used to retrain the card segmentation model, add a front/back side classifier and rebuild field extraction. Raw images, contact text, crops, labels and evaluation values stay in `.cache/card-training/`, which is gitignored; this section reports aggregate counts and neutral IDs only.

### Local dataset

| Item | Count |
| --- | ---: |
| Photos / videos processed | 56 / 4 |
| Sources (photos + selected video frames) | 291 |
| Card instances | 437 |
| Unique card sides | 399 (69 photo, 330 video) |
| Complete sides | 329 |
| Sides flagged clipped, occluded or fragment | 70 |
| Verified front/back sides | 195 (138 front, 57 back, 2 unknown) from 156 cards |
| Clean train-only sides | 180 (plus 17 optional low-resolution single-card sides) |
| Front/back card groups in video | 31, extended by visual review to 195 sides |
| Cards with a manual count target | 21 cards in `144822`, 8 in `144634`, 1 in each single-card scene |
| Verified geometry scenes / instances | 21 / 56; holdout subset 14 scenes / 44 cards, exact-geometry subset 13 scenes / 23 cards |
| Clean card-free desk frames | 86 |
| Holdout sides / training sides | 103 / 296, with 0 leaked side IDs and 0 leaked instances |

Each side has a rectified crop, quality flags, source IDs and geometry provenance. For the final evaluation, `144822` was re-annotated with 21 manual rotated quads and occlusion-cut visible polygons, and `144634` with eight refined quads showing only image-border clipping; the old axis-aligned boxes are kept for comparison. The 144822 masks are manual estimates with about 10-25 px corner uncertainty, so they are scored with tolerance and count-level checks as well as the standard mask metric. A precision-first ORB plus homography and aligned grayscale NCC pass merged 25 multi-source sides and flagged 25 ambiguous pairs for review. Video sides use stable `side-0070` to `side-0399` IDs. They are noisier than photo sides: the 15-minute handheld video contains dense piles, hands and rough whole-frame boxes, so training used a clean subset rather than every crop. The holdout covers 26 photos, including the dense first-session scenes and the photos sharing sides with `144822`/`144634`/`144534`/`144655`/`150803`, plus all of video `151012`; the train pool is the remaining 30 photos and videos `151307`/`153156`/`153505`. The earlier 36/363 split did not treat `151012` frames as holdout and was corrected before the 1.8 evaluation; `151012` was never in a real training split.

EATEN supplied a synthetic Chinese-card training and evaluation pool: all 200,000 annotations were mapped to Cardflow fields, a 10,000-card subset was extracted with 10,000 sprites and 1.17 million line labels, and a 200-card end-to-end extraction check was run. The EATEN repository has no explicit licence file. Its images, text and derived weights therefore stay local under `.cache/card-training/` and are not redistributed; the shipped models use the user's own cards, public training data already credited in the app and synthetic renders.

For the 1.8 fine-tune the clean split used 171 train-only real sides (29 photo and 142 clean video; no holdout side), 30 validation sides and 36 photo holdout sides, plus EATEN train sprites, 129 real/synthetic backgrounds and synthetic card scenes. Video `151012` and its 67 sides were also held out and were not used in training. The YOLO set held 1,047 training images and 320 validation images. No holdout side or holdout scene was used as a training sprite. The audit below separates holdout scenes from seven verified scenes whose sides were in the training pool.

### All-card capture

**Auto detect** now finds every card it can separate in an upload or camera pass, including overlapping cards.

- Upload runs a full-frame pass and a CLAHE contrast pass at confidence 0.40. A 3x3 tile pass is kept only as a fallback when both find nothing, or inside **Layout → Overlap** review. The decoder caps a photo at 32 cards and a camera batch at 16.
- For overlapping cards, each card's crop uses its own visible mask; covered pixels are filled white and the front card is not read twice. Edge and whole-frame fallbacks remain for very large or cropped cards.
- **Layout → Overlap** still reviews each crop before saving. Its review grid handles 6 to 30 crops without horizontal overflow at 320 to 1440 pixels.
- The camera uses a light live pass for quads and a capture-time full scan for cleaned masks. The live path falls back to CLAHE on empty passes and to edges every third empty frame; the capture scan adds 2x2 tiles when tracked cards are small.
- The capture gate uses two consecutive frames and 180 ms instead of three frames and 270 ms, with a 40 px or 6% corner tolerance. On a dense pile, the capture scan saves all clean cards it finds, not only the card that triggered the gate. Scan-only history entries suppress recapture while a card stays in frame.
- The camera asks the browser for an aspect ratio that matches the viewfinder. This matters for portrait phone streams: the desktop viewfinder shows only the middle band of a portrait stream unless the camera matches it. A card outside the visible viewfinder is not scanned; this is a framing limit, not a detector fallback.

Real-photo results with the shipped 1.8 model and `full+CLAHE` at confidence 0.40 are mixed and deliberately reported as such:

| Scene | Manual target | 1.8 result | Notes |
| --- | ---: | ---: | --- |
| `144634` | 7 cards plus a dark fragment | 9 saved: 8 target cards plus 1 clothing false positive | All 8 including the clipped cards, dark card and blue card are cropped; OCR on the dark and glossy cards is still weak |
| `144822` | 21 cards (manual rotated quads; occlusion-cut visible polygons) | 17 detections | 10 match by centre count, 5 match the visible polygons; false positives are clothing, keyboard edge and 2-3 fragments; 11 cards missed in the pile |
| `144534` | 1 | 2 saved: target plus a top-left stack strip | The target card is complete and clean |
| `144655` | 1 | 1 | Low-contrast card found with CLAHE |
| `150803` | 1 | 1 | Portrait card found; stored text is rotated |
| `144536` | 2 | 1 | Misses `side-0043` |

The old model found 5 of 7 cards on `144634`, 23 boxes on `144822` with several keyboard and clothing false positives, and 0 on `144534`, `144655` and `150803` before the edge and contrast fallbacks. The shipped model improves recall on the exact cards but still misses about half of a dense 21-card pile and adds a few clothing/keyboard false positives. 3x3 tiles and flip TTA were rejected for the default path because they lowered precision more than they added cards (see the segmentation section).

`node tests/multi-card.js` covers three separate cards, overlapping cards, a low-contrast white card, six cards with six correct names, a camera batch of three with no duplicates while held, a second batch without duplicates, overlap review select-all and no overflow from 320 to 1440 pixels. `node tests/regions.js`, `tests/sides.js` and `tests/browser.js` cover the older single-card, paired-side and offline flows. `tests/camera-replay.js` feeds a fictional overlap scene through a MediaStream.

### Field extraction and Japanese

Forty-two photo sides with verified contact labels were evaluated before and after the 1.8 parser, country inference, orientation work and OCR routing. All 42 are front sides; the expanded 399-side video set is labelled separately and is not part of this field score.

| Metric on 42 verified fronts | 1.7.5 | 1.8.0 parser | 1.8.0 plus OCRv6 fallback |
| --- | ---: | ---: | ---: |
| Exact full contact | 3/42 (7.1%) | 19/42 (45.2%) | 21/42 (50.0%) |
| Exact full contact without address | 5/42 (11.9%) | 23/42 (54.8%) | 26/42 (61.9%) |
| Name F1 (TP) | .725 (29) | .786 (33) | .833 (35) |
| Title F1 (TP) | .675 (26) | .911 (36) | .927 (38) |
| Company F1 (TP) | .364 (14) | .763 (29) | .789 (30) |
| Phone F1 (TP) | .721 (44/57) | .920 (52/57) | .956 (54/57) |
| Email F1 (TP) | .916 (38) | .952 (40) | .941 (40) |
| Website F1 (TP) | .828 (24) | .828 (24) | .833 (25) |
| Address F1 (TP) | .348 (12) | .725 (25) | .714 (25) |
| Notes F1 (TP) | 0 | .602 (37/69) | .661 (40/69) |

The 1.7.5 phone count includes four fax numbers; 1.8 moves fax out of Phone into Notes and relabels those four sides, so both columns are measured on the 57 phone numbers. Exact full contact rose from 3/42 to 19/42 and to 21/42 with the OCR fallback; without address it reaches 26/42. The offline audit candidate scored 22/42 full in Python; the one-contact difference in the browser comes from canvas resampling on four hard lines, and is reported as integrated, not as the best offline number.

The largest gains came from a rewritten line parser, a country inference module for local phone formats, a stricter visual layout guard, an alternate-rotation fallback and a faster multilingual router. Orientation accuracy went from 40/42 to 42/42. Before the fallback, `side-0004` was read at 90 degrees and yielded one line; it now yields 14 lines. `side-0034` went from two lines at -12 degrees to four lines at 168 degrees. Both remain limited by OCR glyph quality, not rotation. Fax labels are now removed from Phone and kept as `FAX` entries in Notes; a composite CJK heading splits its role into Title and its credentials into Notes; notes improved from 0 to 37/69. The visual guard only fills a Name, Company or Title the parser left empty; on the final parser it lost no fields and fixed one more contact without address.

**PP-OCRv6 small fallback.** A gated PP-OCRv6 small recognizer (21.2 MB FP32 ONNX, 5.2M parameters, Apache-2.0, 50 languages including Japanese) is loaded on demand after the shipped reader. It is used only when a non-Hangul line has confidence below 0.88 and the new reading is at least 0.03 more confident; if a card has at least three low-confidence lines or mean confidence below 0.85, all its non-Hangul lines are eligible. On the 42 sides the offline audit replaced 38 of 404 lines across 12 sides and gained 14 field true positives with no losses. In the browser integration the reader changes text on 11 sides, gains two exact full contacts and three without address, and raises field true positives on name, title, company, phone, website and notes with no losses. Final per-field F1: name .833, title .927, company .789, phone .956, email .941, website .833, address .714 and notes .661. Korean-Hangul lines are never replaced; the Korean reader stays. All-lines PP-OCRv6, replacing Indra, or using PP-OCRv5 Japanese for Latin lines all lost fields in tests. Browser WASM timing was about 30-60 ms per triggered line plus 0.5-1 s model load and init; average added cost across the 42 sides is about 0.23 s per side, with the worst card about 2.3 s. The recognizer payload rises from 9.63 MB to 30.79 MB. The 42-side sample is small, so this is a measured fallback, not a universal OCR replacement.

Preprocessing sweeps on the OCR-limited sides did not produce a safe default change. For `side-0004` (silver embossed text on blue), the red channel read better fragments and ran faster, but no variant recovered complete fields; `side-0034` did not improve with rotation, upscaling or CLAHE; `side-0009`, `side-0032` and `side-0037` are dominated by confidently wrong glyphs. A red-channel retry for blue/silver cards is a future low-confidence experiment, not shipped.

Japanese horizontal print is read with PP-OCRv5 Mobile, lazily cached with the Chinese and Korean readers. A Japanese fixture checks company, title, name, phone and postal address; Japanese postcode marks misread as `テ` or `亍` are repaired to `〒`, and postal codes are no longer mistaken for phone numbers. On the three Japanese photo sides, phone, email, name and company recall reached 3/3, title 2/3 and address 1/3 before the OCRv6 fallback; no-address Japanese exactness rises from 1 to 2 with it. Traditional Chinese remains limited, and vertical print, handwriting and other scripts are not reliable.

The EATEN CJK-only line classifier reached 0.799 macro F1 on EATEN test OCR lines but destroyed Latin accuracy when used alone (Kaggle valid 0.342 macro F1, LICA 0.325). On 39 labelled real CJK lines, the production weights scored 23 correct versus 15 for the EATEN candidate; routing only the CJK lines therefore did not improve any of the 42 extracts. No EATEN field weights shipped. The EATEN corpus was used for segmentation training; its field results shaped the fax and notes work instead.

### Front and back side classifier

A small on-device classifier labels a likely front or back side. It reads 18 visual statistics from a 64x40 thumbnail (luminance, saturation, edge density, ink layout, aspect ratio, crop size) and, when OCR has run, 13 OCR-derived features. It uses no contact values and runs in a few milliseconds. Capture expanded the human-verified labels to 195 sides (138 front, 57 back, plus 2 unknown); after five duplicate frames were removed, 190 sides from 156 cards remained (136 front, 54 back). The evaluation is grouped by card:

| Method | Card-grouped test sides | Leave-one-card-out | Cross-validation |
| --- | ---: | ---: | ---: |
| Visual only, 18 features | 47/60 (78.3%) | 70.5% | 70.5% |
| OCR only, 13 features | 53/60 (88.3%) | 83.7% | 84.2% |
| OCR plus visual, 31 features | 53/60 (88.3%) | 83.2% | 82.6% |
| Visual first, OCR refinement | - | - | 82.6% |

The earlier 99-side model scored 92.1% on its smaller test split and 81.8% leave-one-card-out. The larger, more diverse and corrected label set gives the lower, more honest numbers above. The app ships the visual model before OCR and refines it after OCR when identity or contact evidence exists; it also stores a `sideSource`. Review shows **Likely front side** or **Likely back side**, and a back-only row gets a **Back** tag. It is a suggestion, not a verified label: probabilities sit near 0.5, the classifier does not abstain, backs come mainly from one video, photo sides are mostly fronts, and some sides were relabelled after review. OCR-only features inherit OCR coverage and fail on non-text backs. Keep the rule and user review as the fallback; the side label never changes which fields are read.

### Camera replay and latency

Four supplied videos are portrait 1080x1920. A synthetic camera replay test (`tests/camera-replay.js`) feeds a fictional overlap scene through a MediaStream. With the shipped 1.8 model and OCRv6 fallback it measured p50 275 ms and p95 413 ms per live analysis, 3.17 analyses per second, first capture at 1.66 s, three rows saved, and no recapture while held for 9.5 s. The synthetic overlap crops retained their own colours (blue contamination 0.001, red 0.000). The same test on the 1.7-style build passed at p50 382 ms, p95 628 ms, 2.38 analyses per second and first capture at 2.48 s.

The light live split cut worker time by about 18%, and the faster multilingual OCR path removed most of the end-to-end lag. Keeping 1024 px working resolution preserved recall; exports of old weights at 320 or 256 px were faster but lost most cards, so they were not shipped. The capture gate now uses two frames and 180 ms, and the capture scan saves every clean card it finds; on the replayed `151012` pile this raised saved rows from 3 (old model/build) to 13. Single close-ups remain fragile: `153156`, `153505` and `151307-e2` still saved 0 rows in the real-video replay, even though direct worker tests found the card on selected frames (`153156` at the mid-sequence card, `153505` at 1.5 s, `151307-e2` on several pile frames). The replay skipped 54 and 99 frames in two windows while the worker and OCR queue ran, cards were held briefly or sat at the viewfinder edge, and the 720x1280 replay stream is lower contrast than the photos. The upload path recovered sides from all four videos. The retrained model, 2-frame gate and capture-all logic are real gains for dense scenes; low-contrast single-card live capture is improved but not solved.

A framing limit remains: desktop viewfinders are landscape, so a raw portrait stream shows only the middle band (about 43% of video height unless the camera honours the aspect hint). The app requests a matching aspect ratio; a card outside the visible preview is not scanned. Quality-aware best-frame selection and a native 320 px live model remain future work; both need real-device testing.

### Segmentation fine-tune

The GPU was unavailable at the start of the sprint (a full-chip reset with no passwordless recovery), and CPU fine-tuning was measured as unviable: 80 iterations at 256 px on 320 images took 10-12 minutes on a loaded 16-core host, with workers forced to zero and 13-60 minutes per epoch projected. After the machine was rebooted, the RTX 2050 4 GB came back and the prepared pipeline ran.

YOLO11n-seg was fine-tuned from the earlier refit checkpoint at 384 px, batch 12, AdamW, learning rate 6e-4, cosine schedule, flips, scale, translation and HSV variation, with mosaic and copy-paste off. The controlled 12-epoch runs used 171 clean train-only real sides, synthetic composites on real desk backgrounds, synthetic anchor scenes and, in the EATEN variants, EATEN train sprites. A final all-data run used 1,708 training images: 1,264 composites (193 expanded real train sides including all clean train sides, EATEN sprites, real and synthetic desks), 288 synthetic anchor and clutter images, 21 real photo repeats and 135 hard-negative crops mined from train-only sources, with 458 validation images. No holdout side or scene was used for training or selection; the refined holdout has 14 scenes and 44 cards, of which 13 scenes and 23 cards have exact geometry (no approximate 144822 boxes).

| Run | Data and schedule | 14-scene holdout: mAP50 / mAP50-95 / P / R / exact scenes | 13-scene exact: mAP50 / R / exact | Manual 5 scenes exact |
| --- | --- | ---: | ---: | ---: |
| 1.7.5 production | Synthetic only, 384 px | 0.129 / 0.081 / 0.529 / 0.204 / 0.29 | 0.396 / 0.391 / 0.31 | 0.20 |
| e12, shipped 1.8.0 | 1,047 images, 12 epochs, EATEN included | 0.575 / 0.369 / 0.675 / 0.614 / 0.71 | 0.951 / 0.957 / 0.77 | 0.60 |
| e12-clean (no EATEN) | 867 images, 12 epochs | 0.569 / 0.323 / 0.675 / 0.614 / 0.64 | 0.907 / 0.913 / 0.69 | 0.40 |
| e12-clean22 | 22 epochs, same data | 0.588 / 0.392 / 0.636 / 0.636 / 0.57 | 0.947 / 0.957 / 0.62 | Not run |
| ext-clean | 1,068 images, best epoch 17, 135 hard negatives | 0.501 / 0.319 / 0.641 / 0.568 / 0.86 | 0.911 / 0.913 / 0.92 | 0.80 |
| ext-eaten | 1,328 images, 6 epochs, EATEN and hard negatives | 0.568 / 0.350 / 0.730 / 0.614 / 0.79 | 0.949 / 0.957 / 0.85 | 0.60 |
| all-data e22 | 1,708 images, 22 epochs, 135 hard negatives and EATEN | 0.556 / 0.339 / 0.711 / 0.614 / 0.71 | 0.947 / 0.957 / 0.77 | 0.60 |
| e12 + all-data soup (e18) | Weight average of e12 and all-data e18 | 0.588 / 0.365 / 0.675 / 0.614 / 0.71 | 0.951 / 0.957 / 0.77 | 0.60 |

The controlled 12-epoch comparison (e12 versus e12-clean) attributes +0.054 mAP50, +0.045 recall and +0.07 scene exactness on the earlier 14-scene holdout to EATEN, with a smaller +0.044 recall and +0.08 exactness on the refined set. Hard-negative training raised precision and scene exactness for the clean model but suppressed recall on dense piles and on the second card of `144536`; clean22 overfit.

A final all-data run used every non-holdout source: 1,708 training images including 1,264 composites, 135 hard-negative crops, all clean real sides and more EATEN sprites. It reached 0.556 mAP50 and 0.614 recall on the refined holdout, with 0.71 exact scenes; a 0.5 weight average with e12 ("soup") reached 0.588 mAP50 but 0.365 mAP50-95 and 0.71 exact scenes, with one more false positive than e12 on the exact set and the same 27 true cards on the 14-scene holdout. All-data and soup were therefore effectively tied with e12: the soup gained 0.013 mAP50 and lost 0.004 mAP50-95, while e12 kept the better precision and mAP50-95 on the exact set. The 22-epoch, extended and soup variants were not shipped; e12 was kept as the best validated balance of precision, exactness, dense-pile recall and tested app behaviour. No 512 px or native 320 px model was trained in the timebox; 320 and 256 exports of the old weights lost recall badly and were rejected.

Per-scene on the refined holdout, the shipped model saves `144634` at 8 of 8 target cards plus one clothing false positive, `144534`, `144655` and `150803` at 1/1, `144536` at 1/2 (misses `side-0043`) and `144822` at 16 detections against 21 manual cards: 10 match by centre count, 5 match the occlusion-cut visible polygons, and 6 are false positives (clothing, keyboard edge and fragments). Dense-pile recall remains the main weakness; no model reached half of `144822`.

The old 3x3 tiled upload preset and flip TTA were calibrated for the old model and over-detect with the fine-tuned one: e12 holdout full+CLAHE gives P 0.800 and exact 0.71, flip TTA 0.674/0.64, 3x3 tiles 0.418/0.21. The 1.8 app therefore uses full plain plus CLAHE at confidence 0.40 by default, keeps 2x2 tiles only for small-card capture and fallback, and uses no flip TTA. A tile-only confidence of base+0.15 reduced false positives from 19 to 14 on `144822` at the cost of one true card; it is not the default. Browser ORT Web (WASM, one thread, loaded shared machine) measured e12 at 418 ms median, 450 ms p95 and 371 ms minimum per 384 view, comparable to or faster than the old model; the app still measured about 1-2 s of end-to-end upload work once OCR is included.

The packaged `models/segments/trainable.npz` and `cards.onnx` are the e12 weights. The training scripts, composites, private photos/video frames and labels stay in `.cache/card-training/`. EATEN's repository has no explicit licence file; the dataset was supplied by the user, who chose to ship the EATEN-trained weights after seeing the measured trade-off. No EATEN images or text are distributed in the app. A licence-clean no-EATEN checkpoint is kept locally (`export-ft-noeaten`) for a future swap if clearance is needed.

### Reproduce locally

The [literature review and engineering notes](docs/CARD-TRAINING-RESEARCH.md) collect the papers, vendor benchmarks and experiment ideas behind these choices. The private scripts live in `.cache/card-training/scripts/` (`capture`, `fields`, `train`, `eaten`, `stream`, `helper-video`). `node tests/multi-card.js` and `node tests/camera-replay.js` are self-contained browser regressions using fictional cards. `npm test` runs 75 unit tests covering the parser, country inference, side classifier, OCR fallback policy and existing field cases. The real-card dataset, labels, crops and evaluation JSON stay local and are not part of the repository or the deployed site.

## 1.9.0 improvement sprint

This sprint started from the 1.8.0 release and asked what current literature says would make the biggest difference. The review is in [docs/CARD-TRAINING-RESEARCH.md](docs/CARD-TRAINING-RESEARCH.md) (430 lines, 140 sources, section 10). The short version: higher effective resolution and better views now matter more than another same-lineage model soup; dense and occluded cards need resolution-first training, calibrated views and cleaner training labels; hard OCR errors need field-level evidence, not a wholesale new engine; and intermittent live detections need a wider gate and a stronger fallback model.

### Segmentation: best model and deployment config

No trained candidate beat e12 on the clean holdout, so the shipped weights are unchanged (`cards.onnx`, e12, `74081fb9...`). The gains come from resolution, confidence calibration and per-mode model use.

| Configuration | 14-scene holdout (44 cards), strict mask scores | Tolerant count match | 144822 count match | 144634 |
| --- | --- | --- | --- | --- |
| 1.8.0: e12-384, accept 0.40, single threshold | mAP50 .575, mAP50-95 .369, P .675, R .614, exact .71 | not measured | 10 TP / 6 FP / 11 FN | 9 pred, 8 TP + 1 FP |
| **1.9.0: e12-384, decode base .30, accept .35** | **mAP50 .600, mAP50-95 .372, P .667-.700, R .636, exact .714** | **36 TP / 6 FP / 8 FN** | **15 TP / 4 FP / 6 FN (app)** | **9, 8 TP + 1 FP** |
| e12-at-512, accept .45 | mAP50 .540, mAP50-95 .344, P .628, R .614, exact .714 | 36 TP / 7 FP / 8 FN | 14 TP / 3 FP / 7 FN | 8, 0 FP |
| ft-v3-512 (2,379 images incl. dense pack and hard negatives) | mAP50 .502, mAP50-95 .322, P .793, R .523 | 25 TP / 4 FP / 19 FN | 6 TP / 3 FP / 15 FN | 7, 1 FP |
| ft-densefix-e12 (4 verified dense frames, 56% negatives) | mAP50 .550, mAP50-95 .333, P .703, R .591 | 33 TP / 4 FP / 11 FN | 12 TP / 1 FP / 9 FN | 8, 2 FP |
| e12 + v3-512 soup | mAP50 .537, mAP50-95 .362, P .781, R .568 | 31 TP / 1 FP / 13 FN | 9 TP / 0 FP / 12 FN | 8, 0 FP |

Decoding at 0.30 and accepting clusters at 0.35 recovers weak-view fragments that a fixed 0.40 cut misses, raising dense count recall without changing weights. It also raises strict mAP and recall on the holdout. The 1.9.0 real-photo counts are: `144634` 8 target cards plus one clothing FP, `144822` 18 saved detections: 15 true cards plus 4 FPs (clothing, keyboard edge, fragments) and 6 missed, `144534` the target plus a stack-strip FP, `144655` 1, `150803` 1, `144536` 1 (still misses `side-0043`).

The trained-512, dense-fix and soup candidates were rejected: adding rough dense labels and a high negative ratio suppressed real recall even though composite validation rose. The verified 151307 dense frames (4 frames, 47 cards) are good labels but need a balanced future mix. YOLO11s, YOLO26, 640/960 input and a native 320 live model were not trained in this timebox; the literature review ranks them as the next resolution and capacity experiments.

The e12-at-512 export (`fe58379b...`) is used as the live fallback when the 384 primary finds nothing, because 512 finds low-contrast close-ups that 384 misses in the 720p band. Capture scans default to e12-384 so overlap masks remain reliable (a 512 capture scan gave a garbled rear crop on the synthetic camera pair); an empty 384 capture scan is retried with 512, and a tracked card with no capture mask is cut from its live quad. Quiet browser ORT Web medians: 384 at 210 ms (p95 229, init 542 ms); 512 at 401 ms (p95 446, init 703 ms).

### Fields: parser improvements and the OCR ensemble that was not shipped

The parser pass raised exact full contact again, from 21/42 to **23/42 (54.8%)**, and exact without address from 26/42 to **28/42 (66.7%)**. It also raised notes completeness from 40 to **51/69 lines** and improved several fields:

| Field | 1.8.0 F1 | 1.9.0 F1 | 1.9.0 TP |
| --- | ---: | ---: | ---: |
| Name | .833 | .833 | 35 |
| Title | .927 | **.951** | 39 |
| Company | .789 | **.811** | 30 |
| Phone | .956 | **.964** | 54/57 |
| Email | .941 | .941 | 40 |
| Website | .833 | **.847** | 25 |
| Address | .714 | **.743** | 26 |
| Notes | .661 | **.723** | 51/69 |

Parser changes: honorifics and stacked single-word headings in notes; second CJK role lines, CJK divisions and leftover organisation/department/credential/tagline lines rescued into notes; legal-form headings excluded from name candidates; two-letter logo fragments excluded from company; a brand word taken from the email domain or website prepended to a separate legal-form company line; `T 100-0005` repaired to `〒100-0005`; ABN and registration spaced digits routed to notes instead of Phone; `PO BOX` plus state/postcode address joins; `e.mail` site filter. Exact contacts now include sides 0001, 0005, 0006, 0007, 0008, 0010, 0014, 0016, 0017, 0018, 0019, 0020, 0022, 0024, 0025, 0027, 0028, 0029, 0031, 0032, 0033, 0036 and 0042.

A field-level OCR ensemble was prototyped but **not shipped**. Evidence is strong: the negated pass on `side-0004` recovers the title, correct email, full address, company and name fragments that parse to `Alex J Bugg`; `side-0002` needs v6s-all's correct street and city words; `side-0009` and `side-0037` gain title, phone, website, email and address from neg/up2/v6s-all. The prototype's trigger set was 7 cards, with an estimated exact-contact potential of 26/42. However, alternate passes took 10-150 s per triggered card under shared load (`side-0004` hit the 45 s worker timeout) because it ran multiple full OCR passes, and wholesale v6s-all regressed company, notes and Korean. That is not acceptable in the current reader; the prototype and merge rules are preserved under `.cache/card-training/fields/prototype/` with a recommendation to narrow triggers to five cards, run alternates in parallel with a 12 s budget, and validate before enabling.

The remaining parser-only gaps are the OCR-limited `side-0004`, `0002`, `0009`, `0037`, `0034`, `0013`, `0011`/`0012`, `0005` and `0026`. Japanese `0004`/`0009` address OCR still needs the alt pass. All are listed in `fields/report.md`.

### Live capture and gate changes

The live gate was widened to a 56 px or 12% corner tolerance, 0.62 signature drift and a candidate that survives gaps up to 400 ms; a 1100 ms window is used. Empty live ticks run CLAHE every second tick, and when the 384 primary returns nothing the monitor retries with the 512 model. Capture scans stay on 384; an empty 384 capture scan is retried with 512, and a tracked card without a capture mask is cut from its live quad, which is how the 153505 close-up is saved. A band probe with 512 found 1-2 cards on 153156 frames (f_0000, f_0060, f_0130, f_0200), 1 on 153505 f_0015 and 3 on 151307-e2 f_0050; the 384 primary found many of the same frames but missed the low-contrast close-ups.

Real-video replay on the final build, with all training and evaluation jobs stopped and load about 4-12: `153156` saved 6 rows (at 7.1, 15.2, 17.8, 20.8, 21.7 and 22.6 s; the clip has five distinct sides, so one row is an extra), `153505` saved 1 at 3.0 s, `151307-e2` saved 6 rows, and `151012-pile` saved 59 rows across the 10 s window with 47 still in the OCR queue. On 1.8.0 the same four windows saved 0, 0, 0 and 13 rows. The 151012 count includes duplicates and fragments from several views of a moving pile; the app still marks matching contacts, and a per-batch cap or stronger duplicate merge is the next tuning step. The 153156 and 153505 gains come from the wider gate plus the 512 fallback/capture path; the 151307-e2 gain comes from the wider tolerance and the capture-all scan.

The synthetic camera-replay test passes on the final build: p50 179 ms, p95 282 ms, 4.79 analyses per second, first capture at 1.07 s, three rows, and no recapture over 9.5 s; overlap crops kept blue contamination 0.001 and red 0.000. The remaining live limit is close-up cards on pale desks: the 512 fallback is slower, the card must remain in view across at least two detections, and frames can be skipped while OCR runs. A conservative high-confidence single-detection path and a native 320 model are the next steps.

### App and tests

The app now supports 320, 384 and 512 segmentation inputs, separate still/live/capture/fallback models, and two-stage confidence. Both `cards.onnx` (e12 384) and `cards-512.onnx` (e12-at-512) are cached offline. Unit tests cover model-size resolution, confidence helpers and the new parser cases. The final build passes 86 unit tests and the full browser battery: regions, orientation, outputs, languages, browser, sides, visual, overlap, multi-card, camera-replay, photo-export, photos, deployment and real-fields.

## 1.9.1: false-positive screen, matching at scale and pile capture

This follow-up asks two questions from the 1.9.0 results: what happens to false-positive masks when more hard-negative and true-card data are added, and how duplicate matching behaves as a library grows. The research review is [section 11](docs/CARD-TRAINING-RESEARCH.md#11-next-look-false-positive-filtering-and-scalable-duplicateentity-resolution) (503 lines, 156 sources).

### False-positive screen

A post-detection screen now runs over each scan's clusters (still, capture and live) using image and mask features computed in the worker. It is backed by training-only data: 30 training photos, 4 verified dense 151307 frames, 84 card-free backgrounds and 185 hard-negative crops (304 clusters total; 51 true cards, 57 false positives and 5 duplicate fragments in the base set, plus the hard-negative crops). The clean 26-photo holdout was used only for evaluation, not for rule tuning.

On the JS-validated holdout run:

| Metric (26 photos) | Before | After |
| --- | ---: | ---: |
| Detection clusters | 54 | 47 |
| Unmatched false positives | 5 | **0** |
| Duplicate fragments | 2 | **0** |
| GT cards covered | 50/56 | 50/56 |
| Missed GT cards | 6 | 6 |

Per photo: `144822` went from 18 to 14 detections while keeping its 15 covered cards (the extra four were clothing, a patterned garment patch and two fragments); `144634` 9 to 8 (clothing); `144534` 2 to 1 (edge-on stack); `150936` 2 to 1 (tiny border clutter); `144536`, `144655`, `150803` and `150841` stayed at one target card each. On the training-only base, 304 clusters became 280; all 24 dropped clusters were non-cards (23 false positives and one duplicate fragment), with 0 of 51 true cards lost. Hard-negative crops lost 17 false positives with no true-card loss.

The shipped rules are deliberately narrow and explainable:

- **Clothing:** dark, low-edge, low-score region (`dark60`, `edge25`, score).
- **Stack:** wide, solid, filled, edge-touching strip at moderate score.
- **Fragment:** tiny, mostly empty, low-score sliver.
- **Tiny border clutter:** small, low-fill, non-solid patch on the frame edge at weak score.
- **Patterned garment:** small, low-fill border patch surrounded by a dark ring at weak score.
- **Unconfirmed fragment:** single-view weak cluster in a busy multi-view scan; disabled in live and low-count scenes so a low-contrast fallback card is never dropped.
- Edge-fallback rectangles are never screened.

A logistic verifier was trained on the same training-only features but is **not enabled**. At 0.9 it lost true cards; at 0.99 it kept all 51 training true cards and dropped 11/62 training false positives, but on the holdout it only removed one false positive that the rules already removed. The optional verifier (`options.qualityModel`) exists for diagnostics and future labelled data. Rules add 21-92 ms per scan (worst case 18 clusters on `144822`); the feature maps cover the whole 768x1024 work image. A half-resolution or bbox-union map is the next latency improvement.

Limits: the patterned and unconfirmed rules rest on one holdout false positive each and are marked lower-confidence; the screen does not split merged pile masks, and 144822 still misses six heavily occluded cards. No real photo or label is distributed; the private dataset and evaluation are under `.cache/card-training/fp/`.

### Matching with more data

`groups()` was rebuilt around explicit evidence, name relations and conflict-aware union instead of exact-key transitive merging. The old version merged any cards sharing a non-generic mailbox, a short list of role mailboxes, or exact name plus phone; with larger libraries, shared mailboxes and office lines chained unrelated people, while OCR name variants stayed split. The new version:

- uses personal email, expanded role/shared-mailbox detection, phone and QR-only evidence blocks; names alone never merge;
- detects dynamic shared mailboxes and shared office lines from distinct-name clusters, and blocks clean merges through them;
- compares names with diacritics, traditional/simplified Chinese, kana, initials, token subsets, OCR truncation/insertion/transposition and CJK/multi-script/localpart aliases, and blocks clearly different names;
- rejects a merge when cross-cluster names conflict, when cards are excluded, when personal emails conflict (except a private-phone OCR bridge), or when titles or companies conflict on phone/role links;
- returns `group.evidence` (`email`, `role-email`, `phone`, `qr`, `name`, with `shared` and `nameVariant` flags) and `group.reasons` for the Matching scans dialog;
- honors `card.matchExclude` as a symmetric hard cannot-link; the dialog's **Not the same** action writes it, Review can clear it with **Allow matching again**, and archives strip internal matching fields.

Pair precision and recall on the private evaluation sets:

| Set | Before | After |
| --- | --- | --- |
| 42 real verified sides (precision anchor) | 42 groups, P 100%, 0 false merges | 42 groups, P 100%, 0 false merges |
| Real sides + rescan/OCR/initial/missing variants (207 cards) | P 100%, R 99.51%, 1 split identity | **P 100%, R 100%** |
| Synthetic stress set (182 cards, shared mailboxes, office lines, colleagues, OCR, CJK, QR, missing fields) | P 49.12%, R 87.50%, 39 false-merge groups, 7 split identities | **P 100%, R 100%** |
| 100 cards | P 83.33%, R 81.40% | **P 100%, R 100%** |
| 500 cards | P 30.97%, R 88.36% | **P 100%, R 100%** |
| 1000 cards | P 29.14%, R 85.22%, 41.45 ms | **P 100%, R 100%, 74.90 ms** |

The synthetic sets are designed to exercise the failure modes, so 100% is a stress result rather than a population estimate. The real anchors are the 42 verified sides (including the shared office line and the cross-script same-name pair, both kept apart) and the real-side variants. Conservative tradeoffs remain: cross-script same-name cards with no shared evidence stay split; nameless cards on shared lines or role mailboxes stay split; two same-name people with different personal emails never merge through phone or role email; weak nicknames such as Ben/Benedict do not merge through a shared mailbox; a job change that replaces both personal email and phone may stay split. More labelled duplicate pairs are the next evaluation step.

### Pile capture and close-ups

An attempted larger capture-memory change was evaluated and **reverted**. On `151012-pile`, 67 rows contained about 30 unique card sides (28-33 by SIFT/RANSAC plus visual review): the same card recurs 5-9 times across batches. Rectified edge-map signatures do not identify moved or rotated cards: verified same-side pairs had a median L1 difference of 1.22 against 1.24 for different cards, so a moved-signature window either missed or suppressed real cards. The aggressive memory cut the pile to 40 rows but lost about seven real sides, reduced `151307-e2` to 3 rows, and caused recaptures during a long hold. It was not shipped.

What did ship: a duplicate-claim fix (two ready tracks resolving to the same clean scan card save it once), and size-aware capture-gate limits for large close-up cards only (over 350 px): wider corner tolerance, drift up to 0.82 and a longer candidate window, while small/medium cards and the hold check are unchanged. On the final idle replay: `153156` saved 6 rows (five distinct sides plus one extra), `153505` saved 2 rows at 2.5 and 3.5 s (one close-up card; improved from 0-1 under load, and the two scans group as one contact), `151307-e2` saved 11 rows (up from 6 in the 1.9.0 replay, recovering more moving-pile cards), and `151012` saved 46 rows (67 in the baseline replay, 59 in an earlier load-affected run) with about 30 unique card sides, so duplicates remain. `153505` is still sensitive to tick alignment during the hand swipe. Contact-level matching, not capture-level signatures, is the right layer for the pile duplicates; a crop-level identity pass (SIFT/ORB or side/contact matching) is the next dedupe step.

On the final 1.9.1 build the browser upload path (e12-384, decode 0.30, accept 0.35, full plain plus CLAHE) saves: `144822` 14 rows covering 15 cards (one cluster spans two overlapping cards), with 0 unmatched false positives or fragments and 6 cards still missed; `144634` 8 (all target cards, no clothing FP); `144534` 1; `150936` 1; `144536`, `144655` and `150803` 1 each. Upload-to-saved took 1.6-1.9 s per photo. All 116 unit tests and the full browser battery pass on this build: regions, orientation, outputs, languages, browser, matching-ui, sides, visual, overlap, multi-card, camera-replay, photo-export, photos, deployment and real-fields. Synthetic camera replay: p50 221 ms, p95 328 ms, 3.99 analyses per second, first capture 1.19 s, three rows and no recapture over 9.5 s. The matching UI test covers reasons, Not the same, reload persistence, archive stripping, Review undo and the collapse message at 320 px.

### Literature and tests

The review's section 11 recommends, in order: a post-hoc proposal verifier with an FP memory bank; containment-aware fragment/merge consolidation; precision-first entity resolution with evidence weights, vetoes and overrides; capture/batch dedup; an ER evaluation harness and user overrides; risk-controlled calibration; and an active-learning loop. 1.9.1 implements the conservative front of (1), the core of (3) and (5), and a limited part of (4). The learned verifier, memory bank, containment-aware consolidation, risk calibration and larger gold sets remain future work.

## 1.10.0: targeted hard-card OCR, dense-recall evaluation and visual duplicate tags

This sprint followed the two gaps left by 1.9.1: hard business cards that stay one field away from exact, and duplicate captures in moving piles. Dense/occluded recall was evaluated first and deliberately not changed. The research review is [section 12](docs/CARD-TRAINING-RESEARCH.md#12-next-steps-denseoccluded-recall-visual-duplicate-identity-and-hard-card-ocr-retry) (603 lines, 171 sources).

### Hard-card OCR retry

A budgeted second pass now runs only when the first read shows a concrete symptom. The trigger is pure JavaScript (under 1 ms): name short/company-like/trailing CJK, title fragment, email/website mismatch, address with `@` or missing postcode, missing contacts. On the 42 verified sides, 5 of 42 triggered (11.9%). Only those cards run alternates: PP-OCRv6 all non-Hangul lines, a negated pass, and a 2x pass when the first read is weak or missing a name/company; passes run in parallel with an 8 s per-pass timeout and the store's existing 45 s timeout is unchanged. The 37 non-triggered sides run no extra OCR and produce identical fields and raw text.

On the 42 verified fronts (same OCR baseline as 1.9.1):

| Metric | 1.9.1 | 1.10.0 |
| --- | ---: | ---: |
| Exact full contact | 23/42 (54.8%) | **28/42 (66.7%)** |
| Exact without address | 28/42 (66.7%) | **31/42 (73.8%)** |
| Name TP / F1 | 35 / .833 | **37 / .881** |
| Title TP / F1 | 39 / .951 | **41 / 1.000** |
| Company TP / F1 | 30 / .811 | **32 / .865** |
| Phone TP / F1 | 54 / .964 | **55 / .973** |
| Email TP / F1 | 40 / .941 | **41 / .965** |
| Website TP / F1 | 25 / .847 | **27 / .915** |
| Address TP / F1 | 26 / .743 | **31 / .886** |
| Notes TP / F1 | 51 / .723 | **54 / .755** |

Newly exact: `0002`, `0004`, `0009`, `0021` and `0037`. All 23 previously exact sides remain exact; field TP never dropped on any of the 42 sides. `0037` now also matches notes exactly. The retry uses field-level validators, not wholesale replacement: address by postcode/state/line evidence, email local-part evidence, website by email domain and one-glyph repair, name repair (`Ale xJBugg` to `Alex J Bugg`, mixed-script `Min Ho Park 박민호` to Latin name plus Korean alias in notes), company only with legal-form evidence, phone only when the primary is empty/invalid, and notes union with Korean/Japanese script names. Hangul lines stay with the Korean recognizer; non-Hangul alternates never replace Hangul.

Latency: normal cards do not run alternates. Measured triggered cards under load were `0002` 4.6 s, `0004` 13.6 s (primary 4.5 s plus negated pass; 12.8 s at lighter load), `0009` 4.4 s, `0021` 1.5 s, `0037` 3.8 s. The 42-side harness took 29 s versus 14 s before with parallel workers; normal-side median was 0.98 s versus 0.73 s baseline (noise, no extra passes). Because the queue is serial, a hard card holds later cards for up to ~14 s; the 45 s store timeout remains safe. Remaining hard sides are `0003`, `0011`, `0012`, `0013`, `0015`, `0023`, `0026`, `0030`, `0034`, `0035`, `0038`, `0039`, `0040`, `0041`; `0034` is still OCR-limited and `0013` was not triggered.

### Dense and occluded recall: evaluated, not changed

The 1.10.0 attempt tested resolution, tiling and wrapper coverage on the clean 14-photo holdout and `144822`/`144536`. The current e12-384 path and the new false-positive screen are kept unchanged because no alternative was clean.

| Policy | Holdout rows / covered / FP / FN | 144822 rows / covered / FP / FN | Other effects | Cost |
| --- | --- | --- | --- | --- |
| **e12-384 (shipped)** | **35 / 34 / 1 / 10** | **14 / 13 / 1 / 8** | `144634` 8/0; `144536` 1/2 | 437 ms worker median |
| e12-512 full+CLAHE | 41 / 37 / 4 / 7 | 18 / 16 / 3 / 5 | `144634` 8/0; `150936` +1 FP; `144534` +1 DUP | 689 ms median, 401 ms/view pure ORT |
| e12-512 accept .50 | 38 / 34 / 3 / 10 | drops real low-score cards | cannot clean FPs by threshold alone | 689 ms |
| e12-512 + 3x3 tiles | 54 / 38 / 7 / 6 (9 DUP) | 24 / 17 / 6 / 4 | `144634` 10 rows (2 DUP); `144534` 4 rows (3 DUP) | 5.5 s on 144822 |
| e12-640 wrapper | 52 / 38 / 13 / 6 (cov_any 44/44) | 25 / 15 / 9 / 6 | `150936` 4 rows/3 FP | worker scan closes the page |
| e12-768 wrapper | 51 / 36 / 12 / 8 (cov_any 42/44) | 24 / 14 / 8 / 7 | `150936` 3 FP | worker scan closes the page |

The high-resolution runs mostly add overlapping or fragment detections, especially the huge right-edge keyboard/garment patch on 144822 and the low-fill fragment on 150936; 640/768 exports are valid and ORT Web warms in about 445 ms, but a worker scan closes the Chromium page, consistent with a prototype/memory blow-up at 160/192 grid resolution. The closest clean recipe, simulated only, is 512 plus three dense-only false-positive rules (large low-score background, tiny low-fill near-edge patch, fragment score<0.65): 144822 would be 17 rows / 16 covered / 1 unmatched FP / 4 FN, exact-13 and manual-5 with 0 FP/DUP, behind a trigger of at least 8 cards and median diagonal/long side below 0.32. It needs train-only rule validation and card-quality changes, so it is documented as the first dense follow-up, not shipped.

`144536` side-0043 is a thin top-edge strip (about 4% of frame height). 384 and 512 miss it; the 640 wrapper detects both cards (scores .79 and .42), but 640 also produces 25 rows/9 FP on 144822 and 4 rows/3 FP on 150936 and crashes the worker. It is resolution-bound, not fixable by a small tweak in this sprint. No retraining was run: 1.9.0 dense/negative-heavy recipes already lost recall, and the inference experiments showed label/mask-splitting and memory work must come first. The review's D1-D5 plan (verified dense visible masks, coverage-aware fusion, balanced 640/768 retrain, mask splitting, targeted side-0043) is the next dense path.

### Visual duplicate tags for moving piles

A browser-feasible visual identity module was built and evaluated on 407 private replay crops (151012, 153156, 151307-e2, 153505), with SIFT/RANSAC-derived same-side pairs as ground truth. The cascade uses FAST-9 corners, steered 256-bit BRIEF descriptors, Hamming ratio matching, a RANSAC similarity transform, aligned NCC and spread/overlap gates.

On 151012's 338 crops: 573 of 933 strong same-side pairs reach HIGH (61.4%) and 92 more reach MEDIUM (71.3% total); only 1 of 900 clean different-card pairs reaches HIGH (0.1%), and visual review showed that pair was the same physical card missed by SIFT, so 0 verified false merges. Of 544 weak-SIFT pairs (same-side missed by strong ground truth or same-template/shared blocks), 123 reach HIGH; a review of the 24 lowest-margin hard matches found 24/24 same physical side and no template merge on real data. However, synthetic same-template colleagues (same layout, logo, company and band, different name/email/phone) all scored HIGH (4/4, NCC .84-.96, 42-176 inliers). **Auto-fold or skipping OCR is therefore unsafe**, and the release ships **mark-only**: HIGH shows a `Duplicate` tag and stores `duplicateOf`; MEDIUM shows `Possible duplicate`; nothing is folded, skipped, or copied, and originals are kept. Review can clear the tag (`Keep as separate scan`); archives strip duplicate metadata; the contact `Match` tag and Matching scans behaviour are unchanged.

Projected effect (rows unchanged): the 1.9.1 46-row 151012 run gets about 9 HIGH and 4 MEDIUM marks (37 roots if HIGH were folded, against about 30 actual unique sides); the base 67-row run gets 9 HIGH + 10 MEDIUM (58); 151307-e2 base 11 gets 2 HIGH; 153156 base 6 gets 1 HIGH; 153505's two-row case was not available. Rows stay at 46 because the remaining repeats are disjoint-view crops (for example a header crop and an address crop of the same card) or fragments with no shared visual content; OCR/contact matching and a review UI are the right layer for those. The target of 30-35 rows is not reached by visual matching alone. Cost is p50 14.8 ms and p95 24.4 ms per crop at 320 px, p50 4.5 ms per pair; a session with 20-30 candidates adds 0.1-0.25 s deferred while idle, and a worst case of 40 candidates about 0.4 s. Signatures are about 95-121 KB, kept in an in-memory recent-session cache, never persisted or exported.

On the 1.10.0 build, 134 unit tests pass and the full browser battery passes (regions, orientation, outputs, languages, browser, matching-ui, duplicate-ui, sides, visual, overlap, multi-card, camera-replay, photo-export, photos, updates, install, sort, deployment, real-fields); upgrade from 1.9.1 preserves saved fields and photos. Upload counts are unchanged from 1.9.1: `144822` 14 rows covering 15 cards with 0 unmatched FP/DUP, `144634` 8, `144534` 1, `150936` 1, `144536` 1, `144655` 1, `150803` 1; upload-to-saved ranged 1.6-3.4 s.

A follow-up build in the same release chunked the deferred duplicate comparison into slices of at most about 8 ms, yielding with a zero-delay timer between slices, so a warm root cache cannot block a live frame or capture scan. On that build the targeted suite passes (browser, matching-ui, duplicate-ui, multi-card, camera-replay, deployment, updates, npm 134) and upload counts are unchanged. Replay on the pre-chunk build, at load 5.2, saved `153156` 9 rows (three pending; 6 in the 1.9.1 run, replay timing variance and duplicate tags mark repeats), `153505` 1, `151307-e2` 9, and `151012` 40 rows with 38 pending and 4 skipped frames (46 rows, 0 skipped in 1.9.1); the skipped frames and lower pile count line up with the un-chunked comparison blocking the main thread. A clean final replay of the chunked build could not be measured because an unrelated local workload held load at 10-18 during the window; the 151012-only and four-window idle reruns are recorded with the release checks when the machine is quiet. No page or worker errors were reported in any run.

### Literature and limits

The review's section 12 ranks: verified dense visible masks; coverage-aware dense fusion and density crops plus targeted side-0043; balanced 640/768 retraining; a visual duplicate cascade with template discrimination and review; budgeted hard-card OCR retry; offline PP-OCRv6 medium/PaddleOCR-VL audit and risk calibration; side-0043 review recovery. 1.10.0 implements the budgeted OCR retry (the target was 25-26 exact and the result is 28) and the mark-only front of visual duplicate identity; dense recall, auto-fold, template classification and the offline auditor remain future work. Fields are evaluated on 42 fronts; there are no backs in that set. The OCR retry still leaves 14 sides non-exact, and no new real duplicate labels were added beyond the replay crops.

## 1.11.0: bulk select and delete, logo/domain/address extraction fixes and atomic OCR retries

This release fixes a user-reported extraction failure on a low-resolution card front, adds multi-select and bulk deletion for scans and contacts, and hardens the hard-card OCR retry discovered during the review. The segmentation model, the 1.9.1 false-positive screen and contact matching are unchanged.

### The low-resolution card that still failed

The card was detected correctly (one card, score 0.89) but read wrongly: company was a symbol-only logo fragment, the email domain was one OCR glyph away from the printed domain, the address lost its building and organisation lines and mangled a unit number, and notes held a building line. Three independent causes were found:

1. **Logo company.** The primary pass read the logo area as a symbol-prefixed fragment; the clean organisation line in the address block scored lower. Symbol-prefixed/short all-caps logo fragments are now excluded from name and company candidates, and a clean organisation line or acronym-plus-title-case heading wins when the primary company is only a logo garble. Real short names (`IBM`, `M&G`) and symbol-prefixed real names (`→Quest`) are kept.
2. **OCR domain slip.** Every OCR pass read the first domain glyph wrong (`b` as `t`), including PP-OCRv6 all-lines, negated and 2x/3x/4x upscales, so no alternate pass could fix it. A conservative one-glyph repair now runs after the website, name and company are settled: it fires only when all valid OCR readings agree on the domain, the local part matches the person's name, the email and website domains differ, and exactly one candidate one edit away is supported by the website label and company words (the fictional test uses `vega` + initials of Innovation/Hub giving `vegaih`, with OCR `tegaih`). Unrelated mismatches remain untouched; the 42-side set has no accidental email changes.
3. **Address block and units.** The address block is multi-column: right-column email and website lines interleave the left-column address lines. The parser now judges contiguity within the same column (x overlap and vertical gap), joins street, building, organisation, office suite and postcode lines, and lets an organisation line in the block also be the company heading. Unit tokens printed as `02.01`, `a02-01`, `802-01` or `g03-46/49/33` normalise to `#02-01` and `#03-46/49/33`; PO boxes, existing `#01-02`, Japanese `〒` postcodes and street ranges (`1-2-32`) are unchanged.

On the private case (kept under `.cache`, never committed or published), all eight target fields now match: name, title, company, phone, email, website, full address (all five printed address lines, including the building, organisation and office suite) and empty notes. The 42-side field set is unchanged at 28/42 exact and 31/42 without address, with the same exact sides and no field true-positive loss. New fictional tests cover logo fragments, the email repair (positive and negative evidence), unit normalisation and multi-column address blocks; they use no real contact text.

### Atomic hard-card OCR retries

While verifying the 42-side set under unrelated CPU load, two sides (`0002`, `0009`) lost address exactness even though the parser had not changed. The cause was the PP-OCRv6 alternate pass being cut off at its 4 s budget: lines before the cut came from v6s and the rest from the primary, producing a mixed reading in which some lines came from the primary and others from the alternate. The all-lines v6s pass is now atomic with a 9 s budget; an incomplete pass is discarded and can never mix with the primary. The negated pass is skipped when a complete v6s pass already covers a trigger without a name/address-at-sign symptom, so `0002`/`0009` run v6s only, `0004`/`0021` remain negated-only and `0037` still runs both for the Korean alias. Under load 6.5-12 the post-fix run kept both sides: `0002` v6s complete in 5.8 s, `0009` v6s complete in 4.4 s, `0021` neg 2.1 s, `0037` both 5.5 s, `0004` neg 18.2 s (12.8 s lighter). The 42-side OCR wall was 36 s and normal-side median 1.09 s; the 42-side result stays 28/42 exact and 31/42 without address, with notes false positives down from 20 to 18 (F1 .766) and all field true positives equal to 1.10.0. If an extreme load exceeds the 9 s v6s budget, the incomplete alternate is dropped and the side falls back to primary/neg rather than mixing text.

### Multi-select and bulk delete

Every list of scans now has a **Select** entry: Current session, a saved session in Library, and Contacts. Selection mode adds a checkbox to each row, a toolbar with the selected count, **Select all**, **Clear**, **Delete** and **Done**, and row clicks toggle selection instead of opening review. **Delete** opens a confirmation with the count and an explicit warning that photos and edits are removed from this device permanently; Cancel keeps everything. Deleting from Contacts removes every scan in each selected contact and says how many scans that is.

The delete path removes front and back images, keeps remaining duplicate copies linked by promoting the earliest survivor, re-runs contact matching, and cannot resurrect a pending scan: the OCR worker's write transaction skips a card that was deleted while reading. Selection is local to the current view, clears on tab/session/search change and after every delete, and the toolbar and confirmation fit at 320 px. New `tests/bulk-delete.js` covers current-session selection, Cancel, confirm, duplicate promotion, back-image deletion, select-all/clear/done, pending-read deletion and reload, Library session deletion, Contacts group deletion, reset behaviour and 320 px screenshots.

On the final 1.11.0 build (app `665cddf7`, reader `91cf3825`, service worker `a5843670`, index meta `342bff51`): 144 unit tests pass (including 19 field-ensemble, 5 address-block and 7 crop-match tests), and the full browser battery passes: regions, orientation, outputs, languages, browser, matching-ui, duplicate-ui, bulk-delete, sides, visual, overlap, multi-card, camera-replay, photo-export, photos, updates, install, sort, deployment and real-fields. Upgrade from 1.10.0 preserves saved fields and photos. The user card was uploaded through the real app path on this build and all eight fields saved correctly. Upload counts on the final build are unchanged from 1.10.0: `144822` 14 rows covering 15 cards with 0 unmatched FP/DUP, `144634` 8, `144534` 1, `150936` 1, `144536` 1, `144655` 1, `150803` 1; upload-to-saved was 1.5-2.5 s at load 2.4-2.8. An idle four-window replay on this build at load 2.6-4.2 saved `153156` 7 rows (2 pending), `153505` 1, `151307-e2` 8 (1 pending) and `151012` 51 rows (45 pending) with 0 skipped frames and 0 page/worker errors; 1.9.1 saved 6 / 2 / 11 / 46. The chunked duplicate comparison removed the 151012 frame drops seen on the pre-chunk 1.10.0 build (4 skipped, 40 rows); the extra 151012 rows are more captures processed rather than dropped frames, and duplicate tags mark the repeats. Run-to-run capture timing still varies and 151012 continues to over-capture.

### Limits

- Selection is per view: there is no cross-tab selection, the sessions list itself is not selectable (open a session first), and there is no undo after the confirmation. Deleting a contact removes all its scans; deleting a single scan from a contact group is done in the session view. Contacts only contain finished scans, so a pending read is not selectable there; in Current session pending rows are selectable and safe to delete, and new captures that arrive while selecting are pruned from the selection (the camera is not paused).
- The email-domain repair is deliberately narrow (unanimous readings, name-matching local part, one-edit candidate supported by website and company), and it runs only in the alternate merge for triggered cards; a plain extract without alternates stays raw. An email that is not a typo and genuinely differs from the website stays as read. Under extreme CPU contention the 9 s v6s budget can expire and a card falls back to primary/neg instead of mixing text; `0004` reached 18.2 s under load 10.
- The 42-side set is still 28/42 exact and 31/42 without address; the remaining 14 sides and their causes are unchanged. The private card is one case, not a new benchmark population.
- Dense/occluded recall, auto-fold of visual duplicates, the offline OCR auditor and the 640/768 worker-memory work remain future work from 1.10.0.

## 1.12.0: Redo OCR and crop editing from the original source

This release follows two user-reported gaps after 1.11.0: there was no visible way to redo OCR, and Crop & rotate showed the already-cropped, straightened card instead of the original, so a clipped edge or missed print could not be recovered. Both are now built into Review, with original-source retention, an old-card fallback and a clearer manual-edit model. The segmentation model, false-positive screen, contact matching and mark-only duplicate tags are unchanged.

### Visible Redo OCR

**Redo OCR** is now a visible button in Review's action row for both the front and the back, beside Crop & rotate and Pick text. It runs the same reader and merge path again on the current image for that side, without changing the image, clears the error state, and refreshes raw text, lines, QR data and automatic fields. The row shows `Reading card…` (and the toast `Reading card again…`) until it finishes. Failed and empty-OCR cards can be recovered this way.

If the scan has manual field edits (saved or unsaved in the Review form), Redo OCR opens a small dialog explaining how many fields were changed: **Cancel**, **Keep edits** (refresh automatic fields, keep the edited ones) or **Replace all fields** (clear manual markers and use the fresh read). Duplicate tags and matching exclusions made in Review are preserved. The old hidden `Reread with current settings` and error `Retry recognition` buttons now route through the same handler.

Independent verification found a latent manual-edit bookkeeping bug while testing this path. `withEdits` compared normalized candidate fields against raw stored fields, so missing keys (`'' !== undefined`) or unnormalized layout values (phone/website) marked every field as manually edited. One saved Notes edit then produced `manualKeys` for all eight fields, so **Keep edits** preserved stale values; on an error card patched with `fields: {}`, all eight empty fields became manual and overrode the fresh OCR (raw text was fresh but name was empty). `withEdits` now compares against a normalized baseline and treats missing and empty values as equal; only changed fields become manual. After the fix, independent redo checks were 16/16: visible button, no-manual redo, saved/unsaved Keep vs Replace, stale non-manual fields refreshed while manual Notes stays, error/empty recovery, paired front/back, exclusions and 320 px dialog fit.

### Crop editing from the original photo or camera frame

New scans keep the fitted full source image (photo upload, camera frame, pair side) in the existing `images` store under `src:<sourceId>`, with per-side metadata `{ id, quad (normalized TL,TR,BR,BL), width, height, turns }`. One source is stored per uploaded photo or captured camera frame and shared by all cards cut from it; pair front and back keep separate sources. Sources are not exposed as card images and are excluded from archives, CSVs and photo bundles. Deleting cards or a session deletes a source only when no remaining card references it. If writing a source fails (quota), the card and crop are still saved without source metadata.

**Crop & rotate** now loads that source when present. It shows the full original at source resolution, draws the current card region as the initial polygon and offers:

- **Drag corners** (pointer or keyboard arrows) inward or outward; extending beyond the automatic crop recovers clipped edges or print outside it.
- **Whole photo** to select the full source; **Reset** to return to the initial region and rotation; **Rotate** to apply quarter turns, persisted in `source.turns`.
- **Apply & reread**: rectifies the chosen region from the source, applies the rotation, replaces the card image, stores the new normalized region and turns, and runs OCR again. Saved manual field edits are kept as before.

Old cards without a source show their saved crop with a note and **Choose original photo**. Picking the original file fits it (max 3400 px), shows the full photo for corner dragging, and stores the source only on Apply; Cancel stores nothing. Pair cards use the selected side's source or fallback independently.

Independent verification on fictional fixtures (source 18/18, crop 26/26, pair 11/11, camera 5/5): the editor's natural size equals the source (for example 1400×1000) not the card crop (898×553); the initial polygon equals `source.quad`; keyboard extension of two corners to y≈0.98 followed by Apply produced a 912×866 crop, updated `source.quad`, and recovered `EXTRA NOTE 4242 / OUTSIDE THE CARD` in both raw text and notes while keeping a manual title edit; Reset, Rotate (turns=1, dimensions swap) and Whole photo (full quad, turns=0, crop 1400×1000) behaved as expected; the old-card fallback stored a source and recovered outside text only on Apply; Cancel stored nothing; `removeBack` removed only the back source; per-frame camera sources were shared by two overlapping cards and a swapped frame got its own source. Camera first-card save was about 2.4 s for two cards in the synthetic replay (capture + save, OCR may still be pending). Source 66 KB for a 1500×900 synthetic photo, 333 KB shared by two cards for an 1800×1300 paper scene; measured real-photo estimates are 0.65-1.42 MB per 3400 px upload (0.36-0.78 MB at 2560 px) and 0.43-0.94 MB per 2800 px camera frame at JPEG q0.9. The private user card now retains a 619×409 source around its 607×390 crop, shows that full original in the crop editor, and keeps all eight fields and the source through Redo OCR.

On the final 1.12.0 build (app `b9466fa2`, reader `91cf3825`, service worker `c6b00533`, index meta `8e28018e`): 144 unit tests pass; the full browser battery passes (21 checks: regions, orientation, outputs, languages, browser, matching-ui, duplicate-ui, bulk-delete, redo-ocr, crop-source, sides, visual, overlap, multi-card, camera-replay, photo-export, photos, updates, install, sort and deployment), plus real-fields 8/8 and an upgrade from 1.11.0 that preserves saved fields and photos. Independent verification on a frozen copy of this build passed 81/81 checks: source lifecycle 18, crop editor 26, redo OCR 16, paired cards 11, user card 5 and camera 5; the 42-side set remains 28/42 exact and 31/42 without address with zero changed sides. The private user card keeps all eight fields, its 619×409 source around the 607×390 crop, a visible Redo OCR and the full original in the crop editor.

Upload counts are unchanged: `144822` 14 rows covering 15 cards with 0 unmatched FP/DUP, `144634` 8, `144534` 1, `150936` 1, `144536` 1, `144655` 1, `150803` 1. Upload-to-saved rose to 1.90-4.05 s from 1.48-2.47 s in 1.11 because the source JPEG is encoded and written with the first card (`144822` 4.05 s, `144634` 2.96 s); the camera-replay battery still passes with p50 308 ms, p95 527 ms, first capture 1544 ms, swap 1545 ms and rows 3 against a 7075 ms budget (1.11: 186 ms / 274 ms / 1219 ms), and a warm Redo OCR took 298 ms on the synthetic card. Idle replay at load 4.8-7.5 saved `153156` 7 rows (3 pending), `153505` 1, `151307-e2` 10 (8 pending) and `151012` 41 rows (36 pending) with 1 skipped frame and 0 page or worker errors; 1.11 at load 2.6-4.5 saved 7 / 1 / 8 / 51 with 0 skipped. The lower pile count and single skipped frame reflect source encoding and the extra IndexedDB write in the capture path; no capture was lost or duplicated. Measured source sizes: 66 KB for a 1500×900 synthetic photo, 333 KB shared by two cards for an 1800×1300 paper scene, and 0.65-1.42 MB per real 3400 px photo, 0.36-0.78 MB at 2560 px, and 0.43-0.94 MB per 2800 px camera frame at JPEG q0.9; shared across cards from the same source, zero for old cards until chosen.

### Limits

- The stored source is the fitted work frame, not the raw camera file: uploads are capped at 3400 px (2560 px on small screens) and the camera source is the captured viewfinder frame (up to 2800 px, for example 1080×1059 in the synthetic replay), not the full sensor frame; JPEG q0.9. Extending is bounded by that frame, and a tiny print that was never resolved in the fitted frame still benefits from a closer photo.
- Cards saved before 1.12 have no source. They can load the original photo once in Crop & rotate; otherwise only the saved crop is editable. The source is stored only on Apply, and the picker fits the file to 3400 px.
- Retaining originals adds roughly 0.4-1.4 MB per source photo or captured frame to local browser storage. Sources are shared within one upload or camera frame, not across frames; a long pile session therefore grows by one source per captured frame. They are local only, never exported, and removed with the last scan that references them; a quota failure drops the source but keeps the card.
- Redo OCR closes Review and runs through the existing serial queue; the row shows pending until done. There is no bulk redo and no simultaneous front/back redo. It uses the same trigger/alternate budgets as a normal read, so a hard card can still take roughly 13-18 s.
- The normalized-baseline fix applies to new edits; a card saved under 1.11 whose old `manualKeys` already contains all eight fields will keep all of them under **Keep edits** until **Replace all fields** is used.
- Dense/occluded recall, auto-fold of visual duplicates, 640/768 worker memory and the offline OCR auditor remain future work from 1.10.0.

## Historical line classification on the supplied split

A subsequent audit found three byte-identical images present in both the original training and validation sets. The historical numbers below use the supplied split, not an independent holdout. See the [grouped comparison](FIELD-DETECTION.md) for the current experiment.

| True field | Kaggle only correct | Kaggle + LICA correct | Total lines |
| --- | ---: | ---: | ---: |
| Other | 29 | 30 | 50 |
| Company | 12 | 13 | 21 |
| Title | 2 | 2 | 6 |
| Name | 11 | 10 | 18 |
| Address | 19 | 19 | 24 |
| Email | 8 | 8 | 10 |
| Phone | 16 | 15 | 17 |
| Website | 8 | 8 | 8 |
| **Total** | **105** | **105** | **154** |

After adding LICA, overall top-1 classification on the same validation split was unchanged at **68.2%**. More data did not improve aggregate performance here. These are line labels, before parsing/QR rules. This metric does not measure OCR spelling, missing lines, whole-contact accuracy, segmentation of a table, or speed on a real phone. Validation is small and noisy: the labels sometimes span several lines, some images are distorted, and the training set includes repeated templates.

On the doctor-card spot check, the primary name matched the manual reading on 10/10 crops, the printed phone number was present on 9/9 with a number, the expected email was present on 6/10, and 2/3 visible QR codes decoded. This check compared fields after extraction from pre-cropped images; it is not a blind benchmark of the camera. Misread letters in domains, missing @ signs, tiny print and stylized QR codes remain risks.

## Shadows and uneven light (1.7.5)

A sharp shadow can split a card in two even when all four corners are visible. Auto now tries a second outline around neighboring patches of paper. It checks the four sides against the original image and rejects weak joins, including rectangles that continue well beyond their apparent corners. This matters on a desk where a phone shadow can look like a card.

**Training.** The crop scorer saw 8,000 original synthetic patches and a second, shadowed view of each. The casts vary in width, angle, depth, softness and color on both simulated cards and negatives such as keypads and displays. At a 0.5 threshold on 1,600 separate pairs, patch accuracy rose from 89.8% to 92.1% under shadows and from 96.5% to 97.0% without them. The new model is 2,669 bytes. No personal images or contact data went into training.

**Reading text.** The worker estimates the paper brightness in small neighborhoods, smooths the estimate across adjacent tiles and applies a bounded gain only when illumination varies substantially. It works on a temporary copy. Light lettering on dark stock uses the original image for finding lines and reading large headings. The saved photo, QR scan and existing edits do not go through this filter. Very small or large images skip the extra allocation. The OCR and contact-line weights are unchanged.

**Research.** [Tropin et al.](https://arxiv.org/abs/2008.02615) compare candidate document contours using contrast across their borders. [BEDSR-Net](https://openaccess.thecvf.com/content_CVPR_2020/html/Lin_BEDSR-Net_A_Deep_Shadow_Removal_Network_From_a_Single_Document_CVPR_2020_paper.html) estimates the document background and uses paired synthetic examples. [Li et al.](https://arxiv.org/html/2308.14221v4) separate lighting from fine details in high-resolution documents, while [DocShaDiffusion](https://arxiv.org/abs/2507.01422) studies colored shadows and soft masks. These papers informed the experiments. Cardflow does not run their networks, use their training images or synthesize missing characters.

### Paired desk crops

The same 31 synthetic desks (20 single, five multiple and six empty) received four casts each. Each cell counts frames with every visible card matched and no extras, using the geometry criteria below. Empty desks pass only if the detector returns nothing. The camera column uses 550-pixel inputs, not a physical camera. The first set helped tune the checks. The alternate set uses the same desks with new shadow positions, colors and strengths chosen after tuning.

| Lighting | Photo 1.7.4 | Photo 1.7.5 | Camera 1.7.4 | Camera 1.7.5 |
| --- | ---: | ---: | ---: | ---: |
| No added cast | 30/31 | 30/31 | 29/31 | 30/31 |
| Soft diagonal | 27/31 | 28/31 | 26/31 | 27/31 |
| Hard diagonal | 15/31 | 27/31 | 8/31 | 30/31 |
| Soft phone shadow | 27/31 | 28/31 | 27/31 | 30/31 |
| Hard phone shadow | 13/31 | 28/31 | 10/31 | 29/31 |
| Four casts combined | 82/124 | 111/124 | 71/124 | 116/124 |
| Alternate casts combined | 87/124 | 116/124 | 75/124 | 113/124 |

Two of the 24 alternate empty-desk camera frames still produced false detections. On the separate development desks without added shadows, both modes passed 23/24 singles, 4/5 groups and 5/5 empty scenes.

### Paired text checks

The offline Chromium worker read 64 synthetic cards under four lighting conditions, with the same extra JPEG encoding for every control. The first 16 were used while developing the correction. The remaining 48 include four cards where phone, email and website must stay empty. We score five fields per card: name, title, phone including prefix, email and website. Case, phone formatting and the web protocol are ignored. These checks start with cropped cards, so they do not measure crop quality.

| Correct fields | First 16: 1.7.4 to 1.7.5 | Other 48: 1.7.4 to 1.7.5 | All 64: 1.7.4 to 1.7.5 |
| --- | ---: | ---: | ---: |
| No added cast | 72 to 72 | 232 to 232 | 304 to 304 |
| Soft edge | 71 to 73 | 233 to 237 | 304 to 310 |
| Hard edge | 65 to 71 | 213 to 225 | 278 to 296 |
| Uneven dim light | 72 to 72 | 231 to 234 | 303 to 306 |

Under a hard shadow, the 60 cards with contact details went from 45 to 53 correct emails, 54 to 56 correct phone numbers and 49 to 53 correct websites. Neither version added a phone, mailbox or website to any of the 16 negative views.

These are regression tests, not field accuracy estimates. A missing character in a tiny email address can still change the result, even when the crop is right. The ordinary and mildly blurred 64-card checks matched the 1.7.4 counts below. No test here scores street addresses, glare or motion blur.

```sh
node tests/train-crop.js --check
node tests/desk.js
node tests/shadow-audit.js
node tests/shadow-audit.js --alternate
npm run build
node tests/shadow-ocr.js
node tests/shadow-ocr.js --rest
```

To compare readers, pass the path of an extracted older scanner build to either text command. Both runs use the current local contact extractor. For older geometry, run the same audit with the earlier region code and its matching crop weights.

## Small cards on cluttered desks (1.7.4)

A remote control can supply two strong edges above a small card. The old detector could include the remote, return its display as a second card, or reject a real card that occupied less than 6.5% of the frame. Auto now checks that each proposed border actually reaches its corners and scores the print inside. For small crops it samples the original image at 1.5 times the target resolution before JPEG encoding. Manual grids and the separate overlap review mode keep their existing controls.

Two new models run locally. Training used synthetic examples only. Neither replaces Indra or the eight-class field model.

* **Crop score:** 8,000 generated patches, including displays, keypads, remotes and crops spanning two objects. A 10-unit hidden layer uses 24 features from a 96 × 56 luminance grid. At a threshold of 0.5 on 1,600 held-out patches, accuracy was 96.5%, recall 95.5% and the false positive rate 2.5%. These are patch scores. Auto combines them with edge and size checks.
* **Contact line type:** 12,000 generated lines, with missing punctuation, split digits and misleading dates or IDs. A four-way linear model uses text patterns and nearby aligned rows to recognize phone, email, website or other. It classified 1,959 of 2,000 held-out lines correctly, with different calling codes, mailbox names and domain suffixes. That measures line type, not spelling.

The design uses the text and layout cues explored by [LayoutLM](https://arxiv.org/abs/1912.13318) and [Spatial Dual-Modality Graph Reasoning](https://arxiv.org/abs/2103.14470). Following the idea of comparing [multiple OCR views](https://aclanthology.org/2021.emnlp-main.680/), the reader can retry up to three uncertain lines with five crop or contrast variations each. It votes on complete readings rather than assembling an address from fragments of competing guesses. It does not run those papers’ models or generate an email from a website. As the [libphonenumber FAQ](https://github.com/google/libphonenumber/blob/master/FAQ.md#country_code_not_removed) explains, a calling code can also be local digits. Restoring a lost plus requires supporting evidence and a valid international parse. First-pass text stays available for review.

### Geometry checks

A scene passes only if each card gets its own crop with at least 90% of its visible pixels, at least 85% purity and no more than 5% from another card. Extra crops fail the scene. Empty scenes check for false detections, not whether the import tool accepts an already cropped image. The camera test resizes the long side to 550 pixels before running detection. It does not simulate autofocus or motion.

| Synthetic scenes | 1.7.3 photo | 1.7.4 photo | 1.7.3 camera | 1.7.4 camera |
| --- | ---: | ---: | ---: | ---: |
| Development: single / multiple / empty | 2/24, 1/5, 3/5 | 21/24, 3/5, 5/5 | 1/24, 2/5, 4/5 | 19/24, 2/5, 5/5 |
| Separate renderer: single / multiple / empty | 7/20, 5/5, 6/6 | 19/20, 5/5, 6/6 | 9/20, 5/5, 5/6 | 18/20, 5/5, 6/6 |

### Field checks

The offline Chromium worker read the same 64 rendered JPEGs in both versions. Sixty had a phone, email and website. Four had none, so those fields had to stay empty. The blur test resizes the same images to 355 pixels wide, applies a 0.55 sigma blur and encodes them at JPEG quality 78. Matching ignores case and the web protocol. This isolates recognition and extraction from desk detection.

| Fields matched, out of 64 | 1.7.3 | 1.7.4 | 1.7.3 blurred | 1.7.4 blurred |
| --- | ---: | ---: | ---: | ---: |
| Phone, including international prefix | 57 | 64 | 55 | 62 |
| Email | 62 | 63 | 57 | 57 |
| Website | 58 | 58 | 51 | 52 |
| Full name | 58 | 58 | 56 | 56 |
| Job title | 62 | 62 | 62 | 62 |

These are synthetic regression results, not an estimate of real-world accuracy. Blurred email spelling did not improve overall. Check small print, especially street addresses, which this test does not score. No user photos or contact records are needed to reproduce the checks.

```sh
node tests/train-crop.js --check
node tests/train-contact.js --check
node tests/desk.js
npm run build
node tests/contact-benchmark.js
node tests/contact-benchmark.js --mild
```

Use `--write` instead of `--check` to regenerate the model weights. Rendering and exact scores depend on the installed fonts and sharp version.

## Split names and the Myna OCR trial (1.7.3)

On a card with a name printed on two lines, both lines could be legible and the surname could still land in Company. The parser now checks whether two neighboring words share a row or form an aligned stack. An email matching both parts can confirm a pair. Otherwise it compares the typography and scores the proposed full name with the same local field classifier. The original OCR boxes and spelling stay intact. A single-word brand and a surname can still look alike, especially without a company domain.

The trial used eight synthetic identities in four layouts each: one line on a dark background, separated words on one row, two stacked lines with a company, and two stacked lines without a company and with a shared mailbox. These are clean English-language renders (1320 by 720), not a camera test or a population accuracy estimate. The examples informed the fix.

| Check | Cardflow 1.7.2 | Cardflow 1.7.3 | [Myna OCR 1.0.0](https://huggingface.co/greasebird/myna-ocr/tree/cb972d4a26b23913321752586b580e673c678feb) |
| --- | ---: | ---: | ---: |
| All printed text matched | 32/32 | 32/32 | 29/32 |
| Full name in the Name field | 10/32 | 32/32 | Not evaluated |
| Correct Company, including blanks | 24/32 | 32/32 | Not evaluated |

For the text comparison, order boxes top to bottom and left to right within a row, ignore case and whitespace, and keep punctuation. Myna repeated one initial and dropped a dot in each of two email domains. Its [published document benchmarks](https://github.com/BevinV/myna-ocr#results-100) compare against Indra OCR 1.2.0, not this app’s Indra Tiny v1 pipeline. The full Myna converter ran locally in Python, not browser WASM, so its timing is not a browser speed comparison. Its 21 ONNX files total about 46 MB. Cardflow’s three Indra networks total under 0.5 MB, excluding the separate language, layout and segmentation models.

A [compact binary name classifier](https://huggingface.co/SupratimRK/compact-name-classifier) labels names versus non-names, not people versus companies. The [BiLSTM person/company model](https://huggingface.co/ele-sage/bilstm-uncased-name-classifier) has the right labels but no ready ONNX export. Neither uses the locations of the words. No new weights or network requests are needed to classify a pair.

Run `node --test tests/contacts.test.js` for field cases. After `npm run build`, run `node tests/visual.js` for a two-line JPEG through the actual offline worker, with the original OCR text retained.

## Mixed-script recognition

The default **Auto** mode operates on text lines, not the presumed language of an entire card. Indra Tiny locates lines. Clear Latin words, email addresses and numbers take a fast path. For other lines the worker tries [PP-OCRv6 Tiny Chinese](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx) and [PP-OCRv5 Mobile Korean](https://huggingface.co/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx), lazily initializing their sessions from same-site cached assets. A replacement needs multiple Han or Hangul characters and a confidence threshold. Scores across recognizers are heuristic, not calibrated language probabilities. Short or fragmented text, mixed scripts on a single line, rare characters, vertical print and low contrast may be wrong. Han characters alone do not uniquely identify Chinese. This is not translation. Rules for company, job title, name and street hints in these scripts supplement the existing field classifier; no CJK training corpus was used.

The four generated horizontal-print fixtures cover Simplified Chinese with Latin contact details, Korean with Latin contact details, both scripts on separate lines of one card, and an English control. The offline browser checks compare six fields (name, organization, title, email, phone, address) for each. All 24 expected fields matched on these controlled examples. This functional check is not a population accuracy estimate: it uses one layout and a small selection of fonts. The multilingual test renderer requires a font with Hangul and Han coverage, such as `fonts-wqy-zenhei` on Debian, plus DejaVu Sans. These are test-system fonts, not production downloads.

The bundled Paddle weights use per-output-channel int8 storage for large matrices. Each model expands those constants to float for inference. To regenerate the two compact readers (optional; requires the `hf` CLI and Python packages `onnx`, `numpy`, `pyyaml`):

```sh
hf download PaddlePaddle/PP-OCRv6_tiny_rec_onnx inference.onnx inference.yml --revision 2612ab37152ae0a677521bae4e1e3d4fb4cf7c30 --local-dir .cache/PP-OCRv6_tiny_rec_onnx
hf download PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx inference.onnx inference.yml --revision 5c6f574b8e2230adf4287b33e736d71b9fabd28e --local-dir .cache/korean_PP-OCRv5_mobile_rec_onnx
python3 tests/pack-scripts.py
```

## Integration tests

See [the segmentation benchmark](SEGMENTATION.md) for visible-area crops and the separate **Layout → Overlap** mode. The field detector only interprets text within an existing crop.

Playwright Chromium with real ONNX/ZXing WASM, a simulated video stream and a nested `/cards/` path. Tested an offline reload and new offline OCR, two separate cards on a text document containing a decoy email, rejection of the bare document, in-place replacements, repeated-frame suppression, grid mode, edits, history, three export formats and viewport widths from 320 to 1440 pixels. A portrait 1440×2560 stream was tested at a 390-pixel viewport. Detector tests include flat, angled, 2×2 and document scenes at both camera and upload scales. Synthetic rotation tests cover 0°, 90°, 180°, 270°, +7°, −9° and a projective trapezoid, checking name, email and QR. This is not testing on physical iOS or Android hardware. Camera autofocus, glare, busy backgrounds and memory pressure vary by device.

## Reproduce local training (optional)

Install the project, Chromium, Python 3 with PyMuPDF, and the `hf` CLI. Place the two public Kaggle zip downloads in `.cache/kaggle/` as `business-card-dataset.zip` and `doctor-business-card.zip`. Keep this directory private; recognition output can contain personal information. The production build does not use the dataset files.

```sh
python3 tests/prepare-data.py
python3 tests/get-lica.py
npm run build
node tests/run-ocr.js doctor valid train
node tests/field-model.js --baseline    # scores Kaggle alone; does not save weights
node tests/field-model.js
npm run test:browser
```

The training script uses the supplied train/valid split, fixed-seed SGD and rounded weights; it rewrites `models/card-fields.json`. The source model and v1 Indra assets are already included. See `public/credits.txt` for attributions.

## Business-card field detection

[Field detection comparison and reproducible training](FIELD-DETECTION.md) covers the YOLO11n and YOLO26n fits, removal of duplicate cards, browser performance, typed model state and the release decision. The shipped scanner keeps the small classifier, adds YOLO11n only for incomplete business cards, and does not run a detector on every camera frame. This model does not recognize text or decode QR codes.
