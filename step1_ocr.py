# -*- coding: utf-8 -*-
"""Step 1: OCR all PDF pages and save raw text"""
import json, fitz
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

pdf_path = r"c:\vibecode\合格评定基础分章题库.pdf"
raw_output = r"c:\vibecode\ocr_raw.json"

print("Initializing OCR engine...", flush=True)
ocr = RapidOCR()
doc = fitz.open(pdf_path)
total = len(doc)
print(f"Total pages: {total}", flush=True)

all_pages = []
for pn in range(total):
    page = doc[pn]
    mat = fitz.Matrix(1.5, 1.5)
    pix = page.get_pixmap(matrix=mat)
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    img_array = np.array(img)
    
    result, _ = ocr(img_array)
    
    lines = []
    if result:
        for item in result:
            t = item[1].strip()
            if t: lines.append(t)
    all_pages.append({'page': pn + 1, 'lines': lines})
    
    if (pn + 1) % 5 == 0 or pn == total - 1:
        print(f"  OCR: {pn + 1}/{total} pages", flush=True)

doc.close()

with open(raw_output, 'w', encoding='utf-8') as f:
    json.dump(all_pages, f, ensure_ascii=False, indent=2)

print(f"\nSaved raw OCR to: {raw_output}", flush=True)
print(f"Total pages: {len(all_pages)}", flush=True)
total_lines = sum(len(p['lines']) for p in all_pages)
print(f"Total text lines: {total_lines}", flush=True)
print("Done!", flush=True)