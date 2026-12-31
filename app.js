'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const KEY = 'vet-help-proto-v3';
const DISC = '本作品提供之資訊僅供輔助參考，不能取代獸醫師之診斷、治療或專業建議。貓犬之健康與營養需求可能因個體狀況而異，如有健康疑慮或需要調整飲食與照護方式，請諮詢合格獸醫師。';
const VETS = [
  { id: 'lin', name: '林醫師', skills: [] },
  { id: 'chen', name: '陳醫師', skills: ['影像診斷科', '腫瘤科'] },
  { id: 'chang', name: '張醫師', skills: ['血液科', '內分泌科'] },
  { id: 'huang', name: '黃醫師', skills: ['皮膚科', '呼吸科'] },
  { id: 'wu', name: '吳醫師', skills: ['神經科', '急診加護科'] }
];
// 獸醫都是全科，所以只列另外進修的科別
for (const v of VETS) v.intro = v.skills.length ? `進修科別：${v.skills.join('、')}` : '';
// 科別參照臺大動物醫院的門診與科室。台灣沒有法規統一的獸醫專科，這裡只用來分類
const DEPTS = {
  '內科系': ['一般內科', '心臟科', '呼吸科', '消化科', '腎臟泌尿科', '內分泌科', '血液科', '腫瘤科', '神經科', '皮膚科', '生殖科'],
  '外科系': ['軟組織外科', '骨科', '眼科', '牙科'],
  '其他': ['影像診斷科', '急診加護科', '復健及整合醫學科']
};
const KINDS = Object.values(DEPTS).flat();
const inUse = list => KINDS.filter(k => list.some(c => c.kind === k)); // 只列出有病例的科
// 示範帳號：只用來切換畫面。密碼寫在網頁裡，沒有保護作用，正式版要改由伺服器驗證。
const DEMO_PW = 'demo1234';
const ACCOUNTS = [...VETS.map(v => ({ id: v.id, name: v.name, role: v.intro })), { id: 'owner', name: '示範飼主', role: '飼主' }];
const DEMOS = SEED.demos;
const nameOf = id => VETS.find(v => v.id === id)?.name || '獸醫';
const fresh = () => ({
  user: null, view: 'home', id: null, draft: null, added: [], files: [], favs: {},
  posts: structuredClone(SEED.posts)
});
let S;
// 舊的瀏覽器紀錄裡沒有的示範求助，補進去
const topUp = () => { for (const p of SEED.posts) if (!S.posts.some(x => x.id === p.id)) S.posts.push(structuredClone(p)); };
try { S = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { S = fresh(); }
topUp();
// 之前存的病例用舊分類，換成科別
const OLD = { '影像判讀': '影像診斷科', '檢驗報告': '一般內科', '皮膚外觀': '皮膚科', '神經行為': '神經科', '其他': '一般內科' };
for (const c of [...S.posts, ...S.added, S.draft].filter(Boolean)) if (OLD[c.kind]) c.kind = SEED.posts.find(p => p.id === c.id)?.kind || Object.values(DEMOS).find(d => d.symptoms === c.symptoms)?.kind || OLD[c.kind];
// 之前快篩只有數值欄時，陰性、陽性可能填在別格，搬到結果
S.files.filter(f => f.type === '快篩').forEach(f => f.rows.forEach(r => { if (!r.value) { const k = ['unit', 'lo', 'hi'].find(k => /[陰陽]性/.test(r[k])); if (k) { r.value = r[k]; r[k] = ''; } } }));
S.files.forEach(f => { if (f.state === 'reading') f.state = ''; }); // 上次讀到一半就關掉的，改成看照片
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('瀏覽器空間不足，這次的變更重新整理後可能不見'); } };
const library = () => [...S.added, ...SEED.library];
const favs = () => S.favs[S.user] ||= []; // 每位獸醫自己的收藏
const refsOf = r => [].concat(r.ref || []).filter(id => library().some(c => c.id === id)); // 舊資料只引用一筆
const newNo = () => 'C-' + (Math.max(...library().map(c => /^C-\d{1,5}$/.test(c.id) ? +c.id.slice(2) : 0)) + 1);
const favBtn = id => `<button type="button" class="btn ghost sm" data-fav="${esc(id)}" aria-pressed="${favs().includes(id)}">${favs().includes(id) ? '★ 已收藏' : '☆ 收藏'}</button>`;
const post = id => S.posts.find(p => p.id === id);
const isOwner = () => S.user === 'owner';
function go(view, id = null) { S.view = view; S.id = id; save(); render(); scrollTo(0, 0); $('#app').focus({ preventScroll: true }); }
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }

/* ---------- 共用元件 ---------- */
// 圈選以「寬度」為半徑單位；viewBox 依圖片實際比例設定
const ring = m => m ? `<svg class="ring" data-ring viewBox="0 0 100 70" aria-hidden="true"><circle data-m='${JSON.stringify(m)}'/></svg>` : '';
const pic = c => c.img ? film(c.img, c.mark, '病例影像') : `<div class="film none">${esc(c.kind)}</div>`; // 清單用
const big = c => c.img ? film(c.img, c.mark, '病例影像') : ''; // 內頁用，沒有影像就不佔位置
const film = (src, m, alt) => src ? `<div class="film"><img src="${esc(src)}" alt="${esc(alt)}">${ring(m)}</div>` : `<div class="film none">沒有影像</div>`;
function fitRings(root = document) {
  $$('[data-ring]', root).forEach(sv => {
    const im = sv.previousElementSibling, set = () => {
      const h = 100 * im.naturalHeight / im.naturalWidth || 70, c = $('circle', sv), m = JSON.parse(c.dataset.m);
      sv.setAttribute('viewBox', `0 0 100 ${h}`); c.setAttribute('cx', m.x * 100); c.setAttribute('cy', m.y * h); c.setAttribute('r', m.r * 100);
    };
    im.complete && im.naturalWidth ? set() : im.addEventListener('load', set, { once: true });
  });
}
const labTable = ls => ls?.length ? `<div class="scroll"><table class="labs"><thead><tr><th>項目</th><th>數值</th><th>參考範圍</th><th></th></tr></thead><tbody>${ls.map(r => { const f = Report.flag(r); return `<tr class="${/偏/.test(f) ? 'off' : ''}"><td><b>${esc(r.code)}</b> ${Report.NAMES[r.code] || ''}</td><td>${esc(r.value)} ${esc(r.unit)}</td><td>${r.lo || r.hi ? `${esc(r.lo)}–${esc(r.hi)}` : '未填'}</td><td>${f}</td></tr>`; }).join('')}</tbody></table></div>` : '';
// 寵物照片只給提問的獸醫和飼主看，不進病例庫
const face = c => c.photo ? `<img class="face" src="${esc(c.photo)}" alt="寵物照片">` : '';
const summary = c => `${c.age} 歲${c.species}，${c.symptoms}`;
const part = (t, x) => x ? `<section class="part"><h3>${t}</h3><p>${esc(x)}</p></section>` : '';
// 用藥明細：和藥單一樣一種藥一列
const MED = [['name', '藥名或成分', '例如：多西環素'], ['dose', '劑量', '10 mg/kg'], ['freq', '頻率', '每天一次'], ['days', '用多久', '三週']];
const medTable = ms => ms?.length ? `<section class="part"><h3>用藥明細</h3><div class="scroll"><table class="labs"><thead><tr>${MED.map(m => `<th>${m[1]}</th>`).join('')}</tr></thead><tbody>${ms.map(r => `<tr>${MED.map(([k]) => `<td>${k === 'name' ? `<b>${esc(r[k])}</b>` : esc(r[k]) || '未填'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>` : '';
const medForm = ms => `<div class="meds"><b>用藥明細</b><small>（選填）</small><p class="hint">照藥單填，一種藥一列。</p><div class="scroll"><table class="labs edit"><thead><tr>${MED.map(m => `<th>${m[1]}</th>`).join('')}<th></th></tr></thead><tbody>${(ms?.length ? ms : [{}]).map((r, i) => `<tr data-med>${MED.map(([k, l, ph]) => `<td><input data-m="${k}" value="${esc(r[k])}" placeholder="${ph}" aria-label="第 ${i + 1} 種藥 ${l}"></td>`).join('')}<td>${ms?.length ? `<button type="button" class="link" data-nomed="${i}">刪除</button>` : ''}</td></tr>`).join('')}</tbody></table></div><button type="button" class="link" id="addmed">再加一種藥</button></div>`;
// 照臨床習慣排：問題放最前面，接著病史、檢查、處置
const facts = c => `<div class="ask"><h3>想請教</h3><p>${esc(c.question)}</p></div>
  <dl class="facts"><div><dt>基本資料</dt><dd>${[c.species, c.breed, c.sex].filter(Boolean).map(esc).join('・')}・${esc(c.age)} 歲${c.weight ? `・${esc(c.weight)} 公斤` : ''}</dd></div>
  <div><dt>科別</dt><dd>${esc(c.kind)}</dd></div><div><dt>病程</dt><dd>${esc(c.duration) || '未填'}</dd></div></dl>
  ${part('病史與用藥', c.history)}${part('理學檢查', c.exam)}${c.files?.length ? filesView(c.files) : c.labs?.length ? `<section class="part"><h3>檢驗數值</h3>${labTable(c.labs)}</section>` : ''}${part('其他檢查與結果', c.tests)}${medTable(c.meds)}${part('試過的處置與反應', c.tried)}${part('已經排除', c.ruled)}`;
const steps = n => `<ol class="steps" aria-label="求助進度">${['上傳病例', 'AI 整理', '相似病例', '公開求助'].map((t, i) => `<li class="${i < n ? 'done' : i === n ? 'now' : ''}" ${i === n ? 'aria-current="step"' : ''}><span>${i + 1}</span>${t}</li>`).join('')}</ol>`;
const STATUS = { open: '等待回覆', talking: '討論中', closed: '已結束' };

/* ---------- 畫面 ---------- */
const V = {};
const row = p => `<li><button class="case" data-go="post" data-id="${p.id}">${pic(p)}<span class="grow"><b>${esc(summary(p))}</b><span class="clip">${esc(p.question)}</span></span>
    <span class="meta"><span class="tag ${p.status}">${STATUS[p.status]}</span>${p.invited.includes(S.user) && p.status !== 'closed' ? '<span class="tag inv">想請你看看</span>' : ''}<small>${nameOf(p.vet)}・${p.replies.length} 則回覆</small></span></button></li>`;
let bkind = '全部';
// 求助版：所有獸醫都看得到全部求助。還沒人回的排前面
const board = () => { const o = { open: 0, talking: 1, closed: 2 }; return S.posts.filter(p => p.consent).sort((a, b) => o[a.status] - o[b.status]); };
V.board = () => {
  const ps = board().filter(p => bkind === '全部' || p.kind === bkind);
  return `<div class="head"><div><h1>求助版</h1><p class="lead">所有獸醫的求助都在這裡，看到能幫忙的就回覆。</p></div><button class="btn" data-go="new">我要求助</button></div>
  <div class="chips">${['全部', ...inUse(board())].map(k => `<button data-bkind="${k}" aria-pressed="${k === bkind}">${k}</button>`).join('')}</div>
  ${ps.length ? `<ul class="list">${ps.map(row).join('')}</ul>` : '<p class="empty">這一科目前沒有求助。</p>'}`;
};
const cnt = k => library().filter(c => c.kind === k).length;
V.home = () => {
  const mine = S.posts.filter(p => p.vet === S.user && p.consent), inv = board().filter(p => p.vet !== S.user && p.status !== 'closed');
  return `<section class="hero"><div><h1>遇到棘手病例，<br>不必一個人想辦法</h1><p>先看看有沒有人遇過類似的情況，再發到求助版，讓所有獸醫一起幫忙。</p>
    <button class="btn" data-go="new">我要求助</button> <button class="btn ghost" data-go="library">查病例庫</button></div>
    <ul class="kinds">${inUse(library()).sort((a, b) => cnt(b) - cnt(a)).slice(0, 4).map(k => `<li><button data-kind="${k}"><b>${k}</b><span>${library().filter(c => c.kind === k).length} 個病例</span></button></li>`).join('')}</ul></section>
  <section><h2>我的求助</h2>${mine.length ? `<ul class="list">${mine.map(row).join('')}</ul>` : '<p class="empty">還沒有求助。遇到沒有把握的病例時，按「我要求助」開始。</p>'}</section>
  <section><div class="head"><h2>大家正在求助</h2><button class="link" data-go="board">看全部</button></div>${inv.length ? `<ul class="list">${inv.sort((a, b) => b.invited.includes(S.user) - a.invited.includes(S.user)).slice(0, 3).map(row).join('')}</ul>` : '<p class="empty">目前沒有等待回覆的病例。</p>'}</section>`;
};

let mtab = 'asked';
V.mine = () => {
  const asked = S.posts.filter(p => p.vet === S.user && p.consent), said = S.posts.filter(p => p.vet !== S.user && p.consent && p.replies.some(r => r.by === S.user)), kept = library().filter(c => favs().includes(c.id));
  const tabs = [['asked', '我問過的', asked], ['said', '我回覆過的', said], ['kept', '我收藏的病例', kept]];
  const body = { asked: asked.length && `<ul class="list">${asked.map(row).join('')}</ul>`,
    said: said.length && `<ul class="list">${said.map(p => `${row(p)}<li class="mysay"><b>我的回覆</b>${p.replies.filter(r => r.by === S.user).map(r => `<p>${esc(r.text)}${r.helpful ? ' <span class="tag lv1">有幫助</span>' : ''}</p>`).join('')}</li>`).join('')}</ul>`,
    kept: kept.length && `<ul class="grid">${kept.map(c => `<li><button class="card" data-case="${esc(c.id)}">${pic(c)}<small>★ ${esc(c.id)}</small><b>${esc(summary(c))}</b><span>${esc(c.action)}</span></button></li>`).join('')}</ul>` }[mtab];
  const none = { asked: '還沒有求助過。', said: '還沒有回覆過其他獸醫。到求助版看看有沒有能幫忙的病例。', kept: '還沒有收藏。在病例庫打開病例，按「收藏」就會放在這裡。' }[mtab];
  return `<h1>我的紀錄</h1><p class="lead">${nameOf(S.user)}${VETS.find(v => v.id === S.user).intro ? `・${VETS.find(v => v.id === S.user).intro}` : ''}</p><div class="chips">${tabs.map(([k, t, l]) => `<button data-mtab="${k}" aria-pressed="${k === mtab}">${t}（${l.length}）</button>`).join('')}</div>${body || `<p class="empty">${none}</p>`}`;
};

V.new = () => {
  const d = S.draft || (S.draft = { species: '狗' });
  const f = (k, l, ph, extra = '') => `<label class="f">${l}<input name="${k}" value="${esc(d[k])}" placeholder="${ph}" ${extra}></label>`;
  const area = (k, l, ph, rows = 2) => `<label class="f">${l}<textarea name="${k}" rows="${rows}" placeholder="${ph}">${esc(d[k])}</textarea></label>`;
  const sel = (k, l, opts, blank) => `<label class="f">${l}<select name="${k}">${blank ? `<option value="">${blank}</option>` : ''}${opts.map(x => `<option ${d[k] === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`;
  const opt = '<small>（選填）</small>';
  return `${steps(0)}<h1>上傳病例</h1>
  <div class="demo"><span>填入示範病例：</span><button type="button" class="btn ghost sm" data-fill="lab">貧血原因不明</button><button type="button" class="btn ghost sm" data-fill="film">肺結節</button></div>
  <form id="nf" class="sheet" novalidate>
   <fieldset><legend>基本資料</legend>
    <div class="pet">${d.photo ? face(d) : '<span class="face" aria-hidden="true"></span>'}<div><b>寵物照片</b>${opt}<p class="hint">只有你和飼主看得到，不會存進病例庫。</p><label class="btn ghost sm">${d.photo ? '換一張' : '選擇照片'}<input type="file" id="photo" class="sr" accept="image/*"></label>${d.photo ? ' <button type="button" class="link" id="nophoto">移除照片</button>' : ''}</div></div>
    <div class="row">${f('pet', '毛孩名字' + opt, '只有飼主看得到')}${sel('species', '種類', ['狗', '貓'])}${f('breed', '品種' + opt, '例如：米克斯')}</div>
    <div class="row">${f('age', '年齡（歲）', '9', 'type="number" min="0" max="35" step="0.5" required')}${f('weight', '體重（公斤）' + opt, '4.1', 'type="number" min="0" max="120" step="0.1"')}${sel('sex', '性別' + opt, ['公', '公（已結紮）', '母', '母（已結紮）'], '未填')}</div>
   </fieldset>
   <fieldset><legend>病況</legend>
    <div class="row"><label class="f">想問哪一科<select name="kind"><option value="">請選擇，不確定就選一般內科</option>${Object.entries(DEPTS).map(([g, l]) => `<optgroup label="${g}">${l.map(x => `<option ${d.kind === x ? 'selected' : ''}>${x}</option>`).join('')}</optgroup>`).join('')}</select></label>${f('duration', '病程' + opt, '六週')}</div>
    ${f('symptoms', '主要問題', '一句話，例如：反覆發燒，貧血與血小板偏低，治療無效')}
    ${area('history', '病史與用藥' + opt, '過去疾病、目前用藥、生活環境')}
    ${area('exam', '理學檢查' + opt, '體溫、心跳、呼吸、黏膜、觸診等')}
   </fieldset>
   <fieldset><legend>檢驗報告${opt}</legend>${reportBox(d)}</fieldset>
   <fieldset><legend>其他檢查與處置${opt}</legend>
    ${area('tests', '其他檢查與結果', '影像、超音波、病理、培養、病原檢驗等，陰性結果也請寫', 4)}
    ${medForm(d.meds)}
    ${area('tried', '試過的處置與反應', '用藥或處置後有沒有改善，例如：多西環素三週，發燒沒有改善', 3)}
    ${area('ruled', '已經排除的可能', '例如：心絲蟲、甲狀腺亢進')}
   </fieldset>
   <fieldset><legend>影像${opt}</legend>
    <p class="hint" id="mh">${d.img ? (d.mark ? '已圈選。想重圈，直接在圖上再拖曳一次。' : '在圖上按住拖曳，圈出想問的地方。') : '有 X 光、超音波或患部照片可以放上來。上傳前請確認圖上沒有飼主姓名。'}</p>
    <div id="stage" class="stage">${d.img ? film(d.img, d.mark, '上傳的影像') : ''}</div>
    <div class="acts"><label class="btn ghost sm">${d.img ? '換一張' : '選擇圖片'}<input type="file" id="file" class="sr" accept="image/*"></label>${d.img ? '<button type="button" class="link" id="noimg">移除圖片</button>' : ''}</div>
   </fieldset>
   <fieldset><legend>卡在哪裡</legend>${area('question', '想請教同行的問題', '寫出你在猶豫的選項，例如：要直接切片，還是先加第二線藥物觀察？', 3)}</fieldset>
   <label class="check"><input type="checkbox" name="consent" ${d.consent ? 'checked' : ''}> 飼主已同意分享這個病例，並知道可以隨時撤回</label>
   <label class="check"><input type="checkbox" name="shareOwner" ${d.shareOwner ? 'checked' : ''}> 讓示範飼主帳號看到這個病例的進度</label>
   <p class="err" id="err" role="alert"></p><button class="btn">交給 AI 整理</button></form>`;
};
/* ---------- 報告 ---------- */
const file = id => S.files.find(f => f.id === id), myFiles = () => S.files.filter(f => f.vet === S.user);
const byDate = (a, b) => (b.date || '').localeCompare(a.date || '');
const day = d => d ? d.replace(/-/g, '/') : '日期未填';
const thumb = (k, alt) => k ? `<img data-img="${esc(k)}" alt="${esc(alt)}">` : '<span>沒有照片</span>';
const loadImgs = (root = document) => $$('[data-img]', root).forEach(async im => { const v = await Store.get(im.dataset.img); if (v) im.src = v; else im.replaceWith('照片已不在這台電腦'); });
const stateOf = f => f.state === 'reading' ? '正在讀取…' : !f.ok ? '等你核對' : f.rows.length ? `${f.rows.length} 項${PICK[f.type] ? '結果' : '數值'}${f.img ? '，其餘看照片' : ''}` : '看照片';
const card = (f, extra = '') => `<li class="rep ${f.ok ? '' : 'todo'}"><button type="button" class="open" data-file="${f.id}"><span class="th">${thumb(f.img, f.type)}</span><span class="grow"><b>${esc(f.type)}</b><span>${day(f.date)}</span><small>${stateOf(f)}</small></span></button>${extra}</li>`;
// 給所有獸醫看的樣子：同一個項目不同日期排在一起，看得出變化
function filesView(fs) {
  const num = fs.filter(f => f.rows.length && !PICK[f.type]).sort(byDate), dates = [...new Set(num.map(f => f.date || ''))].slice(0, 4).reverse(), out = [];
  for (const g of ['血球計數', '生化', '特殊檢驗']) {
    const codes = [...new Set(num.flatMap(f => f.rows.map(r => r.code)).filter(c => Report.group(c) === g))]; if (!codes.length) continue;
    const at = (c, d) => num.filter(f => (f.date || '') === d).flatMap(f => f.rows).find(r => r.code === c), ds = dates.filter(d => codes.some(c => at(c, d)));
    out.push(`<section class="part"><h3>${g}</h3><div class="scroll"><table class="labs trend"><thead><tr><th>項目</th>${ds.map(d => `<th>${day(d)}</th>`).join('')}<th>參考範圍</th></tr></thead><tbody>${codes.map(c => { const last = [...ds].reverse().map(d => at(c, d)).find(Boolean); return `<tr><td><b>${esc(c)}</b> ${Report.NAMES[c] || ''}</td>${ds.map(d => { const r = at(c, d), f = r && Report.flag(r); return `<td class="${/偏/.test(f) ? 'hot' : ''}">${r ? `${esc(r.value)}${/偏/.test(f) ? `<small>${f}</small>` : ''}` : '<small>看照片</small>'}</td>`; }).join('')}<td>${last.lo || last.hi ? `${esc(last.lo)}–${esc(last.hi)}` : '未填'} <small>${esc(last.unit)}</small></td></tr>`; }).join('')}</tbody></table></div></section>`);
  }
  for (const f of fs.filter(f => f.rows.length && PICK[f.type]).sort(byDate)) out.push(`<section class="part"><h3>${f.type}　${day(f.date)}</h3><table class="labs"><tbody>${f.rows.map(r => `<tr><td>${esc(r.code)}</td><td><b>${esc(r.value)}</b></td></tr>`).join('')}</tbody></table></section>`);
  const ph = fs.filter(f => f.img || f.note).sort(byDate);
  if (ph.length) out.push(`<section class="part"><h3>報告照片</h3><ul class="reps">${ph.map(f => `<li class="rep">${f.img ? `<button type="button" class="open" data-zoom="${esc(f.img)}"><span class="th">${thumb(f.img, f.type)}</span><span class="grow"><b>${esc(f.type)}</b><span>${day(f.date)}</span><small>點一下放大</small></span></button>` : `<b>${esc(f.type)}　${day(f.date)}</b>`}${f.note ? `<p>${esc(f.note)}</p>` : ''}</li>`).join('')}</ul></section>`);
  return out.join('');
}
const withFiles = d => { const fs = attached(d).filter(f => f.type !== '參考表'); return { ...d, files: fs, labs: fs.length ? latest(fs) : d.labs }; };
const attached = d => (d.files || []).map(file).filter(Boolean);
// 每個項目取最新一次，給相似病例比對用
const latest = fs => { const o = []; for (const f of fs.filter(f => !PICK[f.type]).sort(byDate)) for (const r of f.rows) if (Report.num(r.value) != null && !o.some(x => x.code === r.code)) o.push(r); return o; };
const reportBox = d => {
  const fs = attached(d).sort(byDate), more = myFiles().filter(f => !(d.files || []).includes(f.id) && f.type !== '參考表');
  return `<p class="hint">拍照上傳就好。有把握的數字會自動抄下來，其他直接看照片，不解讀病情。</p>
  <div class="acts"><label class="btn ghost sm">上傳報告照片<input type="file" id="report" class="sr" accept="image/*" multiple></label><button type="button" class="link" id="typed">沒有照片，自己輸入</button></div>
  ${fs.length ? `<ul class="reps">${fs.map(f => card(f, `<button type="button" class="link" data-detach="${f.id}">這次不附</button>`)).join('')}</ul>` : ''}
  ${more.length ? `<details><summary>從報告夾加入（${more.length} 份）</summary><ul class="reps">${more.sort(byDate).map(f => `<li class="rep"><button type="button" class="open" data-attach="${f.id}"><span class="th">${thumb(f.img, f.type)}</span><span class="grow"><b>${esc(f.type)}</b><span>${esc(f.pet || '未命名')}・${day(f.date)}</span><small>加入</small></span></button></li>`).join('')}</ul></details>` : ''}`;
};
// 這兩種報告沒有數值，只選結果
const PICK = { '快篩': ['陰性', '陽性', '弱陽性', '無法判定'], '細菌培養與藥敏': ['敏感（S）', '中間（I／M）', '抗藥（R）'] };
// 畫面上的列：常見項目先列好，已填的帶入，報告上另外有的接在後面。沒填結果的不會存
const shown = f => { const ps = Report.preset(f.type), rest = f.rows.filter(r => !ps.some(p => p.code === r.code)); return [...ps.map(p => f.rows.find(r => r.code === p.code) || p), ...rest]; };
const rowsTable = f => {
  const pick = PICK[f.type], cul = f.type === '細菌培養與藥敏', rows = shown(f), known = Report.preset(f.type).map(p => p.code);
  const inp = (r, i, k, l) => `<input data-row="${i}" data-k="${k}" value="${esc(r[k])}" aria-label="${esc(r.code)} ${l}" ${k === 'code' || k === 'unit' ? '' : 'inputmode="decimal"'}>`;
  const name = (r, i) => known.includes(r.code) ? `<input type="hidden" data-row="${i}" data-k="code" value="${esc(r.code)}"><b>${esc(r.code)}</b>${pick ? '' : ` <small>${Report.NAMES[r.code] || ''}</small>`}` : inp(r, i, 'code', '項目');
  const val = (r, i) => pick ? `<td><select data-row="${i}" data-k="value" aria-label="${esc(r.code)} 結果"><option value="">沒驗</option>${[...new Set([...pick, r.value].filter(Boolean))].map(v => `<option ${v === r.value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></td>` : `<td>${inp(r, i, 'value', '數值')}</td><td>${inp(r, i, 'unit', '單位')}</td><td>${inp(r, i, 'lo', '參考下限')}</td><td>${inp(r, i, 'hi', '參考上限')}</td>`;
  return `<h2>${cul ? '藥敏結果' : pick ? '快篩結果' : '檢驗數值'}</h2><p class="hint">${f.type === '影像與其他' ? '沒有數值就不用填，直接看照片。' : `常見項目已經列好，照報告${pick ? '選' : '填'}就好，沒驗的留空。${pick ? cul ? '也可以只看照片，菌種請寫在補充說明。' : '' : `${f.img ? '讀得清楚的數字已經填好，請核對。' : ''}單位先帶常見的，和報告不同請修改。`}`}</p>
  ${rows.length ? `<div class="scroll"><table class="labs edit ${pick ? 'picktbl' : ''}"><thead><tr><th>${cul ? '抗生素' : '項目'}</th>${pick ? '<th>結果</th>' : '<th>數值</th><th>單位</th><th colspan="2">參考範圍</th>'}<th></th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.value ? 'has' : ''}"><td>${name(r, i)}</td>${val(r, i)}<td>${known.includes(r.code) ? '' : `<button type="button" class="link" data-norow="${i}">刪除</button>`}</td></tr>`).join('')}</tbody></table></div>` : ''}<button type="button" class="link" id="addrow">加上清單沒有的項目</button>`;
};
let ftype = '全部';
V.files = () => {
  const all = myFiles(), list = all.filter(f => ftype === '全部' || f.type === ftype), pets = [...new Set(list.map(f => f.pet || ''))];
  return `<div class="head"><div><h1>報告夾</h1><p class="lead">各種報告依毛孩和日期收在一起，求助時直接帶入。只有你看得到。</p></div><label class="btn">上傳報告照片<input type="file" id="report" class="sr" accept="image/*" multiple></label></div>
  ${all.length ? `<div class="chips">${['全部', ...Report.TYPES.filter(t => all.some(f => f.type === t))].map(t => `<button data-ftype="${t}" aria-pressed="${t === ftype}">${t}</button>`).join('')}</div>` : ''}
  ${pets.map(n => `<section><div class="head"><h2>${esc(n || '還沒填毛孩名字')}</h2>${n ? `<button class="btn ghost sm" data-askpet="${esc(n)}">用${esc(n)}的報告求助</button>` : ''}</div><ul class="reps">${list.filter(f => (f.pet || '') === n).sort(byDate).map(f => card(f)).join('')}</ul></section>`).join('') || '<p class="empty">還沒有報告。血檢、快篩、培養、超音波報告都可以拍照放進來。</p>'}`;
};
V.report = () => {
  const f = file(S.id); if (!f || f.vet !== S.user) return V.files();
  const guide = f.type === '參考表';
  return `<button class="link" id="back">回上一頁</button><h1>${f.ok ? '報告內容' : '核對報告'}</h1><form id="pf" class="${f.img ? 'two wide' : 'one'}">
   ${f.img ? `<div><div id="cover" class="cover"><img data-img="${esc(f.img)}" alt="報告照片"><svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">${f.cover.map(p => `<polygon points="${p.map(q => q.join(',')).join(' ')}"/>`).join('')}</svg></div>
    <p class="hint">黑色部分其他獸醫看不到。還有姓名、電話沒遮到，就在照片上拖曳補上。</p><div class="acts"><button type="button" class="link" id="uncover">拿掉最後一塊</button><button type="button" class="link" data-zoom="${esc(f.img)}">看原圖</button></div></div>` : ''}
   <div><div class="row"><label class="f">種類<select name="type">${Report.TYPES.map(t => `<option ${t === f.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="f">檢查日期<input type="date" name="date" value="${esc(f.date)}"></label></div>
    <label class="f">毛孩名字<input name="pet" value="${esc(f.pet)}" placeholder="用來分類，只有你看得到"></label>
    ${guide ? '<p class="note">這張看起來是參考值對照表，沒有檢驗結果，所以沒有抄數字。</p>' : rowsTable(f)}
    <label class="f">補充說明<small>（選填）</small><textarea name="note" rows="2" placeholder="照片上看不到、但想補充的事">${esc(f.note)}</textarea></label>
    <p class="err" id="perr" role="alert"></p><div class="acts"><button class="btn">${f.img ? '內容正確，個資已遮好' : '儲存'}</button><button type="button" class="link" id="delfile">刪除這份報告</button></div></div></form>`;
};
const readFile = skip => {
  const f = file(S.id), p = $('#pf'); if (!f || !p) return;
  const v = Object.fromEntries(new FormData(p)), old = JSON.stringify(f.rows.filter(r => r.value)), known = Report.preset(f.type).map(x => x.code), rows = [];
  $$('[data-row]', p).forEach(x => { (rows[x.dataset.row] ||= { code: '', value: '', unit: '', lo: '', hi: '' })[x.dataset.k] = x.dataset.k === 'code' && !PICK[f.type] ? (Report.code(x.value) || x.value.trim().toUpperCase()) : x.value.trim(); });
  if ($('[data-row]', p)) f.rows = rows.filter((r, i) => i !== skip && (r.value || (r.code && !known.includes(r.code)) || (known.includes(r.code) && (r.lo || r.hi))));
  if (old !== JSON.stringify(f.rows.filter(r => r.value))) f.ok = false; // 改過數字就要重新確認
  Object.assign(f, { type: v.type, date: v.date, pet: v.pet.trim(), note: v.note.trim() });
};
const stay = () => { const y = scrollY; save(); render(); scrollTo(0, y); };
function openFile(id) { if ($('#nf')) readForm(); S.back = S.view === 'report' ? S.back : S.view; go('report', id); }
function bindCover() {
  loadImgs($('#app')); const box = $('#cover'); if (!box) return; const sv = $('svg', box); let s = null, el = null;
  const at = e => { const r = box.getBoundingClientRect(), c = x => Math.max(0, Math.min(1, x)); return [c((e.clientX - r.left) / r.width), c((e.clientY - r.top) / r.height)]; }, quad = (a, b) => [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
  box.onpointerdown = e => { s = at(e); box.setPointerCapture(e.pointerId); el = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); sv.append(el); e.preventDefault(); };
  box.onpointermove = e => { if (s) el.setAttribute('points', quad(s, at(e)).map(q => q.join(',')).join(' ')); };
  box.onpointerup = e => { if (!s) return; const b = at(e), a = s; s = null; if (Math.abs(a[0] - b[0]) < .01 || Math.abs(a[1] - b[1]) < .005) return el.remove(); const f = file(S.id); f.cover.push(quad(a, b)); f.ok = false; save(); };
  box.onpointercancel = () => { s = null; el?.remove(); };
}
// 產生給別人看的照片：黑塊直接畫進圖裡，不是蓋一層而已
const paint = (src, cover) => new Promise((ok, no) => { const im = new Image(); im.onerror = no; im.onload = () => { const c = document.createElement('canvas'), k = Math.min(1, 1500 / Math.max(im.width, im.height)); c.width = im.width * k; c.height = im.height * k; const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height); g.fillStyle = '#111'; for (const p of cover) { g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * c.width, y * c.height)); g.fill(); } ok(c.toDataURL('image/jpeg', .82)); }; im.src = src; });
const turned = (src, n) => n ? new Promise((ok, no) => { const im = new Image(); im.onerror = no; im.onload = () => { const c = document.createElement('canvas'), odd = n % 2; c.width = odd ? im.height : im.width; c.height = odd ? im.width : im.height; const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(n * Math.PI / 2); g.drawImage(im, -im.width / 2, -im.height / 2); ok(c.toDataURL('image/jpeg', .88)); }; im.src = src; }) : Promise.resolve(src);
let seq = 0;
const newFile = o => { const f = { id: `F-${Date.now()}-${seq++}`, vet: S.user, pet: '', type: '影像與其他', date: '', rows: [], note: '', img: '', cover: [], ok: false, state: '', ...o }; S.files.unshift(f); return f; };
const refresh = () => { if (S.view === 'new') redraw(); else if (S.view === 'files') stay(); else save(); };
async function addPhotos(srcs, draft) {
  const fs = srcs.map(src => { const f = newFile({ pet: draft?.pet || '', state: 'reading' }); f.img = f.id; if (draft) (draft.files ||= []).push(f.id); return [f, src]; });
  try { for (const [f, src] of fs) await Store.put(f.img, src); } catch { toast('照片存不下，請清出瀏覽器空間'); }
  refresh();
  for (const [f, src] of fs) {
    let r = null; try { r = await Report.read(src); if (r.turns) await Store.put(f.img, await turned(src, r.turns)); } catch (e) { console.warn(e); }
    if (r) Object.assign(f, { type: r.type, date: r.date, rows: r.rows, cover: r.cover });
    f.state = ''; if (S.view === 'report' && S.id === f.id) stay(); else refresh();
  }
  toast(srcs.length > 1 ? `${srcs.length} 份報告都讀好了，請點開核對` : '報告讀好了，請點開核對');
}
// 重畫上傳頁，不動捲動位置，也不丟掉已經打的字
function redraw() { if (S.view !== 'new' || !S.user) return save(); readForm(); stay(); }

V.tidy = () => {
  const t = AI.tidy(withFiles(S.draft));
  return `${steps(1)}<h1>AI 整理好了，請你確認</h1><div class="${t.img ? 'two' : 'one'}">${t.img ? `<div>${big(t)}</div>` : ''}
   <div><h2>${esc(summary(t))}</h2>${face(t)}${facts(t)}<p class="tags">${t.tags.map(x => `<span class="tag">${x}</span>`).join('')}</p>
   ${t.masked ? '<p class="note">已遮住內容中的個人資料。</p>' : ''}
   ${t.missing.length ? `<div class="note warn"><b>補上這些會更容易得到回覆</b><ul>${t.missing.map(m => `<li>${m}</li>`).join('')}</ul></div>` : '<p class="note">資料很完整。</p>'}
   <div class="acts"><button class="btn" id="find">確認，找相似病例</button><button class="btn ghost" data-go="new">回去修改</button></div></div></div>`;
};

const simCard = (r, i) => `<li class="sim"><div>${pic(r.c)}</div><div class="grow"><h3>${esc(summary(r.c))}</h3>
  <p><b>像</b>${esc(r.like.join('、')) || '整體狀況'}</p><p><b>不同</b>${esc(r.diff.join('、')) || '沒有明顯差異'}</p>
  <p><b>當時做法</b>${esc(r.c.action)}</p><p><b>結果</b>${esc(r.c.result)}</p></div>
  <div class="side"><span class="tag lv${r.level === '高' ? 1 : 2}">相似：${r.level}</span><button class="btn ghost sm" data-case="${r.c.id}">看完整病例</button></div></li>`;
V.similar = () => {
  const t = AI.tidy(withFiles(S.draft));
  AI.search(t, library()).then(rs => {
    const box = $('#sims'); if (!box) return;
    box.innerHTML = rs.length ? `<ul class="sims">${rs.map(simCard).join('')}</ul>` : '<p class="empty">病例庫裡還沒有夠像的病例。可以直接發到求助版，你的病例會成為第一個參考。</p>';
    $('#simh').textContent = rs.length ? `找到 ${rs.length} 個相似病例` : '沒有找到夠像的病例'; fitRings(box);
  }).catch(() => { $('#sims').innerHTML = '<p class="empty">比對沒有完成。請回上一步檢查影像，或直接發到求助版。</p>'; });
  return `${steps(2)}<h1 id="simh">正在比對病例…</h1><p class="disc">${DISC}</p><div class="cols"><aside><h2>你的病例</h2>${big(t)}<p><b>${esc(summary(t))}</b></p><p class="tags">${t.tags.map(x => `<span class="tag">${x}</span>`).join('')}</p></aside><div><div id="sims" aria-busy="true"></div>${paperBox()}</div></div>
   <div class="acts"><button class="btn" data-go="ask">還是不確定，發到求助版</button><button class="btn ghost" id="done">已有方向，先不發問</button></div>`;
};

V.ask = () => {
  const t = AI.tidy(withFiles(S.draft)), rs = AI.recommend(t, VETS, library(), S.user);
  return `${steps(3)}<h1>發到求助版</h1><p class="lead">平台上所有獸醫都看得到，也都能回覆。</p><form id="af">
   <div class="note preview"><b>${esc(summary(t))}</b><p>${esc(t.question)}</p></div>
   <h2>通知進修${esc(t.kind)}的獸醫</h2><p class="hint">${rs.length ? '不勾也可以，其他獸醫一樣看得到。' : '目前沒有進修這一科的獸醫，發出後所有獸醫一樣看得到，也都能回覆。'}</p><ul class="vets">${rs.map(r => `<li><label><input type="checkbox" name="v" value="${r.v.id}" checked><span class="av">${r.v.name[0]}</span><span class="grow"><b>${r.v.name}</b><span>${r.why.join('、')}</span></span></label></li>`).join('')}</ul>
   <div class="acts"><button class="btn">公開求助</button><button type="button" class="btn ghost" data-go="similar">回到相似病例</button></div></form>`;
};

const reply = (p, r, i, own) => `<li class="${r.by === p.vet ? 'own' : ''}"><div class="by"><b>${nameOf(r.by)}</b><small>${r.by === p.vet ? '提問者' : esc(VETS.find(v => v.id === r.by)?.intro)}</small>${r.type === 'ask' ? '<span class="tag inv">追問</span>' : ''}${r.helpful ? '<span class="tag lv1">有幫助</span>' : ''}</div>
  <p>${esc(r.text)}</p>${r.next ? `<h4>建議下一步</h4><p>${esc(r.next)}</p>` : ''}${r.risk ? `<h4>要注意的風險</h4><p>${esc(r.risk)}</p>` : ''}
  ${r.basis || refsOf(r).length || r.link ? `<p class="src">${[r.basis && `依據：${esc(r.basis)}`, r.link && `文獻：${esc(r.link)}`].filter(Boolean).join('　')}${refsOf(r).map(id => ` <button class="link" data-case="${esc(id)}">看引用的病例 ${esc(id)}</button>`).join('')}</p>` : ''}
  ${own && r.by !== p.vet && r.type !== 'ask' ? `<button class="link" data-helpful="${i}">${r.helpful ? '取消標記' : '標記為有幫助'}</button>` : ''}</li>`;
const answer = () => `<h2>我來回覆</h2><form id="rf" class="answer"><div class="pick"><label><input type="radio" name="type" value="advice" checked> 提供看法</label><label><input type="radio" name="type" value="ask"> 先追問資料</label></div>
  <label class="f">你的看法<textarea name="text" rows="3" required placeholder="你怎麼看這個病例，為什麼"></textarea></label>
  <div class="more"><label class="f">建議下一步<small>（選填）</small><textarea name="next" rows="2" placeholder="接下來先做什麼，看到什麼結果再往哪走"></textarea></label>
  <label class="f">要注意的風險<small>（選填）</small><textarea name="risk" rows="2" placeholder="做之前要先確認什麼，什麼情況不建議這樣做"></textarea></label>
  <div class="row"><label class="f">依據<select name="basis"><option>處理過類似病例</option><option>文獻或指引</option><option>個人推論</option></select></label><div class="f">引用平台病例<small>（選填）</small><button type="button" class="btn ghost sm" id="cite">搜尋並挑選病例</button></div></div><ul id="refs" class="refs"></ul>
  <label class="f">文獻名稱或連結<small>（選填）</small><input name="link" placeholder="方便其他獸醫查證"></label></div><button class="btn">送出回覆</button></form>`;
// 挑選要引用的病例：可搜尋、可勾多筆，收藏的排前面
let picked = new Set();
const refChip = id => { const c = library().find(x => x.id === id); return c ? `<li><input type="hidden" name="ref" value="${esc(id)}"><span><b>${esc(id)}</b> ${esc(summary(c))}</span><button type="button" class="link" data-unref aria-label="不引用 ${esc(id)}">移除</button></li>` : ''; };
function openPicker() {
  picked = new Set($$('#refs [name=ref]').map(i => i.value)); const d = $('#dlg');
  d.innerHTML = `<button class="x" aria-label="關閉">✕</button><h2>挑選要引用的病例</h2><label class="f">搜尋<input id="pq" placeholder="輸入症狀、檢查結果或編號，例如：低血鉀"></label><label class="check"><input type="checkbox" id="pfav"> 只看我收藏的（${favs().length}）</label><ul id="plist" class="plist"></ul><div class="acts pickbar"><button type="button" class="btn" id="usepick"></button></div>`;
  listPicks(); d.showModal(); $('#pq').focus();
}
function listPicks() {
  const w = $('#pq').value.trim(), base = library().filter(c => !$('#pfav').checked || favs().includes(c.id));
  const hits = /^c-?\d+$/i.test(w) ? base.filter(c => c.id.replace('-', '').toLowerCase().includes(w.replace('-', '').toLowerCase())) : AI.searchText(w, base).hits;
  if (!w) hits.sort((a, b) => favs().includes(b.id) - favs().includes(a.id));
  $('#plist').innerHTML = hits.map(c => `<li><label><input type="checkbox" data-pick="${esc(c.id)}" ${picked.has(c.id) ? 'checked' : ''}><span class="grow"><b>${esc(summary(c))}</b><small>${favs().includes(c.id) ? '★ ' : ''}${esc(c.id)}・${esc(c.kind)}・${nameOf(c.vet)}提供</small></span></label><details><summary>看做法與結果</summary><p>${esc(c.action)}。${esc(c.result)}</p></details></li>`).join('') || `<li class="empty">${$('#pfav').checked && !favs().length ? '還沒有收藏。在病例庫打開病例，按「收藏」就會出現在這裡。' : '沒有找到，換個說法試試。'}</li>`;
  $('#usepick').textContent = `引用勾選的病例（${picked.size}）`;
}
document.addEventListener('input', e => { if (e.target.id === 'pq') listPicks(); });

// 相關文獻：到 PubMed 搜尋，只送出英文關鍵字，不送病例內容
const paperBox = () => `<section class="papersbox"><h2>相關文獻</h2><p class="hint">依病例關鍵字搜尋 PubMed 近 10 年的獸醫文獻，只送出關鍵字，不會送出病例內容。</p><button type="button" class="btn ghost sm" id="papers">找相關文獻</button><div id="plist2" aria-live="polite"></div></section>`;
async function showPapers(btn) {
  const c = S.view === 'post' ? post(S.id) : AI.tidy(withFiles(S.draft)), box = $('#plist2'); btn.disabled = true; box.innerHTML = '<p class="hint">正在搜尋…</p>';
  const r = await AI.papers(c), link = `<a href="${esc(r.url)}" target="_blank" rel="noopener">到 PubMed 看全部</a>`, form = !!$('#rf [name=link]');
  if (!box.isConnected) return; btn.disabled = false;
  box.innerHTML = !r.words.length ? '<p class="empty">這個病例沒有認得的關鍵字，沒辦法自動搜尋。</p>' : r.error ? `<p class="empty">現在連不上 PubMed。${link}</p>` : !r.list.length ? `<p class="empty">沒有找到符合的文獻。${link}</p>` :
    `<p class="hint">搜尋：${esc(r.words.join('、'))}（共 ${r.count} 篇，依相關程度排序）</p><ol class="plit">${r.list.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener" lang="en">${esc(x.title)}</a><small>${esc(x.journal)}・${esc(x.year)}</small>${form ? `<button type="button" class="link" data-paper="${esc(`${x.title} ${x.url}`)}">放進我的回覆</button>` : ''}</li>`).join('')}</ol><p class="hint">自動搜尋的結果，是否適用請獸醫自行閱讀判斷。${link}</p>`;
}
V.post = () => {
  const p = post(S.id); if (!p || !p.consent) return `<p class="empty">這個病例已經撤下。</p><button class="btn" data-go="home">回首頁</button>`;
  const own = p.vet === S.user, closed = p.status === 'closed';
  return `<h1>${esc(summary(p))}</h1><p class="lead">${nameOf(p.vet)}提問・<span class="tag ${p.status}">${STATUS[p.status]}</span></p><p class="disc">${DISC}</p><div class="two">
   <div>${own ? face(p) : ''}${big(p)}${facts(p)}${paperBox()}</div>
   <div><h2>討論</h2>${p.invited.length ? `<p class="hint">已通知：${p.invited.map(nameOf).join('、')}</p>` : ''}
    <ul class="talk">${p.replies.map((r, i) => reply(p, r, i, own)).join('') || '<li class="empty">還沒有回覆。</li>'}</ul>
    ${closed ? `<div class="note"><b>結果</b><p>${esc(p.action)}。${esc(p.result)}</p></div>` : own ? `<form id="rf"><label class="f">補充說明<textarea name="text" rows="3" required placeholder="回答追問，或補上新的檢查結果"></textarea></label><button class="btn">送出</button></form>` : answer()}
    ${own ? `<hr><h2>給飼主的說明</h2><form id="of"><label class="f">飼主會在手機上看到<textarea name="note" rows="2" placeholder="例如：已請其他獸醫一起看片子，回診時跟您說明。">${esc(p.ownerNote)}</textarea></label><button class="btn ghost sm">更新說明</button></form><hr><h2>需要轉診嗎</h2><p class="hint">把這個病例整理成一份，交給接手的醫院。</p><button class="btn ghost" data-go="refer" data-id="${p.id}">產生轉診摘要</button>${closed ? '' : '<hr><button class="btn ghost" data-go="close" data-id="' + p.id + '">病例有結果了，整理成新病例</button>'}` : ''}
   </div></div>`;
};

// 轉診摘要：把已經整理好的病例排成可以列印的一份。聯絡資料只用來列印，不儲存
V.refer = () => {
  const p = post(S.id); if (!p || p.vet !== S.user || !p.consent) return V.home();
  const line = (k, l) => `<label class="f">${l}<input name="${k}" autocomplete="off"></label>`, imgs = (p.files || []).filter(f => f.img), says = p.replies.filter(r => r.type === 'advice' && r.by !== p.vet);
  return `<div class="noprint"><button class="link" data-go="post" data-id="${p.id}">回到病例</button></div><h1>轉診摘要</h1><p class="hint noprint">填好後列印，或在列印畫面選「另存為 PDF」。聯絡資料只會印出來，不會存在平台。</p>
  <form id="ref" class="refer"><div class="row">${line('to', '轉往醫院／醫師')}${line('from', '原診所／電話')}${line('own', '飼主姓名／電話')}</div>
   <label class="f">想請對方處理的問題<textarea name="want" rows="3">${esc(p.question)}</textarea></label></form>
  <dl class="facts"><div><dt>毛孩</dt><dd>${[p.pet, p.species, p.breed, p.sex].filter(Boolean).map(esc).join('・')}・${esc(p.age)} 歲${p.weight ? `・${esc(p.weight)} 公斤` : ''}</dd></div><div><dt>主要問題</dt><dd>${esc(p.symptoms)}</dd></div><div><dt>病程</dt><dd>${esc(p.duration) || '未填'}</dd></div><div><dt>原獸醫</dt><dd>${nameOf(p.vet)}</dd></div></dl>
  ${part('病史與用藥', p.history)}${part('理學檢查', p.exam)}${part('其他檢查與結果', p.tests)}${medTable(p.meds)}${part('試過的處置與反應', p.tried)}${part('已經排除', p.ruled)}
  ${p.files?.length ? filesView(p.files.map(f => ({ ...f, img: '' }))) : p.labs?.length ? `<section class="part"><h3>檢驗數值</h3>${labTable(p.labs)}</section>` : ''}
  ${says.length ? `<section class="part"><h3>同行討論過的方向</h3><ul class="says">${says.map(r => `<li>${esc([r.text, r.next && `下一步：${r.next}`, r.risk && `注意：${r.risk}`].filter(Boolean).join(' '))}</li>`).join('')}</ul></section>` : ''}
  ${p.img || imgs.length ? `<section class="part att"><h3>附件</h3><div>${p.img ? `<figure>${film(p.img, p.mark, '病例影像')}<figcaption>影像</figcaption></figure>` : ''}${imgs.map(f => `<figure><img data-img="${esc(f.img)}" alt="${esc(f.type)}"><figcaption>${esc(f.type)}　${day(f.date)}</figcaption></figure>`).join('')}</div></section>` : ''}
  <p class="disc">${DISC}</p><div class="noprint acts"><button class="btn" id="print">列印／存成 PDF</button></div>`;
};

V.close = () => {
  const p = post(S.id); if (!p || p.vet !== S.user) return V.home(); const d = AI.draft(p, nameOf);
  return `<h1>把這次的經驗留給下一位獸醫</h1><p class="lead">AI 已整理討論重點。請補上結果並確認內容，確認後才會存進病例庫。</p><div class="two"><div>${big(p)}${facts(p)}</div>
   <form id="cf"><label class="f">最後做了什麼<input name="action" required placeholder="例如：輸血後改做骨髓切片"></label><label class="f">結果如何<input name="result" required placeholder="例如：確認診斷，調整治療方向"></label>
   <label class="f">討論重點（AI 草稿，可以修改）<textarea name="learn" rows="6" required>${esc(d.learn)}</textarea></label>
   <p class="note">存入時不含毛孩名字、寵物照片與飼主資料。</p><div class="acts"><button class="btn">確認並存入病例庫</button><button type="button" class="btn ghost" data-go="post" data-id="${p.id}">先不要</button></div></form></div>`;
};

let q = '', kind = '全部';
V.library = () => `<h1>病例庫</h1><form id="lf" class="search" role="search"><label class="sr" for="q">用平常的說法找病例</label><input id="q" value="${esc(q)}" placeholder="用症狀或檢驗結果找，例如：貓貧血，血小板偏低"><button class="btn">搜尋</button></form><div class="chips">${['全部', ...inUse(library())].map(k => `<button data-kind="${k}" aria-pressed="${k === kind}">${k}</button>`).join('')}</div><div id="res"></div>`;
function results() {
  const { want, hits } = AI.searchText(q, library().filter(c => kind === '全部' || c.kind === kind));
  $('#res').innerHTML = `<p class="lead">${q ? `${want.length ? `理解為：${want.map(w => `<span class="tag">${w}</span>`).join(' ')}　` : ''}找到 ${hits.length} 個病例` : `共 ${hits.length} 個病例`}</p>` +
    (hits.length ? `<ul class="grid">${hits.map(c => `<li><button class="card" data-case="${c.id}">${pic(c)}<small>${favs().includes(c.id) ? '★ ' : ''}${esc(c.id)}</small><b>${esc(summary(c))}</b><span>${esc(c.action)}</span>${S.added.some(a => a.id === c.id) ? '<span class="tag inv">新加入</span>' : ''}</button></li>`).join('')}</ul>` : '<p class="empty">沒有找到。換個說法試試，或直接發出求助。</p>');
  fitRings($('#res'));
}

V.owner = () => {
  const ps = S.posts.filter(p => p.owner === S.user);
  if (!ps.length) return `<div class="phone"><h1>毛孩的進度</h1><p class="empty">目前沒有分享中的病例。獸醫取得您的同意並發出求助後，會顯示在這裡。</p></div>`;
  return ps.map(p => {
    if (!p.consent) return `<div class="phone"><h1>${esc(p.pet || '毛孩')}的進度</h1><p class="note">您已撤回同意，病例已從平台撤下。有疑問請聯絡${nameOf(p.vet)}。</p></div>`;
    const st = [['已同意分享病例', 1], ['已發到平台，請其他獸醫一起看', 1], ['其他獸醫已回覆', p.replies.some(r => r.by !== p.vet)], [`${nameOf(p.vet)}已整理出結果`, p.status === 'closed']];
    return `<div class="phone wide">${face(p)}<h1>${esc(p.pet || '毛孩')}的進度</h1>
     <div class="ocols"><ol class="prog">${st.map(([t, d]) => `<li class="${d ? 'on' : ''}">${t}<span class="sr">${d ? '（完成）' : '（尚未完成）'}</span></li>`).join('')}</ol>
      <div><div class="note"><b>${nameOf(p.vet)}的說明</b><p>${esc(p.ownerNote) || '還沒有新的說明。'}</p></div>
       <h2>資料分享</h2><p>其他獸醫看得到影像和病況，看不到毛孩的名字、照片與您的個人資料。</p><button class="btn ghost sm" data-withdraw="${p.id}">撤回同意</button></div></div>
     <details class="shared"><summary>看分享出去的內容</summary><p class="hint">這是其他獸醫看到的樣子。看不懂的地方，請直接問${nameOf(p.vet)}。</p><div class="${p.img ? 'two' : ''}">${p.img ? `<div>${big(p)}</div>` : ''}<div>${facts(p)}</div></div></details>
     <p class="disc">${DISC}</p></div>`;
  }).join('');
};

V.login = () => `<div class="login"><div><h1>登入</h1><p class="note">試用版，病例都是虛構的。你輸入的內容只存在這台電腦的瀏覽器，不會上傳，其他人也看不到。請不要放真實的飼主資料。</p><form id="lg"><label class="f">帳號<input name="acct" autocomplete="username" required></label><label class="f">密碼<input name="pw" type="password" autocomplete="current-password" required></label>
  <p class="err" id="lerr" role="alert"></p><button class="btn">登入</button></form></div>
  <div><h2>示範帳號</h2><p class="hint">點一下就會直接登入。獸醫都能看各科，「進修科別」是另外進修過的科，有人問到這一科時會通知他。</p><ul class="accts">${ACCOUNTS.map(a => `<li><button data-acct="${a.id}"><b>${a.name}</b><span>${a.role}</span></button></li>`).join('')}</ul></div>`;

function openCase(id) {
  const c = library().find(x => x.id === id); if (!c) return; const d = $('#dlg');
  d.innerHTML = `<button class="x" aria-label="關閉">✕</button><h2>${esc(summary(c))}</h2><p class="idline">編號 ${esc(c.id)} ${favBtn(c.id)}</p><div class="${c.img ? 'two' : 'one'}">${c.img ? `<div>${big(c)}</div>` : ''}<div>${facts(c)}<dl class="facts hi"><div><dt>當時做法</dt><dd>${esc(c.action)}</dd></div><div><dt>結果</dt><dd>${esc(c.result)}</dd></div><div><dt>留下的經驗</dt><dd class="pre">${esc(c.learn)}</dd></div><div><dt>提供者</dt><dd>${nameOf(c.vet)}</dd></div></dl></div></div>`;
  d.showModal(); fitRings(d); loadImgs(d);
}

/* ---------- 影像與圈選 ---------- */
function shrink(file, max = 900) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const k = Math.min(1, max / im.width), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .85)); };
    im.onerror = () => { URL.revokeObjectURL(u); no(); }; im.src = u;
  });
}
function bindStage() {
  const box = $('#stage .film'); if (!box) return; const im = $('img', box); im.draggable = false; let s = null;
  const at = e => { const r = im.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: r.width, h: r.height }; };
  const draw = m => { $('.ring', box)?.remove(); im.insertAdjacentHTML('afterend', ring(m)); fitRings(box); };
  const mk = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: Math.max(.02, Math.hypot((a.x - b.x) * a.w, (a.y - b.y) * a.h) / 2 / a.w) });
  box.onpointerdown = e => { s = at(e); box.setPointerCapture(e.pointerId); e.preventDefault(); };
  box.onpointermove = e => { if (s) draw(mk(s, at(e))); };
  box.onpointerup = e => { if (!s) return; const b = at(e); const moved = Math.hypot((s.x - b.x) * s.w, (s.y - b.y) * s.h) > 6; S.draft.mark = moved ? mk(s, b) : { x: b.x, y: b.y, r: .05 }; s = null; draw(S.draft.mark); save(); $('#mh').textContent = '已圈選。想重圈，直接在圖上再拖曳一次。'; };
  box.onpointercancel = () => { s = null; };
}
const readForm = () => { const f = $('#nf'); if (!f) return; const o = Object.fromEntries(new FormData(f));
  o.meds = $$('[data-med]', f).map(t => Object.fromEntries($$('[data-m]', t).map(i => [i.dataset.m, i.value.trim()]))).filter(r => Object.values(r).some(Boolean)); o.consent = f.consent.checked; o.shareOwner = f.shareOwner.checked; o.by = S.user; o.age = o.age === '' ? '' : +o.age; o.weight = o.weight === '' ? '' : +o.weight; Object.assign(S.draft, o); };

/* ---------- 繪製與事件 ---------- */
function render() {
  const me = ACCOUNTS.find(a => a.id === S.user); if (!me) S.user = null;
  $('.who').hidden = !me; $('#me').innerHTML = !me ? '' : isOwner() ? me.name : `<button class="link" data-go="mine">${me.name}</button>`;
  const nav = !me || isOwner() ? [] : [['home', '首頁'], ['board', '求助版'], ['new', '我要求助'], ['files', '報告夾'], ['library', '病例庫'], ['mine', '我的紀錄']];
  $('#nav').innerHTML = nav.map(([v, t]) => `<button data-go="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  let v = !me ? 'login' : isOwner() ? 'owner' : (V[S.view] && !['owner', 'login'].includes(S.view) ? S.view : 'home');
  if (['tidy', 'similar', 'ask'].includes(v) && !S.draft?.symptoms) v = 'new';
  $('#app').className = 'v-' + v; $('#app').innerHTML = V[v](); fitRings($('#app'));
  loadImgs($('#app')); if (v === 'new') bindStage(); if (v === 'report') bindCover(); if (v === 'library') results(); picked = new Set();
}
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) { if (e.target === $('#dlg')) $('#dlg').close(); return; }
  if (t.dataset.go) { if ($('#nf')) readForm(); if (isOwner() || !S.user) return; return go(t.dataset.go, t.dataset.id || S.id); }
  if (t.dataset.case) return openCase(t.dataset.case);
  if (t.classList.contains('x')) return $('#dlg').close();
  if (t.dataset.withdraw) { if (confirm('撤回後，這個病例會從平台撤下，其他獸醫就看不到了。確定撤回嗎？')) { const p = post(t.dataset.withdraw); p.consent = false; S.added = S.added.filter(c => c.from !== p.id); save(); render(); toast('已撤回，病例已撤下'); } return; }
  if (t.id === 'reset') { if (confirm('清除所有操作，回到示範的起點？')) { { const u = S.user; S = fresh(); S.user = u; Store.clear(); } q = ''; kind = '全部'; save(); render(); toast('已回到起點'); } return; }
  if (t.dataset.fill) { const d = DEMOS[t.dataset.fill], x = t.dataset.fill === 'film'; S.draft = { ...structuredClone(d), img: x ? SEED.demoImg : null, mark: null, consent: false, shareOwner: true, by: S.user }; save(); render(); for (const f of SEED.demoFiles[t.dataset.fill]) if (!myFiles().some(y => y.pet === d.pet && y.date === f.date && y.type === f.type)) newFile({ ...structuredClone(f), pet: d.pet, ok: true }); S.draft.files = myFiles().filter(y => y.pet === d.pet && y.ok).map(y => y.id); save(); render(); if (x) toast('已填入，請到下方的影像圈出結節'); else addPhotos(SEED.reports, S.draft); return; }
  if (t.dataset.bkind) { bkind = t.dataset.bkind; return render(); }
  if (t.dataset.kind) { kind = t.dataset.kind; if (S.view !== 'library') q = ''; else q = $('#q').value.trim(); return go('library'); }
  if (t.dataset.acct) { return signIn(t.dataset.acct); }
  if (t.dataset.helpful) { const r = post(S.id).replies[+t.dataset.helpful]; r.helpful = !r.helpful; save(); const y = scrollY; render(); return scrollTo(0, y); }
  if (t.dataset.file) return openFile(t.dataset.file);
  if (t.dataset.zoom) { const d = $('#dlg'); d.innerHTML = `<button class="x" aria-label="關閉">✕</button><img class="zoom" data-img="${esc(t.dataset.zoom)}" alt="報告照片">`; if (!d.open) d.showModal(); return loadImgs(d); }
  if (t.dataset.attach) { readForm(); (S.draft.files ||= []).push(t.dataset.attach); return stay(); }
  if (t.dataset.detach) { readForm(); S.draft.files = S.draft.files.filter(x => x !== t.dataset.detach); return stay(); }
  if (t.dataset.ftype) { ftype = t.dataset.ftype; return render(); }
  if (t.dataset.askpet) { if (S.draft?.symptoms && S.draft.pet !== t.dataset.askpet && !confirm('你有一份還沒送出的求助，要改成新的嗎？')) return; const n = t.dataset.askpet; if (S.draft?.pet !== n) S.draft = { species: '貓', pet: n, by: S.user }; S.draft.files = myFiles().filter(f => f.pet === n && f.type !== '參考表').map(f => f.id); return go('new'); }
  if (t.id === 'addmed') { readForm(); (S.draft.meds ||= []).push({}); stay(); return $$('[data-m=name]').pop().focus(); }
  if (t.dataset.nomed) { t.closest('tr').remove(); readForm(); return stay(); }
  if (t.dataset.fav) { const l = favs(), id = t.dataset.fav, i = l.indexOf(id); i < 0 ? l.push(id) : l.splice(i, 1); save(); t.outerHTML = favBtn(id); $(`[data-fav="${id}"]`)?.focus(); if (S.view === 'library') results(); else if (S.view === 'mine') render(); return; }
  if (t.dataset.mtab) { mtab = t.dataset.mtab; return render(); }
  if (t.id === 'cite') return openPicker();
  if (t.dataset.unref) { t.closest('li').remove(); return; }
  if (t.id === 'usepick') { $('#refs').innerHTML = [...picked].map(refChip).join(''); return $('#dlg').close(); }
  if (t.id === 'papers') return showPapers(t);
  if (t.dataset.paper) { const i = $('#rf [name=link]'); i.value = t.dataset.paper; $('#rf [value=advice]').checked = true; $('#rf [name=basis]').value = '文獻或指引'; i.scrollIntoView({ block: 'center' }); i.focus(); return toast('已放進回覆的文獻欄'); }
  if (t.id === 'typed') { readForm(); const f = newFile({ type: '血球計數', pet: S.draft.pet || '', rows: [] }); (S.draft.files ||= []).push(f.id); return openFile(f.id); }
  if (t.id === 'print') return print();
  if (t.id === 'back') { readFile(); return go(S.back === 'new' ? 'new' : 'files'); }
  if (t.id === 'addrow') { readFile(); const f = file(S.id); f.rows.push({ code: '', value: '', unit: '', lo: '', hi: '' }); f.ok = false; stay(); return $$('[data-k=code]').pop().focus(); }
  if (t.dataset.norow) { readFile(+t.dataset.norow); return stay(); }
  if (t.id === 'uncover') { readFile(); const f = file(S.id); f.cover.pop(); f.ok = false; return stay(); }
  if (t.id === 'delfile') { if (!confirm('刪除後無法復原。確定刪除這份報告嗎？')) return; const f = file(S.id); S.files = S.files.filter(x => x !== f); if (S.draft?.files) S.draft.files = S.draft.files.filter(x => x !== f.id); if (f.img) Store.del(f.img); go(S.back === 'new' ? 'new' : 'files'); return toast('已刪除報告'); }
  if (t.id === 'nophoto') { readForm(); S.draft.photo = null; save(); return render(); }
  if (t.id === 'noimg') { readForm(); S.draft.img = S.draft.mark = null; save(); return render(); }
  if (t.id === 'logout') { if ($('#nf')) readForm(); S.user = null; S.view = 'home'; S.id = null; q = ''; kind = '全部'; save(); render(); scrollTo(0, 0); return toast('已登出'); }
  if (t.id === 'find') return go('similar');
  if (t.id === 'done') { S.draft = null; go('home'); toast('沒有發出求助，病例未分享'); }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'pfav') return listPicks();
  if (e.target.dataset.pick) { e.target.checked ? picked.add(e.target.dataset.pick) : picked.delete(e.target.dataset.pick); $('#usepick').textContent = `引用勾選的病例（${picked.size}）`; return; }
  if (e.target.matches('#pf [name=type]')) { readFile(); return stay(); }
  if (e.target.id === 'report' && e.target.files.length) { const inForm = S.view === 'new'; if (inForm) readForm(); try { const p = await Promise.all([...e.target.files].slice(0, 12).map(f => shrink(f, 2000))); await addPhotos(p, inForm ? S.draft : null); } catch { toast('有檔案打不開，請改用 JPG 或 PNG 照片'); } return; }
  if (e.target.id === 'photo' && e.target.files[0]) { readForm(); try { S.draft.photo = await shrink(e.target.files[0], 400); save(); render(); } catch { toast('這個檔案打不開，請改用 JPG 或 PNG 照片'); } }
  if (e.target.id === 'file' && e.target.files[0]) { readForm(); try { S.draft.img = await shrink(e.target.files[0]); S.draft.mark = null; save(); render(); } catch { toast('這個檔案打不開，請改用 JPG 或 PNG 影像'); } }
});
function signIn(id) { if (S.draft && S.draft.by !== id) S.draft = null; S.user = id; mtab = 'asked'; go('home'); } // 草稿只留給本人
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'lg') {
    const a = ACCOUNTS.find(x => x.id === v.acct.trim().toLowerCase());
    if (!a || v.pw !== DEMO_PW) { $('#lerr').textContent = '帳號或密碼不正確'; f.elements.pw.focus(); return; }
    return signIn(a.id);
  }
  if (f.id === 'nf') {
    readForm(); const d = S.draft, er = $('#err');
    const m = [[d.age === '' || d.age == null, 'age', '請填年齡'], [!d.kind, 'kind', '請選擇想問哪一科'], [!d.symptoms?.trim(), 'symptoms', '請用一句話寫下主要問題'], [!d.question?.trim(), 'question', '請寫下想問的問題'], [!d.consent, 'consent', '需要先取得飼主同意，才能分享病例']].find(x => x[0]);
    if (m) { er.textContent = m[2]; f.elements[m[1]].focus(); return; }
    const fs = attached(d); if (fs.some(f => f.state === 'reading')) { er.textContent = '報告還在讀取，請稍等一下'; return; }
    if (fs.some(f => !f.ok)) { er.textContent = '還有報告沒核對，請點開確認數字，並把姓名、電話遮好'; return; }
    for (const f of fs) if (!f.pet) f.pet = d.pet?.trim() || '';
    go('tidy');
  }
  if (f.id === 'af' && !f.querySelector('.btn').disabled) {
    const t = AI.tidy(withFiles(S.draft)); delete t.by; delete t.missing; delete t.reports; delete t.labok; delete t.tags; delete t.masked;
    f.querySelector('.btn').disabled = true;
    const shared = []; // 只帶遮好個資的照片，毛孩名字不帶出去
    for (const x of t.files) { let img = ''; if (x.img) { img = 'S' + Date.now() + x.id; const src = await Store.get(x.img); if (src) await Store.put(img, await paint(src, x.cover)); else img = ''; } shared.push({ type: x.type, date: x.date, rows: x.rows, note: x.note, img }); }
    t.files = shared;
    const p = { ...t, id: 'P-' + Date.now(), vet: S.user, status: 'open', invited: new FormData(f).getAll('v'), replies: [], ownerNote: '', owner: t.shareOwner ? 'owner' : '' };
    S.posts.unshift(p); S.draft = null; go('post', p.id); toast('已發到求助版，所有獸醫都看得到');
  }
  if (f.id === 'rf') { const p = post(S.id), x = AI.mask(v.text.trim()); if (!x) return; p.replies.push(S.user === p.vet || v.type === 'ask' ? { by: S.user, type: S.user === p.vet ? 'note' : 'ask', text: x } : { by: S.user, type: 'advice', text: x, next: AI.mask(v.next.trim()), risk: AI.mask(v.risk.trim()), basis: v.basis, ref: new FormData(f).getAll('ref'), link: v.link.trim() }); if (S.user !== p.vet) p.status = 'talking'; save(); render(); toast('已送出'); }
  if (f.id === 'pf') {
    readFile(); const x = file(S.id);
    if (x.rows.some(r => !r.code || !r.value)) { $('#perr').textContent = `每一項都要有項目名稱和${PICK[x.type] ? '結果' : '數值'}，用不到的請刪除`; return; }
    if (!PICK[x.type] && x.rows.some(r => Report.num(r.value) == null && !/[陰陽]性|檢出/.test(r.value))) { $('#perr').textContent = '數值欄請填數字，或照報告填陰性、陽性'; return; }
    if (!x.img && !x.rows.length && !x.note) { $('#perr').textContent = '請至少輸入一項數值或補充說明'; return; }
    x.note = AI.mask(x.note); x.ok = true; go(S.back === 'new' ? 'new' : 'files'); toast('報告已收進報告夾');
  }
  if (f.id === 'of') { post(S.id).ownerNote = v.note.trim(); save(); toast('飼主端已更新'); }
  if (f.id === 'cf') {
    const p = post(S.id); Object.assign(p, { action: AI.mask(v.action.trim()), result: AI.mask(v.result.trim()), status: 'closed' });
    const { pet, photo, owner, shareOwner, replies, invited, ownerNote, consent, status, ...c } = p; c.files = (c.files || []).filter(x => x.rows.length || x.note).map(x => ({ ...x, img: '' })); // 照片不進病例庫
    S.added.unshift({ ...c, id: newNo(), from: p.id, learn: AI.mask(v.learn.trim()) }); q = ''; kind = '全部'; go('library'); toast('已存入病例庫，下一位獸醫找得到了');
  }
  if (f.id === 'lf') { q = $('#q').value.trim(); results(); }
});
render();
