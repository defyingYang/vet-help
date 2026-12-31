// 讀紙本報告：有把握的數字才抄下來，沒把握的不填、請看照片。不解讀病情。
// 用 Tesseract.js 在這台電腦的瀏覽器裡執行，報告照片不會上傳到任何地方。
// 之後要改用多模態 AI，只要改寫 Report.read，回傳同樣格式即可。
const Report = (() => {
  const TYPES = ['血球計數', '生化', '快篩', '特殊檢驗', '細菌培養與藥敏', '影像與其他', '參考表'];
  const HEM = { RBC: '紅血球', HCT: '血容比', PCV: '血容比', HGB: '血紅素', MCV: '平均紅血球體積', MCH: '平均紅血球血紅素量', MCHC: '平均血紅素濃度', RDW: '紅血球分布寬度', RETIC: '網狀紅血球', 'RETIC-HGB': '網狀紅血球血紅素', WBC: '白血球', NEU: '嗜中性球', LYM: '淋巴球', MONO: '單核球', EOS: '嗜酸性球', BASO: '嗜鹼性球', 'RETIC%': '網狀紅血球百分比', 'NEU%': '嗜中性球百分比', 'LYM%': '淋巴球百分比', 'MONO%': '單核球百分比', 'EOS%': '嗜酸性球百分比', 'BASO%': '嗜鹼性球百分比', PLT: '血小板', MPV: '平均血小板體積', PDW: '血小板分布寬度', PCT: '血小板容積比' };
  const CHEM = { GLU: '血糖', SDMA: '對稱二甲基精胺酸', CREA: '肌酸酐', BUN: '尿素氮', PHOS: '磷', CA: '鈣', TP: '總蛋白', ALB: '白蛋白', GLOB: '球蛋白', ALT: '丙胺酸轉胺酶', AST: '天門冬胺酸轉胺酶', ALP: '鹼性磷酸酶（ALKP）', GGT: '麩胺轉酸酶', TBIL: '總膽紅素', CHOL: '膽固醇', TRIG: '三酸甘油酯', AMYL: '澱粉酶', LIPA: '脂肪酶', NA: '鈉', K: '鉀', CL: '氯', MG: '鎂', CK: '肌酸激酶', LDH: '乳酸脫氫酶', NH3: '氨' };
  const SPEC = { SAA: '血清澱粉樣蛋白 A', CRP: 'C 反應蛋白', 'NT-PROBNP': 'N 端腦利鈉肽前體', T4: '甲狀腺素', CORT: '皮質醇', PL: '胰臟脂肪酶', FRU: '果糖胺' };
  const QUICK = { 'FIV AB': '貓愛滋抗體', 'FELV AG': '貓白血病抗原', 'FHW AB': '貓心絲蟲抗體', 'CHW AG': '犬心絲蟲抗原', 'FPV AG': '貓瘟抗原', 'CPV AG': '犬小病毒抗原', 'CDV AG': '犬瘟熱抗原', 'FCOV AB': '貓冠狀病毒抗體' };
  const NAMES = { ...HEM, ...CHEM, ...SPEC, ...QUICK };
  const ALIAS = { HB: 'HGB', HEMATOCRIT: 'HCT', HOT: 'HCT', ROW: 'RDW', RET: 'RETIC', RETICS: 'RETIC', NEUT: 'NEU', LYMPH: 'LYM', PLATELET: 'PLT', UREA: 'BUN', CRE: 'CREA', CREAT: 'CREA', CREATININE: 'CREA', IP: 'PHOS', GPT: 'ALT', SGPT: 'ALT', GOT: 'AST', SGOT: 'AST', ALKP: 'ALP', TBILI: 'TBIL', GLUCOSE: 'GLU', GLOBULIN: 'GLOB', ALBUMIN: 'ALB', CPK: 'CK', TT4: 'T4', FSAA: 'SAA', RETICHGB: 'RETIC-HGB', NTPROBNP: 'NT-PROBNP', CORTISOL: 'CORT' };
  const num = s => { const n = parseFloat(String(s ?? '').replace(/[<>,\s]/g, '')); return Number.isFinite(n) ? n : null; };
  const code = s => {
    const u = String(s).toUpperCase().trim(); if (NAMES[u]) return u;
    const pct = /^[^A-Z0-9]*[%®¥][^A-Z0-9]*/.test(u) || /%$/.test(u), k = u.replace(/[^A-Z0-9]/g, '');
    const id = NAMES[k] ? k : ALIAS[k] || ''; return pct ? (NAMES[id + '%'] ? id + '%' : '') : id;
  };
  const group = c => HEM[c] ? '血球計數' : CHEM[c] ? '生化' : QUICK[c] ? '快篩' : '特殊檢驗';
  // 高低只和報告自己印的參考範圍比，不套用固定標準。範圍可以只有一邊，例如「< 5」
  const flag = r => {
    const v = num(r.value), lo = num(r.lo), hi = num(r.hi); if (v == null || (lo == null && hi == null)) return '';
    if (lo == null) return v >= hi ? '偏高' : '範圍內'; if (hi == null) return v <= lo ? '偏低' : '範圍內';
    return v < lo ? '偏低' : v > hi ? '偏高' : '範圍內';
  };

  /* ---------- 一行一行看懂 ---------- */
  const fixNum = s => { s = String(s).replace(',', '.'); return /^0\d+$/.test(s) ? '0.' + s.slice(1) : s; }; // 「08」一定是漏了小數點的 0.8
  const N = String.raw`\d+(?:[.,]\d+)?`, RANGE = new RegExp(`(${N})\\s*[-–—~]+\\s*(${N})`), VALUE = new RegExp(`(?:^|[\\s*“"'])([<>]?\\s*${N})(?=\\s|[a-zA-Zµμ%(]|$)`, 'g');
  const UNIT = [[/^k?[uµμ]?g\s*\/?\s*d[lL1I]/i, null], [/m\s?g\/d/i, 'mg/dL'], [/[uµμpjJ]+[gq]o?\/d/i, 'µg/dL'], [/[uµμpjJ]+[gq]o?\/m/i, 'µg/mL'], [/\bg\/d/i, 'g/dL'], [/mmol\/?k/i, 'mmol/kg'], [/mmo[l1I]/i, 'mmol/L'], [/pmo/i, 'pmol/L'], [/\bK[\/hiulLµAK]{1,4}/, 'K/µL'], [/\bM[\/hiulLµAKI]{1,4}/, 'M/µL'], [/\bU\/?A?L|\bUL\b/, 'U/L'], [/\bpg\b|\dpg\b/, 'pg'], [/f[lL1I]\b/, 'fL'], [/%/, '%']];
  const STD = { RBC: 'M/µL', HCT: '%', PCV: '%', HGB: 'g/dL', MCV: 'fL', MCH: 'pg', MCHC: 'g/dL', RDW: '%', RETIC: 'K/µL', 'RETIC-HGB': 'pg', WBC: 'K/µL', NEU: 'K/µL', LYM: 'K/µL', MONO: 'K/µL', EOS: 'K/µL', BASO: 'K/µL', PLT: 'K/µL', MPV: 'fL' };
  const unitOf = t => { for (const [re, u] of UNIT) if (u && re.test(t)) return u; return ''; };
  const DECIMAL = ['RBC', 'HGB', 'HCT', 'MCV', 'MCH', 'MCHC', 'RDW', 'RETIC', 'RETIC-HGB', 'WBC', 'NEU', 'LYM', 'MONO', 'EOS', 'BASO', 'MPV', 'PCT', 'CREA', 'TBIL', 'TP', 'ALB', 'GLOB', 'K', 'CA', 'PHOS', 'T4', 'SAA', 'RETIC%', 'NEU%', 'LYM%', 'MONO%', 'EOS%', 'BASO%']; // 通常有小數點，沒讀到就請人核對
  const bare = s => /^[\s|\[\]{}<¢*°.,:;'"“”‘’`_=\-—一©®»«]*$/.test(s);

  function dist(a, b) { const p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { let q = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, q + (a[i - 1] !== b[j - 1])); q = t; } } return p[b.length]; }
  function findCode(text) {
    const par = text.match(/[（(]\s*([%A-Za-z][A-Za-z0-9%\-]{0,9})\s*[)）]/); // 「血糖 (GLU)」
    if (par && code(par[1])) return { id: code(par[1]), end: par.index + par[0].length, only: bare(text.slice(0, par.index).replace(/[\u4e00-\u9fff&]/g, '')) && !/\d/.test(text.slice(par.index + par[0].length)) };
    const tk = [...text.matchAll(/\S+/g)].slice(0, 4);
    for (const m of tk) {
      const near = m[0].toUpperCase().replace(/[^A-Z]/g, '');
      if (near.length >= 4 && !code(m[0]) && !/\//.test(m[0])) { const c = ['RETIC', 'MONO', 'BASO', 'GLOB', 'CREA', 'MCHC', 'SDMA', 'PHOS', 'TBIL', 'CHOL', 'AMYL'].filter(x => dist(x, near) === 1); if (c.length === 1) return { id: c[0], end: m.index + m[0].length, guess: true }; }
      if (/\d/.test(m[0]) && !/^(NH3|T4|TT4)$/i.test(m[0])) break;
      if (/\w\/\w/.test(m[0])) return null; // BUN/CREA 之類的比值不是單一項目
      const id = code(m[0]); if (!id) continue;
      if (id.length <= 2 && !bare(text.slice(0, m.index))) continue;
      return { id, end: m.index + m[0].length };
    }
    return null;
  }
  function numbers(rest, loose) {
    const rg = rest.match(RANGE) || (loose && rest.match(new RegExp(`(?<=[a-zA-Z%µ].*\\s)(${N})\\s+(${N})\\s*\\D*$`))), one = !rg && rest.match(/[<＜]\s*(\d+(?:\.\d+)?)\s*[)）]?\s*$/);
    let val = null; VALUE.lastIndex = 0;
    // 只取第一個數字：右邊那一欄是「前次數值」，不能當成這次的結果
    for (const m of rest.matchAll(VALUE)) { const at = m.index + m[0].indexOf(m[1]); if (rg && at >= rg.index) break; if (one && at >= one.index) break; val = { t: m[1].replace(/\s/g, ''), at, end: at + m[1].length }; break; }
    if (!val) return null;
    const mid = rest.slice(val.end, rg ? rg.index : one ? one.index : val.end + 12);
    return { value: fixNum(val.t.replace(/^([<>])?/, '$1')), unit: unitOf(mid), lo: rg ? fixNum(rg[1]) : '', hi: rg ? fixNum(rg[2]) : one ? one[1] : '', star: /[*“]/.test(rest.slice(0, val.at)) };
  }
  function parse(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const { text, conf = 100, box } = lines[i], f = findCode(text); let id = f?.id, rest = f ? text.slice(f.end) : '';
      if (f?.only) continue; // 換行印在下一列的「(MCV)」，由上一列處理
      const next = [1, 2].map(k => lines[i + k]).filter((l, k, a) => l && (!k || !/\d/.test(a[0]?.text || ''))).map(l => findCode(l.text)).find(x => x?.only);
      if (!id && next?.only) { id = next.id; rest = text; }
      if (!id && /^\D{0,14}血球\s*\d/.test(text) && !/測試/.test(text)) { id = /^\W*紅/.test(text) ? 'RBC' : /^\W*白/.test(text) ? 'WBC' : ''; rest = text; }
      const q = id && QUICK[id]; if (q) continue;
      const n = (id || RANGE.test(text)) && numbers(id ? rest : text.replace(/^\D+/, ' ')); if (!n) continue;
      if (!id && (!n.unit || !n.lo || /[年月日:]/.test(text))) continue; // 名稱沒讀到但數值完整：留著請人補名稱
      if (n.unit === '' && !n.lo && !n.hi) continue;
      if (!n.unit && STD[id]) n.unit = STD[id];
      const v = num(n.value), lo = num(n.lo), hi = num(n.hi), r = { code: id || '', value: n.value, unit: n.unit, lo: n.lo, hi: n.hi, check: false, box };
      const ratioItem = /%$/.test(id || '');
      r.check = !id || !!f?.guess || conf < 60 || (!ratioItem && !n.hi) || !n.unit || (lo != null && lo > hi) || (hi > 0 && v > hi * 8) || (DECIMAL.includes(id) && !n.value.includes('.')) || ((n.lo + n.hi).includes('.') && !(n.lo.includes('.') && n.hi.includes('.'))) || (DECIMAL.includes(id) && !ratioItem && n.hi && !n.hi.includes('.')) && id !== 'PLT';
      if (!id || !out.some(o => o.code === id)) out.push(r);
    }
    return out;
  }
  // 血球數值之間有固定的算式關係。對不起來就代表有一格抄錯，全部請人核對。這是檢查抄寫，不是解讀病情
  function verify(rows) {
    const g = c => rows.find(r => r.code === c), v = c => num(g(c)?.value);
    const test = (codes, calc, got, tol, abs = 0) => { if (codes.some(c => v(c) == null)) return false; const e = Math.abs(calc() - v(got)); if (e > Math.max(abs, Math.abs(v(got)) * tol)) { codes.forEach(c => { g(c).check = true; }); return false; } return true; };
    const ok = new Set(), T = (codes, ...a) => test(codes, ...a) && codes.forEach(c => ok.add(c));
    T(['RBC', 'MCV', 'HCT'], () => v('RBC') * v('MCV') / 10, 'HCT', .015); T(['HGB', 'RBC', 'MCH'], () => v('HGB') / v('RBC') * 10, 'MCH', .015); T(['HGB', 'HCT', 'MCHC'], () => v('HGB') / v('HCT') * 100, 'MCHC', .015);
    // 百分比本身漏了小數點就不能拿來驗算
    const dot = c => /\./.test(g(c)?.value || '');
    for (const c of ['NEU', 'LYM', 'MONO', 'EOS', 'BASO']) if (dot(c + '%') && dot(c) && dot('WBC')) T(['WBC', c + '%', c], () => v('WBC') * v(c + '%') / 100, c, .02, .02);
    T(['TP', 'ALB', 'GLOB'], () => v('TP') - v('ALB'), 'GLOB', .001, .11);
    return ok;
  }
  function dateOf(text) {
    const t = text.replace(/\s/g, ''), ok = (y, m, d) => y > 2010 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
    const all = [...t.matchAll(/(20\d\d)年(\d{1,2})\??月(\d{1,2})日/g)].map(m => ok(+m[1], +m[2], +m[3])).filter(Boolean); if (all.length) return all.sort().pop();
    for (const m of t.matchAll(/(20\d\d)[\/\-.](\d{1,2})[\/\-.](\d{2})/g)) { const d = ok(+m[1], +m[2], +m[3]); if (d) return d; }
    const roc = t.match(/(?<!\d)(1[0-4]\d)[.\/](\d{1,2})[.\/](\d{1,2})(?!\d)/); return roc ? ok(+roc[1] + 1911, +roc[2], +roc[3]) : '';
  }
  // 快篩只有陰性、陽性，讀錯影響很大，所以只認出種類，結果請看照片
  const quick = lines => lines.filter(l => /F[I1l]V|Fe[Ll1I]V|FHW|CHW|FPV|CPV|CDV|FCoV/.test(l.text) && /A[bg]/.test(l.text)).length;
  const isCulture = text => /ANTIBIOTIC|Suscep|藥\s*敏|藥\s*物\s*敏\s*感/i.test(text);
  // 兩種動物的參考範圍並列、沒有結果的，是衛教用的對照表
  const isGuide = (text, lines) => /內容及目的|參考區間[（(](狗|貓)/.test(text.replace(/\s/g, '')) || lines.filter(l => (l.text.match(new RegExp(RANGE.source, 'g')) || []).length >= 2).length >= 5;

  /* ---------- 文字辨識工具 ---------- */
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('讀取工具沒有載入')); document.head.append(s); });
  const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  let lib, workers = {};
  const start = (langs, psm) => workers[langs + psm] || (workers[langs + psm] = (async () => {
    await (lib || (lib = Promise.all([script('vendor/tesseract.min.js'), script('vendor/ocr-files.js')])));
    const F = window.OCR_FILES;
    // 核心、語言檔和工作程式併成一份：直接雙擊開啟網頁也能用，而且完全不連網路
    const local = `const TD=${JSON.stringify({ eng: F.eng, chi_tra: F.chi_tra })},net=self.fetch;self.fetch=(u,o)=>{const m=String(u).match(/(eng|chi_tra)\\.traineddata/);return m?Promise.resolve(new Response(Uint8Array.from(atob(TD[m[1]]),c=>c.charCodeAt(0)))):net(u,o)};\n`;
    const url = URL.createObjectURL(new Blob([local, bytes(F.core), '\n', bytes(F.worker)], { type: 'text/javascript' }));
    const w = await Tesseract.createWorker(langs, 1, { workerPath: url, workerBlobURL: false, langPath: 'https://local.invalid', cacheMethod: 'none' });
    await w.setParameters({ tessedit_pageseg_mode: psm, user_defined_dpi: '300' });
    return w;
  })().catch(e => { workers = {}; lib = null; throw e; }));

  const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('圖片打不開')); im.src = src; });
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return [c, c.getContext('2d', { willReadFrequently: true })]; };
  // 去掉陰影：先估出紙張底色，再只留下比底色深的筆畫
  function flatten(im, W) {
    const H = Math.round(W * im.height / im.width), [c, g] = canvas(W, H); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, W, H);
    const w = W >> 3, h = H >> 3, [s, sg] = canvas(w, h); sg.drawImage(c, 0, 0, w, h);
    const p = sg.getImageData(0, 0, w, h), L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = p.data[i * 4] * .3 + p.data[i * 4 + 1] * .59 + p.data[i * 4 + 2] * .11;
    const slide = (a, step, len) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { const q = Math.floor(i / step) % len; let m = 0; for (let k = -4; k <= 4; k++) if (q + k >= 0 && q + k < len) m = Math.max(m, a[i + k * step]); o[i] = m; } return o; };
    const M = slide(slide(L, 1, w), w, h); for (let i = 0; i < M.length; i++) p.data[i * 4] = p.data[i * 4 + 1] = p.data[i * 4 + 2] = M[i]; sg.putImageData(p, 0, 0);
    const [b, bg] = canvas(W, H); bg.imageSmoothingQuality = 'high'; bg.filter = 'blur(30px)'; bg.drawImage(s, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H), e = bg.getImageData(0, 0, W, H).data;
    for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i] * .3 + d.data[i + 1] * .59 + d.data[i + 2] * .11; const k = 160 / Math.max(60, e[i]); d.data[i] = d.data[i + 1] = d.data[i + 2] = 255 - Math.min(255, Math.max(0, e[i] - v) * 1.5 * k); }
    g.putImageData(d, 0, 0); return c;
  }
  // 找出歪斜角度：轉到每一橫列黑白最分明的角度
  function skew(c) {
    const w = 700, h = Math.round(w * c.height / c.width), [, g] = canvas(w, h); g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, pts = [];
    for (let y = h * .1 | 0; y < h * .9; y++) for (let x = w * .12 | 0; x < w * .88; x++) if (d[(y * w + x) * 4] < 150) pts.push(x, y);
    let best = 0, top = -1;
    for (let a = -8; a <= 8; a += .25) { const t = Math.tan(a * Math.PI / 180), n = new Float32Array(h * 2); for (let i = 0; i < pts.length; i += 2) n[Math.round(pts[i + 1] - pts[i] * t + h / 2)]++; let s = 0; for (const v of n) s += v * v; if (s > top) { top = s; best = a; } }
    return { angle: best, score: top };
  }
  function turn(c, a) { const [o, g] = canvas(c.width, c.height); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.translate(o.width / 2, o.height / 2); g.rotate(-a * Math.PI / 180); g.drawImage(c, -o.width / 2, -o.height / 2); return o; }


  // 小數點很淡，文字辨識常會漏掉。直接在影像上找：兩個數字之間，只有底部有墨、上方是空白的地方
  function dotted(word, g) {
    const m = word.text.match(/^(\D?[\d.,]+)([-–—~]+)([\d.,]+\D?)$/); // 「30.3-523」連在一起時，從橫線切開，左右各自找
    if (m && word.symbols) {
      const b = word.bbox, W = b.x1 - b.x0, H = b.y1 - b.y0; if (W < 20 || H < 8) return word.text;
      const d = g.getImageData(b.x0, b.y0, W, H).data, ink = (x, y) => 255 - d[(y * W + x) * 4], runs = []; let run = null;
      for (let x = 0; x < W; x++) { let mid = 0, out = 0; for (let y = 0; y < H; y++) { const v = ink(x, y); if (y > H * .38 && y < H * .82) mid = Math.max(mid, v); else out = Math.max(out, v); } if (mid > 80 && out < 90) { if (!run) runs.push(run = { a: x, b: x }); run.b = x; } else run = null; }
      const dash = runs.filter(q => q.b - q.a >= H * .15 && q.a > W * .15 && q.b < W * .85); if (dash.length !== 1) return word.text;
      const at = m[1].length, sy = word.symbols, L = sy.slice(0, at), R = sy.slice(at + m[2].length);
      return dotted({ text: m[1], symbols: L, bbox: { ...b, x1: b.x0 + dash[0].a } }, g) + '-' + dotted({ text: m[3], symbols: R, bbox: { ...b, x0: b.x0 + dash[0].b + 1 } }, g);
    }
    const sy = word.symbols || [], dg = sy.filter(x => /\d/.test(x.text)); if (dg.length < 2 || /\d[.,]\d/.test(word.text)) return word.text;
    const b = word.bbox, x0 = Math.max(0, b.x0), y0 = Math.max(0, b.y0 - 4), W = b.x1 - x0, H = b.y1 - y0 + 6; if (W < 4 || H < 8) return word.text;
    const d = g.getImageData(x0, y0, W, H).data, ink = (x, y) => 255 - d[(y * W + x) * 4], last = dg[dg.length - 1].bbox.x1 - x0;
    let top = H, bot = 0; for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < last && x < W; x++) if (ink(x, y) > 110) n++; if (n > 1) { top = Math.min(top, y); bot = y; } }
    const h = bot - top; if (h < 8) return word.text;
    const runs = []; let run = null;
    for (let x = 0; x < W; x++) {
      let up = 0, low = 0; for (let y = top; y <= bot; y++) { const v = ink(x, y); if (y < bot - h * .34) up = Math.max(up, v); else low = Math.max(low, v); }
      if (up < 120 && low > 80 && low - up > 38) { if (!run) runs.push(run = { a: x, b: x, m: low }); run.b = x; run.m = Math.max(run.m, low); } else run = null;
    }
    // 數字寬度幾乎都一樣，用寬度推算小數點前面有幾個數字；推算不準就不補
    let L = 0; col: for (; L < W; L++) for (let y = top; y <= bot; y++) if (ink(L, y) > 110) break col;
    let R = W - 1; col2: for (; R > L; R--) for (let y = top; y <= bot; y++) if (ink(R, y) > 110) break col2;
    const n = dg.length, pure = /^\D{0,1}\d+\D{0,1}$/.test(word.text) && dg.length === sy.length, adv = pure ? (R - L) / (n + .42) : h * .775;
    if (pure && (adv < h * .55 || adv > h * 1.05)) return word.text;
    const cand = runs.filter(q => q.b - q.a + 1 >= h * .06 && q.b - q.a + 1 <= h * .45).map(q => { const p = ((q.a + q.b) / 2 - L) / adv - .22, k = Math.round(p); return { n: k, off: Math.abs(p - k) }; }).filter(p => p.n > 0 && p.n < n);
    if (cand.length !== 1 || cand[0].off > .3) return word.text; // 找到零個或不只一個都不猜
    let k = 0, out = ''; for (const x of sy) { out += x.text; if (/\d/.test(x.text) && ++k === cand[0].n) out += '.'; }
    return out;
  }
  const quarter = c => { const [o, g] = canvas(c.height, c.width); g.translate(o.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); return o; };
  const linesOf = (data, g) => (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ text: l.words.map(w => dotted(w, g)).join(' ').replace(/\s+/g, ' ').trim(), box: l.bbox, words: l.words, conf: Math.min(100, ...l.words.filter(w => /\d/.test(w.text)).slice(0, 1).map(w => w.confidence)) }));
  const digits = s => String(s).replace(/\D/g, '');

  async function page(c, turns, angle) {
    const w = await start('eng+chi_tra', '6'), { data } = await w.recognize(c, {}, { blocks: true, text: true }), lines = linesOf(data, c.getContext('2d', { willReadFrequently: true }));
    const text = lines.map(l => l.text).join('\n'), guide = isGuide(text, lines), cul = !guide && isCulture(text);
    const rows = guide || cul ? [] : parse(lines), qk = guide || cul ? 0 : quick(lines);
    return { c, turns, angle, lines, text, guide, cul, rows, qk, signal: guide || cul ? 99 : rows.filter(r => r.code).length + qk };
  }
  // 每一列的數值和範圍切出來、放大，再單獨讀一次，和第一次對照
  async function again(p, W2) {
    const rows = p.rows.filter(r => r.box && !QUICK[r.code]); if (!rows.length) return;
    const w = await start('eng', '7');
    const xs = [], xe = [];
    for (const r of rows) { const l = p.lines.find(l => l.box === r.box), ws = l.words, i = ws.findIndex(x => digits(x.text) && digits(x.text).startsWith(digits(r.value).slice(0, 2)) && !/^\(/.test(x.text)); if (i >= 0) xs.push(ws[i].bbox.x0); const h = ws.findIndex(x => r.hi && digits(x.text).endsWith(digits(r.hi)) && x.bbox.x0 > (ws[i]?.bbox.x0 || 0)); if (h >= 0) xe.push(ws[h].bbox.x1); }
    const med = a => a.sort((x, y) => x - y)[a.length >> 1]; if (!xs.length) return;
    const X0 = med(xs) - 34, X1 = (xe.length ? med(xe) : X0 + 500) + 70;
    for (const r of rows) {
      const l = p.lines.find(l => l.box === r.box), ws = l.words.filter(x => x.bbox.x1 > X0 && x.bbox.x0 < X1); if (!ws.length) continue;
      const y0 = Math.min(...ws.map(x => x.bbox.y0)) - 9, y1 = Math.max(...ws.map(x => x.bbox.y1)) + 9, k = 1.6; if (y1 - y0 > 110) { r.check = true; continue; }
      const [o, g] = canvas((X1 - X0) * k + 40, (y1 - y0) * k + 40); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.imageSmoothingQuality = 'high'; g.drawImage(W2 || p.c, X0, y0, X1 - X0, y1 - y0, 20, 20, (X1 - X0) * k, (y1 - y0) * k);
      const { data } = await w.recognize(o, {}, { blocks: true, text: true }), t = linesOf(data, g).map(l => l.text).join(' '), n = numbers(' ' + t, true); r.seen = t;
      if (!n) { r.check = true; continue; }
      for (const f of ['value', 'lo', 'hi']) if (n[f] !== r[f]) { if (!(f !== 'value' && /%$/.test(r.code))) { if (!r[f] || (digits(r[f]) === digits(n[f]) && n[f].includes('.'))) { r[f] = n[f]; r.fixed = true; } else if (!(digits(r[f]) === digits(n[f]) && r[f].includes('.'))) r.check = true; } }
      if (!r.unit && n.unit) r.unit = n.unit;
      r.twice = n.value === r.value && n.lo === r.lo && n.hi === r.hi;
    }
  }
  async function read(src) {
    const im = await load(src), portrait = im.height >= im.width, c = flatten(im, portrait ? 2600 : 3400);
    const a = skew(c), side = quarter(c), b = skew(side); // 比較直放和橫放，哪個方向的文字列比較分明
    const A = [c, 0, a.angle], B = [side, 1, b.angle], go = ([x, n, g]) => page(g ? turn(x, g) : x, n, g);
    let p = null;
    for (const t of b.score > a.score * 1.15 ? [B, A] : [A, B]) { const q = await go(t); if (!p || q.signal > p.signal) p = q; if (p.signal >= 2) break; }
    if (p.signal < 2) { const [x, n, g] = p.turns ? B : A, q = await go([quarter(quarter(x)), n + 2, g]); if (q.signal > p.signal) p = q; }
    const rows = p.rows; await again(p);
    const good = verify(rows), all = rows.length;
    // 只留有把握的：兩次讀到一樣、單位和範圍齊全、小數點合理，血球算式也對得起來。其餘不填，請看照片
    const sure = rows.filter(r => {
      const lo = num(r.lo), hi = num(r.hi), v = num(r.value), pct = /%$/.test(r.code);
      if (!r.code || !r.unit || pct || !r.hi || lo > hi || v > hi * 8) return false;
      if (DECIMAL.includes(r.code) && (!r.value.includes('.') || !r.hi.includes('.'))) return false;
      if ((r.lo + r.hi).includes('.') && !(r.lo.includes('.') && r.hi.includes('.'))) return false;
      if (r.value.includes('.') !== r.hi.includes('.')) return false; // 例如 43 對 195–624，讀成 4.3 就擋下
      return !(r.check && !(good.has(r.code) && r.twice));
    }).map(({ code, value, unit, lo, hi }) => ({ code, value, unit, lo, hi }));
    const cnt = t => rows.filter(r => r.code && group(r.code) === t).length;
    const type = p.guide ? '參考表' : p.cul ? '細菌培養與藥敏' : p.qk ? '快篩' : cnt('血球計數') + cnt('生化') + cnt('特殊檢驗') ? ['血球計數', '生化', '特殊檢驗'].sort((x, y) => cnt(y) - cnt(x))[0] : '影像與其他';
    return { type, date: p.guide ? '' : dateOf(p.text), rows: type === '快篩' ? [] : sure, all, turns: p.turns, cover: header(p) };
  }
  // 姓名、電話都印在表格上方，先把那一塊整個遮起來，再請獸醫確認
  function header(p) {
    if (p.guide) return [];
    const h = p.lines.find(l => /檢[驗測]項目|檢[驗測]結果|參考[區範]|採樣部|ORGANISMS|Reference|ProCyte|Catalyst|Vcheck|Felicheck/i.test(l.text.replace(/\s/g, ''))), box = h?.box || p.rows.map(r => r.box).filter(Boolean).sort((a, b) => a.y0 - b.y0)[0];
    if (!box) return [];
    const W = p.c.width, H = p.c.height, t = (p.angle || 0) * Math.PI / 180, y = box.y0 - 8;
    const at = x => { const dx = x - W / 2, dy = y - H / 2; return [dx * Math.cos(t) - dy * Math.sin(t) + W / 2, dx * Math.sin(t) + dy * Math.cos(t) + H / 2]; };
    const [a, b] = [at(0), at(W)], m = (b[1] - a[1]) / (b[0] - a[0]), f = x => Math.max(0, Math.min(1, (a[1] + (x - a[0]) * m) / H));
    return [[[0, 0], [1, 0], [1, f(W)], [0, f(0)]]];
  }
  // 每種報告常見的項目和常用單位，先列出來讓獸醫直接填
  const PRESET = {
    '血球計數': 'RBC M/µL,HCT %,HGB g/dL,MCV fL,MCH pg,MCHC g/dL,RDW %,RETIC K/µL,WBC K/µL,NEU K/µL,LYM K/µL,MONO K/µL,EOS K/µL,BASO K/µL,PLT K/µL,MPV fL',
    '生化': 'GLU mg/dL,CREA mg/dL,BUN mg/dL,SDMA µg/dL,PHOS mg/dL,CA mg/dL,TP g/dL,ALB g/dL,GLOB g/dL,ALT U/L,AST U/L,ALP U/L,GGT U/L,TBIL mg/dL,CHOL mg/dL,NA mmol/L,K mmol/L,CL mmol/L',
    '特殊檢驗': 'SAA µg/mL,NT-PROBNP pmol/L,T4 µg/dL,PL µg/L,CORT µg/dL,CRP mg/L',
    '快篩': 'FIV Ab 貓愛滋抗體,FeLV Ag 貓白血病抗原,FHW Ab 貓心絲蟲抗體,FPV Ag 貓瘟抗原,FCoV Ab 貓冠狀病毒抗體,CHW Ag 犬心絲蟲抗原,CPV Ag 犬小病毒抗原,CDV Ag 犬瘟熱抗原',
    '細菌培養與藥敏': 'Amoxicillin/Clavulanic acid,Ampicillin,Cephalexin,Cefazolin,Cefovecin,Doxycycline,Clindamycin,Enrofloxacin,Marbofloxacin,Gentamicin,Amikacin,Sulfa/Trimethoprim,Imipenem'
  };
  const preset = type => (PRESET[type] || '').split(',').filter(Boolean).map(x => { const lab = !['快篩', '細菌培養與藥敏'].includes(type), i = x.indexOf(' '); return { code: lab ? x.slice(0, i) : x, value: '', unit: lab ? x.slice(i + 1) : '', lo: '', hi: '' }; });
  return { TYPES, preset, NAMES, read, parse, flag, code, group, dateOf, num };
})();
