// ============ 全局状态 ============
const App = {
  state: {
    currentPage: 'dashboard',
    currentQuestionPage: 1,
    questionPageSize: parseInt(localStorage.getItem('questionPageSize')) || 10,
    editingQuestionId: null,
    editingExamId: null,
    quizState: null,
    timerInterval: null,
    selectedQuestionIds: new Set()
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
  online: '在线题库',
  convert: '格式转换'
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
    case 'import':
      loadCategoryOptions($('#importCategorySelect'));
      loadCategoryOptions($('#pasteCategory'));
      break;
    case 'records': loadRecords(); break;
    case 'online': loadRecommendedList(); loadOnlineStats(); break;
    case 'convert': initConvertPage(); break;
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
  $('#filterCategory').addEventListener('change', () => { App.state.currentQuestionPage = 1; App.state.selectedQuestionIds.clear(); loadQuestions(); });
  $('#filterType').addEventListener('change', () => { App.state.currentQuestionPage = 1; App.state.selectedQuestionIds.clear(); loadQuestions(); });
  $('#questionSearch').addEventListener('input', debounce(() => { App.state.currentQuestionPage = 1; App.state.selectedQuestionIds.clear(); loadQuestions(); }, 300));
  
  // 每页显示数量
  const savedPageSize = localStorage.getItem('questionPageSize');
  if (savedPageSize) {
    $('#pageSizeSelect').value = savedPageSize;
  }
  $('#pageSizeSelect').addEventListener('change', function() {
    const val = parseInt(this.value);
    App.state.questionPageSize = val;
    App.state.currentQuestionPage = 1;
    App.state.selectedQuestionIds.clear();
    localStorage.setItem('questionPageSize', val);
    loadQuestions();
  });
  
  // 批量删除
  $('#selectAllCheckbox').addEventListener('change', function() {
    const rowCheckboxes = $$('.row-checkbox');
    if (this.checked) {
      rowCheckboxes.forEach(cb => {
        cb.checked = true;
        App.state.selectedQuestionIds.add(parseInt(cb.dataset.id));
        cb.closest('tr').classList.add('selected');
      });
    } else {
      rowCheckboxes.forEach(cb => {
        cb.checked = false;
        App.state.selectedQuestionIds.delete(parseInt(cb.dataset.id));
        cb.closest('tr').classList.remove('selected');
      });
    }
    const count = App.state.selectedQuestionIds.size;
    $('#selectionInfo').textContent = `已选 ${count} 题`;
    $('#selectionInfo').style.display = count > 0 ? 'inline' : 'none';
    $('#batchDeleteBtn').disabled = count === 0;
  });
  $('#batchDeleteBtn').addEventListener('click', batchDeleteQuestions);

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
  
  // PDF 导入
  $('#pdfFileInput').addEventListener('change', (e) => {
    const files = e.target.files;
    const preview = $('#pdfImportResult');
    if (files.length > 0) {
      preview.style.display = 'none';
      $('#pdfImportProgress').style.display = 'block';
      $('#pdfImportProgress').innerHTML = `<p>已选择 ${files.length} 个 PDF 文件，点击"开始 PDF 导入"按钮处理</p>`;
    }
  });
  
  $('#pdfUploadArea').addEventListener('dragover', (e) => { 
    e.preventDefault(); 
    $('#pdfUploadArea').classList.add('dragover'); 
  });
  $('#pdfUploadArea').addEventListener('dragleave', () => { 
    $('#pdfUploadArea').classList.remove('dragover'); 
  });
  $('#pdfUploadArea').addEventListener('drop', (e) => {
    e.preventDefault();
    $('#pdfUploadArea').classList.remove('dragover');
    if (e.dataTransfer.files.length) {
      document.getElementById('pdfFileInput').files = e.dataTransfer.files;
      const files = e.dataTransfer.files;
      $('#pdfImportProgress').style.display = 'block';
      $('#pdfImportProgress').innerHTML = `<p>已拖入 ${files.length} 个 PDF 文件，点击"开始 PDF 导入"按钮处理</p>`;
    }
  });
  
  $('#startPdfImportBtn').addEventListener('click', handlePdfImport);

  // 在线题库
  $('#fetchOnlineBtn').addEventListener('click', fetchOnlineQuestions);
  $('#importJsonBtn').addEventListener('click', importJsonQuestions);
  $('#clearJsonBtn').addEventListener('click', () => { $('#onlineJson').value = ''; hideOnlineResult(); });
  $('#loadSampleBtn').addEventListener('click', loadSampleJson);
  $('#pickJsonFileBtn').addEventListener('click', () => $('#jsonFileInput').click());
  $('#jsonFileInput').addEventListener('change', handleJsonFile);
  $('#clearOnlineStatsBtn').addEventListener('click', () => {
    if (!confirm('确定清空导入统计记录？')) return;
    localStorage.removeItem('quiz_online_stats');
    loadOnlineStats();
    toast('统计已清空', 'success');
  });

  // 格式转换
  $$('.convert-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.convert-tab').forEach(t => t.classList.remove('active'));
      $$('.convert-tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      $(`#tab-${tab.dataset.tab}`).classList.add('active');
    });
  });
  $('#convertFileInput').addEventListener('change', handleConvertFile);
  $('#convertUploadArea').addEventListener('dragover', (e) => { e.preventDefault(); $('#convertUploadArea').classList.add('dragover'); });
  $('#convertUploadArea').addEventListener('dragleave', () => $('#convertUploadArea').classList.remove('dragover'));
  $('#convertUploadArea').addEventListener('drop', (e) => {
    e.preventDefault();
    $('#convertUploadArea').classList.remove('dragover');
    if (e.dataTransfer.files.length) {
      $('#convertFileInput').files = e.dataTransfer.files;
      handleConvertFile({ target: { files: e.dataTransfer.files } });
    }
  });
  $('#analyzeJsonBtn').addEventListener('click', analyzeJsonFormat);
  $('#convertMode').addEventListener('change', () => {
    $('#customMapping').style.display = $('#convertMode').value === 'custom' ? 'block' : 'none';
  });
  $('#addMappingRow').addEventListener('click', addMappingRow);
  $('#doConvertBtn').addEventListener('click', doConvertJson);
  $('#resetConvertBtn').addEventListener('click', resetConvert);
  $('#importConvertedBtn').addEventListener('click', importConvertedToBank);
  $('#downloadConvertedBtn').addEventListener('click', downloadConvertedJson);
  $('#copyConvertedBtn').addEventListener('click', copyConvertedJson);

  // 考试/答题
  $('#submitQuizBtn').addEventListener('click', submitQuiz);
  $('#prevQuestionBtn').addEventListener('click', () => navigateQuiz(-1));
  $('#nextQuestionBtn').addEventListener('click', () => navigateQuiz(1));
  $('#reviewWrongBtn').addEventListener('click', reviewWrongAnswers);

  // 数据导入导出
  $('#exportBtn').addEventListener('click', exportData);
  $('#importDataBtn').addEventListener('click', () => $('#importDataFile').click());
  $('#importDataFile').addEventListener('change', importData);

  // 数据库统计
  $('#refreshDbStats').addEventListener('click', () => {
    loadDbStats();
    toast('数据库统计已刷新', 'success');
  });
  $('#clearDbBtn').addEventListener('click', () => {
    if (!confirm('⚠️ 此操作将清空所有数据（题目、分类、试卷、答题记录），且不可恢复！\n\n确定要继续吗？')) return;
    if (!confirm('⚠️ 再次确认：所有数据将永久删除！\n\n是否继续？')) return;
    clearAllData();
  });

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

    // 数据库统计
    await loadDbStats();
  } catch (err) {
    console.error(err);
    toast('加载首页失败', 'error');
  }
}

// ============ 数据库统计 ============
async function loadDbStats() {
  try {
    const stats = await calculateDbStats();
    renderDbStats(stats);
  } catch (err) {
    console.error('加载数据库统计失败:', err);
    $('#statDbSize').textContent = '--';
  }
}

async function calculateDbStats() {
  const storeNames = ['categories', 'questions', 'exams', 'records'];
  const storeLabels = {
    categories: '分类数据',
    questions: '题库数据',
    exams: '试卷数据',
    records: '答题记录'
  };
  
  const storeColors = {
    categories: '#9f7aea',
    questions: '#4299e1',
    exams: '#48bb78',
    records: '#ed8936'
  };
  
  let totalSize = 0;
  let totalRecords = 0;
  const storeStats = {};
  
  for (const name of storeNames) {
    const items = await DB[name].all();
    let storeSize = 0;
    
    for (const item of items) {
      storeSize += estimateObjectSize(item);
    }
    
    storeStats[name] = {
      label: storeLabels[name],
      count: items.length,
      size: storeSize,
      color: storeColors[name]
    };
    
    totalSize += storeSize;
    totalRecords += items.length;
  }
  
  const lsSize = calculateLocalStorageSize();
  
  return {
    totalSize: totalSize + lsSize,
    totalRecords,
    lsSize,
    storeStats
  };
}

function estimateObjectSize(obj) {
  try {
    const json = JSON.stringify(obj);
    return new Blob([json]).size;
  } catch (e) {
    let size = 0;
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        const val = obj[key];
        if (typeof val === 'string') {
          size += val.length * 2;
        } else if (typeof val === 'number' || typeof val === 'boolean') {
          size += 8;
        } else if (Array.isArray(val)) {
          size += val.length * 8;
        } else if (val && typeof val === 'object') {
          size += estimateObjectSize(val);
        }
      }
    }
    return size;
  }
}

function calculateLocalStorageSize() {
  let total = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const value = localStorage.getItem(key);
      total += (key.length + value.length) * 2;
    }
  } catch (e) {}
  return total;
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function renderDbStats(stats) {
  $('#statDbSize').textContent = formatSize(stats.totalSize);
  $('#dbTotalSize').textContent = formatSize(stats.totalSize);
  $('#dbTotalRecords').textContent = stats.totalRecords;
  $('#lsSize').textContent = formatSize(stats.lsSize);
  
  const quotaInfo = estimateRemainingQuota(stats.totalSize);
  $('#dbEstQuota').textContent = quotaInfo;
  
  const tbody = $('#dbStoreTableBody');
  const storeNames = ['categories', 'questions', 'exams', 'records'];
  
  tbody.innerHTML = storeNames.map(name => {
    const s = stats.storeStats[name];
    const percentage = stats.totalSize > 0 ? ((s.size / stats.totalSize) * 100).toFixed(1) : '0';
    return `
      <tr>
        <td><strong>${s.label}</strong></td>
        <td>${s.count.toLocaleString()}</td>
        <td>${formatSize(s.size)}</td>
        <td>
          <div>${percentage}%</div>
          <div class="progress-bar">
            <div class="progress-fill" style="width:${percentage}%;background:${s.color};"></div>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function estimateRemainingQuota(usedBytes) {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(estimate => {
        const total = estimate.quota || 0;
        const remaining = total - (estimate.usage || usedBytes);
        const pct = total > 0 ? ((estimate.usage / total) * 100).toFixed(1) : '0';
        const val = remaining > 0 ? formatSize(remaining) : '接近满';
        $('#dbEstQuota').textContent = val + ` (已用 ${pct}%)`;
      }).catch(() => {
        $('#dbEstQuota').textContent = '浏览器不支持';
      });
      return '检测中...';
    }
  } catch (e) {}
  return '浏览器不支持';
}

async function clearAllData() {
  try {
    await DB.utils.clearAll();
    localStorage.removeItem('quiz_online_stats');
    toast('所有数据已清空', 'success');
    loadDashboard();
  } catch (err) {
    toast('清空失败：' + err.message, 'error');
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
      tbody.innerHTML = '<tr><td colspan="7" class="empty">暂无题目</td></tr>';
    } else {
      tbody.innerHTML = result.data.map(q => {
        const catName = categories.find(c => c.id === q.categoryId);
        const diffStars = '⭐'.repeat(q.difficulty || 3);
        const content = escapeHtml(q.content.length > 80 ? q.content.substring(0, 80) + '...' : q.content);
        const checked = App.state.selectedQuestionIds.has(q.id) ? 'checked' : '';
        return `<tr class="${App.state.selectedQuestionIds.has(q.id) ? 'selected' : ''}">
          <td class="col-checkbox"><input type="checkbox" class="row-checkbox" data-id="${q.id}" ${checked}></td>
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

    // 更新全选复选框状态
    const selectAll = $('#selectAllCheckbox');
    const rowCheckboxes = $$('.row-checkbox');
    const checkedCount = Array.from(rowCheckboxes).filter(cb => cb.checked).length;
    selectAll.checked = rowCheckboxes.length > 0 && checkedCount === rowCheckboxes.length;
    selectAll.indeterminate = checkedCount > 0 && checkedCount < rowCheckboxes.length;

    // 更新选中信息和按钮
    const selectedCount = App.state.selectedQuestionIds.size;
    const selectionInfo = $('#selectionInfo');
    const batchBtn = $('#batchDeleteBtn');
    if (selectedCount > 0) {
      selectionInfo.textContent = `已选 ${selectedCount} 题`;
      selectionInfo.style.display = 'inline';
      batchBtn.disabled = false;
    } else {
      selectionInfo.style.display = 'none';
      batchBtn.disabled = true;
    }

    // 绑定行复选框事件
    rowCheckboxes.forEach(cb => {
      cb.addEventListener('change', function() {
        const id = parseInt(this.dataset.id);
        if (this.checked) {
          App.state.selectedQuestionIds.add(id);
        } else {
          App.state.selectedQuestionIds.delete(id);
        }
        // 更新行样式
        this.closest('tr').classList.toggle('selected', this.checked);
        // 更新全选状态
        const allChecked = Array.from(rowCheckboxes).every(c => c.checked);
        const someChecked = Array.from(rowCheckboxes).some(c => c.checked);
        selectAll.checked = allChecked;
        selectAll.indeterminate = someChecked && !allChecked;
        // 更新按钮状态
        const count = App.state.selectedQuestionIds.size;
        $('#selectionInfo').textContent = `已选 ${count} 题`;
        $('#selectionInfo').style.display = count > 0 ? 'inline' : 'none';
        $('#batchDeleteBtn').disabled = count === 0;
      });
    });

    // 分页
    const pg = $('#questionsPagination');
    const total = result.total;
    const start = (result.page - 1) * App.state.questionPageSize + 1;
    const end = Math.min(result.page * App.state.questionPageSize, total);
    let html = `<span class="page-info">共 ${total} 题，显示第 ${start}-${end} 题</span>`;
    if (result.totalPages > 1) {
      html += `<button ${result.page <= 1 ? 'disabled' : ''} onclick="changeQuestionPage(${result.page - 1})">上一页</button>`;
      for (let i = 1; i <= result.totalPages; i++) {
        html += `<button class="${i === result.page ? 'active' : ''}" onclick="changeQuestionPage(${i})">${i}</button>`;
      }
      html += `<button ${result.page >= result.totalPages ? 'disabled' : ''} onclick="changeQuestionPage(${result.page + 1})">下一页</button>`;
    }
    pg.innerHTML = html;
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
  App.state.selectedQuestionIds.delete(id);
  loadQuestions();
};

window.batchDeleteQuestions = async function() {
  const ids = Array.from(App.state.selectedQuestionIds);
  if (ids.length === 0) return;
  if (!confirm(`确定要删除选中的 ${ids.length} 道题目吗？此操作不可恢复！`)) return;
  try {
    await DB.questions.deleteMany(ids);
    toast(`已成功删除 ${ids.length} 道题目`, 'success');
    App.state.selectedQuestionIds.clear();
    
    // 调整页码：如果当前页删除后没有数据，回退到上一页
    const remaining = await DB.questions.count();
    const totalPages = Math.max(1, Math.ceil(remaining / App.state.questionPageSize));
    if (App.state.currentQuestionPage > totalPages) {
      App.state.currentQuestionPage = totalPages;
    }
    loadQuestions();
  } catch (err) {
    console.error(err);
    toast('批量删除失败', 'error');
  }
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

  const selectedCatId = $('#importCategorySelect').value;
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
      } else if (ext === 'json') {
        const text = await readFileAsText(file);
        let data;
        try {
          data = JSON.parse(text);
        } catch (parseErr) {
          const cleaned = tryFixJson(text);
          data = JSON.parse(cleaned);
        }
        const analysis = detectFormat(data);
        questions = analysis.questions.map(q => ({
          content: q.content,
          type: q.type,
          options: q.options || [],
          answer: q.answer,
          analysis: q.analysis || '',
          difficulty: q.difficulty || 1,
          categoryName: q.categoryName || '',
          tags: q.tags || []
        }));
      } else if (ext === 'pdf') {
        // Use client-side PDF.js extraction for text-based PDFs
        try {
          const lines = await extractPdfTextClientSide(file);
          if (lines.length >= 5) {
            const parsed = parsePdfQuestions(lines);
            questions = parsed.map(q => ({
              content: q.content,
              type: q.type,
              options: q.options || [],
              answer: q.answer || '',
              analysis: '',
              difficulty: 1,
              categoryName: q.chapter || '',
              tags: q.section ? [q.section] : []
            }));
          } else {
            console.warn(`PDF ${file.name} 提取文字过少（${lines.length}行），可能是扫描版 PDF`);
          }
        } catch (pdfErr) {
          console.error(`PDF ${file.name} 处理失败:`, pdfErr);
        }
      }

      if (questions.length === 0) {
        totalFailed++;
        continue;
      }

      for (const q of questions) {
        try {
          if (selectedCatId) {
            q.categoryId = parseInt(selectedCatId);
          } else if (q.categoryName) {
            let cat = await DB.categories.findByName(q.categoryName);
            if (!cat) {
              cat = await DB.categories.add({ name: q.categoryName, parentId: 0 });
            }
            q.categoryId = cat.id;
          } else {
            q.categoryId = q.categoryId || defaultCatId;
          }
          await DB.questions.add(q);
          totalImported++;
        } catch (err) {
          console.error('导入单题失败:', err);
          totalFailed++;
        }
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
  let text = '';

  try {
    const result = await mammoth.convertToText({ arrayBuffer });
    text = result.value.trim();
  } catch (e) {
    console.warn('mammoth.js 解析失败，尝试 JSZip 解析:', e);
  }

  if (!text) {
    try {
      text = await extractTextFromDocxXml(arrayBuffer);
    } catch (e) {
      console.warn('JSZip 解析也失败:', e);
    }
  }

  if (!text) {
    throw new Error('无法从该 Word 文档中提取文本内容，请确认文件格式是否正确');
  }

  return parseTextQuestions(text);
}

async function extractTextFromDocxXml(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (!documentXml) return '';

  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(documentXml, 'text/xml');

  const paragraphs = [];
  const pNodes = xmlDoc.getElementsByTagName('w:p');
  for (let i = 0; i < pNodes.length; i++) {
    const pNode = pNodes[i];
    const texts = [];
    const tNodes = pNode.getElementsByTagName('w:t');
    for (let j = 0; j < tNodes.length; j++) {
      texts.push(tNodes[j].textContent || '');
    }
    const line = texts.join('').trim();
    paragraphs.push(line);
  }

  const parts = [];
  parts.push(paragraphs.join('\n'));

  const tableFiles = [];
  zip.folder('word')?.forEach((name) => {
    if (name.startsWith('table')) tableFiles.push('word/' + name);
  });

  for (const tableFile of tableFiles) {
    try {
      const tableXml = await zip.file(tableFile).async('string');
      const tableDoc = parser.parseFromString(tableXml, 'text/xml');
      const rows = [];
      const trNodes = tableDoc.getElementsByTagName('w:tr');
      for (let i = 0; i < trNodes.length; i++) {
        const cells = [];
        const tcNodes = trNodes[i].getElementsByTagName('w:tc');
        for (let j = 0; j < tcNodes.length; j++) {
          const cellTexts = [];
          const tNodes = tcNodes[j].getElementsByTagName('w:t');
          for (let k = 0; k < tNodes.length; k++) {
            cellTexts.push(tNodes[k].textContent || '');
          }
          cells.push(cellTexts.join('').trim());
        }
        rows.push(cells.join('\t'));
      }
      if (rows.length > 0) {
        parts.push(rows.join('\n'));
      }
    } catch (e) {
      console.warn('解析表格失败:', tableFile, e);
    }
  }

  return parts.join('\n');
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
  if (!text || !text.trim()) return [];

  const rawLines = text.split('\n').map(l => l.trim());
  const lines = [];
  for (const l of rawLines) {
    if (l.length > 0) lines.push(l);
    else if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
  }
  if (lines.length === 0) return [];

  const numberDelim = '[.、)）．]';
  const qRegex = new RegExp(`^(\\d+)${numberDelim}\\s*(.+)`);
  const optRegex = new RegExp(`^([A-Ha-h])${numberDelim}\\s*(.+)`);
  const ansRegex = /^(?:答案|参考答案|answer|ANSWER)\s*[：:]\s*(.+)/i;
  const sectionRegex = /^[一二三四五六七八九十百]+[、.．]\s*(填空题|判断题|选择题|单选题|多选题|计算题|解答题|作图题|简答题|应用题|单项选择|多项选择|判断|计算|解答|作图|简答|应用)/;
  const answerKeyStartRegex = /^(?:参考答案|答案)\s*$/;

  const answerMap = {};
  let isAnswerKeySection = false;
  let currentSectionType = 'unknown';

  function getTypeFromSection(header) {
    if (/填空|fill/i.test(header)) return 'fill';
    if (/判断|boolean|truefalse/i.test(header)) return 'boolean';
    if (/多选|multiple/i.test(header)) return 'multiple';
    if (/单选|single|选择|choice/i.test(header)) return 'single';
    if (/简答|解答|应用|作图|计算/i.test(header)) return 'essay';
    return 'unknown';
  }

  function detectQuestionTypeFromContent(content, options) {
    if (options && options.length >= 2) {
      const isTF = options.every(o => /^(正确|错误|对|错|T|F|√|×|True|False)$/i.test(o.trim()));
      if (isTF) return 'boolean';
      return 'single';
    }
    if (/正确|错误|对|错|√|×/.test(content) && /[（(]\s*[√×对错正确错误]\s*[)）]/.test(content)) {
      return 'boolean';
    }
    return 'fill';
  }

  function normalizeAnswer(ans, type) {
    if (!ans) return '';
    ans = ans.trim();
    if (type === 'single') {
      return ans.toUpperCase().replace(/[^A-D]/g, '');
    } else if (type === 'boolean') {
      if (/√|对|正确|T/i.test(ans)) return '对';
      if (/×|错|错误|F/i.test(ans)) return '错';
      return ans;
    } else if (type === 'multiple') {
      ans = ans.toUpperCase().replace(/[^A-D,，]/g, '');
      ans = ans.replace(/，/g, ',');
      if (!ans.includes(',') && ans.length > 1) {
        ans = ans.split('').join(',');
      }
      return ans;
    }
    return ans;
  }

  const questionBlocks = [];
  let blockStart = -1;
  let blockNumber = -1;
  let isInHeaderSection = true;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (answerKeyStartRegex.test(line)) {
      if (blockStart >= 0) {
        questionBlocks.push({ start: blockStart, end: i - 1, number: blockNumber, sectionType: currentSectionType });
      }
      isAnswerKeySection = true;
      blockStart = -1;
      blockNumber = -1;
      continue;
    }

    if (isAnswerKeySection) {
      continue;
    }

    if (sectionRegex.test(line)) {
      currentSectionType = getTypeFromSection(line);
      isInHeaderSection = false;
      if (blockStart >= 0) {
        questionBlocks.push({ start: blockStart, end: i - 1, number: blockNumber, sectionType: currentSectionType });
        blockStart = -1;
        blockNumber = -1;
      }
      continue;
    }

    if (isInHeaderSection) continue;

    const qMatch = line.match(qRegex);
    if (qMatch) {
      if (blockStart >= 0) {
        questionBlocks.push({ start: blockStart, end: i - 1, number: blockNumber, sectionType: currentSectionType });
      }
      blockStart = i;
      blockNumber = parseInt(qMatch[1]);
    }
  }

  if (blockStart >= 0 && !isAnswerKeySection) {
    questionBlocks.push({ start: blockStart, end: lines.length - 1, number: blockNumber, sectionType: currentSectionType });
  }

  if (isAnswerKeySection) {
    const answerStartIdx = lines.findIndex(answerKeyStartRegex.test.bind(answerKeyStartRegex));
    if (answerStartIdx >= 0) {
      parseAnswersFromSection(lines, answerStartIdx + 1, answerMap);
    }
  }

  const questions = [];
  for (const block of questionBlocks) {
    const blockLines = lines.slice(block.start, block.end + 1).filter(l => l.length > 0);
    if (blockLines.length === 0) continue;

    const firstLine = blockLines[0];
    const qMatch = firstLine.match(qRegex);
    if (!qMatch) continue;

    const type = block.sectionType === 'unknown' ? 'single' : block.sectionType;
    let content = qMatch[2].trim();
    const options = [];
    let answer = '';
    let analysis = '';

    const contentParts = [content];
    let i = 1;
    while (i < blockLines.length) {
      const line = blockLines[i];
      const optMatch = line.match(optRegex);
      if (optMatch) {
        options.push(optMatch[2]);
      } else if (/^[A-Ha-h]$/.test(line.trim())) {
        if (i + 1 < blockLines.length) {
          const nextContent = blockLines[i + 1];
          if (!qRegex.test(nextContent) && !optRegex.test(nextContent) && !ansRegex.test(nextContent)) {
            options.push(nextContent);
            i++;
          }
        }
      } else {
        if (!ansRegex.test(line) && !/^(?:解析|解答|分析|【分析】|【详解】|【点睛】)/.test(line)) {
          contentParts.push(line);
        }
      }
      i++;
    }

    content = contentParts.join(' ').trim();

    let finalType = detectQuestionTypeFromContent(content, options);
    if (type !== 'unknown' && finalType === 'fill') {
      finalType = type;
    }

    if (answerMap[block.number] !== undefined) {
      answer = normalizeAnswer(answerMap[block.number], finalType);
    }

    if (!answer) {
      const directAnsMatch = firstLine.match(/(?:答案|参考答案|答)[：:]\s*([A-Da-d√×对错正确错误]+)/);
      if (directAnsMatch) {
        answer = normalizeAnswer(directAnsMatch[1], finalType);
      }
    }

    questions.push({
      type: finalType,
      content: content,
      options: options.length > 0 ? options : undefined,
      answer: answer,
      analysis: analysis,
      difficulty: 3
    });
  }

  if (questions.length === 0) {
    questions.push(...simpleTextParse(text));
  }

  return questions;
}

function parseAnswersFromSection(lines, startIdx, answerMap) {
  let i = startIdx;
  const headerKeywords = ['题号', '答案', '序号', '选项'];
  const analysisMarkers = ['【分析】', '【详解】', '【点睛】', '【解答】', '解析：', '解答：', '分析：'];

  while (i < lines.length) {
    const line = lines[i];
    if (!line) { i++; continue; }

    if (headerKeywords.some(kw => line.includes(kw))) {
      const keywordIdx = headerKeywords.findIndex(kw => line.includes(kw));
      const keyword = headerKeywords[keywordIdx];
      const qNumbers = [];
      const answers = [];
      let j = i + 1;

      while (j < lines.length) {
        const l = lines[j];
        if (!l) { j++; continue; }

        if (keyword === '题号') {
          if (/^\d+$/.test(l.trim())) {
            qNumbers.push(parseInt(l.trim()));
          } else if (qNumbers.length > 0 && /^[A-Da-d√×对错正确错误]$/.test(l.trim())) {
            answers.push(l.trim());
            if (answers.length >= qNumbers.length) break;
          } else if (/^[A-Da-d]{1,}$/.test(l.trim())) {
            const letters = l.trim().split('');
            for (let k = 0; k < letters.length && k < qNumbers.length; k++) {
              answers.push(letters[k]);
            }
            break;
          } else {
            break;
          }
        }

        j++;
      }

      if (keyword === '题号' && qNumbers.length > 0 && answers.length > 0) {
        for (let k = 0; k < Math.min(qNumbers.length, answers.length); k++) {
          answerMap[qNumbers[k]] = answers[k];
        }
        i = j;
      } else {
        i++;
      }
      continue;
    }

    const qMatch = line.match(/^(\d+)[.．)）]\s*(.+)/);
    if (qMatch) {
      const num = parseInt(qMatch[1]);
      let ans = qMatch[2].trim();

      let stopIdx = ans.length;
      for (const marker of analysisMarkers) {
        const idx = ans.indexOf(marker);
        if (idx >= 0 && idx < stopIdx) {
          stopIdx = idx;
        }
      }
      ans = ans.substring(0, stopIdx).trim();

      if (ans) {
        const directLetterMatch = ans.match(/^([A-Da-d])\s*$/);
        const directTFMatch = ans.match(/^(√|×|对|错|正确|错误)$/);
        if (directLetterMatch) {
          answerMap[num] = directLetterMatch[1].toUpperCase();
        } else if (directTFMatch) {
          answerMap[num] = directTFMatch[1];
        } else if (!/^【/.test(ans) && !/^[分析详解点睛]/.test(ans)) {
          answerMap[num] = ans;
        }
      }
    }

    i++;
  }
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

// ============ PDF 导入 ============
const CN_NUM_MAP = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };

const PDF_SKIP_PATTERNS = ['免费资料下载', '扫码考试', '微信公众号', '配套官方', '合格评定基础', '分章题库', '说明：本题库', '扫码考试工具', '更多资料', '关注微信', '获取该题详解'];

function shouldPdfSkip(line) {
  for (const s of PDF_SKIP_PATTERNS) {
    if (line.includes(s)) return true;
  }
  if (/^[-\s]*\d+[-\s]*$/.test(line)) return true;
  const stripped = line.trim();
  if (stripped.length < 1) return true;
  if (/^[\s\-_|\.*·]+$/.test(stripped)) return true;
  return false;
}

function getChapterKey(chapterNum, qnum) {
  return chapterNum + '#' + qnum;
}

function splitPdfOptions(line) {
  const positions = [];
  const regex = /([A-D])[.．)）]\s*/g;
  let m;
  while ((m = regex.exec(line)) !== null) {
    positions.push({ start: m.index, letter: m[1], end: m.index + m[0].length });
  }
  if (positions.length === 0) return null;
  
  const results = [];
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i];
    const end = i + 1 < positions.length ? positions[i + 1].start : line.length;
    let optText = line.substring(start.end, end).trim();
    optText = optText.replace(/^[^A-Za-z0-9\u4e00-\u9fff]+/, '');
    results.push({ letter: start.letter, text: optText });
  }
  return results;
}

function parsePdfQuestions(lines) {
  // Step 1: Parse answers
  const answerMap = {};
  let currentAnswerChapterNum = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (shouldPdfSkip(line)) continue;
    
    const chMatch = line.match(/^第([一二三四五六七八九十百零]+)章/);
    if (chMatch) {
      const title = line.trim();
      if (title.includes('参考答案') || title.includes('答案解析') || title.includes('答案与解析')) {
        currentAnswerChapterNum = CN_NUM_MAP[chMatch[1]] || 0;
        continue;
      }
    }
    
    const m1 = line.match(/^(\d+)[.．)）]\s*解析[：:]\s*([A-Da-d√×]+)是参考答案/);
    if (m1) {
      const qnum = parseInt(m1[1]);
      let ans = m1[2].toUpperCase();
      if (ans === '√') ans = '正确';
      if (ans === '×') ans = '错误';
      answerMap[getChapterKey(currentAnswerChapterNum, qnum)] = ans;
      continue;
    }
    
    const m2 = line.match(/^(\d+)[.．)）]\s*解析[：:]\s*(.+?)是参考答案/);
    if (m2) {
      const qnum = parseInt(m2[1]);
      let ansText = m2[2].trim();
      let ans = '';
      if (['√', '×', '正确', '错误'].includes(ansText)) {
        ans = (ansText === '√' || ansText === '正确') ? '正确' : '错误';
      } else {
        const letters = ansText.match(/[A-Da-d]/g);
        if (letters) ans = letters.map(l => l.toUpperCase()).join('');
      }
      if (ans) {
        answerMap[getChapterKey(currentAnswerChapterNum, qnum)] = ans;
      }
      continue;
    }
    
    const m3 = line.match(/^(\d+)[.．)）]\s*答案[：:]\s*([A-Da-d√×x]+)/);
    if (m3) {
      const qnum = parseInt(m3[1]);
      let ans = m3[2].toUpperCase();
      if (ans === '√' || ans === '×' || ans === 'X') {
        ans = (ans === '√') ? '正确' : '错误';
      }
      answerMap[getChapterKey(currentAnswerChapterNum, qnum)] = ans;
      continue;
    }
    
    // 表格形式答案: "题号 1 2 3 ..." + "答案 A B C ..."
    // 先检查当前行是否是题号行
    const qhMatch = line.match(/^题号[：:]*\s*(.+)/);
    if (qhMatch) {
      const qNumsStr = qhMatch[1].trim();
      const qNums = qNumsStr.match(/\d+/g) || [];
      
      // 检查下一行是否是答案行
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const ansMatch = nextLine.match(/^答案[：:]*\s*(.+)/);
        if (ansMatch) {
          const ansStr = ansMatch[1].trim();
          const ansList = ansStr.match(/[A-Da-d√×x]/g) || [];
          
          // 将题号和答案一一对应
          for (let idx = 0; idx < qNums.length; idx++) {
            if (idx < ansList.length) {
              const qnum = parseInt(qNums[idx]);
              let rawAns = ansList[idx];
              let ans;
              if (rawAns === '√' || rawAns === '×' || rawAns === 'x') {
                ans = (rawAns === '√') ? '正确' : '错误';
              } else {
                ans = rawAns.toUpperCase();
              }
              answerMap[getChapterKey(currentAnswerChapterNum, qnum)] = ans;
            }
          }
          
          i++; // 跳过两行（for循环会自动i++，所以这里跳过一行）
          continue;
        }
      }
    }
    
    // 也支持答案行在前的情况: 先检测答案行，再检测题号行
    const ansLineMatch = line.match(/^答案[：:]*\s*(.+)/);
    if (ansLineMatch) {
      const ansStr = ansLineMatch[1].trim();
      const ansList = ansStr.match(/[A-Da-d√×]/g) || [];
      
      // 检查上一行是否是题号行
      if (i > 0) {
        const prevLine = lines[i - 1];
        const qhPrevMatch = prevLine.match(/^题号[：:]*\s*(.+)/);
        if (qhPrevMatch) {
          const qNumsStr = qhPrevMatch[1].trim();
          const qNums = qNumsStr.match(/\d+/g) || [];
          
          // 将题号和答案一一对应
          for (let idx = 0; idx < qNums.length; idx++) {
            if (idx < ansList.length) {
              const qnum = parseInt(qNums[idx]);
              let rawAns = ansList[idx];
              let ans;
              if (rawAns === '√' || rawAns === '×') {
                ans = rawAns === '√' ? '正确' : '错误';
              } else {
                ans = rawAns.toUpperCase();
              }
              answerMap[getChapterKey(currentAnswerChapterNum, qnum)] = ans;
            }
          }
          
          continue;
        }
      }
    }
    
    // 垂直表格形式: "题号" 标题后跟数字行, "答案" 标题后跟答案行
    // 检测 "题号" 标题独占一行
    if (line.trim() === '题号' || line.trim() === '题号:') {
      let j = i + 1;
      const nums = [];
      while (j < lines.length) {
        const numLine = lines[j].trim();
        if (numLine === '答案' || numLine === '答案:') break;
        if (/^\d+[.．]?$/.test(numLine)) {
          nums.push(parseInt(numLine.replace(/[.．]$/, '')));
          j++;
        } else if (numLine === '') {
          j++;
        } else {
          break;
        }
      }
      
      if (j < lines.length && (lines[j].trim() === '答案' || lines[j].trim() === '答案:')) {
        j++; // 跳过 "答案" 标题
        let k = 0;
        while (j < lines.length && k < nums.length) {
          const ansLine = lines[j].trim();
          if (ansLine === '题号' || ansLine === '题号:') break;
          if (/^[A-Da-d√×x]+$/.test(ansLine)) {
            let rawAns = ansLine;
            let ans;
            if (rawAns === '√' || rawAns === '×' || rawAns === 'x') {
              ans = rawAns === '√' ? '正确' : '错误';
            } else {
              ans = rawAns.toUpperCase();
            }
            const qnum = nums[k];
            const key = getChapterKey(currentAnswerChapterNum, qnum);
            answerMap[key] = ans;
            k++;
            j++;
          } else if (ansLine === '') {
            j++;
          } else {
            break;
          }
        }
        
        i = j;
        continue;
      }
    }
    
    // Handle standalone answer lines (after question/options)
    const m4 = line.match(/^答案[：:]\s*([A-Da-d√×]+)/);
    if (m4) {
      let ans = m4[1].toUpperCase();
      if (ans === '√') ans = '正确';
      if (ans === '×') ans = '错误';
      answerMap['_last_answer_'] = ans;
      continue;
    }
  }
  
  // Step 2: Parse questions
  const questions = [];
  let currentChapter = '';
  let currentChapterNum = 0;
  let currentType = 'single';
  let currentSection = '';
  let currentQ = null;
  
  function saveCurrent() {
    if (currentQ) {
      const key = getChapterKey(currentChapterNum, currentQ.num);
      if (!currentQ.answer && answerMap[key]) currentQ.answer = answerMap[key];
      const key2 = getChapterKey(currentChapter, currentQ.num);
      if (!currentQ.answer && answerMap[key2]) currentQ.answer = answerMap[key2];
      const fallbackKey = getChapterKey(0, currentQ.num);
      if (!currentQ.answer && answerMap[fallbackKey]) currentQ.answer = answerMap[fallbackKey];
      if (!currentQ.answer && answerMap['_last_answer_']) {
        currentQ.answer = answerMap['_last_answer_'];
        delete answerMap['_last_answer_'];
      }
      if (currentQ.type === 'judge' && (currentQ.answer === '√' || currentQ.answer === '×')) {
        currentQ.answer = currentQ.answer === '√' ? '正确' : '错误';
      }
      questions.push(currentQ);
      currentQ = null;
    }
  }
  
  let inQuestionSection = false;
    
    for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (shouldPdfSkip(line)) continue;
    
    // 题号/答案表格处理: 消耗整个表格块
    const trimmedLine = line.trim();
    if (trimmedLine === '题号' || trimmedLine === '题号:') {
      let j = i + 1;
      // 跳过所有纯数字行 (包括带小数点的，如 "41.")
      while (j < lines.length && /^\d+[.．]?$/.test(lines[j].trim())) {
        j++;
      }
      // 跳过 "答案" 标题行
      if (j < lines.length && (lines[j].trim() === '答案' || lines[j].trim() === '答案:')) {
        j++;
      }
      // 跳过所有答案字母行
      while (j < lines.length && /^[A-Da-d√×x←→↑↓]+$/.test(lines[j].trim())) {
        j++;
      }
      i = j;
      continue;
    }
    
    if (trimmedLine === '答案' || trimmedLine === '答案:') {
      i++;
      while (i < lines.length && /^[A-Da-d√×x←→↑↓]+$/.test(lines[i].trim())) {
        i++;
      }
      continue;
    }
    
    // Chapter detection
    const chMatch = line.match(/^第([一二三四五六七八九十百零]+)章(.+)/);
    if (chMatch) {
      const chapterTitle = chMatch[2].trim();
      if (chapterTitle.includes('参考答案') || chapterTitle.includes('答案解析') || chapterTitle.includes('答案与解析')) {
        saveCurrent();
        continue;
      }
      saveCurrent();
      currentChapter = '第' + chMatch[1] + '章 ' + chapterTitle;
      currentChapterNum = CN_NUM_MAP[chMatch[1]] || 0;
      continue;
    }
    
    // Section/type detection
    const secMatch = line.match(/^([一二三四五六七八九十]+)[、.]\s*(单选题|多选题|判断题|填空题|简答题|问答题|论述题|案例题)/);
    if (secMatch) {
      saveCurrent();
      const secText = secMatch[2];
      if (secText.includes('单选')) currentType = 'single';
      else if (secText.includes('多选')) currentType = 'multiple';
      else if (secText.includes('判断')) currentType = 'judge';
      else if (secText.includes('填空')) currentType = 'fill';
      else currentType = 'essay';
      currentSection = secText;
      inQuestionSection = true;
      continue;
    }
    
    const stMatch = line.match(/^(单选|多选|判断|填空|简答|问答|论述|案例)题/);
    if (stMatch) {
      const t = stMatch[1];
      if (t === '单选') currentType = 'single';
      else if (t === '多选') currentType = 'multiple';
      else if (t === '判断') currentType = 'judge';
      else if (t === '填空') currentType = 'fill';
      else currentType = 'essay';
      currentSection = line;
      if (!currentQ || currentQ.options.length > 0) {
        saveCurrent();
      }
      continue;
    }
    
    const tagMatch = line.match(/^[(【\[](单选|多选|判断|填空|简答|问答|论述|案例)题[)】\]]/);
    if (tagMatch) {
      const t = tagMatch[1];
      if (t === '单选') currentType = 'single';
      else if (t === '多选') currentType = 'multiple';
      else if (t === '判断') currentType = 'judge';
      else if (t === '填空') currentType = 'fill';
      else currentType = 'essay';
      currentSection = line;
      if (!currentQ || currentQ.options.length > 0) {
        saveCurrent();
      }
      continue;
    }
    
    // Skip answer lines
    if (/参考答案|解析[：:].*是参考答案/.test(line)) continue;
    
    // 检测到答案表格后标记已进入题目区
    if (trimmedLine === '题号' || trimmedLine === '题号:') {
      inQuestionSection = true;
    }
    
    // Question detection - must be in question section
    const qMatch = line.match(/^(\d+)[.．)）]\s*(.+)/);
    if (qMatch && inQuestionSection) {
      saveCurrent();
      const qnum = parseInt(qMatch[1]);
      let qcontent = qMatch[2].trim().replace(/\s+/g, ' ');
      // 清理 OCR 页脚
      qcontent = qcontent.replace(/公众号.*$/g, '').trim();
      qcontent = qcontent.replace(/-\s*\d+\/\d+\s*-/g, '').trim();
      let ans = answerMap[getChapterKey(currentChapterNum, qnum)] || '';
      if (!ans) ans = answerMap[getChapterKey(currentChapter, qnum)] || '';
      if (!ans) ans = answerMap[getChapterKey(0, qnum)] || '';
      if (currentType === 'judge' && (ans === '√' || ans === '×' || ans === 'x')) {
        ans = ans === '√' ? '正确' : '错误';
      }
      currentQ = {
        num: qnum,
        content: qcontent,
        type: currentType,
        options: [],
        answer: ans,
        chapter: currentChapter,
        section: currentSection,
      };
      continue;
    }
    
    // 纯数字题目编号 (OCR 常见格式)
    const qm2 = line.match(/^(\d+)$/);
    if (qm2 && inQuestionSection) {
      const qnum = parseInt(qm2[1]);
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        if (!/^[(【\[](单选|多选|判断|填空|简答|问答|论述|案例)题[)】\]]/.test(nextLine.trim())) {
          saveCurrent();
          let qcontent = nextLine.trim().replace(/\s+/g, ' ');
          // 清理 OCR 页脚
          qcontent = qcontent.replace(/公众号.*$/g, '').trim();
          qcontent = qcontent.replace(/-\s*\d+\/\d+\s*-/g, '').trim();
          let ans = answerMap[getChapterKey(currentChapterNum, qnum)] || '';
          if (!ans) ans = answerMap[getChapterKey(currentChapter, qnum)] || '';
          if (!ans) ans = answerMap[getChapterKey(0, qnum)] || '';
          if (currentType === 'judge' && (ans === '√' || ans === '×' || ans === 'x')) {
            ans = (ans === '√') ? '正确' : '错误';
          }
          currentQ = {
            num: qnum,
            content: qcontent,
            type: currentType,
            options: [],
            answer: ans,
            chapter: currentChapter,
            section: currentSection,
          };
          i++;
          continue;
        }
      }
    }
    
    // 题目检测: 数字直接跟内容 (OCR 合并格式，如 "55所有组织...")
    const qm3Match = line.match(/^(\d+)([\u4e00-\u9fff].+)/);
    if (qm3Match && inQuestionSection) {
      saveCurrent();
      const qnum = parseInt(qm3Match[1]);
      let qcontent = qm3Match[2].trim().replace(/\s+/g, ' ');
      // 清理 OCR 页脚
      qcontent = qcontent.replace(/公众号.*$/g, '').trim();
      qcontent = qcontent.replace(/-\s*\d+\/\d+\s*-/g, '').trim();
      let ans = answerMap[getChapterKey(currentChapterNum, qnum)] || '';
      if (!ans) ans = answerMap[getChapterKey(currentChapter, qnum)] || '';
      if (!ans) ans = answerMap[getChapterKey(0, qnum)] || '';
      if (currentType === 'judge' && (ans === '√' || ans === '×' || ans === 'x')) {
        ans = (ans === '√') ? '正确' : '错误';
      }
      currentQ = {
        num: qnum,
        content: qcontent,
        type: currentType,
        options: [],
        answer: ans,
        chapter: currentChapter,
        section: currentSection,
      };
      i++;
      continue;
    }
    
    // 首题无编号：已进入题目区还没有任何题目时
    if (inQuestionSection && !currentQ && questions.length === 0) {
      const trimmedLine = line.trim();
      if (trimmedLine.length > 10 && 
          !/^第[一二三四五六七八九十]章/.test(trimmedLine) &&
          !/^[(【\[](单选|多选|判断|填空|简答|问答|论述|案例)题[)】\]]/.test(trimmedLine) &&
          !/^[A-D][.．)）]/.test(trimmedLine) &&
          !/^答案[：:]/.test(trimmedLine) &&
          !/^题号[：:]/.test(trimmedLine) &&
          !/^[-\s]*\d+[-\s]*$/.test(trimmedLine)) {
        if (!PDF_SKIP_PATTERNS.some(p => trimmedLine.includes(p))) {
          let ans = answerMap[getChapterKey(currentChapterNum, 1)] || '';
          if (!ans) ans = answerMap[getChapterKey(currentChapter, 1)] || '';
          if (!ans) ans = answerMap[getChapterKey(0, 1)] || '';
          if (currentType === 'judge' && (ans === '√' || ans === '×' || ans === 'x')) {
            ans = ans === '√' ? '正确' : '错误';
          }
          currentQ = {
            num: 1,
            content: trimmedLine,
            type: currentType,
            options: [],
            answer: ans,
            chapter: currentChapter,
            section: currentSection,
          };
          continue;
        }
      }
    }
    
    // Option detection
    if (currentQ) {
      let lineToProcess = line;
      
      // 清理 OCR 页脚
      lineToProcess = lineToProcess.replace(/公众号.*$/g, '').trim();
      lineToProcess = lineToProcess.replace(/-\s*\d+\/\d+\s*-/g, '').trim();
      if (!lineToProcess) {
        i++;
        continue;
      }
      
      // Check if line contains answer that should be separated
      const answerMatchInline = line.match(/^(.*?)[答案][：:]\s*([A-Da-d√×]+)\s*$/);
      if (answerMatchInline && answerMatchInline[1].trim()) {
        lineToProcess = answerMatchInline[1].trim();
        let ans = answerMatchInline[2].toUpperCase();
        if (ans === '√') ans = '正确';
        if (ans === '×') ans = '错误';
        answerMap['_last_answer_'] = ans;
      }
      
      const opts = splitPdfOptions(lineToProcess);
      if (opts && opts.length > 0) {
        for (const opt of opts) {
          if (opt.text) {
            // Check if option text contains answer
            const optAnswerMatch = opt.text.match(/^(.*?)[答案][：:]\s*([A-Da-d√×]+)\s*$/);
            if (optAnswerMatch) {
              opt.text = optAnswerMatch[1].trim();
              let ans = optAnswerMatch[2].toUpperCase();
              if (ans === '√') ans = '正确';
              if (ans === '×') ans = '错误';
              answerMap['_last_answer_'] = ans;
            }
            // 清理选项中的 OCR 页脚
            opt.text = opt.text.replace(/公众号.*$/g, '').trim();
            opt.text = opt.text.replace(/-\s*\d+\/\d+\s*-/g, '').trim();
            currentQ.options.push(opt.text);
          }
        }
        continue;
      }
      
      // Skip answer lines and extract answer
      const answerMatch = line.match(/^[答案][：:]\s*([A-Da-d√×]+)\s*$/);
      if (answerMatch) {
        let ans = answerMatch[1].toUpperCase();
        if (ans === '√') ans = '正确';
        if (ans === '×') ans = '错误';
        answerMap['_last_answer_'] = ans;
        continue;
      }
      
      // Continuation lines
      if (!/^\d+[.．)）]/.test(line) && !/^[A-D][.．)）]/.test(line)) {
        if (currentQ.options.length > 0) {
          // Check for answer in continuation line
          const contAnswerMatch = line.match(/^(.*?)[答案][：:]\s*([A-Da-d√×]+)\s*$/);
          if (contAnswerMatch) {
            line = contAnswerMatch[1].trim();
            let ans = contAnswerMatch[2].toUpperCase();
            if (ans === '√') ans = '正确';
            if (ans === '×') ans = '错误';
            answerMap['_last_answer_'] = ans;
          }
          currentQ.options[currentQ.options.length - 1] += line;
        } else {
          currentQ.content += line;
        }
        continue;
      }
    }
  }
  
  saveCurrent();
  
  // 过滤答案解析中的伪题目
  const filtered = questions.filter(q => {
    if (q.type === 'essay' && q.answer && q.answer.length === 1 && q.answer === q.answer.toUpperCase()) {
      return false;
    }
    return true;
  });
  
  return filtered;
}

async function extractPdfTextClientSide(file) {
  //"""使用 PDF.js 在浏览器端提取 PDF 文字"""
  if (!window.pdfjsLib) {
    throw new Error('PDF.js 未加载，请使用后端服务模式');
  }
  
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const lines = [];
  
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    
    let currentLine = '';
    let lastY = null;
    
    for (const item of textContent.items) {
      if (item.str) {
        if (lastY !== null && Math.abs(item.transform[5] - lastY) > 5) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
        }
        currentLine += item.str;
        lastY = item.transform[5];
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
  }
  
  return lines;
}

async function handlePdfImport() {
  const fileInput = $('#pdfFileInput');
  if (!fileInput.files || fileInput.files.length === 0) {
    toast('请先选择 PDF 文件', 'warning');
    return;
  }
  
  const mode = document.querySelector('input[name="pdfMode"]:checked').value;
  const backendUrl = $('#pdfBackendUrl').value.trim();
  const progress = $('#pdfImportProgress');
  const result = $('#pdfImportResult');
  
  progress.style.display = 'block';
  progress.innerHTML = '<div class="loading-spinner"></div><p>正在处理 PDF 文件...</p>';
  result.style.display = 'none';
  
  const selectedCatId = $('#importCategorySelect').value;
  const files = Array.from(fileInput.files);
  let allQuestions = [];
  let totalImported = 0;
  let totalFailed = 0;
  
  try {
    for (const file of files) {
      progress.innerHTML = `<div class="loading-spinner"></div><p>正在处理: ${file.name}</p>`;
      
      let questions = [];
      
      if (mode === 'backend' || mode === 'auto') {
        try {
          questions = await importPdfViaBackend(file, backendUrl);
          if (mode === 'auto' && questions.length === 0) {
            console.warn('后端处理结果为空，尝试浏览器本地处理...');
            questions = await importPdfClientSide(file);
          }
        } catch (backendErr) {
          if (mode === 'auto') {
            console.warn('后端处理失败，尝试浏览器本地处理:', backendErr);
            questions = await importPdfClientSide(file);
          } else {
            throw backendErr;
          }
        }
      } else {
        questions = await importPdfClientSide(file);
      }
      
      if (questions.length > 0) {
        // Save questions to database
        const categories = await DB.categories.all();
        let defaultCatId = null;
        if (categories.length === 0) {
          const catId = await DB.categories.add({ name: '默认分类', parentId: 0 });
          defaultCatId = catId;
        }
        
        for (const q of questions) {
          try {
            if (selectedCatId) {
              q.categoryId = parseInt(selectedCatId);
            } else if (q.categoryName) {
              let cat = await DB.categories.findByName(q.categoryName);
              if (!cat) {
                cat = await DB.categories.add({ name: q.categoryName, parentId: 0 });
              }
              q.categoryId = cat.id;
            } else if (q.chapter) {
              let cat = await DB.categories.findByName(q.chapter);
              if (!cat) {
                cat = await DB.categories.add({ name: q.chapter, parentId: 0 });
              }
              q.categoryId = cat.id;
            } else {
              q.categoryId = q.categoryId || defaultCatId;
            }
            delete q.num;
            delete q.chapter;
            delete q.section;
            await DB.questions.add(q);
            totalImported++;
          } catch (err) {
            console.error('导入单题失败:', err);
            totalFailed++;
          }
        }
        allQuestions = allQuestions.concat(questions);
      }
    }
    
    // Show result
    progress.style.display = 'none';
    result.style.display = 'block';
    result.classList.add('show');
    
    const stats = {};
    for (const q of allQuestions) {
      stats[q.type] = (stats[q.type] || 0) + 1;
    }
    
    result.innerHTML = `
      <div class="import-result-content">
        <h4>✅ PDF 导入完成</h4>
        <p>成功导入 <strong>${totalImported}</strong> 道题目，失败 <strong>${totalFailed}</strong> 道</p>
        <div class="result-stats">
          <span class="badge">单选题: ${stats.single || 0}</span>
          <span class="badge">多选题: ${stats.multiple || 0}</span>
          <span class="badge">判断题: ${stats.judge || 0}</span>
          <span class="badge">简答题: ${stats.essay || 0}</span>
        </div>
      </div>
    `;
    
    toast(`成功导入 ${totalImported} 道题目`, 'success');
    
  } catch (err) {
    progress.style.display = 'none';
    result.style.display = 'block';
    result.classList.add('show', 'error');
    result.innerHTML = `<div class="import-result-content error"><h4>❌ 处理失败</h4><p>${err.message}</p></div>`;
    toast('PDF 处理失败：' + err.message, 'error');
  }
}

async function importPdfViaBackend(file, backendUrl) {
  const formData = new FormData();
  formData.append('file', file);
  
  const response = await fetch(backendUrl + '/api/import-pdf', {
    method: 'POST',
    body: formData
  });
  
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || '后端服务请求失败（HTTP ' + response.status + '）');
  }
  
  const data = await response.json();
  if (!data.success) {
    throw new Error(data.error || '后端处理失败');
  }
  
  return data.questions.map(q => ({
    content: q.content,
    type: q.type,
    options: q.options || [],
    answer: q.answer || '',
    analysis: q.analysis || '',
    difficulty: q.difficulty || 1,
    categoryName: q.chapter || '',
    tags: q.section ? [q.section] : []
  }));
}

async function importPdfClientSide(file) {
  const lines = await extractPdfTextClientSide(file);
  if (lines.length < 5) {
    throw new Error('提取的文字太少（' + lines.length + '行），该文件可能是扫描版 PDF，建议使用后端 OCR 服务');
  }
  const questions = parsePdfQuestions(lines);
  return questions.map(q => ({
    content: q.content,
    type: q.type,
    options: q.options || [],
    answer: q.answer || '',
    analysis: '',
    difficulty: 1,
    categoryName: q.chapter || '',
    tags: q.section ? [q.section] : []
  }));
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

  const recommendations = [
    {
      name: '📝 JavaScript 基础题库',
      desc: '包含变量、函数、原型链等常见知识点，共 10 道题',
      questions: [
        { content: 'JavaScript 中，以下哪个是原始（基本）数据类型？', type: 'single', options: ['String', 'Array', 'Object', 'Function'], answer: 'A', analysis: 'String 是七种原始数据类型之一', categoryName: 'JavaScript基础', difficulty: 1 },
        { content: 'let 和 var 的主要区别是什么？', type: 'single', options: ['let 没有作用域', 'let 存在变量提升', 'let 不能重复声明', 'let 只能在函数内使用'], answer: 'C', analysis: 'let 在同一作用域内不允许重复声明', categoryName: 'JavaScript基础', difficulty: 2 },
        { content: '以下哪项方法可以将数组转换为字符串？', type: 'single', options: ['push()', 'join()', 'pop()', 'shift()'], answer: 'B', analysis: 'join() 方法将数组元素连接成字符串', categoryName: 'JavaScript基础', difficulty: 1 },
        { content: 'typeof null 的结果是？', type: 'single', options: ['"null"', '"object"', '"undefined"', '"boolean"'], answer: 'B', analysis: '这是 JavaScript 的一个历史遗留 bug', categoryName: 'JavaScript基础', difficulty: 3 },
        { content: '以下哪些是 JavaScript 的循环语句？（多选）', type: 'multiple', options: ['for', 'while', 'switch', 'do-while'], answer: 'A,B,D', analysis: 'switch 是分支语句，不是循环', categoryName: 'JavaScript基础', difficulty: 2 },
        { content: 'Promise 的三种状态是？（多选）', type: 'multiple', options: ['pending', 'fulfilled', 'rejected', 'completed'], answer: 'A,B,C', analysis: 'Promise 只有 pending、fulfilled、rejected 三种状态', categoryName: 'JavaScript基础', difficulty: 2 },
        { content: '箭头函数可以作为构造函数。', type: 'boolean', options: ['正确', '错误'], answer: '错误', analysis: '箭头函数没有自己的 this，不能作为构造函数', categoryName: 'JavaScript基础', difficulty: 2 },
        { content: '在 JavaScript 中，== 和 === 的区别在于是否进行类型转换。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '=== 严格相等不进行类型转换', categoryName: 'JavaScript基础', difficulty: 1 },
        { content: 'JavaScript 中声明一个不可重新赋值的变量使用 ______ 关键字。', type: 'fill', options: null, answer: 'const', analysis: 'const 声明的变量引用不可变', categoryName: 'JavaScript基础', difficulty: 1 },
        { content: '简述 JavaScript 中闭包的概念及其应用场景。', type: 'essay', options: null, answer: '闭包是函数和其词法作用域的组合', analysis: '闭包常用于数据私有化、函数柯里化等', categoryName: 'JavaScript基础', difficulty: 4 }
      ]
    },
    {
      name: '🌐 HTTP/网络基础题库',
      desc: '包含 HTTP 协议、状态码、请求方法等网络基础内容，共 8 道题',
      questions: [
        { content: 'HTTP 状态码 404 表示？', type: 'single', options: ['服务器错误', '资源未找到', '重定向', '请求成功'], answer: 'B', analysis: '404 Not Found', categoryName: '网络基础', difficulty: 1 },
        { content: '以下哪个 HTTP 方法是幂等的？', type: 'single', options: ['POST', 'PATCH', 'PUT', 'CONNECT'], answer: 'C', analysis: 'PUT 是幂等的，多次调用结果一致', categoryName: '网络基础', difficulty: 2 },
        { content: 'HTTP 和 HTTPS 的主要区别是？', type: 'single', options: ['端口不同', '是否加密', '速度不同', '没有区别'], answer: 'B', analysis: 'HTTPS 在 HTTP 基础上增加了 SSL/TLS 加密', categoryName: '网络基础', difficulty: 1 },
        { content: '以下哪些 HTTP 状态码属于 3xx 重定向？（多选）', type: 'multiple', options: ['301', '302', '404', '307'], answer: 'A,B,D', analysis: '3xx 为重定向状态码', categoryName: '网络基础', difficulty: 2 },
        { content: 'TCP 三次握手是为了建立可靠连接。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '三次握手确保双方都准备好收发数据', categoryName: '网络基础', difficulty: 2 },
        { content: 'HTTP 是一个无状态协议。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'HTTP 本身不保存状态，需通过 Cookie/Session 等方式保持状态', categoryName: '网络基础', difficulty: 2 },
        { content: 'DNS 协议的主要功能是将 ______ 转换为 IP 地址。', type: 'fill', options: null, answer: '域名', analysis: 'DNS 将人类可读的域名转换为机器可读的 IP 地址', categoryName: '网络基础', difficulty: 1 },
        { content: '简述 HTTPS 的加密过程。', type: 'essay', options: null, answer: '非对称加密协商密钥+对称加密传输数据', analysis: 'HTTPS 使用混合加密：非对称加密安全交换对称密钥，对称加密高效传输数据', categoryName: '网络基础', difficulty: 4 }
      ]
    },
    {
      name: '🎨 CSS/前端基础题库',
      desc: '包含盒模型、Flex 布局、选择器等 CSS 基础内容，共 8 道题',
      questions: [
        { content: 'CSS 盒模型默认是？', type: 'single', options: ['content-box', 'border-box', 'padding-box', 'margin-box'], answer: 'A', analysis: '默认盒模型为 content-box，width 仅包含内容', categoryName: 'CSS基础', difficulty: 1 },
        { content: '以下哪个 CSS 属性可以创建 Flex 布局？', type: 'single', options: ['display: block', 'display: flex', 'position: flex', 'layout: flex'], answer: 'B', analysis: 'display: flex 创建弹性容器', categoryName: 'CSS基础', difficulty: 1 },
        { content: 'CSS 选择器优先级从高到低排列正确的是？', type: 'single', options: ['类选择器 > ID选择器 > 元素选择器', 'ID选择器 > 类选择器 > 元素选择器', '元素选择器 > 类选择器 > ID选择器', 'ID选择器 > 元素选择器 > 类选择器'], answer: 'B', analysis: 'ID选择器(100) > 类选择器(10) > 元素选择器(1)', categoryName: 'CSS基础', difficulty: 2 },
        { content: '以下哪些 CSS 属性可以过渡动画？（多选）', type: 'multiple', options: ['color', 'display', 'transform', 'font-size'], answer: 'A,C,D', analysis: 'display 不可过渡动画', categoryName: 'CSS基础', difficulty: 2 },
        { content: 'flex-direction: column 会使主轴变为垂直方向。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'flex-direction 改变主轴方向，column 使主轴垂直', categoryName: 'CSS基础', difficulty: 2 },
        { content: 'position: fixed 元素相对于视口定位。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'fixed 定位相对于浏览器视口', categoryName: 'CSS基础', difficulty: 1 },
        { content: 'CSS 中设置 Flex 布局主轴方向的属性是 ______ 。', type: 'fill', options: null, answer: 'flex-direction', analysis: 'flex-direction 用于设置主轴方向', categoryName: 'CSS基础', difficulty: 2 },
        { content: '简述 CSS BFC 的概念及其触发条件。', type: 'essay', options: null, answer: '块级格式化上下文', analysis: 'BFC 是独立的渲染区域，可通过 overflow:auto、display:inline-block 等触发', categoryName: 'CSS基础', difficulty: 4 }
      ]
    },
    {
      name: '🗄️ 数据库/SQL 基础',
      desc: '包含 SQL 查询、数据库设计、事务等基础概念，共 8 道题',
      questions: [
        { content: 'SQL 中用于查询数据的关键字是？', type: 'single', options: ['FETCH', 'SELECT', 'GET', 'QUERY'], answer: 'B', analysis: 'SELECT 用于查询数据', categoryName: '数据库基础', difficulty: 1 },
        { content: '以下哪个 SQL 函数用于统计行数？', type: 'single', options: ['SUM()', 'COUNT()', 'AVG()', 'MAX()'], answer: 'B', analysis: 'COUNT() 用于统计行数', categoryName: '数据库基础', difficulty: 1 },
        { content: '以下哪种约束确保列值唯一且非空？', type: 'single', options: ['UNIQUE', 'NOT NULL', 'PRIMARY KEY', 'CHECK'], answer: 'C', analysis: 'PRIMARY KEY 要求唯一且非空', categoryName: '数据库基础', difficulty: 2 },
        { content: '数据库事务的 ACID 特性包括？（多选）', type: 'multiple', options: ['原子性', '一致性', '隔离性', '持久性'], answer: 'A,B,C,D', analysis: 'ACID 是事务的四个基本特性', categoryName: '数据库基础', difficulty: 2 },
        { content: 'DELETE 和 TRUNCATE 的主要区别是 DELETE 可以回滚。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'DELETE 是 DML 可以回滚，TRUNCATE 是 DDL 不可回滚', categoryName: '数据库基础', difficulty: 3 },
        { content: '外键约束用于保持数据完整性。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '外键确保引用完整性', categoryName: '数据库基础', difficulty: 2 },
        { content: 'SQL 中用于从多个表中查询数据的子句是 ______ 。', type: 'fill', options: null, answer: 'JOIN', analysis: 'JOIN 用于连接多个表', categoryName: '数据库基础', difficulty: 1 },
        { content: '简述数据库索引的作用和代价。', type: 'essay', options: null, answer: '加速查询，增加存储空间和写入开销', analysis: '索引提高查询效率，但占用空间且降低写入速度', categoryName: '数据库基础', difficulty: 4 }
      ]
    },
    {
      name: '🧮 Python 基础题库',
      desc: '包含 Python 语法、数据结构、面向对象等内容，共 8 道题',
      questions: [
        { content: 'Python 中用于定义函数的关键字是？', type: 'single', options: ['function', 'def', 'func', 'define'], answer: 'B', analysis: '使用 def 关键字定义函数', categoryName: 'Python基础', difficulty: 1 },
        { content: '以下哪个 Python 数据类型是不可变的？', type: 'single', options: ['list', 'dict', 'tuple', 'set'], answer: 'C', analysis: 'tuple 元组是不可变的', categoryName: 'Python基础', difficulty: 1 },
        { content: 'Python 中 __init__ 方法的作用是？', type: 'single', options: ['销毁对象', '初始化对象', '复制对象', '继承方法'], answer: 'B', analysis: '__init__ 是构造方法，在对象创建时自动调用', categoryName: 'Python基础', difficulty: 2 },
        { content: '以下哪些是 Python 的序列类型？（多选）', type: 'multiple', options: ['list', 'tuple', 'str', 'dict'], answer: 'A,B,C', analysis: 'dict 是映射类型不是序列', categoryName: 'Python基础', difficulty: 2 },
        { content: 'Python 中列表推导式比普通循环效率更高。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '列表推导式在 C 层面实现，效率更高', categoryName: 'Python基础', difficulty: 3 },
        { content: 'Python 的 lambda 表达式只能包含一个表达式。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'lambda 是匿名函数，只能包含单个表达式', categoryName: 'Python基础', difficulty: 2 },
        { content: 'Python 中用于异常处理的关键字是 ______ 。', type: 'fill', options: null, answer: 'try-except', analysis: 'try-except 用于捕获和处理异常', categoryName: 'Python基础', difficulty: 2 },
        { content: '简述 Python 中装饰器的概念和常见应用。', type: 'essay', options: null, answer: '装饰器是接受函数并返回新函数的高阶函数', analysis: '装饰器常用于日志记录、权限检查、性能测量等', categoryName: 'Python基础', difficulty: 4 }
      ]
    },
    {
      name: '💻 计算机网络基础',
      desc: '包含 OSI 模型、TCP/IP、网络协议等知识，共 8 道题',
      questions: [
        { content: 'OSI 模型共有几层？', type: 'single', options: ['5 层', '6 层', '7 层', '8 层'], answer: 'C', analysis: 'OSI 模型分为 7 层', categoryName: '网络基础', difficulty: 1 },
        { content: 'TCP/IP 模型中，UDP 协议工作在？', type: 'single', options: ['网络层', '传输层', '会话层', '应用层'], answer: 'B', analysis: 'UDP 和 TCP 都工作在传输层', categoryName: '网络基础', difficulty: 2 },
        { content: '以下哪个命令用于测试网络连通性？', type: 'single', options: ['tracert', 'ping', 'netstat', 'ipconfig'], answer: 'B', analysis: 'ping 用于测试主机间的连通性', categoryName: '网络基础', difficulty: 1 },
        { content: '以下哪些是应用层协议？（多选）', type: 'multiple', options: ['HTTP', 'FTP', 'TCP', 'DNS'], answer: 'A,B,D', analysis: 'TCP 是传输层协议', categoryName: '网络基础', difficulty: 2 },
        { content: 'IP 地址 127.0.0.1 是回环地址。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '127.0.0.1 用于本机测试', categoryName: '网络基础', difficulty: 1 },
        { content: 'HTTP 协议是基于 TCP 的无状态协议。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'HTTP 使用 TCP 传输，本身无状态', categoryName: '网络基础', difficulty: 2 },
        { content: 'MAC 地址长度是 ______ 位。', type: 'fill', options: null, answer: '48', analysis: 'MAC 地址是 48 位（6 字节）', categoryName: '网络基础', difficulty: 2 },
        { content: '简述 TCP 四次挥手的过程。', type: 'essay', options: null, answer: '双方各发送 FIN 和 ACK', analysis: '四次挥手确保双方都完成数据发送后再断开连接', categoryName: '网络基础', difficulty: 4 }
      ]
    }
  ];

  list.innerHTML = recommendations.map((r, i) =>
    `<div class="recommended-item" data-idx="${i}">
      <h5>${escapeHtml(r.name)}</h5>
      <p>${escapeHtml(r.desc)}</p>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-sm btn-primary" onclick="importRecommended(${i})">📥 一键导入</button>
        <button class="btn btn-sm btn-ghost" onclick="loadRecommendedToJson(${i})">📄 载入到编辑框</button>
      </div>
    </div>`
  ).join('');
}

window.importRecommended = async function(idx) {
  const result = getRecommendedQuestions(idx);
  if (!result) return;
  try {
    const count = await batchImportQuestions(result.questions);
    showOnlineResult(`已成功导入 ${count} 道题目到分类"${result.category}"`, 'success');
    recordOnlineStats(result.name, count);
    toast(`成功导入 ${count} 道题目`, 'success');
  } catch (err) {
    showOnlineResult('导入失败：' + err.message, 'error');
    toast('导入失败', 'error');
  }
};

window.loadRecommendedToJson = function(idx) {
  const result = getRecommendedQuestions(idx);
  if (!result) return;
  $('#onlineJson').value = JSON.stringify(result.questions, null, 2);
  toast('已加载到编辑框，可修改后导入', 'info');
};

function getRecommendedQuestions(idx) {
  const categories = {
    0: 'JavaScript基础',
    1: '网络基础',
    2: 'CSS基础',
    3: '数据库基础',
    4: 'Python基础',
    5: '网络基础'
  };
  const questions = {
    0: [
      { content: 'JavaScript 中，以下哪个是原始（基本）数据类型？', type: 'single', options: ['String', 'Array', 'Object', 'Function'], answer: 'A', analysis: 'String 是七种原始数据类型之一', difficulty: 1 },
      { content: 'let 和 var 的主要区别是什么？', type: 'single', options: ['let 没有作用域', 'let 存在变量提升', 'let 不能重复声明', 'let 只能在函数内使用'], answer: 'C', analysis: 'let 在同一作用域内不允许重复声明', difficulty: 2 },
      { content: 'typeof null 的结果是？', type: 'single', options: ['"null"', '"object"', '"undefined"', '"boolean"'], answer: 'B', analysis: '这是 JavaScript 的一个历史遗留 bug', difficulty: 3 },
      { content: '以下哪些是 JavaScript 的循环语句？（多选）', type: 'multiple', options: ['for', 'while', 'switch', 'do-while'], answer: 'A,B,D', analysis: 'switch 是分支语句，不是循环', difficulty: 2 },
      { content: 'Promise 的三种状态是？（多选）', type: 'multiple', options: ['pending', 'fulfilled', 'rejected', 'completed'], answer: 'A,B,C', analysis: 'Promise 只有 pending、fulfilled、rejected 三种状态', difficulty: 2 },
      { content: '箭头函数可以作为构造函数。', type: 'boolean', options: ['正确', '错误'], answer: '错误', analysis: '箭头函数没有自己的 this，不能作为构造函数', difficulty: 2 },
      { content: '在 JavaScript 中，== 和 === 的区别在于是否进行类型转换。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '=== 严格相等不进行类型转换', difficulty: 1 },
      { content: 'JavaScript 中声明一个不可重新赋值的变量使用 ______ 关键字。', type: 'fill', options: null, answer: 'const', analysis: 'const 声明的变量引用不可变', difficulty: 1 },
      { content: '以下哪项方法可以将数组转换为字符串？', type: 'single', options: ['push()', 'join()', 'pop()', 'shift()'], answer: 'B', analysis: 'join() 方法将数组元素连接成字符串', difficulty: 1 },
      { content: '简述 JavaScript 中闭包的概念及其应用场景。', type: 'essay', options: null, answer: '闭包是函数和其词法作用域的组合', analysis: '闭包常用于数据私有化、函数柯里化等', difficulty: 4 }
    ],
    1: [
      { content: 'HTTP 状态码 404 表示？', type: 'single', options: ['服务器错误', '资源未找到', '重定向', '请求成功'], answer: 'B', analysis: '404 Not Found', difficulty: 1 },
      { content: '以下哪个 HTTP 方法是幂等的？', type: 'single', options: ['POST', 'PATCH', 'PUT', 'CONNECT'], answer: 'C', analysis: 'PUT 是幂等的，多次调用结果一致', difficulty: 2 },
      { content: 'HTTP 和 HTTPS 的主要区别是？', type: 'single', options: ['端口不同', '是否加密', '速度不同', '没有区别'], answer: 'B', analysis: 'HTTPS 在 HTTP 基础上增加了 SSL/TLS 加密', difficulty: 1 },
      { content: '以下哪些 HTTP 状态码属于 3xx 重定向？（多选）', type: 'multiple', options: ['301', '302', '404', '307'], answer: 'A,B,D', analysis: '3xx 为重定向状态码', difficulty: 2 },
      { content: 'TCP 三次握手是为了建立可靠连接。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '三次握手确保双方都准备好收发数据', difficulty: 2 },
      { content: 'HTTP 是一个无状态协议。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'HTTP 本身不保存状态', difficulty: 2 },
      { content: 'DNS 协议的主要功能是将 ______ 转换为 IP 地址。', type: 'fill', options: null, answer: '域名', analysis: 'DNS 将域名转换为 IP 地址', difficulty: 1 },
      { content: '简述 HTTPS 的加密过程。', type: 'essay', options: null, answer: '非对称加密协商密钥+对称加密传输数据', analysis: 'HTTPS 使用混合加密', difficulty: 4 }
    ],
    2: [
      { content: 'CSS 盒模型默认是？', type: 'single', options: ['content-box', 'border-box', 'padding-box', 'margin-box'], answer: 'A', analysis: '默认盒模型为 content-box', difficulty: 1 },
      { content: '以下哪个 CSS 属性可以创建 Flex 布局？', type: 'single', options: ['display: block', 'display: flex', 'position: flex', 'layout: flex'], answer: 'B', analysis: 'display: flex 创建弹性容器', difficulty: 1 },
      { content: 'CSS 选择器优先级从高到低排列正确的是？', type: 'single', options: ['类选择器 > ID选择器 > 元素选择器', 'ID选择器 > 类选择器 > 元素选择器', '元素选择器 > 类选择器 > ID选择器', 'ID选择器 > 元素选择器 > 类选择器'], answer: 'B', analysis: 'ID选择器(100) > 类选择器(10) > 元素选择器(1)', difficulty: 2 },
      { content: '以下哪些 CSS 属性可以过渡动画？（多选）', type: 'multiple', options: ['color', 'display', 'transform', 'font-size'], answer: 'A,C,D', analysis: 'display 不可过渡动画', difficulty: 2 },
      { content: 'flex-direction: column 会使主轴变为垂直方向。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'column 使主轴垂直', difficulty: 2 },
      { content: 'position: fixed 元素相对于视口定位。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'fixed 定位相对于浏览器视口', difficulty: 1 },
      { content: 'CSS 中设置 Flex 布局主轴方向的属性是 ______ 。', type: 'fill', options: null, answer: 'flex-direction', analysis: 'flex-direction 用于设置主轴方向', difficulty: 2 },
      { content: '简述 CSS BFC 的概念及其触发条件。', type: 'essay', options: null, answer: '块级格式化上下文', analysis: 'BFC 是独立的渲染区域', difficulty: 4 }
    ],
    3: [
      { content: 'SQL 中用于查询数据的关键字是？', type: 'single', options: ['FETCH', 'SELECT', 'GET', 'QUERY'], answer: 'B', analysis: 'SELECT 用于查询数据', difficulty: 1 },
      { content: '以下哪个 SQL 函数用于统计行数？', type: 'single', options: ['SUM()', 'COUNT()', 'AVG()', 'MAX()'], answer: 'B', analysis: 'COUNT() 用于统计行数', difficulty: 1 },
      { content: '以下哪种约束确保列值唯一且非空？', type: 'single', options: ['UNIQUE', 'NOT NULL', 'PRIMARY KEY', 'CHECK'], answer: 'C', analysis: 'PRIMARY KEY 要求唯一且非空', difficulty: 2 },
      { content: '数据库事务的 ACID 特性包括？（多选）', type: 'multiple', options: ['原子性', '一致性', '隔离性', '持久性'], answer: 'A,B,C,D', analysis: 'ACID 是事务的四个基本特性', difficulty: 2 },
      { content: 'DELETE 和 TRUNCATE 的主要区别是 DELETE 可以回滚。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'DELETE 是 DML 可以回滚', difficulty: 3 },
      { content: '外键约束用于保持数据完整性。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '外键确保引用完整性', difficulty: 2 },
      { content: 'SQL 中用于从多个表中查询数据的子句是 ______ 。', type: 'fill', options: null, answer: 'JOIN', analysis: 'JOIN 用于连接多个表', difficulty: 1 },
      { content: '简述数据库索引的作用和代价。', type: 'essay', options: null, answer: '加速查询，增加存储空间和写入开销', analysis: '索引提高查询效率但降低写入速度', difficulty: 4 }
    ],
    4: [
      { content: 'Python 中用于定义函数的关键字是？', type: 'single', options: ['function', 'def', 'func', 'define'], answer: 'B', analysis: '使用 def 关键字定义函数', difficulty: 1 },
      { content: '以下哪个 Python 数据类型是不可变的？', type: 'single', options: ['list', 'dict', 'tuple', 'set'], answer: 'C', analysis: 'tuple 元组是不可变的', difficulty: 1 },
      { content: 'Python 中 __init__ 方法的作用是？', type: 'single', options: ['销毁对象', '初始化对象', '复制对象', '继承方法'], answer: 'B', analysis: '__init__ 是构造方法', difficulty: 2 },
      { content: '以下哪些是 Python 的序列类型？（多选）', type: 'multiple', options: ['list', 'tuple', 'str', 'dict'], answer: 'A,B,C', analysis: 'dict 是映射类型', difficulty: 2 },
      { content: 'Python 中列表推导式比普通循环效率更高。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '列表推导式在 C 层面实现', difficulty: 3 },
      { content: 'Python 的 lambda 表达式只能包含一个表达式。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'lambda 是匿名函数', difficulty: 2 },
      { content: 'Python 中用于异常处理的关键字是 ______ 。', type: 'fill', options: null, answer: 'try-except', analysis: 'try-except 用于处理异常', difficulty: 2 },
      { content: '简述 Python 中装饰器的概念和常见应用。', type: 'essay', options: null, answer: '接受函数并返回新函数的高阶函数', analysis: '装饰器常用于日志、权限等', difficulty: 4 }
    ],
    5: [
      { content: 'OSI 模型共有几层？', type: 'single', options: ['5 层', '6 层', '7 层', '8 层'], answer: 'C', analysis: 'OSI 模型分为 7 层', difficulty: 1 },
      { content: 'TCP/IP 模型中，UDP 协议工作在？', type: 'single', options: ['网络层', '传输层', '会话层', '应用层'], answer: 'B', analysis: 'UDP 工作在传输层', difficulty: 2 },
      { content: '以下哪个命令用于测试网络连通性？', type: 'single', options: ['tracert', 'ping', 'netstat', 'ipconfig'], answer: 'B', analysis: 'ping 用于测试连通性', difficulty: 1 },
      { content: '以下哪些是应用层协议？（多选）', type: 'multiple', options: ['HTTP', 'FTP', 'TCP', 'DNS'], answer: 'A,B,D', analysis: 'TCP 是传输层协议', difficulty: 2 },
      { content: 'IP 地址 127.0.0.1 是回环地址。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: '127.0.0.1 用于本机测试', difficulty: 1 },
      { content: 'HTTP 协议是基于 TCP 的无状态协议。', type: 'boolean', options: ['正确', '错误'], answer: '正确', analysis: 'HTTP 使用 TCP 传输', difficulty: 2 },
      { content: 'MAC 地址长度是 ______ 位。', type: 'fill', options: null, answer: '48', analysis: 'MAC 地址是 48 位', difficulty: 2 },
      { content: '简述 TCP 四次挥手的过程。', type: 'essay', options: null, answer: '双方各发送 FIN 和 ACK', analysis: '确保双方完成数据发送', difficulty: 4 }
    ]
  };
  return {
    name: ['JS基础', 'HTTP基础', 'CSS基础', '数据库基础', 'Python基础', '网络基础'][idx],
    category: categories[idx],
    questions: (questions[idx] || []).map(q => ({ ...q, categoryName: categories[idx] }))
  };
}

async function batchImportQuestions(questions) {
  let imported = 0;
  for (const q of questions) {
    const catName = q.categoryName || '在线题库';
    let cat = await findOrCreateCategory(catName);
    const dbQuestion = {
      type: normalizeType(q.type),
      content: q.content,
      answer: q.answer,
      analysis: q.analysis || '',
      difficulty: q.difficulty || 3,
      categoryId: cat.id
    };
    if (q.options && Array.isArray(q.options) && q.options.length > 0) {
      dbQuestion.options = q.options;
    }
    await DB.questions.add(dbQuestion);
    imported++;
  }
  return imported;
}

function showOnlineResult(msg, type = 'info') {
  const el = $('#onlineImportResult');
  el.textContent = msg;
  el.className = 'import-result show' + (type === 'error' ? ' error' : '');
}

function hideOnlineResult() {
  $('#onlineImportResult').className = 'import-result';
  $('#onlineImportResult').textContent = '';
}

function recordOnlineStats(name, count) {
  const stats = JSON.parse(localStorage.getItem('quiz_online_stats') || '[]');
  stats.unshift({ name, count, time: Date.now() });
  localStorage.setItem('quiz_online_stats', JSON.stringify(stats.slice(0, 50)));
  loadOnlineStats();
}

function loadOnlineStats() {
  const el = $('#onlineStats');
  const stats = JSON.parse(localStorage.getItem('quiz_online_stats') || '[]');
  if (stats.length === 0) {
    el.innerHTML = '<p class="empty-text">暂无导入统计</p>';
    return;
  }
  const total = stats.reduce((s, r) => s + r.count, 0);
  el.innerHTML = `
    <div style="display:flex;gap:16px;margin-bottom:12px;flex-wrap:wrap;">
      <div class="stat-card" style="flex:1;min-width:150px;">
        <div class="stat-value">${total}</div>
        <div class="stat-label">总导入题目</div>
      </div>
      <div class="stat-card" style="flex:1;min-width:150px;">
        <div class="stat-value">${stats.length}</div>
        <div class="stat-label">导入次数</div>
      </div>
    </div>
    <table class="table">
      <thead>
        <tr><th>题库名称</th><th>导入数量</th><th>时间</th></tr>
      </thead>
      <tbody>
        ${stats.map(s => `<tr><td>${escapeHtml(s.name)}</td><td>${s.count}</td><td>${formatDate(s.time)}</td></tr>`).join('')}
      </tbody>
    </table>
  `;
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

// ============ 格式转换 ============
const ConvertState = {
  rawJson: null,
  rawData: null,
  detectedFormat: null,
  questions: [],
  convertedData: null,
  conversionStats: null
};

function initConvertPage() {
  ConvertState.rawJson = null;
  ConvertState.rawData = null;
  ConvertState.detectedFormat = null;
  ConvertState.questions = [];
  ConvertState.convertedData = null;
  ConvertState.conversionStats = null;
  
  $('#convertSourceInfo').style.display = 'none';
  $('#convertResultCard').style.display = 'none';
  $('#convertOutputCard').style.display = 'none';
  $('#convertJsonInput').value = '';
  $('#convertCategory').value = '';
  $('#convertMode').value = 'auto';
  $('#customMapping').style.display = 'none';
  
  toast('格式转换器已就绪，上传或粘贴 JSON 开始', 'info');
}

async function handleConvertFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  try {
    const text = await readFileAsText(file);
    $('#convertSourceInfo').style.display = 'block';
    $('#convertSourceInfo').innerHTML = `
      <div class="info-line"><span>📄 文件名:</span><span>${escapeHtml(file.name)}</span></div>
      <div class="info-line"><span>📊 文件大小:</span><span>${(file.size / 1024).toFixed(2)} KB</span></div>
      <div class="info-line"><span>📝 字符数:</span><span>${text.length.toLocaleString()}</span></div>
    `;
    ConvertState.rawJson = text;
    toast('文件已加载，点击"分析并识别格式"继续', 'success');
  } catch (err) {
    toast('文件读取失败：' + err.message, 'error');
  }
}

function analyzeJsonFormat() {
  let jsonText = ConvertState.rawJson;
  if (!jsonText) {
    jsonText = $('#convertJsonInput').value.trim();
  }
  
  if (!jsonText) {
    toast('请先上传文件或粘贴 JSON 数据', 'error');
    return;
  }
  
  try {
    const data = JSON.parse(jsonText);
    ConvertState.rawData = data;
    
    const analysis = detectFormat(data);
    ConvertState.detectedFormat = analysis;
    ConvertState.questions = analysis.questions;
    
    renderDetectionResult(analysis);
    toast(`检测到 ${analysis.questions.length} 道题目，点击"执行转换"继续`, 'success');
  } catch (err) {
    try {
      const cleanedText = tryFixJson(jsonText);
      const data = JSON.parse(cleanedText);
      ConvertState.rawData = data;
      ConvertState.rawJson = cleanedText;
      
      const analysis = detectFormat(data);
      ConvertState.detectedFormat = analysis;
      ConvertState.questions = analysis.questions;
      
      renderDetectionResult(analysis);
      toast('JSON 格式有问题已自动修复，检测完成', 'success');
    } catch (err2) {
      toast('JSON 解析失败：' + err.message, 'error');
    }
  }
}

function tryFixJson(text) {
  let fixed = text;
  fixed = fixed.replace(/,\s*([\]}])/g, '$1');
  fixed = fixed.replace(/[\x00-\x1F]+/g, ' ');
  fixed = fixed.replace(/\r?\n\s*\r?\n/g, '\n');
  return fixed;
}

function detectFormat(data) {
  let questions = [];
  let formatName = '未知格式';
  let formatType = 'unknown';
  
  if (Array.isArray(data)) {
    questions = extractFromArray(data);
    formatType = 'array';
    formatName = '数组格式（标准）';
  } else if (typeof data === 'object') {
    // 检查是否有 examMetadata + questions 对象格式
    if (data.examMetadata && data.questions && typeof data.questions === 'object' && !Array.isArray(data.questions)) {
      questions = extractFromTypedGroups(data.questions);
      formatType = 'exam-typed-groups';
      formatName = '考试分题型分组格式';
    } else if (data.questions) {
      if (Array.isArray(data.questions)) {
        questions = extractFromArray(data.questions);
        formatType = 'object-questions';
        formatName = '带 questions 字段的对象';
      } else if (typeof data.questions === 'object') {
        questions = extractFromTypedGroups(data.questions);
        formatType = 'typed-groups';
        formatName = '题型分组格式';
      }
    } else if (data.items) {
      formatType = 'object-items';
      formatName = '带 items 字段的对象';
      questions = extractTypedItems(data.items);
    } else if (data.data) {
      formatType = 'object-data';
      formatName = '带 data 字段的对象';
      questions = extractTypedItems(data.data);
    } else if (data.quiz) {
      formatType = 'object-quiz';
      formatName = '带 quiz 字段的对象';
      questions = extractTypedItems(data.quiz);
    } else {
      const nested = extractNestedCategories(data);
      if (nested.length > 0) {
        questions = nested;
        formatType = 'nested';
        formatName = '嵌套分组格式';
      }
    }
  }
  
  const typeStats = countTypes(questions);
  
  return {
    formatType,
    formatName,
    questionCount: questions.length,
    typeStats,
    questions,
    recognized: questions.length > 0
  };
}

function extractFromTypedGroups(questionsObj) {
  const questions = [];
  const typeMap = {
    singleChoice: 'single',
    single: 'single',
    choice: 'single',
    multiChoice: 'multiple',
    multipleChoice: 'multiple',
    multiple: 'multiple',
    multi: 'multiple',
    judge: 'boolean',
    trueFalse: 'boolean',
    boolean: 'boolean',
    判断: 'boolean',
    essay: 'essay',
    shortAnswer: 'essay',
    short_answer: 'essay',
    问答: 'essay',
    fill: 'fill',
    blank: 'fill'
  };
  
  for (const [key, value] of Object.entries(questionsObj)) {
    if (!Array.isArray(value)) continue;
    
    const type = typeMap[key] || 'fill';
    
    for (const item of value) {
      const q = normalizeTypedQuestion(item, type);
      if (q) questions.push(q);
    }
  }
  
  return questions;
}

function extractTypedItems(items) {
  if (!Array.isArray(items)) return [];
  const questions = [];
  for (const item of items) {
    const q = normalizeQuestion(item);
    if (q) questions.push(q);
  }
  return questions;
}

function normalizeTypedQuestion(item, forcedType) {
  if (!item || typeof item !== 'object') return null;
  
  const text = getText(item);
  if (!text) return null;
  
  const type = forcedType || getType(item);
  const options = getOptions(item, type);
  let answer = getAnswer(item, type);
  
  if (!answer && item.referenceAnswer) {
    answer = String(item.referenceAnswer).trim();
  }
  
  return {
    content: text,
    type,
    options,
    answer,
    categoryName: item.categoryName || item.category || item.cat || item.bankName || '',
    analysis: item.analysis || item.explanation || item.explain || '',
    difficulty: normalizeDifficulty(item.difficulty || item.level),
    tags: extractTags(item)
  };
}

function extractFromArray(arr) {
  const questions = [];
  for (const item of arr) {
    const q = normalizeQuestion(item);
    if (q) questions.push(q);
  }
  return questions;
}

function extractFromObject(obj) {
  let questions = [];
  
  for (const key of ['questions', 'items', 'data', 'quiz', 'questionList', 'list']) {
    if (Array.isArray(obj[key])) {
      for (const item of obj[key]) {
        const q = normalizeQuestion(item);
        if (q) {
          if (!q.categoryName && obj.categoryName) q.categoryName = obj.categoryName;
          if (!q.categoryName && obj.category) q.categoryName = obj.category;
          questions.push(q);
        }
      }
      if (questions.length > 0) break;
    }
  }
  
  return questions;
}

function extractNestedCategories(obj) {
  const questions = [];
  
  for (const [key, value] of Object.entries(obj)) {
    if (Array.isArray(value)) {
      const categoryName = typeof key === 'string' ? key : '';
      for (const item of value) {
        if (typeof item === 'object' && item !== null) {
          if (Array.isArray(item.items) || Array.isArray(item.questions)) {
            const innerArr = item.items || item.questions;
            for (const inner of innerArr) {
              const q = normalizeQuestion(inner);
              if (q) {
                q.categoryName = q.categoryName || item.name || item.categoryName || categoryName;
                questions.push(q);
              }
            }
          } else {
            const q = normalizeQuestion(item);
            if (q) {
              q.categoryName = q.categoryName || categoryName;
              questions.push(q);
            }
          }
        }
      }
    }
  }
  
  return questions;
}

function normalizeQuestion(item) {
  if (!item || typeof item !== 'object') return null;
  
  const text = getText(item);
  if (!text) return null;
  
  const type = getType(item);
  const options = getOptions(item, type);
  const answer = getAnswer(item, type);
  
  return {
    content: text,
    type,
    options,
    answer,
    categoryName: item.categoryName || item.category || item.cat || item.category_name || '',
    analysis: item.analysis || item.explanation || item.explain || item.解析 || '',
    difficulty: normalizeDifficulty(item.difficulty || item.level || item.levelNum || item.difficulty_level),
    tags: extractTags(item)
  };
}

function getText(item) {
  const textFields = ['content', 'question', 'q', 'text', 'title', 'stem', '问题', '题目', '题干'];
  for (const field of textFields) {
    if (item[field] && typeof item[field] === 'string' && item[field].trim()) {
      return item[field].trim();
    }
  }
  if (item.content && typeof item.content === 'object') {
    return getText(item.content);
  }
  return null;
}

function getType(item) {
  const typeFields = ['type', 'questionType', 'qType', 'typeName', '题型'];
  for (const field of typeFields) {
    const val = item[field];
    if (val) return normalizeType(val);
  }
  
  if (item.options || item.opts) {
    const opts = item.options || item.opts || [];
    const ans = item.answer || item.ans || item.correctAnswer;
    if (opts.length === 2) {
      return 'boolean';
    }
    if (typeof ans === 'string' && ans.includes(',')) {
      return 'multiple';
    }
    return 'single';
  }
  
  if (item.answer || item.ans) {
    const ans = item.answer || item.ans;
    const ansText = typeof ans === 'string' ? ans : String(ans);
    if (ansText === '对' || ansText === '错' || ansText === 'true' || ansText === 'false') {
      return 'boolean';
    }
    return 'fill';
  }
  
  return 'fill';
}

function normalizeType(val) {
  if (!val) return 'fill';
  const v = String(val).toLowerCase().trim();
  const typeMap = {
    'single': 'single', '单选': 'single', '单选题': 'single', '选择题': 'single', 'choice': 'single',
    'multiple': 'multiple', '多选': 'multiple', '多选题': 'multiple', 'multi': 'multiple', 'multi-choice': 'multiple',
    'boolean': 'boolean', '判断': 'boolean', '判断题': 'boolean', 'truefalse': 'boolean', 'yesno': 'boolean',
    'fill': 'fill', '填空': 'fill', '填空题': 'fill', 'blank': 'fill',
    'essay': 'essay', '简答': 'essay', '简答题': 'essay', 'short': 'essay', 'text': 'essay'
  };
  return typeMap[v] || 'fill';
}

function getOptions(item, type) {
  if (type === 'fill' || type === 'essay') return [];
  
  const optionsFields = ['options', 'opts', 'choices', 'items', '选项'];
  for (const field of optionsFields) {
    if (item[field] && Array.isArray(item[field])) {
      return item[field].map(o => parseOptionValue(o));
    }
  }
  
  if (item.options && typeof item.options === 'object') {
    return Object.values(item.options).map(o => parseOptionValue(o));
  }
  
  const opts = [];
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  for (const letter of letters) {
    const val = item[letter] || item[letter.toLowerCase()];
    if (val && typeof val === 'string') {
      opts.push(parseOptionValue(val));
    }
  }
  if (opts.length > 0) return opts;
  
  return type === 'boolean' ? ['正确', '错误'] : [];
}

function parseOptionValue(value) {
  if (typeof value === 'object' && value !== null) {
    value = value.text || value.content || value.option || String(value);
  }
  let str = String(value).trim();
  const match = str.match(/^([A-Z])[\.\)、\s]+(.+)/);
  if (match) {
    return match[2].trim();
  }
  return str;
}

function getAnswer(item, type) {
  const ansFields = ['answer', 'ans', 'correctAnswer', 'correct', 'key', '答案', '正确答案'];
  for (const field of ansFields) {
    const val = item[field];
    if (val !== undefined && val !== null) {
      let ans = String(val).trim();
      if (type === 'boolean') {
        if (ans === '对' || ans === 'true' || ans === 'T' || ans === '正确' || ans === '√') return '对';
        if (ans === '错' || ans === 'false' || ans === 'F' || ans === '错误' || ans === '×') return '错';
      }
      if (type === 'multiple') {
        ans = ans.toUpperCase().replace(/[^A-Z,]/g, '');
        if (!ans.includes(',') && ans.length > 1) {
          ans = ans.split('').join(',');
        }
      } else if (type === 'single') {
        ans = ans.toUpperCase().replace(/[^A-Z]/g, '');
      }
      return ans;
    }
  }
  return '';
}

function normalizeDifficulty(val) {
  if (val === undefined || val === null || val === '') return 1;
  if (typeof val === 'number') return Math.max(1, Math.min(3, val));
  const v = String(val).toLowerCase();
  if (v === 'easy' || v === '简单' || v === 'low' || v === '1' || v === '★') return 1;
  if (v === 'hard' || v === '困难' || v === 'high' || v === '3' || v === '★★★') return 3;
  if (v === 'medium' || v === '中等' || v === 'middle' || v === '2' || v === '★★') return 2;
  return 1;
}

function extractTags(item) {
  const tagFields = ['tags', 'tagList', 'labels', '标签'];
  for (const field of tagFields) {
    if (item[field]) {
      if (Array.isArray(item[field])) return item[field];
      if (typeof item[field] === 'string') return item[field].split(/[,，、]/).map(t => t.trim()).filter(Boolean);
    }
  }
  return [];
}

function countTypes(questions) {
  const stats = {};
  for (const q of questions) {
    stats[q.type] = (stats[q.type] || 0) + 1;
  }
  return stats;
}

function renderDetectionResult(analysis) {
  $('#convertResultCard').style.display = 'block';
  $('#detectedFormat').textContent = analysis.formatName;
  $('#detectedFormat').className = 'badge ' + (analysis.recognized ? 'badge-success' : 'badge-info');
  $('#detectedFormatName').textContent = analysis.formatName;
  $('#detectedFormatName').className = 'info-value ' + (analysis.recognized ? 'success' : 'unknown');
  $('#detectedQuestionCount').textContent = analysis.questionCount + ' 道';
  
  const typeLabels = { single: '单选', multiple: '多选', boolean: '判断', fill: '填空', essay: '简答' };
  const typeText = Object.entries(analysis.typeStats)
    .map(([t, c]) => `${typeLabels[t] || t}: ${c}`)
    .join('、');
  $('#detectedTypeStats').textContent = typeText || '-';
  $('#detectedStatus').textContent = analysis.recognized ? '✓ 已识别' : '⚠ 需要手动映射';
  $('#detectedStatus').className = 'info-value ' + (analysis.recognized ? 'success' : 'unknown');
  
  $('#convertResultCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function addMappingRow() {
  const table = $('#mappingTable');
  const row = document.createElement('div');
  row.className = 'mapping-row';
  row.innerHTML = `
    <input type="text" class="input" placeholder="源字段名">
    <span class="arrow">→</span>
    <select class="select">
      <option value="content">content (题目内容)</option>
      <option value="type">type (题型)</option>
      <option value="options">options (选项)</option>
      <option value="answer">answer (答案)</option>
      <option value="analysis">analysis (解析)</option>
      <option value="categoryName">categoryName (分类)</option>
      <option value="difficulty">difficulty (难度)</option>
      <option value="tags">tags (标签)</option>
    </select>
    <button class="remove-row" title="删除">✕</button>
  `;
  row.querySelector('.remove-row').addEventListener('click', () => row.remove());
  table.appendChild(row);
}

function doConvertJson() {
  const mode = $('#convertMode').value;
  const defaultCategory = $('#convertCategory').value.trim() || '导入题库';
  
  if (mode === 'custom') {
    ConvertState.questions = applyCustomMapping();
  }
  
  const questions = ConvertState.questions;
  let converted = 0;
  let failed = 0;
  const failedList = [];
  const convertedTypes = new Set();
  
  for (let i = 0; i < questions.length; i++) {
    try {
      const q = questions[i];
      if (!q.content) {
        failed++;
        failedList.push({ index: i, reason: '缺少题目内容' });
        continue;
      }
      
      if (!q.categoryName) q.categoryName = defaultCategory;
      
      convertedTypes.add(q.type);
      converted++;
    } catch (err) {
      failed++;
      failedList.push({ index: i, reason: err.message });
    }
  }
  
  const result = {
    success: true,
    data: questions.filter((_, i) => !failedList.find(f => f.index === i)),
    stats: { converted, failed, convertedTypes: Array.from(convertedTypes) }
  };
  
  ConvertState.convertedData = result.data;
  ConvertState.conversionStats = result.stats;
  
  renderConversionResult(result);
  toast(`转换完成：成功 ${converted}，失败 ${failed}`, 'success');
}

function applyCustomMapping() {
  const rows = $$('#mappingTable .mapping-row');
  const mappings = [];
  
  for (const row of rows) {
    const inputs = row.querySelectorAll('input, select');
    const sourceField = inputs[0].value.trim();
    const targetField = inputs[1].value;
    if (sourceField && targetField) {
      mappings.push({ source: sourceField, target: targetField });
    }
  }
  
  if (mappings.length === 0) {
    toast('请至少添加一条字段映射', 'error');
    return ConvertState.questions;
  }
  
  const questions = [];
  const rawData = ConvertState.rawData;
  
  let sourceItems = [];
  if (Array.isArray(rawData)) {
    sourceItems = rawData;
  } else if (typeof rawData === 'object') {
    for (const key of ['questions', 'items', 'data', 'quiz', 'list']) {
      if (Array.isArray(rawData[key])) {
        sourceItems = rawData[key];
        break;
      }
    }
    if (sourceItems.length === 0) {
      for (const val of Object.values(rawData)) {
        if (Array.isArray(val)) {
          sourceItems = val;
          break;
        }
      }
    }
  }
  
  for (const item of sourceItems) {
    if (!item || typeof item !== 'object') continue;
    const q = {};
    for (const mapping of mappings) {
      if (item[mapping.source] !== undefined) {
        q[mapping.target] = item[mapping.source];
      }
    }
    if (q.content) {
      q.type = q.type || 'fill';
      q.options = q.options || [];
      q.answer = q.answer || '';
      questions.push(q);
    }
  }
  
  return questions;
}

function renderConversionResult(result) {
  $('#convertOutputCard').style.display = 'block';
  $('#convertStats').textContent = `转换完成`;
  $('#convertedCount').textContent = result.stats.converted;
  $('#failedCount').textContent = result.stats.failed;
  $('#convertedTypes').textContent = result.stats.convertedTypes.length;
  
  const output = JSON.stringify(result.data, null, 2);
  $('#convertOutput').value = output;
  
  $('#convertOutputCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetConvert() {
  ConvertState.rawJson = null;
  ConvertState.rawData = null;
  ConvertState.detectedFormat = null;
  ConvertState.questions = [];
  ConvertState.convertedData = null;
  ConvertState.conversionStats = null;
  
  $('#convertSourceInfo').style.display = 'none';
  $('#convertResultCard').style.display = 'none';
  $('#convertOutputCard').style.display = 'none';
  $('#convertJsonInput').value = '';
  $('#convertFileInput').value = '';
  $('#mappingTable').innerHTML = '';
}

async function importConvertedToBank() {
  if (!ConvertState.convertedData || ConvertState.convertedData.length === 0) {
    toast('没有可导入的数据', 'error');
    return;
  }
  
  if (!confirm(`确定将 ${ConvertState.convertedData.length} 道题目导入到题库？`)) return;
  
  try {
    const result = await batchImportQuestions(ConvertState.convertedData);
    toast(`成功导入 ${result.success} 道题目`, 'success');
  } catch (err) {
    toast('导入失败：' + err.message, 'error');
  }
}

async function batchImportQuestions(questions) {
  let success = 0;
  let failed = 0;
  
  for (const q of questions) {
    try {
      if (q.categoryName) {
        let cat = await DB.categories.findByName(q.categoryName);
        if (!cat) {
          cat = await DB.categories.create({ name: q.categoryName });
        }
        q.categoryId = cat.id;
      }
      
      await DB.questions.create({
        content: q.content,
        type: q.type,
        options: q.options || [],
        answer: q.answer,
        categoryId: q.categoryId || null,
        analysis: q.analysis || '',
        difficulty: q.difficulty || 1,
        tags: q.tags || []
      });
      success++;
    } catch (err) {
      console.error('导入题目失败:', err);
      failed++;
    }
  }
  
  return { success, failed };
}

function downloadConvertedJson() {
  if (!ConvertState.convertedData) {
    toast('没有可下载的数据', 'error');
    return;
  }
  
  const blob = new Blob([JSON.stringify(ConvertState.convertedData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `converted_questions_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('文件已下载', 'success');
}

function copyConvertedJson() {
  if (!ConvertState.convertedData) {
    toast('没有可复制的数据', 'error');
    return;
  }
  
  const output = $('#convertOutput');
  output.select();
  document.execCommand('copy');
  document.getSelection().removeAllRanges();
  toast('已复制到剪贴板', 'success');
}

// ============ 启动 ============
document.addEventListener('DOMContentLoaded', init);