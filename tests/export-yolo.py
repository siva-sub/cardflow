"""Export fixed-resolution field detectors to the private browser benchmark cache."""

import os
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper

CACHE = Path(__file__).resolve().parents[1] / ".cache"
RUN = CACHE / "yolo-compare"
RUN.mkdir(parents=True,exist_ok=True)
(CACHE / "yolo-settings").mkdir(exist_ok=True)
os.environ.update(YOLO_CONFIG_DIR=str(CACHE / "yolo-settings"), YOLO_OFFLINE="True",
                  YOLO_AUTOINSTALL="False", MPLCONFIGDIR=str(CACHE / "mpl"))
from ultralytics import YOLO
from ultralytics.nn.tasks import DetectionModel
import torch

LABELS = ["company", "position", "name", "address", "email", "phone", "website"]


def restore(name, source):
    # Recreate a trainable network without loading a pickle or an optimizer checkpoint.
    net = YOLO(name + ".yaml")
    net.model = DetectionModel(name + ".yaml", nc=len(LABELS), verbose=False)
    with np.load(source, allow_pickle=False) as weights:
        net.model.load_state_dict({k: torch.from_numpy(v) for k, v in weights.items()})
    net.model.names = dict(enumerate(LABELS))
    net.model.task = "detect"
    net.model.pt_path = str(RUN / (name + "-restored.pt"))
    net.model.args = {"imgsz": 384, "task": "detect", "model": name + ".yaml", "data":"cards.yaml"}
    return net


def pack(model):
    # Weight-only quantization. Constant folding restores ordinary CPU-friendly float convolutions.
    graph = model.graph
    unpack = []
    for kernel in list(graph.initializer):
        if kernel.data_type != onnx.TensorProto.FLOAT or len(kernel.dims) != 4:
            continue
        name = kernel.name
        weights = numpy_helper.to_array(kernel)
        scale = np.maximum(np.abs(weights).max(axis=(1, 2, 3), keepdims=True) / 127, 1e-10)
        quant = np.rint(weights / scale).astype(np.int8)
        graph.initializer.remove(kernel)
        graph.initializer.extend([numpy_helper.from_array(quant, name + ".int8"),
                                  numpy_helper.from_array(scale, name + ".scale")])
        unpack.append(helper.make_node("Cast", [name+".int8"], [name+".fp"], to=onnx.TensorProto.FLOAT))
        unpack.append(helper.make_node("Mul", [name+".fp", name+".scale"], [name]))
    nodes = list(graph.node)
    del graph.node[:]
    graph.node.extend(unpack + nodes)
    onnx.checker.check_model(model)


def export(name, source=None):
    assert name in ("yolo11n", "yolo26n")
    if source:
        net = restore(name, source)
    else:
        checkpoint = RUN / name / "weights" / "best.pt"
        assert checkpoint.is_file()
        net = YOLO(str(checkpoint))
        # Export numeric state only for modification and fine-tuning. No paths, samples,
        # metrics, pickled classes or third-party contact information in the state archive.
        state = net.model.half().state_dict()
        np.savez_compressed(RUN / (name + ".npz"), **{k: v.cpu().numpy() for k, v in state.items()})
        net.model.float()
    assert list(net.names.values()) == LABELS
    path = net.export(format="onnx", imgsz=384, batch=1, device="cpu", opset=17,
                      simplify=True, dynamic=False)
    model = onnx.load(path)
    for field in model.metadata_props:
        if field.key == "description":
            field.value = f"Cardflow {name}: seven business-card fields, 384px, int8 stored weights"
    pack(model)
    output = RUN / (name + ("-restored.onnx" if source else ".onnx"))
    onnx.save(model, output)
    assert b"/home/" not in output.read_bytes()
    print(name, output.stat().st_size, "bytes, weight-only int8")


if __name__ == "__main__":
    if sys.argv[1] == "--restore":
        export(sys.argv[2], Path(sys.argv[3]))
    else:
        for model in sys.argv[1:]:
            export(model)
