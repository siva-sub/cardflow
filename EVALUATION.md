# Cardflow: evaluation and training notes

## What is trained

Cardflow uses [Indra Tiny v1](https://huggingface.co/datalab-to/indra-tiny/tree/v1) detector, recognizer and orientation weights unchanged, with browser-side preprocessing and CTC decoding based on [Indra](https://github.com/datalab-to/indra). The field model is a **separate** eight-way regularized linear classifier (seven fields plus other). It uses line geometry, word and digit patterns, domain overlap and role/company hints, not memorized names. The model is roughly 2 KB. Rules extract numbers, emails and domains, combine predictions with contact-like text, and give structured QR data priority. This is not fine-tuning the Indra character recognizer.

Research included [CardSnaply](https://github.com/ersamirdhakal/CardSnaply) for local contact storage and QR, [Scanner](https://github.com/MeredyddKJones/scanner) for batch camera workflows, and [doc-scanner](https://github.com/quannqit/doc-scanner) for edge geometry. Cardflow uses the last library plus its own multi-region selection and tracking. [Donut Bizcard](https://huggingface.co/AzironaZack/donut-base-bizcard_7) and [LayoutLMv2 business card](https://huggingface.co/annamalai-s/business_card_token_layoutlmv2_geons) each have over 800 MB of model weights; the latter is token classification, not an OCR replacement. No comparable accuracy benchmark was found for those checkpoints. No claim of comparative accuracy is made.

## Data

- [Business_card_dataset](https://www.kaggle.com/datasets/thitenguyen/business-card-dataset), LAM DUY, v1, Apache-2.0. The supplied archive SHA-256 `45cf2f19fafdc795efb5c84680ef859e1f38357a3f4486ecc4653b6a1fb43287` matched the Kaggle download. Only one copy was counted. Browser OCR produced 5,803 training lines from the 720 training images, including augmented variants. The 16 validation images were not used for training. Labels are COCO rectangles, not contact transcripts. An OCR line gets the label of the box covering the largest share above 50%, else `other`. Images are used as supplied, with no geometric preprocessing changing annotation coordinates.
- [LICA](https://huggingface.co/datasets/lica-world/lica-dataset), Lica World, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). All 28 business-card layouts in this public mixed-design sample supplied 131 additional manually tagged component lines. They were used for training, not as a test set. Counts include decorative text and both sides of templates. Text boxes were converted into approximate line geometry. No templates or images are bundled in the PWA.
- [Doctor Business card](https://www.kaggle.com/datasets/swastika3647/doctor-business-card), Swastika3647, CC0. This is a six-page PDF, not a labeled contact table. A separate spot check used ten manually bounded crops from the first page. It was not included in training.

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
