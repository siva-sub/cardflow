"""Run the two comparison fits locally. No uploads, production edits, or private user scans."""

import os
import sys
from pathlib import Path

CACHE = Path(__file__).resolve().parents[1] / ".cache"
RUN = CACHE / "yolo-compare"
SETTINGS = CACHE / "yolo-settings"
SETTINGS.mkdir(exist_ok=True)
os.environ.update(YOLO_CONFIG_DIR=str(SETTINGS), YOLO_OFFLINE="True", YOLO_AUTOINSTALL="False",
                  WANDB_MODE="disabled", COMET_MODE="DISABLED", MPLCONFIGDIR=str(CACHE / "mpl"))

import torch
from ultralytics import YOLO, settings

settings.update({k: False for k in ("sync", "hub", "wandb", "comet", "dvc", "mlflow", "neptune",
                                    "tensorboard", "clearml", "raytune")})


def train(name):
    if name not in ("yolo11n", "yolo26n"):
        raise ValueError("Expected yolo11n or yolo26n")
    # Keep checkpoints and all auxiliary files under .cache. Load locally verified weights.
    os.chdir(RUN)
    assert (RUN / f"{name}.pt").is_file()
    assert (RUN / "cards.yaml").is_file()
    print("Training", name, "on", torch.cuda.get_device_name(0))
    model = YOLO(str(RUN / f"{name}.pt"))
    # Cards are already cropped. No flips, mosaic, mixup, perspective, or hue shifts.
    model.train(data=str(RUN / "cards.yaml"), project=str(RUN), name=name,
                imgsz=384, epochs=32, batch=8, device=0, workers=2, seed=9,
                plots=False, verbose=False, save=True, patience=12, optimizer="AdamW",
                lr0=0.001, lrf=0.05, warmup_epochs=2, cos_lr=True,
                mosaic=0, close_mosaic=0, mixup=0, fliplr=0, flipud=0,
                translate=0.04, scale=0.15, degrees=2, hsv_h=0, hsv_s=0.15, hsv_v=0.12)


if __name__ == "__main__":
    train(sys.argv[1])
