# -*- coding: utf-8 -*-
"""Try OCR on test11.pdf to extract text"""
import fitz  # PyMuPDF
from rapidocr_onnxruntime import RapidOCR
import io

pdf_path = r'C:\vibecode\test11.pdf'

try:
    doc = fitz.open(pdf_path)
    print(f"PDF pages: {len(doc)}")
    
    # Initialize OCR
    ocr = RapidOCR()
    
    # Process first 5 pages
    for page_num in range(min(5, len(doc))):
        page = doc[page_num]
        print(f"\n{'='*60}")
        print(f"PAGE {page_num + 1}")
        print(f"{'='*60}")
        
        # Render page as image
        mat = fitz.Matrix(2, 2)  # 2x zoom for better OCR
        pix = page.get_pixmap(matrix=mat)
        
        # Convert to PIL Image
        from PIL import Image
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        
        # Run OCR
        result, _ = ocr(img)
        
        if result:
            for line in result:
                print(line[1])  # Print the recognized text
        else:
            print("(no text recognized)")
    
    doc.close()
    
except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()