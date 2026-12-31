// 報告照片存在這台電腦瀏覽器的 IndexedDB（空間比 localStorage 大），不會上傳
const Store = (() => {
  const mem = new Map(); let db;
  const open = () => db || (db = new Promise((ok, no) => { const r = indexedDB.open('vet-help-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('img', mode), q = f(t.objectStore('img')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
  return {
    put: async (k, v) => { mem.set(k, v); await run('readwrite', s => s.put(v, k)); },
    get: async k => mem.get(k) || run('readonly', s => s.get(k)).then(v => { if (v) mem.set(k, v); return v; }).catch(() => undefined),
    del: async k => { mem.delete(k); await run('readwrite', s => s.delete(k)).catch(() => {}); },
    clear: async () => { mem.clear(); await run('readwrite', s => s.clear()).catch(() => {}); }
  };
})();
