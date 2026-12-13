"""Background removal for plain-backdrop character images / video frames.

Flood-fills from the image borders through pixels close to the sampled
backdrop colour, then feathers the matte edge. Works on the solid grey
studio backdrop used for the master images and motion clips.
"""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageFilter


def remove_backdrop(img: Image.Image, tol: float = 42.0, feather: float = 1.2) -> Image.Image:
    rgb = np.asarray(img.convert("RGB")).astype(np.int32)
    h, w, _ = rgb.shape
    # Sample backdrop colour from the four corners.
    corners = np.array([rgb[2, 2], rgb[2, w - 3], rgb[h - 3, 2], rgb[h - 3, w - 3]])
    bg = corners.mean(axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    near_bg = dist < tol

    # Flood fill (BFS over a downscaled mask is unnecessary at our sizes;
    # use iterative dilation from the border constrained to near_bg).
    reachable = np.zeros((h, w), dtype=bool)
    reachable[0, :] = near_bg[0, :]
    reachable[-1, :] = near_bg[-1, :]
    reachable[:, 0] = near_bg[:, 0]
    reachable[:, -1] = near_bg[:, -1]
    # BFS with a stack in numpy-friendly chunks.
    from collections import deque

    q = deque()
    ys, xs = np.nonzero(reachable)
    for y, x in zip(ys.tolist(), xs.tolist()):
        q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and near_bg[ny, nx] and not reachable[ny, nx]:
                reachable[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(reachable, 0, 255).astype(np.uint8)
    # Soften pixels that are close to the backdrop colour at the matte edge.
    soft = np.clip((dist - tol * 0.55) / max(tol * 0.45, 1.0), 0.0, 1.0)
    alpha = np.minimum(alpha, (soft * 255).astype(np.uint8))
    out = img.convert("RGBA")
    a = Image.fromarray(alpha)
    if feather > 0:
        a = a.filter(ImageFilter.GaussianBlur(feather))
    out.putalpha(a)
    return out


def trim(img: Image.Image, pad: int = 4) -> Image.Image:
    bbox = img.getbbox()
    if bbox is None:
        return img
    l = max(0, bbox[0] - pad)
    t = max(0, bbox[1] - pad)
    r = min(img.width, bbox[2] + pad)
    b = min(img.height, bbox[3] + pad)
    return img.crop((l, t, r, b))
