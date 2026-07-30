# 智能刷题（Vibecode）

> 完全自动化的刷题工具 — 支持文档/扫描版 PDF 的智能导入与题库管理

## 概述

智能刷题（Vibecode）是一个基于浏览器的本地题库管理与练习系统，面向需要将各类文档（Word/Excel/CSV/TXT/Markdown/PDF/扫描版）快速转换为可测验题库的场景。前端为静态单页应用，数据保存在浏览器的 IndexedDB；提供可选的本地后端 PDF 处理服务来提升扫描版 PDF 的 OCR 识别准确率。

主要用途：快速把教材/试卷/题库 PDF 或 Office 文档导入为 JSON 题库，管理题目分类，随机组卷/练习，并保存答题记录。

## 关键特性

- 浏览器端单页应用（静态 HTML + JS），无需服务器即可打开使用
- 支持多种导入格式：.docx/.doc/.xlsx/.csv/.txt/.md/.json/.pdf
- 针对扫描版 PDF 提供可选后端 OCR 服务（RapidOCR + PyMuPDF + Pillow）提高识别率
- 内置 JSON 格式转换器与自动格式识别/手动映射功能
- 题库保存在 IndexedDB（categories, questions, exams, records）并提供导入/导出
- 支持随机组卷、保存考试记录、重做错题等功能

## 技术栈

- 语言：JavaScript（前端）、Python（后端 OCR 服务与批处理脚本）
- 前端：纯静态 HTML/CSS/Vanilla JS，使用 cdn 库：mammoth.js、xlsx、pdf.js、jszip
- 本地 DB：IndexedDB（封装于 js/db.js）
- 后端（可选）：Flask + PyMuPDF + RapidOCR（pdf_server.py）

## 目录结构（项目顶层重要文件）

```text
index.html         # 前端入口，中文单页应用
css/               # 样式文件
js/                # 前端脚本（app.js: 主逻辑, db.js: IndexedDB 封装）
pdf_server.py      # 可选后端：接收 PDF、OCR、解析为题库 JSON 的 Flask 服务
pdf_to_json.py     # PDF -> JSON 的辅助脚本（若存在）
step1_ocr.py       # OCR 相关脚本（辅助工具）
step2_parse.py     # 将 OCR 原始文本解析为题库 JSON 的脚本（示例）
1.json             # 示例题库（完整结构）
题库.json/题库_简化版.json  # 导出/样例题库文件
ocr_raw.json       # OCR 原始输出示例
check_answers.py   # 快速检查 OCR 页面答案用例脚本
```

## 快速开始（从克隆到运行）

1. 克隆仓库：

```bash
git clone https://github.com/staceykd/vibecode.git
cd vibecode
```

2. 运行前端（最简单）：在项目目录下启动一个静态文件服务并在浏览器打开

```bash
# Python 3 的内置静态服务器（在项目根目录运行）
python -m http.server 8000
# 然后在浏览器打开 http://localhost:8000 或直接双击 index.html
```

3. （可选）启动后端 PDF OCR 服务（用于扫描版 PDF 更高精度识别）：

```bash
# 建议在虚拟环境中安装依赖
pip install flask flask-cors pymupdf rapidocr-onnxruntime pillow numpy
python pdf_server.py
# 服务默认监听 http://localhost:5000
```

在前端的 PDF 导入页面选择「后端 OCR 服务」并填写 http://localhost:5000 即可将 PDF 上传到该服务解析。

## 使用说明（要点）

- 导入来源：前端支持文件上传、粘贴文本、粘贴 JSON、从 URL 导入 JSON 或选择本地 JSON 文件
- 支持格式：Word/Excel/CSV/TXT/Markdown/JSON/PDF（扫描版 PDF 需要 OCR）
- 数据存储：题库保存在 IndexedDB（store 名称见 js/db.js: categories, questions, exams, records）
- 导出/备份：前端提供导出全部数据（导出为 JSON）功能

## 开发者说明

- 主要前端入口：index.html + js/app.js
- 数据层封装：js/db.js（包含 openDB、add/get/put/delete、导入导出等工具方法）
- PDF 后端服务：pdf_server.py（实现 PDF 文本直接提取与扫描版 OCR 提取，返回解析后的题目 JSON）
- 离线解析脚本：step2_parse.py（将 OCR 原始文本解析为题库 JSON，示例脚本，可用于批处理）

调试建议：
- 若遇到浏览器 CORS 问题，从 URL 导入 JSON 可能失败，建议使用本地托管或通过后端代理。
- 若想改进解析规则，可在 step2_parse.py / pdf_server.py 中调整正则与解析逻辑。

## 常见问题

- OCR 识别效果差：请确保安装并启动了 pdf_server 的 OCR 依赖（PyMuPDF + RapidOCR + Pillow），并在前端使用「后端 OCR 服务」模式。
- 题目选项被连在一行或丢失：解析脚本尝试从行内提取 A-D 标记，复杂样式可能需要在 step2_parse.py 中做适配。

## 示例命令（导入 PDF 并解析）

1. 启动后端服务：

```bash
python pdf_server.py
```

2. 在前端 -> 导入页面选择 PDF，选择处理方式为「后端 OCR 服务」，并点击开始导入。

或者使用后端批量接口（curl 示例）：

```bash
curl -F "file=@test11.pdf" http://localhost:5000/api/import-pdf
```

## 贡献与许可

欢迎提 Issue、提交 PR 或在代码中直接改进解析逻辑。当前仓库未指定开源许可证；如果你希望他人复用，请添加 LICENSE 文件（推荐 MIT）。

---

如果你愿意，我可以：
- 把这个 README.md 提交到仓库（我现在可以直接创建文件）
- 把 README 写成中英文双语版本
- 根据你想突出的点（例如演示 GIF、部署到 GitHub Pages 指南）扩展 README
