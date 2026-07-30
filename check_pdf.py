# -*- coding: utf-8 -*-
import pdfplumber

pdf_path = r"c:\vibecode\合格评定基础分章题库.pdf"

with pdfplumber.open(pdf_path) as pdf:
    print(f"Total pages: {len(pdf.pages)}")
    for i, page in enumerate(pdf.pages[:3]):
        text = page.extract_text()
        print(f"\n=== Page {i+1} ===")
        if text:
            print(text[:1000])
        else:
            print("[NO TEXT - likely image-based]")

        images = page.images
        print(f"Images on page: {len(images)}")