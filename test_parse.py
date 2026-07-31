# -*- coding: utf-8 -*-
import sys
sys.path.insert(0, 'c:/vibecode')
from pdf_server import extract_text_from_pdf, parse_questions

lines, method = extract_text_from_pdf('c:/vibecode/test11.pdf')
print(f'Extraction method: {method}')
print(f'Total lines: {len(lines)}')
print()

questions = parse_questions(lines)
print(f'Total questions parsed: {len(questions)}')
print()

type_stats = {}
for q in questions:
    t = q.get('type', 'unknown')
    type_stats[t] = type_stats.get(t, 0) + 1
print(f'Type stats: {type_stats}')

with_answers = sum(1 for q in questions if q.get('answer'))
print(f'With answers: {with_answers}')
print()

# Show questions 1-5
for i, q in enumerate(questions[:5]):
    print(f'Q{q["num"]}: {q["content"][:80]}...')
    print(f'  Type: {q["type"]}, Answer: {q.get("answer", "N/A")}')
    print(f'  Options ({len(q.get("options", []))}): {q.get("options", [])}')
    print()

# Show questions around boundary (30-35)
print('=== Questions around Q30-Q35 ===')
for q in questions:
    if 28 <= q['num'] <= 35:
        print(f'Q{q["num"]}: {q["content"][:80]}...')
        print(f'  Type: {q["type"]}, Answer: {q.get("answer", "N/A")}')
        print(f'  Options ({len(q.get("options", []))}): {q.get("options", [])}')
        print()

# Show last questions
print('=== Last 5 questions ===')
for q in questions[-5:]:
    print(f'Q{q["num"]}: {q["content"][:80]}...')
    print(f'  Type: {q["type"]}, Answer: {q.get("answer", "N/A")}')
    print(f'  Options ({len(q.get("options", []))}): {q.get("options", [])}')
    print()