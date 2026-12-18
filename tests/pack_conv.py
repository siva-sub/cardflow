"""Per-output-channel weight storage for browser convolution models."""

import numpy as np
import onnx
from onnx import helper, numpy_helper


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
