# -*- coding: utf-8 -*-
"""Optimized PDF to JSON conversion"""
import sys, json, re, os, tempfile, fitz
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

pdf_path = r"c:\vibecode\合格评定基础分章题库.pdf"
output_path = r"c:\vibecode\题库.json"
simple_path = r"c:\vibecode\题库_简化版.json"

print("Initializing OCR engine...", flush=True)
ocr = RapidOCR()
doc = fitz.open(pdf_path)
total = len(doc)
print(f"Total pages: {total}", flush=True)

all_pages_text = []
for pn in range(total):
    page = doc[pn]
    # Use 1.5x scaling for speed vs quality balance
    mat = fitz.Matrix(1.5, 1.5)
    pix = page.get_pixmap(matrix=mat)
    
    # Convert to PIL Image then numpy array for faster OCR
    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    img_array = np.array(img)
    
    result, _ = ocr(img_array)
    
    lines = []
    if result:
        for item in result:
            t = item[1].strip()
            if t: lines.append(t)
    all_pages_text.append((pn + 1, '\n'.join(lines)))
    
    if (pn + 1) % 5 == 0 or pn == total - 1:
        print(f"  OCR: {pn + 1}/{total} pages", flush=True)

doc.close()

# Combine all text
full_text = '\n'.join([t for _, t in all_pages_text])
lines = [l.strip() for l in full_text.split('\n') if l.strip()]

# ===== PARSE ANSWERS FIRST =====
answer_map = {}
i = 0
while i < len(lines):
    m = re.match(r'(\d+)[.．)）]\s*解析[：:]\s*([A-Da-d]+)是参考答案', lines[i])
    if m:
        qnum = int(m.group(1))
        ans = m.group(2).upper()
        answer_map[qnum] = ans
        i += 1
        continue
    m2 = re.match(r'(\d+)[.．)）]\s*解析[：:]\s*(.+?)是参考答案', lines[i])
    if m2:
        qnum = int(m2.group(1))
        ans_text = m2.group(2).strip()
        letters = re.findall(r'[A-Da-d]', ans_text)
        if letters:
            answer_map[qnum] = ''.join([l.upper() for l in letters])
        i += 1
        continue
    i += 1

print(f"\nAnswer map: {len(answer_map)} entries", flush=True)
print(f"Sample: {dict(list(answer_map.items())[:10])}", flush=True)

# ===== PARSE QUESTIONS =====
questions = []
current_chapter = ''
current_type = 'single'
current_section = ''
current_q = None
in_answer_section = False

def save_current():
    global current_q
    if current_q:
        if not current_q.get('answer') and current_q['num'] in answer_map:
            current_q['answer'] = answer_map[current_q['num']]
        questions.append(current_q)
        current_q = None

skip_patterns = ['免费资料下载', '扫码考试', '微信公众号', '配套官方',
                 '合格评定基础', '分章题库', '说明：本题库',
                 '扫码考试工具']

i = 0
while i < len(lines):
    line = lines[i]
    
    # Skip common footers/ads
    skip = False
    for s in skip_patterns:
        if s in line:
            skip = True
            break
    if skip or re.match(r'^[-]\s*\d+\s*[-]$', line):
        i += 1
        continue
    
    # Chapter detection
    ch = re.match(r'第([一二三四五六七八九十百零]+)章(.+)', line)
    if ch:
        save_current()
        current_chapter = f"第{ch.group(1)}章 {ch.group(2).strip()}"
        i += 1
        continue
    
    # Answer section header
    if re.search(r'参考答案', line):
        save_current()
        in_answer_section = True
        i += 1
        continue
    
    # Skip answer section lines
    if in_answer_section:
        i += 1
        continue
    
    # Section/type detection (e.g., "一、单选题 (每题1分)")
    sec = re.match(r'([一二三四五六七八九十]+)[、.]\s*(.+?(?:单选|多选|判断|填空|简答|问答|论述|案例).*?题)', line)
    if sec:
        save_current()
        sec_text = sec.group(2)
        if '单选' in sec_text: current_type = 'single'
        elif '多选' in sec_text: current_type = 'multiple'
        elif '判断' in sec_text: current_type = 'judge'
        elif '填空' in sec_text: current_type = 'fill'
        else: current_type = 'essay'
        current_section = sec_text
        i += 1
        continue
    
    # Also match just "单选题" / "多选题" etc.
    st = re.match(r'(单选|多选|判断|填空|简答|问答|论述|案例)题', line)
    if st:
        save_current()
        t = st.group(1)
        if t == '单选': current_type = 'single'
        elif t == '多选': current_type = 'multiple'
        elif t == '判断': current_type = 'judge'
        elif t == '填空': current_type = 'fill'
        else: current_type = 'essay'
        current_section = line
        i += 1
        continue
    
    # Question detection
    qm = re.match(r'(\d+)[.．)）]\s*(.+)', line)
    if qm:
        save_current()
        qnum = int(qm.group(1))
        qcontent = qm.group(2).strip()
        current_q = {
            'num': qnum,
            'content': qcontent,
            'type': current_type,
            'options': [],
            'answer': answer_map.get(qnum, ''),
            'chapter': current_chapter,
            'section': current_section,
        }
        i += 1
        continue
    
    # Option detection  
    if current_q:
        om = re.match(r'([A-D])[.．)）]\s*(.+)', line)
        if om:
            current_q['options'].append(om.group(2).strip())
            i += 1
            continue
        
        # Continuation lines
        if not re.match(r'^\d+[.．)）]', line) and not re.match(r'^[A-D][.．)）]', line):
            if current_q['options']:
                current_q['options'][-1] += line
            else:
                current_q['content'] += line
            i += 1
            continue
    
    i += 1

save_current()

# Print stats
print(f"\n=== PARSE RESULTS ===", flush=True)
print(f"Total questions: {len(questions)}", flush=True)
type_stats = {}
for q in questions:
    t = q['type']
    type_stats[t] = type_stats.get(t, 0) + 1
print(f"Types: {json.dumps(type_stats, ensure_ascii=False)}", flush=True)
with_answers = sum(1 for q in questions if q['answer'])
print(f"With answers: {with_answers}/{len(questions)}", flush=True)

# Sample
for q in questions[:3]:
    print(f"  Q{q['num']}: [{q['type']}] {q['content'][:60]}", flush=True)
    for j, o in enumerate(q['options']):
        print(f"    {chr(65+j)}. {o[:50]}", flush=True)
    print(f"    Answer: {q['answer']}", flush=True)

# ===== BUILD OUTPUT JSON =====
output = []
for q in questions:
    item = {
        'content': q['content'],
        'type': q['type'],
        'options': q['options'],
        'answer': q['answer'],
        'analysis': '',
        'difficulty': 1,
        'categoryName': q['chapter'],
        'tags': [q['section']] if q['section'] else []
    }
    output.append(item)

# Full format
full_data = {
    'examMetadata': {
        'title': '合格评定基础分章题库',
        'description': '扫描版PDF OCR识别题库',
        'totalQuestions': len(output)
    },
    'questions': output
}

with open(output_path, 'w', encoding='utf-8') as f:
    json.dump(full_data, f, ensure_ascii=False, indent=2)
print(f"\nSaved: {output_path}", flush=True)

# Simple format
with open(simple_path, 'w', encoding='utf-8') as f:
    json.dump(output, f, ensure_ascii=False, indent=2)
print(f"Saved: {simple_path}", flush=True)

print("\nDone!", flush=True)