"""Deja aparte la estructura de Cohere y anota de qué parte del modelo oficial sale cada peso.

La extensión baja el modelo oficial por pedazos y saca cada peso con `extension/voice/shrink.js`.
Uso: python estructura.py <carpeta de cuantizar.py> <model.safetensors> <salida>
"""

import gzip
import hashlib
import json
import struct
import sys

import numpy as np
import onnx
from onnx import TensorProto

source, weights, out = sys.argv[1:4]
MOST = 64 * 2**20  # Lo que se baja de una vez.
LEAST = 1024  # Los pesos más chicos se quedan en la estructura.

with open(weights, "rb") as file:
    length = struct.unpack("<Q", file.read(8))[0]
    header = json.loads(file.read(length))
header.pop("__metadata__", None)
start = 8 + length
tensors = sorted(header.items(), key=lambda item: item[1]["data_offsets"][0])
stored = np.memmap(weights, dtype=np.uint8, mode="r")


def read(info):
    a, b = info["data_offsets"]
    half = stored[start + a : start + b].view(np.uint16).astype(np.uint32)
    return (half << 16).view(np.float32).reshape(info["shape"])


def digest(array):
    return hashlib.sha1(np.ascontiguousarray(array).tobytes()).hexdigest() + str(array.dtype)


def prune(graph):
    """Quita lo que no lleva al texto, como las cabezas que marcan los tiempos."""
    needed = {output.name for output in graph.output}
    nodes = []
    for node in reversed(graph.node):
        if needed & set(node.output):
            needed |= set(node.input)
            nodes.append(node)
    items = [item for item in graph.initializer if item.name in needed]
    del graph.node[:], graph.initializer[:]
    graph.node.extend(reversed(nodes))
    graph.initializer.extend(items)


chunks = []
for model, prefix in (("enc8", "encoder."), ("dec8", "transf_decoder.")):
    proto = onnx.load(f"{source}/{model}.onnx", load_external_data=False)
    data = np.memmap(f"{source}/{model}.data", dtype=np.uint8, mode="r")
    prune(proto.graph)
    wanted = {}
    for item in proto.graph.initializer:
        if item.external_data:
            place = {e.key: e.value for e in item.external_data}
            a, n = int(place["offset"]), int(place["length"])
            raw = bytes(data[a : a + n])
        else:
            raw = item.raw_data
        if len(raw) < LEAST and not item.external_data:
            continue
        kind = {TensorProto.INT8: "int8", TensorProto.FLOAT: "float32"}.get(item.data_type)
        wanted.setdefault(hashlib.sha1(raw).hexdigest() + str(kind), []).append((item, raw))
    left = {item.name for group in wanted.values() for item, _ in group}
    chunk = None
    for name, info in tensors:
        if not name.startswith(prefix) or info["dtype"] != "BF16":
            continue
        value = read(info)
        found = [("copia", value)]
        if value.ndim == 2 or (value.ndim == 3 and value.shape[2] == 1):
            flat = value.reshape(value.shape[0], value.shape[1]).T
            scale = (np.maximum(np.abs(flat).max(0), 1e-9) / 127).astype(np.float32)
            found += [("escala", scale), ("peso", np.clip(np.rint(flat / scale), -127, 127).astype(np.int8))]
        for how, array in found:
            for item, _ in wanted.pop(digest(array), []):
                left.discard(item.name)
                a, b = (start + at for at in info["data_offsets"])
                if chunk is None or chunk["model"] != model or b - chunk["from"] > MOST:
                    chunk = {"model": model, "from": a, "to": b, "size": 0, "weights": []}
                    chunks.append(chunk)
                chunk["to"] = b
                chunk["size"] += -chunk["size"] % 64
                rows = value.shape[0]
                chunk["weights"].append([how, a - chunk["from"], rows, value.size // rows, chunk["size"]])
                item.ClearField("raw_data")
                item.ClearField("external_data")
                item.data_location = TensorProto.EXTERNAL
                for key, val in (("location", str(len(chunks) - 1)), ("offset", chunk["size"]), ("length", array.nbytes)):
                    item.external_data.add(key=key, value=str(val))
                chunk["size"] += array.nbytes
    kept = 0
    for group in wanted.values():
        for item, raw in group:
            item.ClearField("external_data")
            item.ClearField("data_location")
            item.raw_data = raw
            kept += len(raw)
    print(model, "sin par:", len(left), kept, sorted(left)[:12])
    with open(f"{out}/{model}.onnx.gz", "wb") as file:
        file.write(gzip.compress(proto.SerializeToString(), 9, mtime=0))
json.dump(chunks, open(f"{out}/chunks.json", "w"), separators=(",", ":"))
print(len(chunks), "pedazos; bajan", sum(c["to"] - c["from"] for c in chunks) / 1e6, "MB, quedan", sum(c["size"] for c in chunks) / 1e6)
