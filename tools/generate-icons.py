from __future__ import annotations

import math
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
SHELL_ICONS = ROOT / "apps" / "os-shell" / "public" / "assets" / "icons"
NOTEPAD_ICONS = ROOT / "apps" / "examples-notepad" / "public" / "assets" / "icons"
SIZES = (32, 64, 128, 256, 512)
CANVAS = 1024
SCALE = CANVAS / 256


def xy(value: float) -> int:
    return round(value * SCALE)


def rect(values: tuple[float, float, float, float]) -> tuple[int, int, int, int]:
    return tuple(xy(value) for value in values)  # type: ignore[return-value]


def draw_round(draw: ImageDraw.ImageDraw, values: tuple[float, float, float, float], radius: float, fill: str, outline: str | None = None, width: float = 1) -> None:
    draw.rounded_rectangle(rect(values), radius=xy(radius), fill=fill, outline=outline, width=xy(width) if outline else 1)


def draw_line(draw: ImageDraw.ImageDraw, values: list[tuple[float, float]], fill: str, width: float, joint: str = "curve") -> None:
    draw.line([(xy(x), xy(y)) for x, y in values], fill=fill, width=xy(width), joint=joint)


def make_canvas(bg: str) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw_round(draw, (18, 18, 238, 238), 52, bg)
    return image, draw


def winnow_icon() -> Image.Image:
    image, draw = make_canvas("#111827")
    draw_round(draw, (44, 44, 212, 212), 40, "#172033")
    draw.polygon([rect((78, 80, 106, 176))[0:2], (xy(128), xy(128)), rect((98, 80, 126, 176))[2:4]], fill="#38bdf8")
    draw.polygon([(xy(112), xy(80)), (xy(141), xy(176)), (xy(164), xy(176)), (xy(136), xy(80))], fill="#7dd3fc")
    draw.polygon([(xy(150), xy(80)), (xy(178), xy(176)), (xy(198), xy(176)), (xy(172), xy(80))], fill="#34d399")
    draw_line(draw, [(70, 190), (186, 190)], "#c7f9ff", 10)
    return image


def settings_icon() -> Image.Image:
    image, draw = make_canvas("#e8f0ff")
    draw_round(draw, (52, 66, 204, 190), 28, "#ffffff")
    for y, knob_x, color in [(92, 116, "#2563eb"), (128, 160, "#0f766e"), (164, 96, "#7c3aed")]:
        draw_line(draw, [(78, y), (178, y)], "#cbd5e1", 8)
        draw.ellipse(rect((knob_x - 13, y - 13, knob_x + 13, y + 13)), fill=color)
    return image


def notepad_icon() -> Image.Image:
    image, draw = make_canvas("#eef6ff")
    draw_round(draw, (58, 48, 198, 208), 22, "#ffffff")
    draw_round(draw, (58, 48, 198, 78), 22, "#3b82f6")
    draw.rectangle(rect((58, 64, 198, 82)), fill="#3b82f6")
    draw_line(draw, [(86, 110), (170, 110)], "#1f2937", 8)
    draw_line(draw, [(86, 138), (158, 138)], "#475569", 8)
    draw_line(draw, [(86, 166), (174, 166)], "#475569", 8)
    draw_round(draw, (78, 42, 94, 84), 8, "#93c5fd")
    draw_round(draw, (108, 42, 124, 84), 8, "#93c5fd")
    return image


def files_icon() -> Image.Image:
    image, draw = make_canvas("#edfdf8")
    draw_round(draw, (46, 82, 210, 194), 24, "#14b8a6")
    draw_round(draw, (58, 62, 132, 98), 16, "#5eead4")
    draw_round(draw, (58, 96, 198, 184), 22, "#ccfbf1")
    draw_line(draw, [(78, 128), (166, 128)], "#0f766e", 8)
    draw_line(draw, [(78, 154), (146, 154)], "#0f766e", 8)
    return image


def docs_icon() -> Image.Image:
    image, draw = make_canvas("#eef2ff")
    draw_round(draw, (58, 48, 188, 210), 24, "#ffffff")
    draw.polygon([(xy(156), xy(48)), (xy(198), xy(90)), (xy(156), xy(90))], fill="#bfdbfe")
    draw_round(draw, (78, 82, 132, 102), 8, "#2563eb")
    draw_line(draw, [(78, 126), (172, 126)], "#475569", 8)
    draw_line(draw, [(78, 152), (154, 152)], "#64748b", 8)
    draw_line(draw, [(78, 178), (168, 178)], "#64748b", 8)
    return image


def tasks_icon() -> Image.Image:
    image, draw = make_canvas("#f3f0ff")
    draw_round(draw, (58, 50, 198, 206), 28, "#ffffff")
    for index, y in enumerate((84, 124, 164)):
        color = ["#7c3aed", "#2563eb", "#0f766e"][index]
        draw_round(draw, (78, y - 12, 102, y + 12), 8, color)
        draw_line(draw, [(84, y), (91, y + 7), (100, y - 7)], "#ffffff", 5)
        draw_line(draw, [(116, y), (174, y)], "#64748b", 8)
    return image


def app_store_icon() -> Image.Image:
    image, draw = make_canvas("#fff7ed")
    colors = ["#fb7185", "#f59e0b", "#22c55e", "#3b82f6"]
    boxes = [(66, 66, 112, 112), (144, 66, 190, 112), (66, 144, 112, 190), (144, 144, 190, 190)]
    for box, color in zip(boxes, colors):
      draw_round(draw, box, 16, color)
    draw_line(draw, [(128, 108), (128, 148)], "#334155", 8)
    draw_line(draw, [(108, 128), (148, 128)], "#334155", 8)
    return image


def calculator_icon() -> Image.Image:
    image, draw = make_canvas("#f8fafc")
    draw_round(draw, (70, 44, 186, 212), 26, "#1f2937")
    draw_round(draw, (88, 64, 168, 98), 12, "#bae6fd")
    keys = [
        ("#60a5fa", 92, 122), ("#60a5fa", 128, 122), ("#34d399", 164, 122),
        ("#e2e8f0", 92, 156), ("#e2e8f0", 128, 156), ("#f59e0b", 164, 156),
        ("#e2e8f0", 92, 190), ("#e2e8f0", 128, 190), ("#fb7185", 164, 190),
    ]
    for color, cx, cy in keys:
        draw_round(draw, (cx - 12, cy - 12, cx + 12, cy + 12), 7, color)
    return image


ICONS: dict[str, Callable[[], Image.Image]] = {
    "winnow-os": winnow_icon,
    "settings": settings_icon,
    "notepad": notepad_icon,
    "files": files_icon,
    "docs": docs_icon,
    "tasks": tasks_icon,
    "app-store": app_store_icon,
    "calculator": calculator_icon,
}


def write_family(target: Path, name: str, image: Image.Image) -> None:
    target.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        resized = image.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(target / f"{name}-{size}.png")
    image.resize((256, 256), Image.Resampling.LANCZOS).save(target / f"{name}.png")


def main() -> None:
    for name, factory in ICONS.items():
        write_family(SHELL_ICONS, name, factory())
    write_family(NOTEPAD_ICONS, "notepad", notepad_icon())


if __name__ == "__main__":
    main()
