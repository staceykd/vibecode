# -*- coding: utf-8 -*-
"""Quick scan: OCR pages 65-74 to check for answer sections"""
import os
import tempfile
import fitz
from rapidocr_onnxruntime import RapidOCR

pdf_path = r"c:\vibecode\合格评定基础分章题库.pdf"
ocr = RapidOCR()
doc = fitz.open(pdf_path)

for page_num in range(64, min(74, len(doc))):
    page = doc[page_num]
    mat = fitz.Matrix(2, 2)
    pix = page.get_pixmap(matrix=mat)
    img_bytes = pix.tobytes("png")
    
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as f:
        f.write(img_bytes)
        temp_path = f.name
    
    result, _ = ocr(temp_path)
    os.unlink(temp_path)
    
    print(f"\n=== Page {page_num + 1} ===")
    if result:
        for item in result:
            print(item[1])
    else:
        print("[NO OCR RESULT]")

doc.close()