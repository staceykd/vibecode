# -*- coding: utf-8 -*-
import sys
sys.path.insert(0, 'c:/vibecode')
from pdf_server import extract_text_from_pdf, parse_questions, should_skip

# Extract text
lines, method = extract_text_from_pdf('c:/vibecode/test11.pdf')
print(f'Extraction method: {method}')
print(f'Total lines: {len(lines)}')
print()

# Show first 100 non-skipped lines
print('=== First 100 non-skipped lines ===')
count = 0
for i, line in enumerate(lines):
    if not should_skip(line):
        print(f'  [{i}] {repr(line[:100])}')
        count += 1
        if count >= 100:
            break

print()
print('=== Lines around question section ===')
for i, line in enumerate(lines):
    if ('单选' in line or '多选' in line or '判断' in line or '简答' in line or 
        '答案' in line or '题号' in line or line.strip() == '1'):
        print(f'  [{i}] {repr(line[:120])}')