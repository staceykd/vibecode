const DB_NAME = 'QuizApp';
const DB_VERSION = 1;
const STORES = {
  CATEGORIES: 'categories',
  QUESTIONS: 'questions',
  EXAMS: 'exams',
  RECORDS: 'records'
};

let dbInstance = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (dbInstance) { resolve(dbInstance); return; }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => { dbInstance = request.result; resolve(dbInstance); };
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORES.CATEGORIES)) {
        const store = db.createObjectStore(STORES.CATEGORIES, { keyPath: 'id', autoIncrement: true });
        store.createIndex('name', 'name', { unique: false });
        store.createIndex('parentId', 'parentId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.QUESTIONS)) {
        const store = db.createObjectStore(STORES.QUESTIONS, { keyPath: 'id', autoIncrement: true });
        store.createIndex('type', 'type', { unique: false });
        store.createIndex('categoryId', 'categoryId', { unique: false });
        store.createIndex('difficulty', 'difficulty', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.EXAMS)) {
        const store = db.createObjectStore(STORES.EXAMS, { keyPath: 'id', autoIncrement: true });
        store.createIndex('categoryId', 'categoryId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.RECORDS)) {
        const store = db.createObjectStore(STORES.RECORDS, { keyPath: 'id', autoIncrement: true });
        store.createIndex('examId', 'examId', { unique: false });
      }
    };
  });
}

function getStore(storeName, mode = 'readonly') {
  return openDB().then(db => {
    const tx = db.transaction(storeName, mode);
    return tx.objectStore(storeName);
  });
}

function getAll(storeName) {
  return getStore(storeName).then(store => new Promise((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  }));
}

function getById(storeName, id) {
  return getStore(storeName).then(store => new Promise((resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  }));
}

function addItem(storeName, item) {
  return getStore(storeName, 'readwrite').then(store => new Promise((resolve, reject) => {
    const request = store.add(item);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function putItem(storeName, item) {
  return getStore(storeName, 'readwrite').then(store => new Promise((resolve, reject) => {
    const request = store.put(item);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function deleteItem(storeName, id) {
  return getStore(storeName, 'readwrite').then(store => new Promise((resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }));
}

function deleteManyItems(storeName, ids) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    ids.forEach(id => store.delete(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}

function clearStore(storeName) {
  return getStore(storeName, 'readwrite').then(store => new Promise((resolve, reject) => {
    const request = store.clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  }));
}

function count(storeName) {
  return getStore(storeName).then(store => new Promise((resolve, reject) => {
    const request = store.count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function queryByIndex(storeName, indexName, value) {
  return getStore(storeName).then(store => {
    const index = store.index(indexName);
    return new Promise((resolve, reject) => {
      const request = index.getAll(value);
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  });
}

function paginate(storeName, page, pageSize, filters = {}) {
  return getAll(storeName).then(items => {
    let result = items;
    if (filters.categoryId) {
      result = result.filter(i => i.categoryId === filters.categoryId);
    }
    if (filters.type) {
      result = result.filter(i => i.type === filters.type);
    }
    if (filters.search) {
      const s = filters.search.toLowerCase();
      result = result.filter(i => (i.content || '').toLowerCase().includes(s));
    }
    const total = result.length;
    const start = (page - 1) * pageSize;
    result = result.slice(start, start + pageSize);
    return { data: result, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  });
}

window.DB = {
  openDB,
  STORES,
  categories: {
    all: () => getAll(STORES.CATEGORIES),
    get: (id) => getById(STORES.CATEGORIES, id),
    add: (item) => addItem(STORES.CATEGORIES, { ...item, createdAt: Date.now() }),
    create: (item) => addItem(STORES.CATEGORIES, { ...item, createdAt: Date.now() }),
    update: (item) => putItem(STORES.CATEGORIES, item),
    delete: (id) => deleteItem(STORES.CATEGORIES, id),
    byParent: (parentId) => queryByIndex(STORES.CATEGORIES, 'parentId', parentId || 0),
    findByName: async (name) => {
      const all = await getAll(STORES.CATEGORIES);
      return all.find(c => c.name === name) || null;
    }
  },
  questions: {
    all: () => getAll(STORES.QUESTIONS),
    get: (id) => getById(STORES.QUESTIONS, id),
    add: (item) => addItem(STORES.QUESTIONS, { ...item, createdAt: Date.now() }),
    create: (item) => addItem(STORES.QUESTIONS, { ...item, createdAt: Date.now() }),
    update: (item) => putItem(STORES.QUESTIONS, item),
    delete: (id) => deleteItem(STORES.QUESTIONS, id),
    deleteMany: (ids) => deleteManyItems(STORES.QUESTIONS, ids),
    byCategory: (catId) => queryByIndex(STORES.QUESTIONS, 'categoryId', catId),
    byType: (type) => queryByIndex(STORES.QUESTIONS, 'type', type),
    count: () => count(STORES.QUESTIONS),
    paginate: (page, pageSize, filters) => paginate(STORES.QUESTIONS, page, pageSize, filters)
  },
  exams: {
    all: () => getAll(STORES.EXAMS),
    get: (id) => getById(STORES.EXAMS, id),
    add: (item) => addItem(STORES.EXAMS, { ...item, createdAt: Date.now() }),
    update: (item) => putItem(STORES.EXAMS, item),
    delete: (id) => deleteItem(STORES.EXAMS, id)
  },
  records: {
    all: () => getAll(STORES.RECORDS),
    get: (id) => getById(STORES.RECORDS, id),
    add: (item) => addItem(STORES.RECORDS, { ...item, createdAt: Date.now() }),
    byExam: (examId) => queryByIndex(STORES.RECORDS, 'examId', examId),
    delete: (id) => deleteItem(STORES.RECORDS, id)
  },
  utils: {
    clearAll: () => Promise.all([
      clearStore(STORES.CATEGORIES),
      clearStore(STORES.QUESTIONS),
      clearStore(STORES.EXAMS),
      clearStore(STORES.RECORDS)
    ]),
    exportAll: async () => ({
      categories: await getAll(STORES.CATEGORIES),
      questions: await getAll(STORES.QUESTIONS),
      exams: await getAll(STORES.EXAMS),
      records: await getAll(STORES.RECORDS)
    }),
    importAll: async (data) => {
      for (const cat of (data.categories || [])) { await addItem(STORES.CATEGORIES, cat); }
      for (const q of (data.questions || [])) { await addItem(STORES.QUESTIONS, q); }
      for (const e of (data.exams || [])) { await addItem(STORES.EXAMS, e); }
      for (const r of (data.records || [])) { await addItem(STORES.RECORDS, r); }
    }
  }
};