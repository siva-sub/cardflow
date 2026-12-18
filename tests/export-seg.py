"""Export a trained single-class YOLO11n-seg checkpoint or rebuild from numeric state."""
import argparse
import os
from pathlib import Path

import numpy as np
import onnx
import torch

from pack_conv import pack

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache"
RUN = CACHE / "card-seg"
RUN.mkdir(parents=True, exist_ok=True)
(CACHE / "seg-settings").mkdir(exist_ok=True)
os.environ.update(YOLO_CONFIG_DIR=str(CACHE / "seg-settings"), YOLO_OFFLINE="True",
                  YOLO_AUTOINSTALL="False", MPLCONFIGDIR=str(CACHE / "mpl"))

from ultralytics import YOLO
from ultralytics.nn.tasks import SegmentationModel


def restore(source):
    net = YOLO("yolo11n-seg.yaml")
    net.model = SegmentationModel("yolo11n-seg.yaml", nc=1, verbose=False)
    with np.load(source, allow_pickle=False) as state:
        net.model.load_state_dict({k: torch.from_numpy(v) for k, v in state.items()})
    net.model.names = {0: "card"}
    net.model.task = "segment"
    net.model.pt_path = str(RUN / "restored.pt")
    net.model.args = {"imgsz": 384, "task": "segment", "model": "yolo11n-seg.yaml", "data": "cards.yaml"}
    return net


def export(source=None, clutter=False):
    target = RUN / "refit" if clutter else RUN
    target.mkdir(exist_ok=True)
    if source:
        net = restore(source)
    else:
        checkpoint = RUN / ("refit" if clutter else "fit") / "weights" / "best.pt"
        net = YOLO(str(checkpoint))
        state = net.model.half().state_dict()
        np.savez_compressed(target / "trainable.npz", **{k: v.cpu().numpy() for k, v in state.items()})
        net.model.float()
    assert net.names == {0: "card"}
    path = net.export(format="onnx", imgsz=384, device="cpu", opset=17, simplify=True, dynamic=False)
    model = onnx.load(path)
    for field in model.metadata_props:
        if field.key == "description":
            field.value = "Cardflow YOLO11n-seg: visible business cards, 384px, int8 stored weights"
    pack(model)
    output = target / ("restored.onnx" if source else "cards.onnx")
    onnx.save(model, output)
    assert b"/home/" not in output.read_bytes()
    print(output.name, output.stat().st_size, "bytes, weight-only int8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--restore", type=Path)
    parser.add_argument("--clutter", action="store_true")
    args = parser.parse_args()
    export(args.restore, args.clutter)
