"""Resize the supplied Chip drawing without cropping, recolouring or filling it."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
source = Image.open(ROOT / "public/icons/chip-source.png").convert("RGBA")
outputs = {"favicon.png": 64, "icons/apple-touch-icon.png": 180,
           "icons/chip-192.png": 192, "icons/chip-512.png": 512,
           "icons/chip-maskable-192.png": 192, "icons/chip-maskable-512.png": 512}
for filename, size in outputs.items():
    # Maskable artwork fits wholly inside the central safe circle.
    fraction = 0.56 if "maskable" in filename else 0.92
    drawing = source.copy()
    drawing.thumbnail((round(size * fraction), round(size * fraction)), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(drawing, ((size - drawing.width) // 2, (size - drawing.height) // 2))
    canvas.save(ROOT / "public" / filename)
    print(filename, canvas.size)