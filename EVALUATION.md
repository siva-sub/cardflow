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
