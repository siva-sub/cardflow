"""Pack the three Apache-2.0 Paddle models for offline use. Requires numpy, onnx and PyYAML."""
import json
from pathlib import Path
import numpy as np
import onnx
from onnx import helper, numpy_helper as tensors
import yaml

out = Path("models/paddle")
out.mkdir(parents=True, exist_ok=True)

def pack(lang, name):
    source = Path(".cache") / name
    model = onnx.load(source / "inference.onnx")
    g = model.graph
    original = list(g.node)
    del g.node[:]

    # Store large kernels in signed 8-bit, scaled separately per output.
    # Cast + Mul fold into ordinary float constants during session creation.
    def compress(tensor, key):
        if tensor.data_type != onnx.TensorProto.FLOAT or np.prod(tensor.dims) < 1500:
            return False
        a = tensors.to_array(tensor)
        axes = (0,) if a.ndim == 2 else tuple(range(1, a.ndim))
        scale = np.maximum(np.max(np.abs(a), axis=axes, keepdims=True) / 127, 1e-10)
        codes = np.rint(a / scale).astype(np.int8)
        for tag, values in [(".quant", codes), (".mult", scale)]:
            g.node.append(helper.make_node("Constant", [], [key+tag], value=tensors.from_array(values)))
        g.node.append(helper.make_node("Cast", [key+".quant"], [key+".float"], to=onnx.TensorProto.FLOAT))
        g.node.append(helper.make_node("Mul", [key+".float",key+".mult"], [key]))
        return True

    for t in list(g.initializer):
        if compress(t, t.name):
            g.initializer.remove(t)
    used = {key for node in original for key in node.input}
    for node in original:
        if node.op_type == "Constant" and node.output[0] not in used:
            continue
        if node.op_type == "Constant" and compress(node.attribute[0].t, node.output[0]):
            continue
        g.node.append(node)
    onnx.checker.check_model(model)
    onnx.save(model, out / f"{lang}.onnx")
    config = yaml.safe_load((source / "inference.yml").read_text())
    symbols = ["", *config["PostProcess"]["character_dict"], " "]
    (out / f"{lang}.json").write_text(json.dumps(symbols, ensure_ascii=False,separators=(",",":")))
    print(lang, len(symbols), (out / f"{lang}.onnx").stat().st_size, "bytes")

pack("zh", "PP-OCRv6_tiny_rec_onnx")
pack("ja", "PP-OCRv5_mobile_rec_onnx")
pack("ko", "korean_PP-OCRv5_mobile_rec_onnx")
