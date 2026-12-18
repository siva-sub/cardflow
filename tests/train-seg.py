"""Fine-tune YOLO11n-seg on the exact visible shapes from seg-data.py."""
import hashlib
import os
import sys
from pathlib import Path

CACHE = Path(__file__).resolve().parents[1] / ".cache"
RUN = CACHE / "card-seg"
SETTINGS = CACHE / "seg-settings"
SETTINGS.mkdir(parents=True, exist_ok=True)
os.environ.update(YOLO_CONFIG_DIR=str(SETTINGS), YOLO_OFFLINE="True", YOLO_AUTOINSTALL="False",
                  WANDB_MODE="disabled", COMET_MODE="DISABLED", MPLCONFIGDIR=str(CACHE / "mpl"))

from ultralytics import YOLO, settings


def train():
    settings.update({k: False for k in ("sync", "hub", "wandb", "comet", "dvc", "mlflow",
                                       "neptune", "tensorboard", "clearml", "raytune")})
    os.chdir(RUN)
    base = RUN / "yolo11n-seg.pt"
    digest = "55ed65c56c91713d23e8402371c6c49a6fd84f257f7dce452e8d70e41dcbe152"
    if hashlib.sha256(base.read_bytes()).hexdigest() != digest:
        raise ValueError("Unexpected pretrained weights; check the download")
    # Ultralytics uses this second checkpoint for its automatic mixed precision self-test.
    probe = "9b09cc8bf347f0fc8a5f7657480587f25db09b34bf33b0652110fb03a8ad4fef"
    if hashlib.sha256((RUN / "yolo26n.pt").read_bytes()).hexdigest() != probe:
        raise ValueError("Unexpected AMP self-test weights; check the download")
    clutter = "--clutter" in sys.argv
    name = "refit" if clutter else "fit"
    dataset = "clutter" if clutter else "data"
    if clutter:
        base = RUN / "fit" / "weights" / "best.pt"
    if (RUN / name).exists():
        raise FileExistsError("Save the previous fit under a different name before training")
    # The renderer handles occlusion, jitter and perspective. No mosaic tiles, mask
    # overlap rewriting or synthetic splices during training.
    YOLO(str(base)).train(data=str(RUN / dataset / "cards.yaml"), project=str(RUN), name=name,
        imgsz=384, batch=12, epochs=7 if clutter else 18, patience=7, device=0, workers=2, seed=63,
        plots=False, verbose=False, save=True, optimizer="AdamW", lr0=.00065 if clutter else .001,
        lrf=.06, freeze=10 if clutter else None,
        warmup_epochs=1.5, cos_lr=True, overlap_mask=False, mask_ratio=2,
        mosaic=0, close_mosaic=0, mixup=0, fliplr=0, flipud=0, copy_paste=0,
        translate=.015, scale=.04, degrees=0, hsv_h=.02, hsv_s=.22, hsv_v=.16)


if __name__ == "__main__":
    train()
