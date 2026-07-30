# -*- coding: utf-8 -*-
"""Step 2: Parse raw OCR text into question bank JSON - v2 with chapter-based answer tracking"""
import json, re

raw_input = r"c:\vibecode\ocr_raw.json"
output_path = r"c:\vibecode\题库.json"
simple_path = r"c:\vibecode\题库_简化版.json"

# Load raw OCR data
with open(raw_input, 'r', encoding='utf-8') as f:
    all_pages = json.load(f)

# Combine all lines
lines = []
for page in all_pages:
    for line in page['lines']:
        lines.append(line)

print(f"Total lines: {len(lines)}", flush=True)

skip_patterns = ['免费资料下载', '扫码考试', '微信公众号', '配套官方',
                 '合格评定基础', '分章题库', '说明：本题库',
                 '扫码考试工具']

def should_skip(line):
    for s in skip_patterns:
        if s in line:
            return True
    if re.match(r'^[-]\s*\d+\s*[-]$', line):
        return True
    return False

# Map Chinese number to Arabic
CN_NUM_MAP = {'一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10}

def get_chapter_num(chapter_str):
    """Extract chapter number from chapter string"""
    m = re.match(r'第([一二三四五六七八九十百零]+)章', chapter_str)
    if m:
        cn = m.group(1)
        return CN_NUM_MAP.get(cn, 0)
    return 0

def get_chapter_key(chapter_num, qnum):
    """Composite key for answer map using chapter number"""
    return f"{chapter_num}#{qnum}"

def clean_text(text):
    """Clean OCR artifacts from text"""
    text = re.sub(r'\s+', ' ', text)
    text = text.strip()
    return text

def split_options_from_line(line):
    """Extract multiple options from a single line like 'A.xxxB.xxxC.xxx'"""
    positions = []
    for m in re.finditer(r'([A-D])[.．)）]\s*', line):
        positions.append((m.start(), m.group(1), m.end()))
    
    if len(positions) == 0:
        return None
    
    results = []
    for idx, (start, letter, end) in enumerate(positions):
        if idx + 1 < len(positions):
            opt_text = line[end:positions[idx + 1][0]].strip()
        else:
            opt_text = line[end:].strip()
        opt_text = re.sub(r'^[^A-Za-z0-9\u4e00-\u9fff]+', '', opt_text)
        results.append((letter, opt_text))
    
    return results

# ===== PARSE ANSWERS WITH CHAPTER TRACKING =====
answer_map = {}
current_answer_chapter = ''
current_answer_chapter_num = 0

i = 0
while i < len(lines):
    line = lines[i]
    
    if should_skip(line):
        i += 1
        continue
    
    # Track chapter in answer sections
    ch = re.match(r'第([一二三四五六七八九十百零]+)章(.+?)(?:参考答案|$)', line)
    if ch:
        current_answer_chapter = f"第{ch.group(1)}章 {ch.group(2).strip()}"
        current_answer_chapter_num = CN_NUM_MAP.get(ch.group(1), 0)
        i += 1
        continue
    
    # Also check for chapter header with answer-related keywords
    # but only capture the chapter title (not the answer part)
    ch2 = re.match(r'第([一二三四五六七八九十百零]+)章(.+?)(?:参考答案|答案解析|答案与解析|$)', line)
    if ch2:
        current_answer_chapter = f"第{ch2.group(1)}章 {ch2.group(2).strip()}"
        current_answer_chapter_num = CN_NUM_MAP.get(ch2.group(1), 0)
        i += 1
        continue
    
    # Match answer: "N.解析：X是参考答案" (X can be A-D or √/×)
    m = re.match(r'(\d+)[.．)）]\s*解析[：:]\s*([A-Da-d√×]+)是参考答案', line)
    if m:
        qnum = int(m.group(1))
        ans = m.group(2).upper() if m.group(2) not in ['√', '×'] else m.group(2)
        key = get_chapter_key(current_answer_chapter_num, qnum)
        answer_map[key] = ans
        i += 1
        continue
    
    # Match answer with text: "N.解析：X是参考答案。见..."
    m2 = re.match(r'(\d+)[.．)）]\s*解析[：:]\s*(.+?)是参考答案', line)
    if m2:
        qnum = int(m2.group(1))
        ans_text = m2.group(2).strip()
        # Check for judge answers first
        if ans_text in ['√', '×', '正确', '错误']:
            ans = '正确' if ans_text in ['√', '正确'] else '错误'
        else:
            letters = re.findall(r'[A-Da-d]', ans_text)
            if letters:
                ans = ''.join([l.upper() for l in letters])
            else:
                ans = ''
        if ans:
            key = get_chapter_key(current_answer_chapter_num, qnum)
            answer_map[key] = ans
        i += 1
        continue
    
    # Also match: "N.答案：X" format
    m3 = re.match(r'(\d+)[.．)）]\s*答案[：:]\s*([A-Da-d√×]+)', line)
    if m3:
        qnum = int(m3.group(1))
        ans = m3.group(2).upper() if m3.group(2) not in ['√', '×'] else ('正确' if m3.group(2) == '√' else '错误')
        key = get_chapter_key(current_answer_chapter_num, qnum)
        answer_map[key] = ans
        i += 1
        continue
    
    i += 1

print(f"Answer map: {len(answer_map)} entries", flush=True)
if answer_map:
    sample = dict(list(answer_map.items())[:15])
    print(f"Sample: {sample}", flush=True)

# ===== PARSE QUESTIONS =====
questions = []
current_chapter = ''
current_chapter_num = 0
current_type = 'single'
current_section = ''
current_q = None

def save_current():
    global current_q
    if current_q:
        # Try with chapter number
        key = get_chapter_key(current_chapter_num, current_q['num'])
        if not current_q.get('answer') and key in answer_map:
            current_q['answer'] = answer_map[key]
        # Also try with chapter name (for backward compat)
        if not current_q.get('answer'):
            key2 = get_chapter_key(current_chapter, current_q['num'])
            if key2 in answer_map:
                current_q['answer'] = answer_map[key2]
        # Also try without chapter prefix (for questions that span chapters)
        if not current_q.get('answer'):
            fallback_key = get_chapter_key(0, current_q['num'])
            if fallback_key in answer_map:
                current_q['answer'] = answer_map[fallback_key]
        # Convert judge answers to standard format
        if current_q.get('type') == 'judge' and current_q.get('answer') in ['√', '×']:
            current_q['answer'] = '正确' if current_q['answer'] == '√' else '错误'
        questions.append(current_q)
        current_q = None

i = 0
while i < len(lines):
    line = lines[i]
    
    if should_skip(line):
        i += 1
        continue
    
    # Chapter detection (skip answer sections)
    ch = re.match(r'第([一二三四五六七八九十百零]+)章(.+)', line)
    if ch:
        chapter_title = ch.group(2).strip()
        if '参考答案' in chapter_title or '答案解析' in chapter_title or '答案与解析' in chapter_title:
            # This is an answer section, not a chapter
            save_current()
            i += 1
            continue
        save_current()
        current_chapter = f"第{ch.group(1)}章 {chapter_title}"
        current_chapter_num = CN_NUM_MAP.get(ch.group(1), 0)
        i += 1
        continue
    
    # Section/type detection (e.g., "一、单选题 (每题1分)")
    sec = re.match(r'([一二三四五六七八九十]+)[、.]\s*(单选题|多选题|判断题|填空题|简答题|问答题|论述题|案例题)', line)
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
    
    # Skip answer section lines during question parsing
    if re.search(r'参考答案|解析[：:].*是参考答案', line):
        i += 1
        continue
    
    # Question detection
    qm = re.match(r'(\d+)[.．)）]\s*(.+)', line)
    if qm:
        save_current()
        qnum = int(qm.group(1))
        qcontent = clean_text(qm.group(2))
        # Try answer lookup with chapter number first
        ans_key = get_chapter_key(current_chapter_num, qnum)
        ans = answer_map.get(ans_key, '')
        if not ans:
            # Try with chapter name (backward compat)
            ans_name_key = get_chapter_key(current_chapter, qnum)
            ans = answer_map.get(ans_name_key, '')
        if not ans:
            # Try with no chapter prefix
            ans = answer_map.get(get_chapter_key(0, qnum), '')
        
        # Convert judge answers to standard format
        if current_type == 'judge' and ans in ['√', '×']:
            ans = '正确' if ans == '√' else '错误'
        
        current_q = {
            'num': qnum,
            'content': qcontent,
            'type': current_type,
            'options': [],
            'answer': ans,
            'chapter': current_chapter,
            'section': current_section,
        }
        i += 1
        continue
    
    # Option detection - handle multiple options per line
    if current_q:
        opts = split_options_from_line(line)
        if opts and len(opts) > 0:
            for letter, text in opts:
                if text:
                    current_q['options'].append(text)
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

# Print sample questions
for q in questions[:5]:
    print(f"\n  Q{q['num']}: [{q['type']}] {q['content'][:60]}", flush=True)
    for j, o in enumerate(q['options']):
        print(f"    {chr(65+j)}. {o[:50]}", flush=True)
    print(f"    Answer: {q['answer']}", flush=True)

# Check for questions with missing options
no_options = [q for q in questions if len(q['options']) == 0 and q['type'] in ('single', 'multiple')]
if no_options:
    print(f"\nWARNING: {len(no_options)} questions have no options:", flush=True)
    for q in no_options[:10]:
        print(f"  Q{q['num']} [{q['chapter']}]: {q['content'][:60]}", flush=True)

# Check chapters found
chapters = set(q['chapter'] for q in questions if q['chapter'])
print(f"\nChapters found ({len(chapters)}):", flush=True)
for ch in sorted(chapters):
    count = sum(1 for q in questions if q['chapter'] == ch)
    print(f"  {ch}: {count} questions", flush=True)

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