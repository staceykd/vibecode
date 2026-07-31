# -*- coding: utf-8 -*-
"""
PDF 题库导入后端服务
功能：接收 PDF 文件，自动识别是文本 PDF 还是扫描版 PDF，
     扫描版使用 RapidOCR 进行文字识别，然后解析成题库 JSON 格式。
     
启动方式：
    pip install flask flask-cors pymupdf rapidocr-onnxruntime pillow numpy
    python pdf_server.py
    
    默认运行在 http://localhost:5000
"""

import sys
import json
import re
import os
import tempfile
import traceback

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# Optional imports for OCR
try:
    import fitz  # PyMuPDF
    HAS_PYMUPDF = True
except ImportError:
    HAS_PYMUPDF = False
    print("警告: 未安装 PyMuPDF，扫描版 PDF 将无法处理。pip install pymupdf")

try:
    from rapidocr_onnxruntime import RapidOCR
    HAS_RAPIDOCR = True
except ImportError:
    HAS_RAPIDOCR = False
    print("警告: 未安装 RapidOCR，扫描版 PDF 将无法处理。pip install rapidocr-onnxruntime")

try:
    from PIL import Image
    import numpy as np
    HAS_PIL = True
except ImportError:
    HAS_PIL = False


# ============ 文字提取 ============

def extract_text_from_pdf(file_path):
    """从 PDF 提取文字（优先使用直接提取，失败则用 OCR）"""
    if not HAS_PYMUPDF:
        return None, "PyMuPDF 未安装"
    
    doc = fitz.open(file_path)
    total_pages = len(doc)
    
    # 先尝试直接提取文字
    all_text_lines = []
    has_text = False
    
    for page_num in range(min(total_pages, 3)):  # 只检查前3页判断
        page = doc[page_num]
        text = page.get_text().strip()
        if len(text) > 50:  # 有足够的文字
            has_text = True
            break
    
    if has_text:
        # 直接提取所有页面文字
        for page_num in range(total_pages):
            page = doc[page_num]
            text = page.get_text()
            for line in text.split('\n'):
                line = line.strip()
                if line:
                    all_text_lines.append(line)
        doc.close()
        return all_text_lines, "text"
    
    # 如果文字很少，使用 OCR
    if HAS_RAPIDOCR and HAS_PIL:
        return extract_text_with_ocr(file_path, doc, total_pages)
    else:
        doc.close()
        return None, "扫描版 PDF 但未安装 OCR 组件，请安装: pip install rapidocr-onnxruntime pillow"


def extract_text_with_ocr(file_path, doc, total_pages):
    """使用 OCR 从扫描版 PDF 提取文字"""
    ocr = RapidOCR()
    all_text_lines = []
    
    # 渲染 dpi - OCR 计算
    # 对于大多数扫描文档，200dpi 足够
    zoom = 2  # 2x 放大 = 约 144dpi * 2 = 288dpi
    
    try:
        for page_num in range(total_pages):
            page = doc[page_num]
            mat = fitz.Matrix(zoom, zoom)
            pix = page.get_pixmap(matrix=mat, alpha=False)
            
            # 转换为 PIL Image
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            
            # OCR
            result, _ = ocr(np.array(img))
            
            if result:
                for line_result in result:
                    text = line_result[1].strip()
                    if text:
                        all_text_lines.append(text)
            
            # 清理
            pix = None
            img = None
    except Exception as e:
        print(f"OCR 处理出错: {e}")
        traceback.print_exc()
    
    doc.close()
    return all_text_lines, "ocr"


# ============ 题目解析 ============

# 中文数字映射
CN_NUM_MAP = {'一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10}

SKIP_PATTERNS = ['免费资料下载', '扫码考试', '微信公众号', '配套官方',
                 '合格评定基础', '分章题库', '说明：本题库',
                 '扫码考试工具', '更多资料', '关注微信',
                 '获取该题详解']


def should_skip(line):
    for s in SKIP_PATTERNS:
        if s in line:
            return True
    if re.match(r'^[-]\s*\d+\s*[-]$', line):
        return True
    stripped = line.strip()
    if len(stripped) < 1:
        return True
    # 跳过纯标点符号行 (但保留数字和字母)
    if re.match(r'^[\s\-_|\.*·]+$', stripped):
        return True
    return False


def get_chapter_num(chapter_str):
    m = re.match(r'第([一二三四五六七八九十百零]+)章', chapter_str)
    if m:
        cn = m.group(1)
        return CN_NUM_MAP.get(cn, 0)
    return 0


def get_chapter_key(chapter_num, qnum):
    return f"{chapter_num}#{qnum}"


def clean_text(text):
    text = re.sub(r'\s+', ' ', text)
    text = text.strip()
    return text


def split_options_from_line(line):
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


def parse_questions(lines):
    """从文字行解析题目"""
    # Step 1: 解析答案
    answer_map = {}
    current_answer_chapter_num = 0
    
    i = 0
    while i < len(lines):
        line = lines[i]
        
        if should_skip(line):
            i += 1
            continue
        
        # 章节检测
        ch = re.match(r'第([一二三四五六七八九十百零]+)章', line)
        if ch:
            chapter_title = line.strip()
            if '参考答案' in chapter_title or '答案解析' in chapter_title or '答案与解析' in chapter_title:
                current_answer_chapter_num = CN_NUM_MAP.get(ch.group(1), 0)
                i += 1
                continue
        
        # 答案匹配: "N.解析：X是参考答案"
        m = re.match(r'(\d+)[.．)）]\s*解析[：:]\s*([A-Da-d√×]+)是参考答案', line)
        if m:
            qnum = int(m.group(1))
            ans = m.group(2).upper() if m.group(2) not in ['√', '×'] else m.group(2)
            key = get_chapter_key(current_answer_chapter_num, qnum)
            answer_map[key] = ans
            i += 1
            continue
        
        # 答案匹配带文字: "N.解析：X是参考答案。见..."
        m2 = re.match(r'(\d+)[.．)）]\s*解析[：:]\s*(.+?)是参考答案', line)
        if m2:
            qnum = int(m2.group(1))
            ans_text = m2.group(2).strip()
            if ans_text in ['√', '×', '正确', '错误']:
                ans = '正确' if ans_text in ['√', '正确'] else '错误'
            else:
                letters = re.findall(r'[A-Da-d]', ans_text)
                ans = ''.join([l.upper() for l in letters]) if letters else ''
            if ans:
                key = get_chapter_key(current_answer_chapter_num, qnum)
                answer_map[key] = ans
            i += 1
            continue
        
        # "N.答案：X" 格式
        m3 = re.match(r'(\d+)[.．)）]\s*答案[：:]\s*([A-Da-d√×]+)', line)
        if m3:
            qnum = int(m3.group(1))
            ans = m3.group(2).upper() if m3.group(2) not in ['√', '×'] else ('正确' if m3.group(2) == '√' else '错误')
            key = get_chapter_key(current_answer_chapter_num, qnum)
            answer_map[key] = ans
            i += 1
            continue
        
        # 表格形式答案: "题号 1 2 3 ..." + "答案 A B C ..." (横向)
        qh_match = re.match(r'^题号[：:]*\s*(.+)', line)
        if qh_match:
            q_nums_str = qh_match.group(1).strip()
            q_nums = re.findall(r'\d+', q_nums_str)
            
            # 检查下一行是否是答案行
            if i + 1 < len(lines):
                next_line = lines[i + 1]
                ans_match = re.match(r'^答案[：:]*\s*(.+)', next_line)
                if ans_match:
                    ans_str = ans_match.group(1).strip()
                    ans_list = re.findall(r'[A-Da-d√×]', ans_str)
                    
                    for idx, qnum_str in enumerate(q_nums):
                        if idx < len(ans_list):
                            qnum = int(qnum_str)
                            raw_ans = ans_list[idx]
                            if raw_ans in ['√', '×']:
                                ans = '正确' if raw_ans == '√' else '错误'
                            else:
                                ans = raw_ans.upper()
                            key = get_chapter_key(current_answer_chapter_num, qnum)
                            answer_map[key] = ans
                    
                    i += 2
                    continue
        
        # 也支持答案行在前的情况(横向)
        ans_line_match = re.match(r'^答案[：:]*\s*(.+)', line)
        if ans_line_match:
            ans_str = ans_line_match.group(1).strip()
            ans_list = re.findall(r'[A-Da-d√×]', ans_str)
            
            if i > 0:
                prev_line = lines[i - 1]
                qh_prev_match = re.match(r'^题号[：:]*\s*(.+)', prev_line)
                if qh_prev_match:
                    q_nums_str = qh_prev_match.group(1).strip()
                    q_nums = re.findall(r'\d+', q_nums_str)
                    
                    for idx, qnum_str in enumerate(q_nums):
                        if idx < len(ans_list):
                            qnum = int(qnum_str)
                            raw_ans = ans_list[idx]
                            if raw_ans in ['√', '×']:
                                ans = '正确' if raw_ans == '√' else '错误'
                            else:
                                ans = raw_ans.upper()
                            key = get_chapter_key(current_answer_chapter_num, qnum)
                            answer_map[key] = ans
                    
                    i += 1
                    continue
        
        # 垂直表格形式: "题号" 标题后跟数字行, "答案" 标题后跟答案行
        # 检测 "题号" 标题
        if line.strip() == '题号' or line.strip() == '题号:':
            # 收集题号数字
            j = i + 1
            nums = []
            while j < len(lines):
                num_line = lines[j].strip()
                if num_line == '答案' or num_line == '答案:':
                    break
                num_match = re.match(r'^\d+[.．]?$', num_line)
                if num_match:
                    nums.append(int(num_line.rstrip('.．')))
                    j += 1
                elif num_line == '':
                    j += 1
                else:
                    break
            
            # 如果找到答案标题，收集答案
            if j < len(lines) and (lines[j].strip() == '答案' or lines[j].strip() == '答案:'):
                j += 1  # 跳过 "答案" 标题
                k = 0
                while j < len(lines) and k < len(nums):
                    ans_line = lines[j].strip()
                    if ans_line == '题号' or ans_line == '题号:':
                        break
                    # 答案可能是单个字母或多个字母(多选)，包括 OCR 变体
                    if re.match(r'^[A-Da-d√×x]+$', ans_line):
                        raw_ans = ans_line
                        if raw_ans in ['√', '×', 'x']:
                            ans = '正确' if raw_ans == '√' else '错误'
                        else:
                            ans = raw_ans.upper()
                        qnum = nums[k]
                        key = get_chapter_key(current_answer_chapter_num, qnum)
                        answer_map[key] = ans
                        k += 1
                        j += 1
                    elif ans_line == '':
                        j += 1
                    else:
                        break
                
                i = j
                continue
        
        i += 1
    
    # Step 2: 解析题目
    questions = []
    current_chapter = ''
    current_chapter_num = 0
    current_type = 'single'
    current_section = ''
    current_q = None
    
    def save_current():
        nonlocal current_q
        if current_q:
            key = get_chapter_key(current_chapter_num, current_q['num'])
            if not current_q.get('answer') and key in answer_map:
                current_q['answer'] = answer_map[key]
            key2 = get_chapter_key(current_chapter, current_q['num'])
            if not current_q.get('answer') and key2 in answer_map:
                current_q['answer'] = answer_map[key2]
            fallback_key = get_chapter_key(0, current_q['num'])
            if not current_q.get('answer') and fallback_key in answer_map:
                current_q['answer'] = answer_map[fallback_key]
            if current_q.get('type') == 'judge' and current_q.get('answer') in ['√', '×']:
                current_q['answer'] = '正确' if current_q['answer'] == '√' else '错误'
            questions.append(current_q)
            current_q = None
    
    in_question_section = False  # 是否已经进入题目section (after seeing section header or answer table)
    
    i = 0
    while i < len(lines):
        line = lines[i]
        
        if should_skip(line):
            i += 1
            continue
        
        # 跳过干扰文字
        if line.strip() in ['获取该题详解', '获取该题详解。']:
            i += 1
            continue
        
        # 题号/答案表格处理: 消耗整个表格块
        if line.strip() in ['题号', '题号:']:
            j = i + 1
            # 跳过所有纯数字行 (包括带小数点的，如 "41.")
            while j < len(lines) and re.match(r'^\d+[.．]?$', lines[j].strip()):
                j += 1
            # 跳过 "答案" 标题行
            if j < len(lines) and lines[j].strip() in ['答案', '答案:']:
                j += 1
            # 跳过所有答案字母行 (A-D, √×, 多选组合, OCR 变体)
            while j < len(lines) and re.match(r'^[A-Da-d√×x←→↑↓]+$', lines[j].strip()):
                j += 1
            i = j
            continue
        
        # 答案标题行（无前导题号）
        if line.strip() in ['答案', '答案:']:
            i += 1
            while i < len(lines) and re.match(r'^[A-Da-d√×]+$', lines[i].strip()):
                i += 1
            continue
        
        # 章节检测
        ch = re.match(r'第([一二三四五六七八九十百零]+)章(.+)', line)
        if ch:
            chapter_title = ch.group(2).strip()
            if '参考答案' in chapter_title or '答案解析' in chapter_title or '答案与解析' in chapter_title:
                save_current()
                i += 1
                continue
            save_current()
            current_chapter = f"第{ch.group(1)}章 {chapter_title}"
            current_chapter_num = CN_NUM_MAP.get(ch.group(1), 0)
            i += 1
            continue
        
        # 题型检测: "一、单选题 (每题1分)"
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
            in_question_section = True  # 标记已进入题目区
            i += 1
            continue
        
        # 简单题型匹配
        st = re.match(r'(单选|多选|判断|填空|简答|问答|论述|案例)题', line)
        if st:
            t = st.group(1)
            if t == '单选': current_type = 'single'
            elif t == '多选': current_type = 'multiple'
            elif t == '判断': current_type = 'judge'
            elif t == '填空': current_type = 'fill'
            else: current_type = 'essay'
            current_section = line
            if not current_q or current_q.get('options'):
                save_current()
            i += 1
            continue
        
        # 题型标签: [单选题], [多选题], [判断题]
        tag_match = re.match(r'[(【\[](单选|多选|判断|填空|简答|问答|论述|案例)题[)】\]]', line)
        if tag_match:
            t = tag_match.group(1)
            if t == '单选': current_type = 'single'
            elif t == '多选': current_type = 'multiple'
            elif t == '判断': current_type = 'judge'
            elif t == '填空': current_type = 'fill'
            else: current_type = 'essay'
            current_section = line
            if not current_q or current_q.get('options'):
                save_current()
            i += 1
            continue
        
        # 跳过答案行
        if re.search(r'参考答案|解析[：:].*是参考答案', line):
            i += 1
            continue
        
        # 检测到答案表格后标记已进入题目区
        if line.strip() == '题号' or line.strip() == '题号:':
            in_question_section = True
        
        # 题目检测: 带标点的 "N. 题目内容" 或 "N) 题目内容"
        # 必须在进入题目区后才检测
        qm = re.match(r'(\d+)[.．)）]\s*(.+)', line)
        if qm and in_question_section:
            save_current()
            qnum = int(qm.group(1))
            qcontent = clean_text(qm.group(2))
            ans_key = get_chapter_key(current_chapter_num, qnum)
            ans = answer_map.get(ans_key, '')
            if not ans:
                ans_name_key = get_chapter_key(current_chapter, qnum)
                ans = answer_map.get(ans_name_key, '')
            if not ans:
                ans = answer_map.get(get_chapter_key(0, qnum), '')
            if current_type == 'judge' and ans in ['√', '×', 'x']:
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
        
        # 题目检测: 纯数字开头 (OCR 常见格式)
        qm2 = re.match(r'^(\d+)\s*$', line.strip())
        if qm2 and in_question_section:
            if i + 1 < len(lines):
                next_line = lines[i + 1]
                if re.match(r'[(【\[](单选|多选|判断|填空|简答|问答|论述|案例)题[)】\]]', next_line.strip()):
                    pass
                else:
                    save_current()
                    qnum = int(qm2.group(1))
                    qcontent = clean_text(next_line)
                    ans_key = get_chapter_key(current_chapter_num, qnum)
                    ans = answer_map.get(ans_key, '')
                    if not ans:
                        ans_name_key = get_chapter_key(current_chapter, qnum)
                        ans = answer_map.get(ans_name_key, '')
                    if not ans:
                        ans = answer_map.get(get_chapter_key(0, qnum), '')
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
                    i += 2
                    continue
        
        # 题目检测: 数字直接跟内容 (OCR 合并格式，如 "55所有组织...")
        qm3 = re.match(r'^(\d+)([\u4e00-\u9fff].+)', line)
        if qm3 and in_question_section:
            save_current()
            qnum = int(qm3.group(1))
            qcontent = clean_text(qm3.group(2))
            ans_key = get_chapter_key(current_chapter_num, qnum)
            ans = answer_map.get(ans_key, '')
            if not ans:
                ans_name_key = get_chapter_key(current_chapter, qnum)
                ans = answer_map.get(ans_name_key, '')
            if not ans:
                ans = answer_map.get(get_chapter_key(0, qnum), '')
            if current_type == 'judge' and ans in ['√', '×', 'x']:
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
        
        # 首题无编号处理：已进入题目区还没有任何题目时
        if in_question_section and not current_q and len(questions) == 0:
            trimmed = line.strip()
            if len(trimmed) > 10 and \
                not re.match(r'^第[一二三四五六七八九十]章', trimmed) and \
                not re.match(r'[(【\[](单选|多选|判断|填空|简答|问答|论述|案例)题[)】\]]', trimmed) and \
                not re.match(r'^[A-D][.．)）]', trimmed) and \
                not re.match(r'^答案[：:]', trimmed) and \
                not re.match(r'^题号[：:]', trimmed) and \
                not re.match(r'^[-\s]*\d+[-\s]*$', trimmed):
                if not any(p in trimmed for p in SKIP_PATTERNS):
                    save_current()
                    ans_key = get_chapter_key(current_chapter_num, 1)
                    ans = answer_map.get(ans_key, '')
                    if not ans:
                        ans = answer_map.get(get_chapter_key(current_chapter, 1), '')
                    if not ans:
                        ans = answer_map.get(get_chapter_key(0, 1), '')
                    if current_type == 'judge' and ans in ['√', '×']:
                        ans = '正确' if ans == '√' else '错误'
                    
                    current_q = {
                        'num': 1,
                        'content': clean_text(trimmed),
                        'type': current_type,
                        'options': [],
                        'answer': ans,
                        'chapter': current_chapter,
                        'section': current_section,
                    }
                    i += 1
                    continue
        
        # 选项检测
        if current_q:
            # 跳过选项中的干扰文字
            if line.strip() in ['获取该题详解', '获取该题详解。']:
                i += 1
                continue
            
            # 清理 OCR 页脚
            clean_line = line
            clean_line = re.sub(r'公众号.*', '', clean_line).strip()
            clean_line = re.sub(r'-\s*\d+/\d+\s*-', '', clean_line).strip()
            if not clean_line:
                i += 1
                continue
            
            opts = split_options_from_line(clean_line)
            if opts and len(opts) > 0:
                for letter, text in opts:
                    if text:
                        # 清理选项中的 OCR 页脚
                        text = re.sub(r'公众号.*', '', text).strip()
                        text = re.sub(r'-\s*\d+/\d+\s*-', '', text).strip()
                        current_q['options'].append(text)
                i += 1
                continue
            
            # 续行
            if not re.match(r'^\d+[.．)）]', line) and not re.match(r'^[A-D][.．)）]', line):
                if not re.match(r'^\d+\s*$', line.strip()):  # 不是纯数字行
                    if current_q['options']:
                        current_q['options'][-1] += line
                    else:
                        current_q['content'] += line
                i += 1
                continue
        
        i += 1
    
    save_current()
    
    # 过滤答案解析中的伪题目（简答题但有单选答案的通常是解析内容）
    filtered = []
    for q in questions:
        # 简答题有单个字母答案 (A-D) 的通常是答案解析中的内容
        if q['type'] == 'essay' and q.get('answer', '') and len(q['answer']) == 1 and q['answer'].isupper():
            continue
        filtered.append(q)
    
    return filtered


# ============ API 路由 ============

@app.route('/api/health', methods=['GET'])
def health_check():
    """健康检查"""
    return jsonify({
        'status': 'ok',
        'pymupdf': HAS_PYMUPDF,
        'rapidocr': HAS_RAPIDOCR,
        'pillow': HAS_PIL,
        'dependencies': {
            'PyMuPDF': '已安装' if HAS_PYMUPDF else '未安装',
            'RapidOCR': '已安装' if HAS_RAPIDOCR else '未安装',
            'Pillow': '已安装' if HAS_PIL else '未安装',
        }
    })


@app.route('/api/import-pdf', methods=['POST'])
def import_pdf():
    """处理 PDF 导入请求"""
    if 'file' not in request.files:
        return jsonify({'error': '没有上传文件'}), 400
    
    file = request.files['file']
    if not file.filename.endswith('.pdf'):
        return jsonify({'error': '请上传 PDF 文件'}), 400
    
    try:
        # 保存临时文件
        tmp_fd, tmp_path = tempfile.mkstemp(suffix='.pdf')
        file.save(tmp_path)
        os.close(tmp_fd)
        
        # 提取文字
        lines, method = extract_text_from_pdf(tmp_path)
        
        if lines is None:
            return jsonify({
                'error': '文字提取失败',
                'detail': method,
                'hint': '请确保已安装: pip install pymupdf rapidocr-onnxruntime pillow'
            }), 500
        
        if len(lines) < 5:
            return jsonify({
                'error': '提取的文字太少，可能不是有效的题库 PDF',
                'lines_found': len(lines)
            }), 400
        
        # 解析题目
        questions = parse_questions(lines)
        
        # 统计信息
        type_stats = {}
        for q in questions:
            t = q['type']
            type_stats[t] = type_stats.get(t, 0) + 1
        
        with_answers = sum(1 for q in questions if q.get('answer'))
        
        # 清理临时文件
        try:
            os.unlink(tmp_path)
        except:
            pass
        
        return jsonify({
            'success': True,
            'source_method': method,
            'total_lines': len(lines),
            'total_questions': len(questions),
            'with_answers': with_answers,
            'type_stats': type_stats,
            'questions': questions,
        })
        
    except Exception as e:
        traceback.print_exc()
        return jsonify({
            'error': '处理失败',
            'detail': str(e)
        }), 500


@app.route('/api/import-pdf-batch', methods=['POST'])
def import_pdf_batch():
    """批量处理多个 PDF 文件"""
    files = request.files.getlist('files')
    if not files:
        return jsonify({'error': '没有上传文件'}), 400
    
    results = []
    
    for file in files:
        if not file.filename.endswith('.pdf'):
            continue
        
        try:
            tmp_fd, tmp_path = tempfile.mkstemp(suffix='.pdf')
            file.save(tmp_path)
            os.close(tmp_fd)
            
            lines, method = extract_text_from_pdf(tmp_path)
            
            if lines is None or len(lines) < 5:
                results.append({
                    'filename': file.filename,
                    'success': False,
                    'error': '文字提取失败' if lines is None else '文字太少'
                })
                try:
                    os.unlink(tmp_path)
                except:
                    pass
                continue
            
            questions = parse_questions(lines)
            
            type_stats = {}
            for q in questions:
                t = q['type']
                type_stats[t] = type_stats.get(t, 0) + 1
            
            with_answers = sum(1 for q in questions if q.get('answer'))
            
            results.append({
                'filename': file.filename,
                'success': True,
                'source_method': method,
                'total_questions': len(questions),
                'with_answers': with_answers,
                'type_stats': type_stats,
                'questions': questions,
            })
            
            try:
                os.unlink(tmp_path)
            except:
                pass
            
        except Exception as e:
            results.append({
                'filename': file.filename,
                'success': False,
                'error': str(e)
            })
    
    return jsonify({
        'success': True,
        'processed': len(results),
        'results': results
    })


if __name__ == '__main__':
    print("=" * 60)
    print("📚 PDF 题库导入后端服务")
    print("=" * 60)
    print(f"PyMuPDF (文字提取): {'✓' if HAS_PYMUPDF else '✗ 未安装'}")
    print(f"RapidOCR (OCR识别): {'✓' if HAS_RAPIDOCR else '✗ 未安装'}")
    print(f"Pillow (图像处理):   {'✓' if HAS_PIL else '✗ 未安装'}")
    print("=" * 60)
    print("启动服务: http://localhost:5000")
    print("前端使用: 在 PDF 智能导入中选择 '后端 OCR 服务' 模式")
    print("=" * 60)
    print()
    
    # Also serve frontend if index.html exists
    if os.path.exists('index.html'):
        @app.route('/')
        def serve_index():
            return send_file('index.html')
        
        @app.route('/<path:path>')
        def serve_static(path):
            if os.path.exists(path):
                return send_file(path)
            return "Not found", 404
    
    app.run(host='0.0.0.0', port=5000, debug=False)