#!/usr/bin/env python3
"""生成 iOS 应用图标（1024x1024，无 alpha，App Store 要求）。

图形语言沿用 app 本身的配色：品牌蓝渐变底 + 白色答题卡 + 三条选项，
第一行是「已选中」的状态（蓝底白勾）。纯几何绘制，3 倍超采样后降采样。

用法：
    python scripts/make-icon.py            # 输出到 QuizApp/Assets.xcassets/AppIcon.appiconset/icon-1024.png
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SIZE = 1024
SS = 3  # 超采样倍数
W = SIZE * SS

BRAND = (0x3B, 0x7E, 0xF0)
BRAND_LIGHT = (0x5B, 0x93, 0xF5)
CARD = (0xFF, 0xFF, 0xFF)
ROW_DONE = (0x3B, 0x7E, 0xF0)
ROW_IDLE = (0xDD, 0xE6, 0xF5)
RING_IDLE = (0xC3, 0xD4, 0xEE)

OUT = Path(__file__).resolve().parent.parent / "QuizApp" / "Assets.xcassets" / "AppIcon.appiconset" / "icon-1024.png"


def gradient_background() -> Image.Image:
    yy, xx = np.mgrid[0:W, 0:W]
    t = ((xx + yy) / float(2 * W - 2))[..., None]
    c1 = np.array(BRAND, dtype=np.float64)
    c2 = np.array(BRAND_LIGHT, dtype=np.float64)
    arr = (c1 * (1.0 - t) + c2 * t).astype(np.uint8)
    return Image.fromarray(arr, "RGB").convert("RGBA")


def draw_icon() -> Image.Image:
    img = gradient_background()

    # ---- 卡片几何 ----
    card_w = int(0.60 * W)
    card_h = int(0.735 * W)
    card_x = (W - card_w) // 2
    card_y = (W - card_h) // 2
    radius = int(0.145 * W)
    card_box = (card_x, card_y, card_x + card_w, card_y + card_h)

    # ---- 投影 ----
    shadow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    off = int(0.012 * W)
    sd.rounded_rectangle(
        (card_box[0] + off // 2, card_box[1] + off, card_box[2] + off // 2, card_box[3] + off),
        radius=radius,
        fill=(0x1E, 0x4C, 0xA8, 90),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(int(0.022 * W)))
    img = Image.alpha_composite(img, shadow)

    d = ImageDraw.Draw(img)
    d.rounded_rectangle(card_box, radius=radius, fill=CARD)

    # ---- 三行选项 ----
    rows = 3
    ring_d = int(0.125 * W)
    bar_h = int(0.052 * W)
    bar_w = int(0.285 * W)
    pad_left = int(0.085 * W)
    gap = int(0.055 * W)

    block_h = rows * ring_d + (rows - 1) * gap
    top = card_y + (card_h - block_h) // 2

    for i in range(rows):
        cy = top + i * (ring_d + gap) + ring_d // 2
        cx = card_x + pad_left + ring_d // 2

        # 选项圆圈
        ring_box = (cx - ring_d // 2, cy - ring_d // 2, cx + ring_d // 2, cy + ring_d // 2)
        if i == 0:
            d.ellipse(ring_box, fill=ROW_DONE)
            # 白色对勾
            stroke = int(0.016 * W)
            p1 = (cx - int(0.030 * W), cy + int(0.002 * W))
            p2 = (cx - int(0.008 * W), cy + int(0.026 * W))
            p3 = (cx + int(0.034 * W), cy - int(0.026 * W))
            d.line([p1, p2], fill=CARD, width=stroke, joint="curve")
            d.line([p2, p3], fill=CARD, width=stroke, joint="curve")
        else:
            d.ellipse(ring_box, outline=RING_IDLE, width=int(0.013 * W))

        # 右侧条
        bar_x = card_x + pad_left + ring_d + int(0.058 * W)
        bar_box = (
            bar_x,
            cy - bar_h // 2,
            bar_x + bar_w,
            cy + bar_h // 2,
        )
        d.rounded_rectangle(bar_box, radius=bar_h // 2, fill=ROW_DONE if i == 0 else ROW_IDLE)

    return img


def main() -> None:
    icon = draw_icon().resize((SIZE, SIZE), Image.LANCZOS)
    # iOS 图标不允许带 alpha 通道，转成 RGB 再存。
    icon = icon.convert("RGB")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    icon.save(OUT, format="PNG", optimize=True)
    print(f"icon -> {OUT}  ({OUT.stat().st_size} bytes, {SIZE}x{SIZE})")


if __name__ == "__main__":
    main()
