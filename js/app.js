// ============ 全局状态 ============
const App = {
  state: {
    currentPage: 'dashboard',
    currentQuestionPage: 1,
    questionPageSize: 10,
    editingQuestionId: null,
    editingExamId: null,
    quizState: null,
    timerInterval: null
  }
};

// ============ 工具函数 ============
function $(selector) { return document.querySelector(selector); }
function $$(selector) { return document.querySelectorAll(selector); }
function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v);
  }
  for (const c of (Array.isArray(children) ? children : [children])) {
    if (c == null) continue;
    e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return e;
}

function toast(msg, type = 'info') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show ' + type;
  setTimeout(() => { t.className = 'toast'; }, 3000);
}

function openModal(id) { $(`#${id}`).classList.add('active'); }
function closeModal(id) { $(`#${id}`).classList.remove('active'); }

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function shuffleArray(arr) {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// ============ 路由 ============
const PAGE_TITLES = {
  dashboard: '首页',
  category: '分类管理',
  questions: '题库管理',
  exam: '组卷中心',
  import: '文档导入',
  records: '答题记录',
  online: '在线题库'
};

function navigateTo(page) {
  App.state.currentPage = page;
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  $$('.page').forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
  $('#pageTitle').textContent = PAGE_TITLES[page] || page;
  loadPage(page);
}

function loadPage(page) {
  switch (page) {
    case 'dashboard': loadDashboard(); break;
    case 'category': loadCategories(); break;
    case 'questions': loadQuestions(); break;
    case 'exam': loadExams(); break;
    case 'import': break;
    case 'records': loadRecords(); break;
    case 'online': break;
  }
}

// ============ 初始化 ============
async function init() {
  try {
    await DB.openDB();
    setupEventListeners();
    navigateTo('dashboard');
  } catch (err) {
    console.error('初始化失败:', err);
    toast('初始化失败：' + err.message, 'error');
  }
}

function setupEventListeners() {
  // 导航
  $$('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(item.dataset.page);
    });
  });

  // 快捷操作
  document.querySelectorAll('.action-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action === 'quickExam') { $('#randomExamBtn').click(); }
      else if (action === 'goImport') { navigateTo('import'); }
      else if (action === 'goQuestions') { navigateTo('questions'); }
      else if (action === 'goOnline') { navigateTo('online'); }
    });
  });

  // 模态框关闭按钮
  $$('.modal-close, [data-close]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const modal = e.target.closest('.modal');
      if (modal) modal.classList.remove('active');
    });
  });

  // 点击遮罩关闭
  $$('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('active');
    });
  });

  // 分类管理
  $('#addCategoryBtn').addEventListener('click', () => {
    App.state.editingCategoryId = null;
    $('#catName').value = '';
    loadCategoryOptions($('#catParent'));
    openModal('categoryModal');
  });
  $('#saveCategoryBtn').addEventListener('click', saveCategory);

  // 题目管理
  $('#addQuestionBtn').addEventListener('click', () => openQuestionModal());
  $('#saveQuestionBtn').addEventListener('click', saveQuestion);
  $('#qType').addEventListener('change', updateQuestionOptionsArea);
  $('#addOptionBtn').addEventListener('click', addOptionInput);
  $('#filterCategory').addEventListener('change', () => { App.state.currentQuestionPage = 1; loadQuestions(); });
  $('#filterType').addEventListener('change', () => { App.state.currentQuestionPage = 1; loadQuestions(); });
  $('#questionSearch').addEventListener('input', debounce(() => { App.state.currentQuestionPage = 1; loadQuestions(); }, 300));

  // 组卷
  $('#createExamBtn').addEventListener('click', () => openExamModal());
  $('#saveExamBtn').addEventListener('click', saveExam);
  $('#randomExamBtn').addEventListener('click', () => { loadRandomModal(); openModal('randomModal'); });
  $('#generateRandomBtn').addEventListener('click', generateRandomExam);
  $('#pickerSearch').addEventListener('input', debounce(() => {
    renderPickerList(Array.from(App.state.pickerSelected || []));
  }, 200));
  $('#selectAllQuestions').addEventListener('click', () => {
    $$('#pickerList .picker-item').forEach(item => {
      const cb = item.querySelector('input[type="checkbox"]');
      if (cb && !cb.checked) { cb.click(); }
    });
  });
  $('#clearAllQuestions').addEventListener('click', () => {
    $$('#pickerList .picker-item').forEach(item => {
      const cb = item.querySelector('input[type="checkbox"]');
      if (cb && cb.checked) { cb.click(); }
    });
  });

  // 导入
  $('#fileInput').addEventListener('change', handleFileImport);
  $('#uploadArea').addEventListener('dragover', (e) => { e.preventDefault(); $('#uploadArea').classList.add('dragover'); });
  $('#uploadArea').addEventListener('dragleave', () => $('#uploadArea').classList.remove('dragover'));
  $('#uploadArea').addEventListener('drop', (e) => {
    e.preventDefault();
    $('#uploadArea').classList.remove('dragover');
    if (e.dataTransfer.files.length) {
      document.getElementById('fileInput').files = e.dataTransfer.files;
      handleFileImport({ target: { files: e.dataTransfer.files } });
    }
  });
  $('#pasteImportBtn').addEventListener('click', handlePasteImport);

  // 在线题库
  $('#fetchOnlineBtn').addEventListener('click', fetchOnlineQuestions);
  $('#importJsonBtn').addEventListener('click', importJsonQuestions);
  $('#pickJsonFileBtn').addEventListener('click', () => $('#jsonFileInput').click());
  $('#jsonFileInput').addEventListener('change', handleJsonFile);

  // 考试/答题
  $('#submitQuizBtn').addEventListener('click', submitQuiz);
  $('#prevQuestionBtn').addEventListener('click', () => navigateQuiz(-1));
  $('#nextQuestionBtn').addEventListener('click', () => navigateQuiz(1));
  $('#reviewWrongBtn').addEventListener('click', reviewWrongAnswers);

  // 数据导入导出
  $('#exportBtn').addEventListener('click', exportData);
  $('#importDataBtn').addEventListener('click', () => $('#importDataFile').click());
  $('#importDataFile').addEventListener('change', importData);

  // 时钟
  setInterval(updateClock, 1000);
  updateClock();
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function updateClock() {
  const now = new Date();
  $('#currentTime').textContent = formatDate(now.getTime());
}

// ============ Dashboard ============
async function loadDashboard() {
  try {
    const [questions, exams, records] = await Promise.all([
      DB.questions.all(),
      DB.exams.all(),
      DB.records.all()
    ]);

    $('#statQuestions').textContent = questions.length;
    $('#statExams').textContent = exams.length;
    $('#statRecords').textContent = records.length;

    if (records.length > 0) {
      const correct = records.filter(r => r.score >= Math.floor((r.totalScore || 1) * 0.6)).length;
      $('#statAccuracy').textContent = Math.round((correct / records.length) * 100) + '%';
    }

    // 最近记录
    const recent = records.slice(-5).reverse();
    const tbody = $('#recentRecordsBody');
    if (recent.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="empty">暂无记录</td></tr>';
    } else {
      tbody.innerHTML = await Promise.all(recent.map(async r => {
        const exam = await DB.exams.get(r.examId);
        const name = exam ? escapeHtml(exam.name) : '未知试卷';
        const score = `${r.score}/${r.totalScore}`;
        const time = formatTime(r.timeUsed || 0);
        const date = formatDate(r.createdAt);
        return `<tr><td>${name}</td><td><strong>${score}</strong></td><td>${time}</td><td>${date}</td></tr>`;
      }));
    }

    // 分类统计
    const categories = await DB.categories.all();
    const catStats = $('#categoryStats');
    if (categories.length === 0) {
      catStats.innerHTML = '<p class="empty-text">暂无分类数据</p>';
    } else {
      const stats = await Promise.all(categories.map(async c => {
        const count = questions.filter(q => q.categoryId === c.id).length;
        return `<div class="category-stat-item"><span>${escapeHtml(c.name)}</span><span class="badge badge-info">${count} 题</span></div>`;
      }));
      catStats.innerHTML = stats.join('');
    }
  } catch (err) {
    console.error(err);
    toast('加载首页失败', 'error');
  }
}

// ============ 分类管理 ============
async function loadCategories() {
  try {
    const categories = await DB.categories.all();
    const questions = await DB.questions.all();
    const ul = $('#categoryList');

    function renderTree(parentId = 0) {
      const items = categories.filter(c => (c.parentId || 0) === parentId);
      if (items.length === 0) return '';
      return `<ul class="${parentId === 0 ? '' : 'cat-children'}">` + items.map(c => {
        const count = questions.filter(q => q.categoryId === c.id).length;
        const children = renderTree(c.id);
        return `
          <li>
            <span class="cat-name">${escapeHtml(c.name)}</span>
            <span class="cat-count">${count} 题</span>
            <span class="cat-actions">
              <button class="btn btn-sm btn-ghost" onclick="editCategory(${c.id})">✏️</button>
              <button class="btn btn-sm btn-ghost" onclick="deleteCategory(${c.id})">🗑️</button>
            </span>
            ${children}
          </li>`;
      }).join('') + '</ul>';
    }

    ul.innerHTML = renderTree(0);
  } catch (err) {
    console.error(err);
    toast('加载分类失败', 'error');
  }
}

function loadCategoryOptions(selectEl) {
  DB.categories.all().then(cats => {
    selectEl.innerHTML = '<option value="">-- 无 --</option>' +
      cats.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  });
}

window.editCategory = async function(id) {
  const cat = await DB.categories.get(id);
  if (!cat) return;
  App.state.editingCategoryId = id;
  $('#catName').value = cat.name;
  loadCategoryOptions($('#catParent'));
  $('#catParent').value = cat.parentId || '';
  openModal('categoryModal');
};

window.deleteCategory = async function(id) {
  if (!confirm('确定要删除这个分类吗？该分类下的题目分类信息将被清除。')) return;
  await DB.categories.delete(id);
  const questions = await DB.questions.byCategory(id);
  for (const q of questions) { q.categoryId = null; await DB.questions.update(q); }
  toast('分类已删除', 'success');
  loadCategories();
};

async function saveCategory() {
  const name = $('#catName').value.trim();
  if (!name) { toast('请输入分类名称', 'error'); return; }
  const parentId = $('#catParent').value ? parseInt($('#catParent').value) : 0;
  const data = { name, parentId };

  if (App.state.editingCategoryId) {
    const cat = await DB.categories.get(App.state.editingCategoryId);
    Object.assign(cat, data);
    await DB.categories.update(cat);
    toast('分类已更新', 'success');
  } else {
    await DB.categories.add(data);
    toast('分类已创建', 'success');
  }
  closeModal('categoryModal');
  loadCategories();
  loadCategoryOptions($('#filterCategory'));
  loadCategoryOptions($('#qCategory'));
  loadCategoryOptions($('#examCategory'));
  loadCategoryOptions($('#pasteCategory'));
}

// ============ 题目管理 ============
async function loadQuestions() {
  try {
    // 更新分类筛选下拉
    const filterCat = $('#filterCategory');
    const currentVal = filterCat.value;
    const categories = await DB.categories.all();
    filterCat.innerHTML = '<option value="">全部分类</option>' +
      categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    filterCat.value = currentVal;

    const filters = {
      categoryId: $('#filterCategory').value ? parseInt($('#filterCategory').value) : '',
      type: $('#filterType').value,
      search: $('#questionSearch').value.trim()
    };

    if (!filters.categoryId) delete filters.categoryId;

    const result = await DB.questions.paginate(App.state.currentQuestionPage, App.state.questionPageSize, filters);

    const typeNames = { single: '单选', multiple: '多选', boolean: '判断', fill: '填空', essay: '简答' };

    const tbody = $('#questionsBody');
    if (result.data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty">暂无题目</td></tr>';
    } else {
      tbody.innerHTML = result.data.map(q => {
        const catName = categories.find(c => c.id === q.categoryId);
        const diffStars = '⭐'.repeat(q.difficulty || 3);
        const content = escapeHtml(q.content.length > 80 ? q.content.substring(0, 80) + '...' : q.content);
        return `<tr>
          <td>${q.id}</td>
          <td>${content}</td>
          <td>${typeNames[q.type] || q.type}</td>
          <td>${catName ? escapeHtml(catName.name) : '-'}</td>
          <td class="difficulty">${diffStars}</td>
          <td>
            <button class="btn btn-sm btn-ghost" onclick="openQuestionModal(${q.id})">✏️</button>
            <button class="btn btn-sm btn-ghost" onclick="deleteQuestion(${q.id})">🗑️</button>
          </td>
        </tr>`;
      }).join('');
    }

    // 分页
    const pg = $('#questionsPagination');
    if (result.totalPages > 1) {
      let html = `<button ${result.page <= 1 ? 'disabled' : ''} onclick="changeQuestionPage(${result.page - 1})">上一页</button>`;
      for (let i = 1; i <= result.totalPages; i++) {
        html += `<button class="${i === result.page ? 'active' : ''}" onclick="changeQuestionPage(${i})">${i}</button>`;
      }
      html += `<button ${result.page >= result.totalPages ? 'disabled' : ''} onclick="changeQuestionPage(${result.page + 1})">下一页</button>`;
      pg.innerHTML = html;
    } else {
      pg.innerHTML = '';
    }
  } catch (err) {
    console.error(err);
    toast('加载题目失败', 'error');
  }
}

window.changeQuestionPage = function(page) {
  App.state.currentQuestionPage = page;
  loadQuestions();
};

window.deleteQuestion = async function(id) {
  if (!confirm('确定要删除这道题目吗？')) return;
  await DB.questions.delete(id);
  toast('题目已删除', 'success');
  loadQuestions();
};

function openQuestionModal(id) {
  App.state.editingQuestionId = id || null;
  $('#modalTitle').textContent = id ? '编辑题目' : '新建题目';

  if (id) {
    DB.questions.get(id).then(q => {
      $('#qType').value = q.type;
      loadCategoryOptions($('#qCategory'));
      $('#qCategory').value = q.categoryId || '';
      $('#qDifficulty').value = q.difficulty || 3;
      $('#qContent').value = q.content || '';
      $('#qAnswer').value = q.answer || '';
      $('#qAnalysis').value = q.analysis || '';
      // 根据题型显示/隐藏选项
      const type = q.type;
      if (['single', 'multiple', 'boolean'].includes(type)) {
        $('#qOptionsArea').style.display = 'block';
        $('#qOptionsList').innerHTML = '';
        if (q.options && Array.isArray(q.options) && q.options.length > 0) {
          q.options.forEach(opt => addOptionInput(opt));
        } else {
          const defaults = type === 'boolean' ? ['正确', '错误'] : ['选项A', '选项B', '选项C', '选项D'];
          defaults.forEach(t => addOptionInput(t));
        }
      } else {
        $('#qOptionsArea').style.display = 'none';
        $('#qOptionsList').innerHTML = '';
      }
    });
  } else {
    $('#qType').value = 'single';
    loadCategoryOptions($('#qCategory'));
    $('#qCategory').value = '';
    $('#qDifficulty').value = 3;
    $('#qContent').value = '';
    $('#qAnswer').value = '';
    $('#qAnalysis').value = '';
    updateQuestionOptionsArea();
  }
  openModal('questionModal');
}

async function saveQuestion() {
  const type = $('#qType').value;
  const question = {
    type,
    categoryId: $('#qCategory').value ? parseInt($('#qCategory').value) : null,
    content: $('#qContent').value.trim(),
    answer: $('#qAnswer').value.trim(),
    analysis: $('#qAnalysis').value.trim(),
    difficulty: parseInt($('#qDifficulty').value)
  };

  if (!question.content) { toast('请输入题目内容', 'error'); return; }
  if (!question.answer) { toast('请输入答案', 'error'); return; }

  if (['single', 'multiple', 'boolean'].includes(type)) {
    const options = Array.from($$('#qOptionsList .option-input input'))
      .map(inp => inp.value.trim())
      .filter(v => v);
    if (options.length < 2) { toast('选项至少2个', 'error'); return; }
    question.options = options;
  }

  if (App.state.editingQuestionId) {
    const q = await DB.questions.get(App.state.editingQuestionId);
    Object.assign(q, question);
    await DB.questions.update(q);
    toast('题目已更新', 'success');
  } else {
    await DB.questions.add(question);
    toast('题目已创建', 'success');
  }

  closeModal('questionModal');
  loadQuestions();
}

function updateQuestionOptionsArea() {
  const type = $('#qType').value;
  const area = $('#qOptionsArea');
  if (['single', 'multiple', 'boolean'].includes(type)) {
    area.style.display = 'block';
    // 清空
    $('#qOptionsList').innerHTML = '';
    if (type === 'boolean') {
      addOptionInput('正确');
      addOptionInput('错误');
    } else {
      ['选项A', '选项B', '选项C', '选项D'].forEach(t => addOptionInput(t));
    }
  } else {
    area.style.display = 'none';
    $('#qOptionsList').innerHTML = '';
  }
}

function addOptionInput(value = '') {
  const list = $('#qOptionsList');
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const idx = list.children.length;
  const row = el('div', { class: 'option-input', style: 'display:flex;gap:8px;margin-bottom:8px;align-items:center;' }, [
    el('span', { style: 'font-weight:600;width:24px;' }, letters[idx]),
    el('input', { class: 'input', value, placeholder: `选项${letters[idx]}`, style: 'flex:1;' }),
    el('button', { class: 'btn btn-sm btn-ghost', onclick: 'this.parentElement.remove()' }, '✕')
  ]);
  list.appendChild(row);
}

window.openQuestionModal = openQuestionModal;
window.deleteQuestion = window.deleteQuestion;
window.changeQuestionPage = window.changeQuestionPage;

// ============ 组卷中心 ============
async function loadExams() {
  try {
    const [exams, categories] = await Promise.all([DB.exams.all(), DB.categories.all()]);
    const grid = $('#examList');

    if (exams.length === 0) {
      grid.innerHTML = '<p class="empty-text">暂无试卷，点击"新建试卷"或"随机出卷"开始</p>';
      return;
    }

    grid.innerHTML = exams.map(e => {
      const catName = categories.find(c => c.id === e.categoryId);
      const catLabel = catName ? escapeHtml(catName.name) : '全部';
      const timeLimit = e.timeLimit ? `${e.timeLimit} 分钟` : '不限时';
      return `<div class="exam-card">
        <h4>${escapeHtml(e.name)}</h4>
        <div class="exam-meta">
          <span>📂 ${catLabel}</span> · <span>📝 ${e.questionIds.length} 题</span> · <span>⏱️ ${timeLimit}</span>
        </div>
        <div class="exam-actions">
          <button class="btn btn-primary btn-sm" onclick="startExam(${e.id})">▶ 开始考试</button>
          <button class="btn btn-secondary btn-sm" onclick="openExamModal(${e.id})">✏️ 编辑</button>
          <button class="btn btn-sm btn-ghost" onclick="deleteExam(${e.id})">🗑️</button>
        </div>
      </div>`;
    }).join('');
  } catch (err) {
    console.error(err);
    toast('加载试卷失败', 'error');
  }
}

window.deleteExam = async function(id) {
  if (!confirm('确定要删除这个试卷吗？')) return;
  await DB.exams.delete(id);
  toast('试卷已删除', 'success');
  loadExams();
};

window.startExam = async function(examId) {
  const exam = await DB.exams.get(examId);
  if (!exam) { toast('试卷不存在', 'error'); return; }
  if (exam.questionIds.length === 0) { toast('试卷中没有题目', 'error'); return; }

  const questions = await Promise.all(exam.questionIds.map(id => DB.questions.get(id)));
  const validQuestions = questions.filter(q => q);

  App.state.quizState = {
    examId: exam.id,
    examName: exam.name,
    questions: validQuestions,
    answers: {},
    currentIndex: 0,
    timeLimit: exam.timeLimit || 60,
    timeUsed: 0,
    startTime: Date.now(),
    finished: false
  };

  openQuiz();
};

function openExamModal(id) {
  App.state.editingExamId = id || null;
  $('#examModalTitle').textContent = id ? '编辑试卷' : '新建试卷';
  loadCategoryOptions($('#examCategory'));

  if (id) {
    DB.exams.get(id).then(async e => {
      $('#examName').value = e.name;
      $('#examCategory').value = e.categoryId || '';
      $('#examTimeLimit').value = e.timeLimit || 30;
      await renderPickerList(e.questionIds);
      openModal('examModal');
    });
  } else {
    $('#examName').value = '';
    $('#examCategory').value = '';
    $('#examTimeLimit').value = 30;
    renderPickerList([]);
    openModal('examModal');
  }
}

async function renderPickerList(selectedIds = []) {
  const [questions, categories] = await Promise.all([DB.questions.all(), DB.categories.all()]);
  const typeNames = { single: '单选', multiple: '多选', boolean: '判断', fill: '填空', essay: '简答' };

  const searchVal = $('#pickerSearch') ? $('#pickerSearch').value.toLowerCase() : '';
  const filtered = questions.filter(q => !searchVal || q.content.toLowerCase().includes(searchVal));

  const list = $('#pickerList');
  if (filtered.length === 0) {
    list.innerHTML = '<p class="empty-text" style="padding:20px;">题库为空，请先添加题目</p>';
    $('#selectedCount').textContent = '0';
    return;
  }

  const selectedSet = new Set(selectedIds);
  list.innerHTML = filtered.map(q => {
    const catName = categories.find(c => c.id === q.categoryId);
    const checked = selectedSet.has(q.id) ? 'checked' : '';
    const content = escapeHtml(q.content.length > 60 ? q.content.substring(0, 60) + '...' : q.content);
    return `<label class="picker-item ${checked ? 'selected' : ''}" data-id="${q.id}">
      <input type="checkbox" ${checked} onchange="togglePickerItem(this, ${q.id})">
      <div class="picker-text">
        <div>${content}</div>
        <div class="picker-meta">${typeNames[q.type]} · ${catName ? escapeHtml(catName.name) : '未分类'}</div>
      </div>
    </label>`;
  }).join('');

  $('#selectedCount').textContent = selectedIds.length;

  // 更新全局选择状态
  if (!App.state.pickerSelected) App.state.pickerSelected = new Set();
  selectedIds.forEach(id => App.state.pickerSelected.add(id));
}

window.togglePickerItem = function(checkbox, id) {
  if (!App.state.pickerSelected) App.state.pickerSelected = new Set();
  if (checkbox.checked) App.state.pickerSelected.add(id);
  else App.state.pickerSelected.delete(id);
  $('#selectedCount').textContent = App.state.pickerSelected.size;
  checkbox.closest('.picker-item').classList.toggle('selected', checkbox.checked);
};

async function saveExam() {
  const name = $('#examName').value.trim();
  if (!name) { toast('请输入试卷名称', 'error'); return; }
  if (!App.state.pickerSelected || App.state.pickerSelected.size === 0) {
    toast('请至少选择一道题目', 'error');
    return;
  }

  const data = {
    name,
    categoryId: $('#examCategory').value ? parseInt($('#examCategory').value) : null,
    timeLimit: parseInt($('#examTimeLimit').value) || 30,
    questionIds: Array.from(App.state.pickerSelected)
  };

  if (App.state.editingExamId) {
    const exam = await DB.exams.get(App.state.editingExamId);
    Object.assign(exam, data);
    await DB.exams.update(exam);
    toast('试卷已更新', 'success');
  } else {
    await DB.exams.add(data);
    toast('试卷已创建', 'success');
  }

  App.state.pickerSelected = null;
  closeModal('examModal');
  loadExams();
}

function loadRandomModal() {
  loadCategoryOptions($('#randomCategory'));
  $('#randomCount').value = 10;
  $('#randomTimeLimit').value = 30;
  $('#randomMix').checked = true;
}

async function generateRandomExam() {
  const categoryId = $('#randomCategory').value ? parseInt($('#randomCategory').value) : null;
  const count = parseInt($('#randomCount').value) || 10;
  const timeLimit = parseInt($('#randomTimeLimit').value) || 30;
  const doMix = $('#randomMix').checked;

  let questions;
  if (categoryId) {
    questions = await DB.questions.byCategory(categoryId);
  } else {
    questions = await DB.questions.all();
  }

  if (questions.length === 0) { toast('题库为空，请先添加题目', 'error'); return; }
  if (questions.length < count) { toast(`题库中只有 ${questions.length} 道题，已全部选用`, 'info'); }

  let selected = questions.slice(0, Math.min(count, questions.length));
  if (doMix) selected = shuffleArray(selected);

  const examName = `随机试卷 ${formatDate(Date.now())}`;
  await DB.exams.add({
    name: examName,
    categoryId,
    timeLimit,
    questionIds: selected.map(q => q.id)
  });

  toast(`已生成试卷：${examName}`, 'success');
  closeModal('randomModal');
  loadExams();
}

// ============ 答题界面 ============
function openQuiz() {
  const state = App.state.quizState;
  $('#quizTitle').textContent = state.examName;

  const totalSeconds = state.timeLimit * 60;
  $('#quizTimer').textContent = formatTime(totalSeconds);

  renderQuizNav();
  renderQuestion();

  // 启动计时器
  if (App.state.timerInterval) clearInterval(App.state.timerInterval);
  App.state.timerInterval = setInterval(() => {
    state.timeUsed++;
    const remaining = Math.max(0, totalSeconds - state.timeUsed);
    $('#quizTimer').textContent = formatTime(remaining);

    if (remaining <= 0) {
      clearInterval(App.state.timerInterval);
      toast('时间到，自动交卷', 'info');
      submitQuiz();
    }
  }, 1000);

  openModal('quizModal');
}

function renderQuizNav() {
  const state = App.state.quizState;
  const nav = $('#quizNav');
  nav.innerHTML = state.questions.map((q, i) => {
    const answered = state.answers[q.id] != null && state.answers[q.id] !== '';
    const current = i === state.currentIndex;
    return `<button class="${current ? 'current' : ''} ${answered ? 'answered' : ''}" onclick="navigateQuizDirect(${i})">${i + 1}</button>`;
  }).join('');
  $('#quizProgress').textContent = `${state.currentIndex + 1} / ${state.questions.length}`;
}

function navigateQuizDirect(index) {
  const state = App.state.quizState;
  state.currentIndex = index;
  renderQuizNav();
  renderQuestion();
}

window.navigateQuizDirect = navigateQuizDirect;

function navigateQuiz(delta) {
  const state = App.state.quizState;
  const newIndex = state.currentIndex + delta;
  if (newIndex < 0 || newIndex >= state.questions.length) return;
  state.currentIndex = newIndex;
  renderQuizNav();
  renderQuestion();
}

function renderQuestion() {
  const state = App.state.quizState;
  const q = state.questions[state.currentIndex];
  const container = $('#quizQuestion');
  const typeNames = { single: '单选题', multiple: '多选题', boolean: '判断题', fill: '填空题', essay: '简答题' };

  let html = `<h3><span class="badge badge-info" style="margin-right:8px;">${typeNames[q.type]}</span>${escapeHtml(q.content)}</h3>`;

  if (['single', 'multiple', 'boolean'].includes(q.type) && q.options) {
    html += '<div class="quiz-options">';
    q.options.forEach((opt, idx) => {
      const letter = String.fromCharCode(65 + idx);
      const currentAnswer = state.answers[q.id];
      const selected = isOptionSelected(q.type, currentAnswer, letter);
      html += `<div class="quiz-option ${selected ? 'selected' : ''}" onclick="selectQuizOption('${q.type}', ${q.id}, '${letter}')">
        <span class="option-letter">${letter}</span>
        <span>${escapeHtml(opt)}</span>
      </div>`;
    });
    html += '</div>';
  } else if (q.type === 'fill' || q.type === 'essay') {
    const currentAnswer = state.answers[q.id] || '';
    html += `<textarea class="quiz-essay-input" placeholder="请输入答案..." oninput="saveQuizAnswer(${q.id}, this.value)">${escapeHtml(currentAnswer)}</textarea>`;
  }

  container.innerHTML = html;
  $('#quizProgress').textContent = `${state.currentIndex + 1} / ${state.questions.length}`;
}

function isOptionSelected(type, answer, letter) {
  if (!answer) return false;
  if (type === 'single' || type === 'boolean') return answer === letter;
  if (type === 'multiple') {
    const arr = String(answer).split(',').map(s => s.trim());
    return arr.includes(letter);
  }
  return false;
}

window.selectQuizOption = function(type, qid, letter) {
  const state = App.state.quizState;
  if (type === 'single' || type === 'boolean') {
    state.answers[qid] = letter;
  } else if (type === 'multiple') {
    let current = (state.answers[qid] || '').split(',').map(s => s.trim()).filter(Boolean);
    const idx = current.indexOf(letter);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(letter);
    current.sort();
    state.answers[qid] = current.join(',');
  }
  renderQuestion();
  renderQuizNav();
};

window.saveQuizAnswer = function(qid, value) {
  App.state.quizState.answers[qid] = value;
  renderQuizNav();
};

function submitQuiz() {
  const state = App.state.quizState;
  if (!state || state.finished) return;
  state.finished = true;
  clearInterval(App.state.timerInterval);

  // 计算得分
  const results = calculateScore(state);
  const score = results.correctCount;
  const totalScore = state.questions.length;

  // 保存记录
  DB.records.add({
    examId: state.examId,
    answers: state.answers,
    score,
    totalScore,
    timeUsed: state.timeUsed,
    questionResults: results.questionResults
  });

  closeModal('quizModal');
  showResults(results);
}

function calculateScore(state) {
  const questionResults = [];
  let correctCount = 0;

  state.questions.forEach(q => {
    const userAnswer = state.answers[q.id];
    let isCorrect = false;

    if (['single', 'boolean'].includes(q.type)) {
      isCorrect = String(userAnswer || '').trim().toUpperCase() === String(q.answer || '').trim().toUpperCase();
    } else if (q.type === 'multiple') {
      const userSet = new Set(String(userAnswer || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean).sort());
      const correctSet = new Set(String(q.answer || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean).sort());
      isCorrect = userSet.size === correctSet.size && [...userSet].every(x => correctSet.has(x));
    } else if (q.type === 'fill') {
      isCorrect = String(userAnswer || '').trim().toLowerCase() === String(q.answer || '').trim().toLowerCase();
    } else if (q.type === 'essay') {
      // 简答题：只标记，不计入正确数
      isCorrect = false; // 需要人工判断
    }

    if (isCorrect) correctCount++;

    questionResults.push({
      questionId: q.id,
      userAnswer: userAnswer || '',
      correctAnswer: q.answer,
      isCorrect,
      type: q.type,
      content: q.content,
      options: q.options,
      analysis: q.analysis
    });
  });

  return { correctCount, questionResults };
}

function showResults(results) {
  const state = App.state.quizState;
  const total = state.questions.length;
  const percent = total > 0 ? Math.round((results.correctCount / total) * 100) : 0;

  $('#resultCircle').textContent = percent + '%';
  $('#resultCircle').style.setProperty('--progress', percent + '%');
  $('#resultCircle').style.background = `conic-gradient(var(--primary) ${percent}%, #e2e8f0 0)`;

  $('#resultScore').textContent = results.correctCount;
  $('#resultTotal').textContent = total;
  $('#resultCorrect').textContent = results.correctCount;
  $('#resultTime').textContent = formatTime(state.timeUsed);

  const container = $('#resultQuestions');
  container.innerHTML = results.questionResults.map((r, i) => {
    const typeNames = { single: '单选', multiple: '多选', boolean: '判断', fill: '填空', essay: '简答' };
    let html = `<div class="result-item ${r.isCorrect ? 'correct' : 'wrong'}">
      <h4>${i + 1}. [${typeNames[r.type]}] ${escapeHtml(r.content)}</h4>`;

    if (r.options) {
      html += '<div style="margin-bottom:8px;">';
      r.options.forEach((opt, idx) => {
        const letter = String.fromCharCode(65 + idx);
        html += `<div>${letter}. ${escapeHtml(opt)}</div>`;
      });
      html += '</div>';
    }

    html += `<div class="your-answer">你的答案：${escapeHtml(r.userAnswer || '（未作答）')}</div>`;
    html += `<div class="correct-answer">正确答案：${escapeHtml(r.correctAnswer)}</div>`;
    if (r.analysis) html += `<div class="analysis">💡 ${escapeHtml(r.analysis)}</div>`;
    html += '</div>';
    return html;
  }).join('');

  openModal('resultModal');
}

function reviewWrongAnswers() {
  // 简单实现：关闭模态框，导航到答题记录页
  closeModal('resultModal');
  navigateTo('records');
}

window.submitQuiz = submitQuiz;
window.navigateQuiz = navigateQuiz;

// ============ 答题记录 ============
async function loadRecords() {
  try {
    const records = await DB.records.all();
    const exams = await DB.exams.all();
    const tbody = $('#recordsBody');

    if (records.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty">暂无答题记录</td></tr>';
      return;
    }

    const sorted = records.slice().sort((a, b) => b.createdAt - a.createdAt);
    tbody.innerHTML = sorted.map(r => {
      const exam = exams.find(e => e.id === r.examId);
      const name = exam ? escapeHtml(exam.name) : '未知';
      const accuracy = r.totalScore > 0 ? Math.round((r.score / r.totalScore) * 100) : 0;
      return `<tr>
        <td>${name}</td>
        <td>${r.totalScore}</td>
        <td><strong>${r.score}</strong></td>
        <td>${accuracy}%</td>
        <td>${formatTime(r.timeUsed || 0)}</td>
        <td>${formatDate(r.createdAt)}</td>
        <td>
          <button class="btn btn-sm btn-ghost" onclick="viewRecord(${r.id})">👁️</button>
          <button class="btn btn-sm btn-ghost" onclick="deleteRecord(${r.id})">🗑️</button>
        </td>
      </tr>`;
    }).join('');
  } catch (err) {
    console.error(err);
    toast('加载记录失败', 'error');
  }
}

window.viewRecord = async function(id) {
  const record = await DB.records.get(id);
  if (!record) return;
  showResults({
    correctCount: record.score,
    questionResults: record.questionResults || []
  });
};

window.deleteRecord = async function(id) {
  if (!confirm('确定要删除这条记录吗？')) return;
  await DB.records.delete(id);
  toast('记录已删除', 'success');
  loadRecords();
};

// ============ 文档导入 ============
async function handleFileImport(e) {
  const files = e.target.files;
  if (!files || files.length === 0) return;

  const categories = await DB.categories.all();
  let defaultCatId = null;
  if (categories.length === 0) {
    const catId = await DB.categories.add({ name: '默认分类', parentId: 0 });
    defaultCatId = catId;
  }

  let totalImported = 0;
  let totalFailed = 0;

  for (const file of files) {
    try {
      const ext = file.name.split('.').pop().toLowerCase();
      let questions = [];

      if (ext === 'txt' || ext === 'md') {
        const text = await readFileAsText(file);
        questions = parseTextQuestions(text);
      } else if (ext === 'docx') {
        questions = await parseDocxFile(file);
      } else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
        questions = await parseSpreadsheetFile(file);
      }

      for (const q of questions) {
        q.categoryId = q.categoryId || defaultCatId;
        await DB.questions.add(q);
        totalImported++;
      }
    } catch (err) {
      console.error(`导入 ${file.name} 失败:`, err);
      totalFailed++;
    }
  }

  const result = $('#importResult');
  result.classList.add('show');
  result.classList.toggle('error', totalFailed > 0);
  result.innerHTML = `<strong>导入完成：</strong> 成功 ${totalImported} 题，失败 ${totalFailed} 题`;

  if (totalImported > 0) {
    toast(`成功导入 ${totalImported} 道题目`, 'success');
  }
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(file, 'UTF-8');
  });
}

async function parseDocxFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToText({ arrayBuffer });
  return parseTextQuestions(result.value);
}

async function parseSpreadsheetFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const data = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  const questions = [];
  const typeMap = { '单选题': 'single', '多选': 'multiple', '多选题': 'multiple', '判断': 'boolean', '判断题': 'boolean', '填空': 'fill', '填空题': 'fill', '简答': 'essay', '简答题': 'essay' };

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    if (!row || row.length < 2) continue;

    // 跳过表头
    if (i === 0 && (row[0] === '题目' || row[0] === 'content' || row[0] === '题目内容')) continue;

    const content = String(row[0] || '').trim();
    if (!content) continue;

    const type = typeMap[String(row[1] || '').trim()] || 'single';
    const options = [];
    for (let j = 2; j <= 5; j++) {
      if (row[j]) options.push(String(row[j]).trim());
    }
    const answer = String(row[6] || '').trim();
    const analysis = row[7] ? String(row[7]).trim() : '';

    const question = { type, content, answer, analysis, difficulty: 3 };
    if (['single', 'multiple', 'boolean'].includes(type) && options.length > 0) {
      question.options = options;
    }
    questions.push(question);
  }

  return questions;
}

function parseTextQuestions(text) {
  const questions = [];
  const blocks = text.split(/\n\s*\n/);

  // 尝试按编号解析
  const numberPattern = /^(\d+)[.、)）]\s*/;
  let currentQ = null;
  let currentOptions = [];
  let lines = text.split('\n');

  // 尝试结构化解析
  const qRegex = /^(\d+)[.、)）]\s*(.+)/;
  const optRegex = /^([A-Ha-h])[.、)）]\s*(.+)/;
  const ansRegex = /^(?:答案|参考答案|answer|ANSWER)\s*[：:]\s*(.+)/;
  const analysisRegex = /^(?:解析|解答|analysis)\s*[：:]\s*(.+)/;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    const qMatch = line.match(qRegex);
    if (qMatch) {
      if (currentQ && currentQ.content) {
        finalizeQuestion(currentQ, currentOptions, questions);
      }
      currentQ = {
        type: 'single',
        content: qMatch[2],
        answer: '',
        analysis: '',
        difficulty: 3
      };
      currentOptions = [];
    } else if (currentQ) {
      const optMatch = line.match(optRegex);
      if (optMatch) {
        currentOptions.push(optMatch[2]);
      } else {
        const ansMatch = line.match(ansRegex);
        if (ansMatch) {
          currentQ.answer = ansMatch[2].trim();
          // 判断题型
          if (currentQ.answer.includes(',') || currentQ.answer.includes('，')) {
            currentQ.type = 'multiple';
          } else if (['对', '错', '正确', '错误', 'T', 'F', 'true', 'false'].includes(currentQ.answer.toLowerCase())) {
            currentQ.type = 'boolean';
          }
        } else {
          const analysisMatch = line.match(analysisRegex);
          if (analysisMatch) {
            currentQ.analysis = analysisMatch[2].trim();
          }
        }
      }
    }
    i++;
  }

  if (currentQ && currentQ.content) {
    finalizeQuestion(currentQ, currentOptions, questions);
  }

  // 如果没有解析到结构化题目，尝试简单解析
  if (questions.length === 0) {
    questions.push(...simpleTextParse(text));
  }

  return questions;
}

function finalizeQuestion(q, options, questions) {
  if (options.length >= 2 && ['single', 'multiple', 'boolean'].includes(q.type)) {
    q.options = options;
  }
  questions.push(q);
}

function simpleTextParse(text) {
  const questions = [];
  const lines = text.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }

    // 尝试匹配 "题目：xxx" 格式
    const qMatch = line.match(/^(?:题目|问题|Question)\s*[：:]\s*(.+)/i);
    if (qMatch) {
      const q = { type: 'single', content: qMatch[1], answer: '', analysis: '', difficulty: 3 };
      const opts = [];
      i++;

      while (i < lines.length) {
        const l = lines[i].trim();
        const optMatch = l.match(/^([A-Ha-h])[.、)）]\s*(.+)/);
        if (optMatch) {
          opts.push(optMatch[2]);
        } else {
          const ansMatch = l.match(/^(?:答案|参考答案|answer)\s*[：:]\s*(.+)/i);
          if (ansMatch) {
            q.answer = ansMatch[1].trim();
          } else {
            const analysisMatch = l.match(/^(?:解析|解答|analysis)\s*[：:]\s*(.+)/i);
            if (analysisMatch) q.analysis = analysisMatch[1].trim();
          }
          if (l && !ansMatch && !analysisMatch && !optMatch) break;
        }
        i++;
      }

      if (opts.length > 0) q.options = opts;
      if (q.content) questions.push(q);
    }
    i++;
  }

  return questions;
}

async function handlePasteImport() {
  const text = $('#pasteInput').value.trim();
  if (!text) { toast('请粘贴题目文本', 'error'); return; }

  let catId = $('#pasteCategory').value;
  if (!catId) {
    const cats = await DB.categories.all();
    if (cats.length > 0) catId = cats[0].id;
    else {
      catId = await DB.categories.add({ name: '粘贴导入', parentId: 0 });
    }
  }

  const questions = parseTextQuestions(text);
  if (questions.length === 0) {
    toast('未能解析到题目，请检查格式', 'error');
    return;
  }

  let imported = 0;
  for (const q of questions) {
    q.categoryId = parseInt(catId);
    await DB.questions.add(q);
    imported++;
  }

  toast(`成功导入 ${imported} 道题目`, 'success');
  $('#pasteInput').value = '';
}

// ============ 在线题库 ============
async function fetchOnlineQuestions() {
  const url = $('#onlineUrl').value.trim();
  if (!url) { toast('请输入题库 URL', 'error'); return; }

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    await importQuestionsFromData(data);
  } catch (err) {
    toast('加载题库失败：' + err.message, 'error');
  }
}

async function importJsonQuestions() {
  const text = $('#onlineJson').value.trim();
  if (!text) { toast('请输入 JSON 数据', 'error'); return; }

  try {
    const data = JSON.parse(text);
    await importQuestionsFromData(data);
  } catch (err) {
    toast('JSON 解析失败：' + err.message, 'error');
  }
}

async function handleJsonFile(e) {
  const file = e.target.files[0];
  if (!file) return;

  try {
    const text = await readFileAsText(file);
    const data = JSON.parse(text);
    await importQuestionsFromData(data);
  } catch (err) {
    toast('文件解析失败：' + err.message, 'error');
  }
}

async function importQuestionsFromData(data) {
  if (!Array.isArray(data)) {
    // 尝试从对象中提取
    const keys = Object.keys(data);
    for (const k of keys) {
      if (Array.isArray(data[k])) {
        await importQuestionsFromData(data[k]);
        return;
      }
    }
    throw new Error('数据格式错误：需要数组');
  }

  let imported = 0;
  for (const item of data) {
    const q = {
      type: normalizeType(item.type || item.questionType),
      content: item.content || item.question || item.title || '',
      answer: item.answer || item.correctAnswer || item.rightAnswer || '',
      analysis: item.analysis || item.explanation || item.解析 || '',
      difficulty: item.difficulty || item.level || 3
    };

    if (!q.content) continue;

    if (item.options) q.options = item.options;
    else if (item.choices) q.options = item.choices;

    // 处理分类
    if (item.categoryName) {
      let cat = await findOrCreateCategory(item.categoryName);
      q.categoryId = cat.id;
    } else if (item.categoryId) {
      q.categoryId = item.categoryId;
    }

    await DB.questions.add(q);
    imported++;
  }

  toast(`成功导入 ${imported} 道题目`, 'success');
  $('#onlineJson').value = '';
  loadRecommendedList();
}

function normalizeType(type) {
  const t = String(type || '').toLowerCase();
  if (['single', '单选', '单选题', 'one', 'choose-one'].some(x => t.includes(x))) return 'single';
  if (['multiple', 'multi', '多选', '多选题', 'many', 'choose-many'].some(x => t.includes(x))) return 'multiple';
  if (['boolean', '判断', '判断题', 'true-false', 'yes-no'].some(x => t.includes(x))) return 'boolean';
  if (['fill', '填空', '填空题', 'blank'].some(x => t.includes(x))) return 'fill';
  if (['essay', '简答', '简答题', 'short-answer'].some(x => t.includes(x))) return 'essay';
  return 'single';
}

async function findOrCreateCategory(name) {
  const categories = await DB.categories.all();
  let cat = categories.find(c => c.name === name);
  if (!cat) {
    const id = await DB.categories.add({ name, parentId: 0 });
    cat = { id, name };
  }
  return cat;
}

function loadRecommendedList() {
  const list = $('#recommendedList');
  // 内置推荐题库（示例）
  const recommendations = [
    { name: '示例题库 JSON 格式', desc: '标准 JSON 格式，适合手动编写', url: '#' },
  ];

  list.innerHTML = recommendations.map(r =>
    `<div class="recommended-item">
      <h5>${escapeHtml(r.name)}</h5>
      <p>${escapeHtml(r.desc)}</p>
      <button class="btn btn-sm btn-primary" onclick="loadSampleJson()">使用格式模板</button>
    </div>`
  ).join('');
}

window.loadSampleJson = function() {
  const sample = JSON.stringify([
    {
      "content": "以下哪项是 JavaScript 的基本数据类型？",
      "type": "single",
      "options": ["Array", "Object", "String", "Function"],
      "answer": "C",
      "analysis": "String 是 JavaScript 的七种基本数据类型之一",
      "categoryName": "JavaScript",
      "difficulty": 1
    },
    {
      "content": "HTTP 状态码 404 表示什么？",
      "type": "single",
      "options": ["服务器错误", "资源未找到", "重定向", "请求成功"],
      "answer": "B",
      "categoryName": "网络基础",
      "difficulty": 2
    }
  ], null, 2);
  $('#onlineJson').value = sample;
  toast('已加载示例格式，可修改后点击"解析 JSON 导入"', 'info');
};

// ============ 数据导入导出 ============
async function exportData() {
  try {
    const data = await DB.utils.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quiz_backup_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('数据已导出', 'success');
  } catch (err) {
    toast('导出失败：' + err.message, 'error');
  }
}

async function importData(e) {
  const file = e.target.files[0];
  if (!file) return;

  if (!confirm('导入将合并到现有数据中，是否继续？')) {
    e.target.value = '';
    return;
  }

  try {
    const text = await readFileAsText(file);
    const data = JSON.parse(text);
    await DB.utils.importAll(data);
    toast('数据导入成功', 'success');
    e.target.value = '';
    navigateTo('dashboard');
  } catch (err) {
    toast('导入失败：' + err.message, 'error');
  }
}

// ============ 启动 ============
document.addEventListener('DOMContentLoaded', init);