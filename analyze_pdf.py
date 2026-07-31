# -*- coding: utf-8 -*-
"""Extract text from test11.pdf for analysis"""
import fitz  # PyMuPDF
import sys

pdf_path = r'C:\vibecode\test11.pdf'

try:
    doc = fitz.open(pdf_path)
    print(f"PDF pages: {len(doc)}")
    
    # Extract text from first 3 pages to understand format
    for page_num in range(min(5, len(doc))):
        page = doc[page_num]
        text = page.get_text()
        print(f"\n{'='*60}")
        print(f"PAGE {page_num + 1}")
        print(f"{'='*60}")
        print(text[:3000])  # First 3000 chars per page
    
    doc.close()
    
except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()