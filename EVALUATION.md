# Cardflow: evaluation and training notes

## What is trained

Cardflow uses [Indra Tiny v1](https://huggingface.co/datalab-to/indra-tiny/tree/v1) detector, recognizer and orientation weights unchanged, with browser-side preprocessing and CTC decoding based on [Indra](https://github.com/datalab-to/indra). The field model is a **separate** eight-way regularized linear classifier (seven fields plus other). It uses line geometry, word and digit patterns, domain overlap and role/company hints, not memorized names. The model is roughly 2 KB. Rules extract numbers, emails and domains, combine predictions with contact-like text, and give structured QR data priority. This is not fine-tuning the Indra character recognizer.

Research included [CardSnaply](https://github.com/ersamirdhakal/CardSnaply) for local contact storage and QR, [Scanner](https://github.com/MeredyddKJones/scanner) for batch camera workflows, and [doc-scanner](https://github.com/quannqit/doc-scanner) for edge geometry. Cardflow uses the last library plus its own multi-region selection and tracking. [Donut Bizcard](https://huggingface.co/AzironaZack/donut-base-bizcard_7) and [LayoutLMv2 business card](https://huggingface.co/annamalai-s/business_card_token_layoutlmv2_geons) each have over 800 MB of model weights; the latter is token classification, not an OCR replacement. No comparable accuracy benchmark was found for those checkpoints. No claim of comparative accuracy is made.

## Data

- [Business_card_dataset](https://www.kaggle.com/datasets/thitenguyen/business-card-dataset), LAM DUY, v1, Apache-2.0. The supplied archive SHA-256 `45cf2f19fafdc795efb5c84680ef859e1f38357a3f4486ecc4653b6a1fb43287` matched the Kaggle download. Only one copy was counted. Browser OCR produced 5,803 training lines from the 720 training images, including augmented variants. The 16 validation images were not used for training. Labels are COCO rectangles, not contact transcripts. An OCR line gets the label of the box covering the largest share above 50%, else `other`. Images are used as supplied, with no geometric preprocessing changing annotation coordinates.
- [LICA](https://huggingface.co/datasets/lica-world/lica-dataset), Lica World, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). All 28 business-card layouts in this public mixed-design sample supplied 131 additional manually tagged component lines. They were used for training, not as a test set. Counts include decorative text and both sides of templates. Text boxes were converted into approximate line geometry. No templates or images are bundled in the PWA.
- [Doctor Business card](https://www.kaggle.com/datasets/swastika3647/doctor-business-card), Swastika3647, CC0. This is a six-page PDF, not a labeled contact table. A separate spot check used ten manually bounded crops from the first page. It was not included in training.

## Held-out line classification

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

## Optional region-detector comparison

The shipped app uses OCR line detection and a small field classifier, not a YOLO model. To try a separately trained detector, run `python3 tests/prepare-yolo.py` after preparing the Kaggle data above. It converts COCO rectangles to normalized center/width/height labels. Confirmed 4,157 training boxes across 720 images and 90 validation boxes across 16 images. Only company, position, name, address, email, phone and website have supervision. Logos and QR codes are not annotated. The app decodes QR codes separately.

For a local experiment with the Ultralytics CLI installed separately and suitable weights available, run from the project root:

```sh
yolo detect train data=.cache/yolo-fields/fields.yaml model=yolo11n.pt imgsz=640 batch=4 epochs=40 seed=9 project=.cache/experiments name=fields11
yolo detect train data=.cache/yolo-fields/fields.yaml model=yolo26n.pt imgsz=640 batch=4 epochs=40 seed=9 project=.cache/experiments name=fields26
```

Check licensing before distributing a trained model. Keep training logs, samples and weights private. Compare name recall and exact extracted contacts, not just box accuracy. Benchmark the exported model on the intended phone, including OCR, memory and download size. No YOLO weights were trained or added to this release.
