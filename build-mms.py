"""Store large MMS weights in FP16 and expose VITS duration scaling."""

import hashlib
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

data = Path(sys.argv[1]).read_bytes()
if (
    hashlib.sha256(data).hexdigest()
    != "a256cb95f9a22f859ec13e402e6849e76de9da539c140e5c9ebdd9c653446a2c"
):
    raise ValueError("Unexpected MMS model revision")
model = onnx.load_from_string(data)
graph = model.graph
graph.input.append(helper.make_tensor_value_info("length_scale", TensorProto.FLOAT, []))
scale = next(node for node in graph.node if node.name == "/Constant_1")
scale.CopyFrom(
    helper.make_node(
        "Identity", ["length_scale"], list(scale.output), name="DurationScale"
    )
)
# Keep all operators (including RandomNormalLike) in native float32.
for tensor in graph.initializer:
    if tensor.data_type != TensorProto.FLOAT or len(tensor.raw_data) < 4096:
        continue
    name = tensor.name
    weights = numpy_helper.to_array(tensor).astype(np.float16)
    if not np.isfinite(weights).all():
        raise ValueError(name)
    tensor.CopyFrom(numpy_helper.from_array(weights, name + "_fp16"))
    graph.node.insert(
        0, helper.make_node("Cast", [tensor.name], [name], to=TensorProto.FLOAT)
    )
onnx.checker.check_model(model)
onnx.save(model, "mms-mlg.onnx")
