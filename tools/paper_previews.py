"""Build small first-page previews from the published PDF catalogue. Requires PyMuPDF and Pillow."""
from pathlib import Path
import json
import subprocess
import pymupdf
from PIL import Image

base = Path(__file__).resolve().parents[1]
catalogue = 'global.window={};require("./exam-data.js");console.log(JSON.stringify(window.BIO_EXAM.files))'
files = json.loads(subprocess.check_output(['node', '-e', catalogue], cwd=base))
folder = base / 'assets' / 'paper-previews'
folder.mkdir(exist_ok=True)
for paper in files:
    if paper['type'] != 'pdf':
        continue
    with pymupdf.open(base / paper['url']) as doc:
        page = doc[0]
        scale = 360 / page.rect.width
        pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB)
        image = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
        image.save(folder / (paper['code'] + '.webp'), quality=76)
