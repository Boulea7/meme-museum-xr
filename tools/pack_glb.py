#!/usr/bin/env python3
"""Pack a glTF asset (``.gltf`` + external ``.bin``/textures, or a ``.glb``
whose images are still external relative URIs) into one self-contained GLB.

Standard library only. Run with ``python3 -I tools/pack_glb.py <input> <out.glb>``.

The original geometry buffer is kept as the first region of the GLB BIN chunk;
external image files are appended (4-byte aligned) and referenced through new
bufferViews. No geometry or texture pixels are modified.
"""
import json
import os
import struct
import sys

GLB_MAGIC = 0x46546C67  # 'glTF' (as LE uint32)
CHUNK_JSON = 0x4E4F534A  # 'JSON' bytes 4A 53 4F 4E unpacked little-endian
CHUNK_BIN = 0x004E4942   # 'BIN\0' bytes 42 49 4E 00 unpacked little-endian


def align4(n):
    return (n + 3) & ~3


def read_glb(path):
    data = open(path, "rb").read()
    magic, version, total = struct.unpack("<4sII", data[:12])
    if magic != b"glTF":
        raise ValueError(f"not a GLB: {path}")
    off = 12
    j = None
    bin_blob = b""
    while off < len(data):
        clen, ctype = struct.unpack("<II", data[off:off + 8])
        off += 8
        chunk = data[off:off + clen]
        off += clen
        if ctype == CHUNK_JSON:
            j = json.loads(chunk.decode("utf-8").rstrip(" \x00\n"))
        elif ctype == CHUNK_BIN:
            bin_blob = chunk
    if j is None:
        raise ValueError(f"GLB has no JSON chunk: {path}")
    return j, bin_blob


def load_gltf(path):
    j = json.load(open(path, encoding="utf-8"))
    base = os.path.dirname(os.path.abspath(path))
    bin_blob = b""
    buffers = j.get("buffers", [])
    if buffers:
        uri = buffers[0].get("uri")
        if uri and not uri.startswith("data:"):
            with open(os.path.join(base, uri), "rb") as f:
                bin_blob = f.read()
        elif not uri:
            # GLB-style JSON handed as .gltf with no uri: no external bin.
            bin_blob = b""
    return j, bin_blob, base


def mime_for(uri):
    u = uri.lower().split("?", 1)[0]
    if u.endswith(".png"):
        return "image/png"
    if u.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if u.endswith(".webp"):
        return "image/webp"
    return "application/octet-stream"


def pack(input_path, out_path):
    if input_path.lower().endswith(".glb"):
        j, bin_blob = read_glb(input_path)
        base = os.path.dirname(os.path.abspath(input_path))
    else:
        j, bin_blob, base = load_gltf(input_path)

    buffer_views = j.setdefault("bufferViews", [])
    images = j.setdefault("images", [])

    # Start the GLB BIN with the original geometry buffer (trim to declared
    # byteLength when the GLB chunk carries alignment padding).
    declared = (j.get("buffers") or [{}])[0].get("byteLength")
    if declared is not None and len(bin_blob) >= declared:
        bin_blob = bin_blob[:declared]
    bin_parts = [bin_blob]
    bin_len = len(bin_blob)

    for img in images:
        if "bufferView" in img:
            continue  # already embedded
        uri = img.get("uri", "")
        if not uri or uri.startswith("data:"):
            continue
        img_path = os.path.join(base, uri)
        img_bytes = open(img_path, "rb").read()
        offset = align4(bin_len)
        if offset > bin_len:
            pad = offset - bin_len
            bin_parts.append(b"\x00" * pad)
            bin_len += pad
        bv_index = len(buffer_views)
        buffer_views.append({
            "buffer": 0,
            "byteOffset": offset,
            "byteLength": len(img_bytes),
        })
        bin_parts.append(img_bytes)
        bin_len += len(img_bytes)
        img.pop("uri", None)
        img["bufferView"] = bv_index
        img["mimeType"] = mime_for(uri)

    # Single GLB buffer covering the whole BIN chunk.
    j["buffers"] = [{"byteLength": align4(bin_len)}]

    bin_chunk = b"".join(bin_parts)
    if len(bin_chunk) < align4(bin_len):
        bin_chunk += b"\x00" * (align4(bin_len) - len(bin_chunk))

    json_bytes = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_padded = json_bytes + b" " * (align4(len(json_bytes)) - len(json_bytes))

    total = 12 + 8 + len(json_padded) + 8 + len(bin_chunk)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(json_padded), CHUNK_JSON))
        f.write(json_padded)
        f.write(struct.pack("<II", len(bin_chunk), CHUNK_BIN))
        f.write(bin_chunk)

    # ---- validation pass ----
    vj, vbin = read_glb(out_path)
    assert len(vbin) >= vj["buffers"][0]["byteLength"]
    for bv in vj.get("bufferViews", []):
        end = bv.get("byteOffset", 0) + bv["byteLength"]
        assert end <= len(vbin), ("bufferView out of range", bv)
    for img in vj.get("images", []):
        if "bufferView" in img:
            bv = vj["bufferViews"][img["bufferView"]]
            magic = vbin[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + 8]
            assert magic[:2] == b"\xff\xd8" or magic[:4] == b"\x89PNG", ("bad image magic", img, magic[:8])
    print(f"packed {os.path.basename(out_path)}: {os.path.getsize(out_path)} bytes, "
          f"images embedded={sum(1 for i in vj.get('images',[]) if 'bufferView' in i)}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print("usage: pack_glb.py <input.gltf|input.glb> <output.glb>", file=sys.stderr)
        sys.exit(2)
    pack(sys.argv[1], sys.argv[2])
