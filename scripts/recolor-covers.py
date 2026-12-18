#!/usr/bin/env python3
"""把封面池里的 SVG 配图重着色为官方皮肤深红 (#be0d1b) 色系。

只改颜色 token，不动结构/文字；输出到 static/img/covers/，文章正文配图保持原样。
用法: python scripts/recolor-covers.py
"""
import colorsys
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT, "static", "img")
OUT_DIR = os.path.join(SRC_DIR, "covers")

HEX_RE = re.compile(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")


def _to_rgb(h):
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def remap(hexstr):
    r, g, b = _to_rgb(hexstr)
    h, l, s = colorsys.rgb_to_hls(r / 255.0, g / 255.0, b / 255.0)
    hdeg = h * 360.0
    if s < 0.10:
        # 中性灰/黑白：保留明度，加一点深红暖调
        h2 = 350.0 / 360.0
        s2 = min(0.08, s + 0.03)
    else:
        # 暖色(橙黄)推向朱红 366°，冷色(蓝绿紫)推向玫红 338°，主色 red 落在 354°
        if hdeg <= 60:
            h2_deg = 350.0 + (hdeg / 60.0) * 14.0
        else:
            h2_deg = 350.0 - ((hdeg - 60.0) / 300.0) * 4.0
        h2 = (h2_deg % 360.0) / 360.0
        s2 = min(0.82, max(0.55, 0.58 + s * 0.28))
    l2 = l
    r2, g2, b2 = colorsys.hls_to_rgb(h2, l2, s2)
    return "#%02x%02x%02x" % (round(r2 * 255), round(g2 * 255), round(b2 * 255))


def recolor(text):
    return HEX_RE.sub(lambda m: remap(m.group(1)), text)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    covers_yml = os.path.join(ROOT, "data", "covers.yml")
    lines = open(covers_yml, encoding="utf-8").read().splitlines()
    out = []
    n = 0
    for line in lines:
        m = re.match(r"^(\s*-\s*)/img/([A-Za-z0-9._-]+\.svg)\s*$", line)
        if not m:
            out.append(line)
            continue
        src = os.path.join(SRC_DIR, m.group(2))
        dst = os.path.join(OUT_DIR, m.group(2))
        text = open(src, encoding="utf-8").read()
        open(dst, "w", encoding="utf-8", newline="\n").write(recolor(text))
        out.append(f"{m.group(1)}/img/covers/{m.group(2)}")
        n += 1
    open(covers_yml, "w", encoding="utf-8", newline="\n").write("\n".join(out) + "\n")
    print(f"recolored {n} svg covers -> static/img/covers/ ; covers.yml updated")


if __name__ == "__main__":
    main()
