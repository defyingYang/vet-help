// 「AI」這一層集中在這個檔案。
// 初版：全部在瀏覽器內用規則與影像特徵計算，沒有呼叫任何 AI 模型。
// 之後要接真正的模型，只要改寫 AI.tidy / AI.search / AI.recommend / AI.draft，畫面不必動。
const AI = (() => {
  // 同一件事的不同說法
  const CONCEPTS = {
    '咳嗽': ['咳'],
    '呼吸變快或喘': ['喘', '呼吸比平常快', '呼吸快', '呼吸急促', '張口呼吸'],
    '食慾變差': ['食慾變差', '食慾下降', '不太吃', '不吃', '吃很少', '沒食慾'],
    '體重下降': ['變瘦', '越來越瘦', '消瘦', '體重下降', '體重減輕'],
    '精神變差': ['精神變差', '沒精神', '精神不好', '嗜睡', '容易累', '懶懶的'],
    '圓形陰影': ['圓形陰影', '圓形', '小圓點', '圓點', '白點', '白白一塊', '一塊白'],
    '模糊白影': ['一片白', '模糊', '整片白', '霧霧'],
    '發燒': ['發燒', '體溫偏高', '發熱'],
    '貧血': ['貧血', '牙齦變白', '牙齦蒼白', '黏膜蒼白', '紅血球偏低', '血容比偏低'],
    '血小板偏低': ['血小板偏低', '血小板低', '血小板減少'],
    '腎指數偏高': ['腎指數偏高', '腎指數高'],
    '低血鉀': ['低血鉀', '血鉀低', '血鉀偏低'],
    '高血壓': ['高血壓', '血壓高'],
    '單一肺結節': ['肺結節', '單一結節'],
    '感染反覆': ['感染一直復發', '反覆感染'],
    '無力': ['無力', '沒力'],
    '肝指數偏高': ['肝指數偏高', '肝指數高'],
    '多喝多尿': ['喝很多水', '喝水變多', '多喝', '一直喝水', '多尿'],
    '搔癢': ['搔癢', '癢', '抓癢', '一直抓', '皮膚癢', '一直舔'],
    '脫毛': ['脫毛', '掉毛', '禿'],
    '抽搐': ['抽搐', '癲癇'],
    '共濟失調（走路不穩）': ['共濟失調', '走路不穩', '站不穩'],
    '頭部傾斜': ['頭部傾斜', '頭歪', '歪頭'],
    '眼球震顫': ['眼球震顫', '眼震', '眼球晃動'],
    '跛行': ['跛'],
    '受傷': ['撞', '車禍', '跌', '受傷'],
    '健康檢查發現': ['健康檢查', '健檢', '沒有不舒服', '沒有症狀', '無症狀']
  };
  const NEG = /(沒有|沒|無|不會|未)$/;
  function concepts(text = '') {
    const out = [];
    for (const [name, words] of Object.entries(CONCEPTS)) {
      const hit = words.some(w => {
        for (let i = text.indexOf(w); i >= 0; i = text.indexOf(w, i + 1)) {
          if (!NEG.test(text.slice(0, i))) return true;
        }
        return false;
      });
      if (hit) out.push(name);
    }
    return out;
  }

  // 檢查與處置裡的關鍵發現。只列「有」的說法，陰性結果不會被當成有
  const FINDINGS = {
    '骨髓抽吸無法判讀': ['骨髓抽吸'], '脾臟腫大': ['脾臟輕度腫大', '脾臟腫大'], '類固醇減量就復發': ['減量就復發', '減量到'], '類固醇效果不好': ['類固醇兩週'],
    '抗生素無效': ['抗生素四週', '抗生素三週', '多西環素三週', '克林達黴素兩週'], '單一肺結節': ['單一肺結節', '單一結節'], '抽吸無法判讀': ['結節，抽吸無法判讀', '兩次抽吸無法判讀', '細針抽吸一次', '導引抽吸兩次'],
    '低血鉀': ['低血鉀'], '高血壓': ['高血壓'], '腎上腺結節': ['腎上腺結節'], '感染反覆': ['感染一直復發'], '抗藥性細菌': ['抗藥性'], 'MRI 有顯影病灶': ['顯影病灶'], '腦脊髓液異常': ['蛋白升高'], '嗜酸性球發炎': ['嗜酸性球為主', '嗜酸性球與']
  };
  const FULL = c => [c.symptoms, c.exam, c.tests, c.tried].filter(Boolean).join('\n');
  // 檢驗數值和病況用語對在一起，搜尋時「貧血」才找得到血容比偏低的病例
  const LABWORD = { '貧血': ['HCT偏低', 'PCV偏低', 'RBC偏低', 'HGB偏低'], '血小板偏低': ['PLT偏低'], '白血球偏低': ['WBC偏低'], '低血鉀': ['K偏低'], '腎指數偏高': ['BUN偏高', 'CREA偏高', 'SDMA偏高'], '肝指數偏高': ['ALT偏高'], '嗜酸性球偏高': ['EOS偏高'], '血鈣偏高': ['CA偏高'] };
  const labWords = c => { const f = (c.labs || []).map(r => r.code + Report.flag(r)); return Object.keys(LABWORD).filter(k => LABWORD[k].some(x => f.includes(x))); };
  const signs = c => { const t = FULL(c); return [...new Set([...concepts(c.symptoms || ''), ...labWords(c), ...Object.keys(FINDINGS).filter(k => FINDINGS[k].some(w => t.includes(w)))])]; };

  // 遮住個人資料
  function mask(text = '') {
    return text
      .replace(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/g, '［電話已遮住］')
      .replace(/0\d{1,2}[-\s]\d{3,4}[-\s]?\d{4}/g, '［電話已遮住］')
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '［信箱已遮住］')
      .replace(/((?:飼主|主人)(?:姓名)?[：:\s]*)(?!說|表示|同意|觀察|發現|提到)[\u4e00-\u9fff]{2,3}(?=先生|小姐|女士|[，。、\s]|$)/g, '$1［姓名已遮住］')
      .replace(/[\u4e00-\u9fff]{2,3}[市縣][\u4e00-\u9fff]{1,4}[區鄉鎮市][\u4e00-\u9fff\d]*?\d+號/g, '［地址已遮住］');
  }

  // 整理病例：遮住個資、統一格式、檢查缺漏
  const TEXTS = ['symptoms', 'history', 'exam', 'tests', 'tried', 'ruled', 'question', 'duration', 'breed'];
  // 皮膚、眼、牙的照片不是 X 光，不拿來比對圈選位置
  const isFilm = c => !!c.img && !['皮膚科', '眼科', '牙科'].includes(c.kind);
  function tidy(c) {
    const t = { ...c, labs: (c.labs || []).filter(r => r.code && r.value !== '') };
    for (const k of TEXTS) t[k] = mask((c[k] || '').trim());
    t.masked = TEXTS.some(k => t[k] !== (c[k] || '').trim());
    t.meds = (c.meds || []).filter(r => r.name).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, mask(v || '')])));
    t.tags = signs(t);
    const miss = [], film = isFilm(c);
    if (c.kind === '影像診斷科' && !c.img) miss.push('要判讀的影像');
    else if (film && !c.mark) miss.push('在影像上圈出想問的地方');
    if (!c.weight) miss.push('最近一次體重');
    if (!t.duration) miss.push('持續多久');
    if (!t.history) miss.push('病史與用藥');
    if (!t.exam) miss.push('理學檢查');
    if (!t.labs.length) t.files?.length || miss.push('檢驗報告：拍照上傳就可以');
    else if (t.labs.some(r => !r.lo || !r.hi)) miss.push('部分檢驗項目的參考範圍');
    if (!t.tests) miss.push('其他檢查與結果');
    if (!t.tried) miss.push('試過的處置與反應');
    if (t.tried && !t.meds.length) miss.push('用藥明細：藥名、劑量、頻率、用了多久');
    if (!t.ruled) miss.push('已經排除的可能');
    if (t.tags.includes('貧血') && !t.files?.some(f => f.img) && !t.labs.some(r => r.code === 'RETIC')) miss.push('網狀紅血球（RETIC）');
    if (c.kind === '皮膚科' && !c.img) miss.push('患部照片');
    if (film && c.img && !/VD|DV|正位|三視角|兩個角度/.test(t.tests)) miss.push('其他角度的 X 光片（對側側位，或 VD／DV 正位）');
    t.missing = miss;
    return t;
  }

  // 影像特徵：圈選處的位置、大小、比周圍亮多少
  const cache = new Map();
  function features(src, mark) {
    if (!src || !mark) return Promise.resolve(null);
    const key = `${src.length}:${src.slice(-60)}:${mark.x},${mark.y},${mark.r}`;
    if (!cache.has(key)) cache.set(key, new Promise((ok, no) => {
      const im = new Image();
      im.onerror = () => no(new Error('影像無法讀取'));
      im.onload = () => {
        const W = 300, H = Math.max(1, Math.round(W * im.height / im.width));
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H);
        const d = g.getImageData(0, 0, W, H).data, cx = mark.x * W, cy = mark.y * H, r = mark.r * W;
        let a = 0, an = 0, b = 0, bn = 0;
        for (let y = Math.max(0, Math.floor(cy - r * 1.5)); y < Math.min(H, cy + r * 1.5); y++)
          for (let x = Math.max(0, Math.floor(cx - r * 1.5)); x < Math.min(W, cx + r * 1.5); x++) {
            const q = Math.hypot(x - cx, y - cy) / r, v = d[(y * W + x) * 4];
            if (q < .45) { a += v; an++; } else if (q > .95 && q < 1.4) { b += v; bn++; }
          }
        ok({ x: mark.x, y: mark.y * H / W, r: mark.r, contrast: an && bn ? (a / an - b / bn) / 255 : 0 });
      };
      im.src = src;
    }));
    return cache.get(key);
  }
  const near = (d, s) => Math.exp(-((d / s) ** 2));
  const overlap = (a, b) => { const u = new Set([...a, ...b]); return u.size ? a.filter(x => b.includes(x)).length / u.size : 0; };

  const dice = (a, b) => a.length + b.length ? 2 * a.filter(x => b.includes(x)).length / (a.length + b.length) : 0;

  async function compare(q, c) {
    const film = isFilm(q) && isFilm(c) && q.mark && c.mark; // 兩邊都有圈出位置才比影像
    const [f, g] = film ? await Promise.all([features(q.img, q.mark), features(c.img, c.mark)]) : [];
    const qt = signs(q), ct = signs(c);
    const shared = qt.filter(x => ct.includes(x));
    const age = near((q.age || 0) - c.age, 4);
    const text = .5 * dice(qt, ct) + .15 * age + .2 * (q.species === c.species ? 1 : 0) + .15 * (q.kind === c.kind ? 1 : 0);
    const like = [], diff = [];
    let score = shared.length ? text : 0; // 沒有共同狀況就不算相似
    if (f && g) {
      const pos = near(Math.hypot(f.x - g.x, f.y - g.y), .16), size = near(Math.log(f.r / g.r), .6), con = near(f.contrast - g.contrast, .18);
      score = .62 * (.55 * pos + .25 * size + .2 * con) + .38 * text;
      (pos > .8 ? like : pos < .45 ? diff : []).push('陰影的位置');
      (size > .8 ? like : size < .6 ? diff : []).push('陰影的大小');
      if (con < .6) diff.push(g.contrast < f.contrast ? '那一例較模糊' : '那一例較清楚');
    }
    shared.forEach(s => like.push(s));
    if (q.species !== c.species) diff.push(`那一例是${c.species}`);
    else if (age > .75) like.push('年齡相近');
    ct.filter(x => !qt.includes(x)).slice(0, 2).forEach(s => diff.push(`那一例${s === '健康檢查發現' ? '是健康檢查時發現' : '還有' + s}`));
    return { c, score, like, diff, level: score >= .7 ? '高' : score >= .5 ? '中' : '低' };
  }
  async function search(q, library, n = 3) {
    const all = await Promise.all(library.filter(c => c.id !== q.id).map(c => compare(q, c)));
    return all.sort((a, b) => b.score - a.score).filter(r => r.level !== '低').slice(0, n);
  }

  // 用文字找病例：先看意思，再看字面
  function searchText(text, library) {
    text = text.trim(); const want = concepts(text);
    if (!text) return { want, hits: library };
    const words = text.split(/[\s，、,]+/).filter(Boolean);
    const hits = library.map(c => {
      const body = [c.kind, c.species, c.symptoms, c.history, c.exam, c.tests, c.tried, c.question, c.action, c.result, c.learn].join('，');
      const have = [...concepts(c.symptoms), ...signs(c)];
      return { c, s: want.filter(w => have.includes(w)).length * 2 + words.filter(w => body.includes(w)).length };
    }).filter(h => h.s > 0).sort((a, b) => b.s - a.s).map(h => h.c);
    return { want, hits };
  }

  // 通知誰：只看有沒有進修這一科
  const recommend = (q, vets, library, me) => vets.filter(v => v.id !== me && v.skills.includes(q.kind)).map(v => ({ v, why: [`進修科別：${v.skills.join('、')}`] }));

  // 找文獻：把病例關鍵字換成英文，到 PubMed 搜尋。排前面的比較專一，優先使用
  const EN = { '腎上腺結節': 'adrenal gland neoplasms', '低血鉀': 'hypokalemia', '骨髓抽吸無法判讀': 'bone marrow', '單一肺結節': 'lung neoplasms', '感染反覆': 'pyoderma', '頭部傾斜': 'vestibular diseases', '抽搐': 'epilepsy', '血鈣偏高': 'hypercalcemia', '嗜酸性球發炎': 'eosinophilia', '嗜酸性球偏高': 'eosinophilia', '血小板偏低': 'thrombocytopenia', '貧血': 'anemia', '搔癢': 'pruritus', '高血壓': 'hypertension', '腦脊髓液異常': 'cerebrospinal fluid', 'MRI 有顯影病灶': 'magnetic resonance imaging', '共濟失調（走路不穩）': 'ataxia', '脫毛': 'alopecia', '跛行': 'lameness', '呼吸變快或喘': 'dyspnea', '咳嗽': 'cough', '腎指數偏高': 'chronic kidney disease', '肝指數偏高': 'liver diseases', '抗藥性細菌': 'drug resistance', '多喝多尿': 'polyuria', '發燒': 'fever', '體重下降': 'weight loss' };
  const NCBI = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
  async function papers(c, n = 5) {
    const has = signs(c), words = [...new Set(Object.keys(EN).filter(k => has.includes(k)).map(k => EN[k]))].slice(0, 3);
    const term = ws => [c.species === '貓' ? 'cats[mh]' : 'dogs[mh]', 'veterinary[sh]', '"last 10 years"[dp]', ...ws].join(' AND ');
    const url = ws => 'https://pubmed.ncbi.nlm.nih.gov/?term=' + encodeURIComponent(term(ws));
    const get = async (p, q) => { const r = await fetch(NCBI + p + '?' + new URLSearchParams({ db: 'pubmed', retmode: 'json', ...q }), { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
    let ws = words, ids = [], count = 0;
    if (!words.length) return { words, list: [], count, url: url(words) };
    try {
      for (; ws.length; ws = ws.slice(0, -1)) { // 太少就少放一個關鍵字再找
        const r = (await get('esearch.fcgi', { retmax: n, sort: 'relevance', term: term(ws) })).esearchresult; ids = r.idlist || []; count = +r.count || 0;
        if (ids.length >= 3 || ws.length === 1) break; await new Promise(r => setTimeout(r, 400));
      }
      if (!ids.length) return { words: ws, list: [], count, url: url(ws) };
      const s = (await get('esummary.fcgi', { id: ids.join() })).result, txt = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent;
      return { words: ws, count, url: url(ws), list: ids.filter(i => s[i]?.title).map(i => ({ title: txt(s[i].title), journal: s[i].source, year: (s[i].pubdate || '').slice(0, 4), url: `https://pubmed.ncbi.nlm.nih.gov/${i}/` })) };
    } catch { return { words: ws, list: [], count: 0, error: true, url: url(ws) }; }
  }

  // 結案草稿：只整理討論中出現過的內容，並標明是誰說的
  function draft(post, nameOf) {
    return { learn: post.replies.filter(r => r.by !== post.vet && r.type !== 'ask').map(r => `${nameOf(r.by)}：${[r.text, r.next && `下一步：${r.next}`, r.risk && `注意：${r.risk}`].filter(Boolean).join(' ')}`).join('\n') };
  }
  return { concepts, signs, mask, tidy, search, searchText, recommend, papers, draft };
})();
