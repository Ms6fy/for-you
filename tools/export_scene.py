"""Export the lily bouquet scene from lily_bouquet.py into web/scene_data.js.

Run from anywhere:  python web/tools/export_scene.py
The web renderer (web/renderer.js) consumes the generated data file.
"""
from __future__ import annotations

import base64
import json
import math
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = HERE.parent
ROOT = WEB.parent
sys.path.insert(0, str(ROOT))
os.environ.setdefault("SDL_VIDEODRIVER", "dummy")

import numpy as np  # noqa: E402
import pygame  # noqa: E402

import lily_bouquet as lb  # noqa: E402


def align4(buf: bytearray) -> None:
    while len(buf) % 4:
        buf.append(0)


def main() -> None:
    pygame.init()
    pygame.display.set_mode((1, 1), pygame.HIDDEN)
    painter = lb.Painter(lb.WIDTH, lb.HEIGHT)
    sc = painter.scene
    lil = sc.lilies

    n_fixed_chunks = int(np.asarray(sc.chunk_start).size) - len(lil.chunks)
    assert len(lil.chunks) == 18, len(lil.chunks)
    starts = np.asarray(sc.chunk_start)
    counts = np.asarray(sc.chunk_count)
    paper = np.asarray(sc.chunk_paper)
    grain = np.where(paper, lb.PAPER_GRAIN ** 2, 1.0)
    share = np.minimum(1.0, 0.85 * grain / lb.DENSITY ** 2)
    prefix = np.ceil(counts * share).astype(np.int64)
    assert (prefix <= counts).all()

    # ---- fixed points (only the selectable prefix of every chunk) ----
    sel = np.concatenate([np.arange(starts[i], starts[i] + prefix[i]) for i in range(n_fixed_chunks)])
    chunk_ids = np.repeat(np.arange(n_fixed_chunks, dtype=np.uint16), prefix[:n_fixed_chunks])
    nf = int(sel.size)
    pos = sc.pos[sel].astype(np.float32)
    nrm = np.clip(np.rint(sc.nrm[sel] * 127.0), -127, 127).astype(np.int8)
    col = np.clip(np.rint(sc.color[sel]), 0, 255).astype(np.uint8)
    mat = sc.material[sel].astype(np.uint8)
    fixed = np.zeros((nf, 24), np.uint8)
    fixed[:, 0:12] = pos.view(np.uint8).reshape(nf, 12)
    fixed[:, 12:15] = nrm.view(np.uint8)
    fixed[:, 15] = mat
    fixed[:, 16:19] = col
    fixed[:, 20:22] = chunk_ids.view(np.uint8).reshape(nf, 2)

    # ---- petals + dew (selectable prefix of each lily petal chunk) ----
    idx_parts, chunk_parts = [], []
    for li in range(9):
        st, cnt = int(lil.chunks[li][0]), int(lil.chunks[li][1])
        p = int(math.ceil(cnt * share[n_fixed_chunks + li]))
        idx_parts.append(np.arange(st, st + p))
        chunk_parts.append(np.full(p, n_fixed_chunks + li, np.uint16))
    pidx = np.concatenate(idx_parts)
    np_ = int(pidx.size)
    lily = lil.lily[pidx].astype(np.int64)
    row = lil.row[pidx].astype(np.int64)
    step = lil.step[pidx].astype(np.int64)
    # recover k (0..5) from the stored phi direction
    ang = np.arctan2(lil.sin_phi[pidx], lil.cos_phi[pidx])
    kk = np.rint(ang / (lb.TAU / 6.0)).astype(np.int64) % 6
    ref_c, ref_s = np.cos(lb.TAU * kk / 6.0), np.sin(lb.TAU * kk / 6.0)
    assert np.allclose(ref_c, lil.cos_phi[pidx], atol=1e-5)
    assert np.allclose(ref_s, lil.sin_phi[pidx], atol=1e-5)
    pmat = lil.material[pidx].astype(np.int64)
    assert (lily >= 0).all() and (lily < 9).all()
    assert (kk >= 0).all() and (kk < 6).all()
    assert (row >= 0).all() and (row < 18).all()
    meta = (lily & 15) | ((kk & 7) << 4) | ((pmat & 15) << 7) | ((row & 31) << 11) | ((step & 511) << 16)
    meta = meta.astype(np.uint32)
    surf = np.stack([lil.across[pidx], lil.lift[pidx], lil.tilt_v[pidx], lil.tilt_s[pidx]], axis=1).astype(np.float32)
    pcol = np.clip(np.rint(lil.color[pidx]), 0, 255).astype(np.uint8)
    chunk_petal = np.concatenate(chunk_parts).astype(np.uint16)
    petals = np.zeros((np_, 28), np.uint8)
    petals[:, 0:4] = meta.view(np.uint8).reshape(np_, 4)
    petals[:, 4:20] = surf.view(np.uint8).reshape(np_, 16)
    petals[:, 20:23] = pcol
    petals[:, 24:26] = chunk_petal.view(np.uint8).reshape(np_, 2)

    # ---- curve LUT (sin, cos, r, h) ----
    sn, cs, rr, hh, _ = lil.curves()
    lut = np.stack([sn.ravel(), cs.ravel(), rr.ravel(), hh.ravel()], axis=1).astype(np.float32)
    assert lut.shape == (18 * 321, 4), lut.shape

    # ---- lily frame / origin / size / bloom ----
    lily_frames = np.ascontiguousarray(lil.frames, np.float32)
    lily_origins = np.ascontiguousarray(lil.origins, np.float32)
    lily_size = np.ascontiguousarray(lil.size, np.float32)
    lily_bloom = np.ascontiguousarray(lil.bloom, np.float32)

    # ---- stamens (prefix of one lily, instanced 9x) ----
    st_cnt = int(lil.chunks[9][1])
    st_prefix = int(math.ceil(st_cnt * share[n_fixed_chunks + 9]))
    for li in range(1, 9):
        assert int(math.ceil(int(lil.chunks[9 + li][1]) * share[n_fixed_chunks + 9 + li])) == st_prefix
    st_pos = np.ascontiguousarray(lil.stamen_pos[:st_prefix], np.float32)
    st_nrm = np.ascontiguousarray(lil.stamen_nrm[:st_prefix], np.float32)
    st_col = np.clip(np.rint(lil.color[lil.petals:lil.petals + st_prefix]), 0, 255).astype(np.uint8)

    # ---- butterfly ----
    coarse = 0.80 * sc.cell_w / sc.focal * lb.CAMERA_DISTANCE
    fly = lb.Butterfly(coarse / 2.0)
    nw = len(fly.wing)
    nb = len(fly.body)
    fly_type = np.concatenate([np.ones(nw, np.int8), -np.ones(nw, np.int8), np.zeros(nb, np.int8)])
    wing_pos = np.zeros((nw, 3), np.float32)
    wing_pos[:, 0] = fly.wing[:, 0]
    wing_pos[:, 2] = fly.wing[:, 1]
    fly_pos = np.concatenate([wing_pos, wing_pos, fly.body.astype(np.float32)]).astype(np.float32)
    fly_nrm = np.concatenate([np.zeros((2 * nw, 3), np.float32), fly.body_n.astype(np.float32)]).astype(np.float32)
    fly_col = np.clip(np.rint(fly.color), 0, 255).astype(np.uint8)
    assert len(fly_col) == 2 * nw + nb
    nfly = len(fly_type)

    # ---- chunks: axis + hidden ----
    chunk_axis = np.asarray(sc.chunk_axis, np.float32)
    chunk_hidden = np.asarray(sc.chunk_hidden, np.float32)
    assert chunk_axis.shape == (n_fixed_chunks + 18, 3)

    # ---- glyph atlas ----
    chars = sorted(set("".join(t for group in lb.TOKENS for t in group)))
    flat_tokens = [t for group in lb.TOKENS for t in group]
    atlas = np.asarray(painter.atlas, np.uint32)
    assert atlas.shape == (len(chars), sc.cell_w, sc.cell_h)
    glyphs = np.ascontiguousarray((atlas & 0xFF).astype(np.uint8))

    # shading constants
    petal_shadow = np.array(lb.PETAL_SHADOW, np.float32) / 255.0
    ambient = np.array([0, 0.50, 0.54, 0.46, 0.38, 0.60, 0.58, 0.66, 0.62], np.float32)
    shine = np.array([0, 0.13, 0.25, 0.04, 0.12, 0.10, 0.38, 0.30, 0.20], np.float32)
    key_light = np.asarray(lb.KEY_LIGHT, np.float32)
    rim_light = np.asarray(lb.RIM_LIGHT, np.float32)

    # ---- pack binary ----
    blob = bytearray()
    layout: dict[str, list] = {}

    def section(name: str, arr: np.ndarray, dtype: str) -> None:
        nonlocal blob
        align4(blob)
        layout[name] = [dtype, len(blob), int(arr.size)]
        blob += arr.tobytes()

    section("fixed", fixed.reshape(-1), "u8")
    section("petals", petals.reshape(-1), "u8")
    section("lut", lut.reshape(-1), "f32")
    section("lilyFrames", lily_frames.reshape(-1), "f32")
    section("lilyOrigins", lily_origins.reshape(-1), "f32")
    section("lilySize", lily_size, "f32")
    section("lilyBloom", lily_bloom, "f32")
    section("stamenPos", st_pos.reshape(-1), "f32")
    section("stamenNrm", st_nrm.reshape(-1), "f32")
    section("stamenColor", st_col.reshape(-1), "u8")
    section("flyType", fly_type, "i8")
    section("flyPos", fly_pos.reshape(-1), "f32")
    section("flyNrm", fly_nrm.reshape(-1), "f32")
    section("flyColor", fly_col.reshape(-1), "u8")
    section("chunkAxis", chunk_axis.reshape(-1), "f32")
    section("chunkHidden", chunk_hidden, "f32")
    section("glyphs", glyphs.reshape(-1), "u8")

    meta_json = {
        "width": lb.WIDTH, "height": lb.HEIGHT,
        "cols": sc.cols, "rows": sc.rows, "cellW": sc.cell_w, "cellH": sc.cell_h,
        "focal": float(sc.focal), "cameraDistance": lb.CAMERA_DISTANCE, "cameraTilt": lb.CAMERA_TILT,
        "centerHeight": lb.CENTER_HEIGHT, "viewWidth": lb.VIEW_WIDTH,
        "brightness": lb.BRIGHTNESS, "outline": lb.OUTLINE, "cellFill": lb.CELL_FILL,
        "background": list(lb.BACKGROUND), "density": lb.DENSITY, "paperGrain": lb.PAPER_GRAIN,
        "turn": lb.TURN, "lilySteps": lil.STEPS,
        "lilyBloom": lily_bloom.tolist(),
        "spinSpeed": lb.SPIN_SPEED, "bloomTime": lb.BLOOM_TIME, "bloomStagger": lb.BLOOM_STAGGER,
        "bloomStart": lb.BLOOM_START, "bloomBreath": lb.BLOOM_BREATH,
        "wingCenter": lb.WING_CENTER, "wingSwing": lb.WING_SWING, "wingRate": lb.WING_RATE,
        "hover": lb.HOVER, "hoverRate": lb.HOVER_RATE,
        "butterflyAt": list(lb.BUTTERFLY_AT), "butterflyHeading": list(lb.BUTTERFLY_HEADING),
        "butterflyWings": lb.BUTTERFLY_WINGS,
        "ambient": ambient.tolist(), "shine": shine.tolist(),
        "petalShadow": petal_shadow.tolist(), "keyLight": key_light.tolist(), "rimLight": rim_light.tolist(),
        "username": lb.USERNAME,
        "nFixed": nf, "nPetals": np_, "nPetalsChunks": 9, "nStamens": st_prefix, "nFly": nfly,
        "nChunks": int(chunk_axis.shape[0]), "fixedChunks": n_fixed_chunks,
        "petalChunkBase": n_fixed_chunks, "stamenChunkBase": n_fixed_chunks + 9,
        "lilyCount": int(lil.count),
        "chars": "".join(chars), "tokens": flat_tokens, "tokenLens": [len(t) for t in flat_tokens],
        "material": {
            "EMPTY": 0, "LILY": 1, "STAMEN": 2, "ROSE": 3, "LEAF": 4, "PAPER": 5,
            "RIBBON": 6, "WING": 7, "DEW": 8,
        },
    }
    payload = {
        "meta": meta_json,
        "layout": layout,
        "bin": base64.b64encode(bytes(blob)).decode("ascii"),
    }
    out = WEB / "scene_data.js"
    with open(out, "w", encoding="utf-8") as f:
        f.write("// Generated by web/tools/export_scene.py — do not edit by hand.\n")
        f.write("window.LILY_SCENE = ")
        json.dump(payload, f, separators=(",", ":"))
        f.write(";\n")
    print("wrote", out, f"({out.stat().st_size/1e6:.2f} MB)")
    print(f"fixed points: {nf:,} (of {sc.fixed:,})  petals: {np_:,} (of {lil.petals:,})  stamens: {st_prefix:,} x9  fly: {nfly:,}")
    print(f"blob: {len(blob)/1e6:.2f} MB  chunks: {meta_json['nChunks']} (fixed {n_fixed_chunks})")
    print("chars:", meta_json["chars"])


if __name__ == "__main__":
    main()
