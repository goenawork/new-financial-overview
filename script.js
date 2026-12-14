const SB_URL = 'https://qxfqfxrwfzqaqnpbcznh.supabase.co';
const SB_KEY = 'sb_publishable_Kgw3SnmdFOaHQkZVAiIG2g_SEW-qQwm';   // kunci publishable: aman di web (data dilindungi RLS)
const ADMIN_FN = 'smooth-endpoint';   // GANTI dengan nama Edge Function admin-mu jika Supabase memberi nama lain
const sb = supabase.createClient(SB_URL, SB_KEY);
let ACCOUNT_NAME = '';
const MONTHS = ['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI','AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
const SHORT = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const TOK = {JAN:0,FEB:1,MAR:2,APR:3,MEI:4,MAY:4,JUN:5,JUL:6,AGU:7,AGT:7,AUG:7,SEP:8,SEPT:8,OKT:9,OCT:9,NOV:10,NOP:10,DES:11,DEC:11};
const DEFAULT_CATS = ['BBM','JAJAN','MAKAN','MONTHLY NEED','KUOTA','KEPERLUAN'];
const RESERVED = ['month','bulan','year','tahun','budget','total','difference','selisih','sisa','row'];
const COLORS = ['#F93976','#FF5A5F','#FF7E67','#FF9F70','#FFBC7A','#FFD884','#F48C8C','#FF8A1F'];
const TIP = { tooltip: { callbacks: { label: c => ' ' + (c.dataset.label || c.label) + ': ' + rp(c.raw) } } };

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const pad = n => String(n).padStart(2, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const rp = n => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n);
const pick = (o, names) => { const k = Object.keys(o).find(k => names.includes(norm(k))); return k === undefined ? undefined : o[k]; };
const num = v => typeof v === 'number' ? v : (parseFloat(String(v || '0').replace(/[^0-9,-]+/g, '')) || 0);
const sum = a => a.reduce((x, y) => x + y, 0);

let globalData = [], globalBudget = [], backendCats = null;
const now = new Date();
const state = { view: 'home', year: now.getFullYear(), month: now.getMonth() };
const charts = {};
let editing = null, quickList = [];

/* ---------- Helper tanggal & data ---------- */
function monthIdx(v) {
  if (v == null) return -1;
  const s = String(v).trim().toUpperCase();
  if (/^\d{1,2}$/.test(s)) { const n = +s - 1; return n >= 0 && n < 12 ? n : -1; }
  const i = MONTHS.indexOf(s); if (i >= 0) return i;
  const t = TOK[s.slice(0, 4)] ?? TOK[s.slice(0, 3)];
  return t === undefined ? -1 : t;
}
function parseDate(raw) {
  if (raw == null || raw === '') return null;
  const s = String(raw).trim(); let m;
  const loc = d => isNaN(d) ? null : { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
  if (/T.*(Z|[+-]\d\d:?\d\d)$/.test(s)) return loc(new Date(s));
  if (m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)) return { y: +m[1], m: m[2] - 1, d: +m[3] };
  if (m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/)) return { y: m[3].length == 2 ? 2000 + +m[3] : +m[3], m: m[2] - 1, d: +m[1] };
  const w = (s.match(/[A-Za-z]+/g) || []).map(monthIdx).find(i => i >= 0), n = (s.match(/\d+/g) || []).map(Number);
  if (w !== undefined) { const y = n.find(x => x >= 100), d = n.find(x => x >= 1 && x <= 31); if (d) return { y: y || null, m: w, d }; }
  return loc(new Date(s));
}
function txs() {
  return globalData.map((r, i) => {
    const dt = parseDate(pick(r, ['tanggal', 'date'])) || { y: null, m: -1, d: 0 };
    const c = String(pick(r, ['category', 'kategori']) || '').toUpperCase();
    return { ...dt, i, needs: String(pick(r, ['needs']) || 'LAINNYA').toUpperCase(), desc: pick(r, ['keterangan', 'description', 'deskripsi']) || '',
      amt: num(pick(r, ['nominal', 'amount'])), type: /SAVING|TABUNGAN/.test(c) ? 'SAVING' : /INCOME|PEMASUKAN/.test(c) ? 'INCOME' : (/EXPENSES|PENGELUARAN/.test(c) ? 'EXPENSES' : ''), toBudget: r._tb !== false };
  });
}
const inPeriod = t => t.m === state.month && (t.y === null || t.y === state.year);

function budgetFor(y, m) {
  let rows = globalBudget.filter(r => monthIdx(pick(r, ['month', 'bulan'])) === m);
  if (rows.some(r => { const v = pick(r, ['year', 'tahun']); return v !== undefined && v !== ''; })) rows = rows.filter(r => +pick(r, ['year', 'tahun']) === y);
  const r = rows[0]; const extra = txs().filter(t => t.m === m && (t.y === null || t.y === y) && t.type === 'INCOME' && t.toBudget).reduce((a, t) => a + t.amt, 0);   // pemasukan menambah budget
  if (!r) return { found: extra > 0, base: 0, extra, total: extra, cats: {} };
  const cats = {};
  Object.keys(r).forEach(k => { if (!RESERVED.includes(norm(k)) && num(r[k]) > 0) cats[norm(k)] = num(r[k]); });
  const base = num(pick(r, ['budget', 'total'])) || sum(Object.values(cats));
  return { found: true, base, extra, total: base + extra, cats };
}
function categories() {
  if (backendCats) return backendCats;
  const l = [...DEFAULT_CATS];
  globalBudget.forEach(r => Object.keys(r).forEach(k => { if (!RESERVED.includes(norm(k)) && !l.some(c => norm(c) === norm(k))) l.push(k.toUpperCase()); }));
  return l;
}

/* ---------- UI umum ---------- */
function chart(id, cfg) {
  charts[id]?.destroy();
  cfg.options = { responsive: true, maintainAspectRatio: false, ...cfg.options };
  charts[id] = new Chart($('#' + id), cfg);
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2800); }

function buildPeriod() {
  const ys = [2026, 2027, state.year, now.getFullYear() + 1, ...txs().map(t => t.y).filter(Boolean)];
  const years = []; for (let y = Math.min(...ys); y <= Math.max(...ys); y++) years.push(y);
  $$('[data-period]').forEach(el => {
    el.innerHTML = `<div class="filter-group"><label>Tahun</label><select class="year-selector">${years.map(y => `<option>${y}</option>`).join('')}</select></div>` +
      (el.dataset.period === 'ym' ? `<div class="filter-group"><label>Bulan</label><select class="month-selector">${MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('')}</select></div>` : '');
  });
  syncPeriod();
}
function syncPeriod() { $$('.year-selector').forEach(s => s.value = state.year); $$('.month-selector').forEach(s => s.value = state.month); }
document.addEventListener('change', e => {
  if (e.target.matches('.year-selector')) state.year = +e.target.value;
  else if (e.target.matches('.month-selector')) state.month = +e.target.value;
  else return;
  syncPeriod(); render();
});

function setView(v) {
  state.view = v;
  $$('.view').forEach(e => e.hidden = e.id !== 'view-' + v);
  $$('.nav-item[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  render(); scrollTo(0, 0);
}
function render() { ({ home: renderHome, transaction: renderTx, budget: renderBudget, akun: renderAkun })[state.view](); }

/* ---------- HOME ---------- */
function renderHome() {
  const T = txs().filter(t => inPeriod(t) && t.type === 'EXPENSES'), b = budgetFor(state.year, state.month);
  const cm = {}, dm = {};
  T.forEach(t => { cm[t.needs] = (cm[t.needs] || 0) + t.amt; dm[t.d] = (dm[t.d] || 0) + t.amt; });
  const total = sum(T.map(t => t.amt)), pct = b.total > 0 ? Math.round(total / b.total * 100) : 0;
  $('#total-expenses').textContent = rp(total);
  $('#month-budget').textContent = rp(b.total);
  $('#recent-budget').textContent = rp(b.total - total);
  $('#progress-percentage').textContent = pct + '%';
  $('#budget-progress').style.width = Math.min(pct, 100) + '%';
  const dim = new Date(state.year, state.month + 1, 0).getDate(), td = new Date(), left = b.total - total;
  const cur = td.getFullYear() === state.year && td.getMonth() === state.month, dl = dim - td.getDate() + 1;
  $('#daily-left').textContent = !b.found ? '' : left < 0 ? 'Over budget by ' + rp(-left)
    : cur ? `${rp(Math.floor(left / dl))}/day left for ${dl} more day${dl > 1 ? 's' : ''}` : `Average ${rp(Math.round(total / dim))}/day`;
  const pc = pct >= 100 ? '#ff5252' : pct >= 75 ? '#ff8a1f' : '#00b894';
  $('#budget-progress').style.background = pc; $('#progress-percentage').style.color = pc;
  const nt = $('#budget-note'); nt.hidden = b.found;
  if (!b.found) {
    const r0 = globalBudget[0];
    nt.textContent = 'Budget bulan ini belum ditemukan. Baris budget terbaca: ' + globalBudget.length +
      (r0 ? '; kolom: ' + Object.keys(r0).join(', ') + '; contoh month: "' + (pick(r0, ['month', 'bulan']) ?? '(tidak ada kolom month)') + '"'
          : ' (kosong: cek nama tab BUDGET dan pastikan header ada di baris 1)');
  }

  const ce = Object.entries(cm).sort((a, b) => b[1] - a[1]); // urut nominal terbesar
  chart('donutChart', { type: 'doughnut', data: { labels: ce.map(e => e[0]), datasets: [{ data: ce.map(e => e[1]), backgroundColor: ce.map((_, i) => COLORS[i % COLORS.length]), borderWidth: 0 }] },
    options: { cutout: '60%', plugins: { ...TIP, legend: { position: 'right' } } } });
  const days = Object.keys(dm).map(Number).sort((a, b) => a - b), lab = days.map(d => pad(d) + ' ' + SHORT[state.month]);
  chart('lineChart', { type: 'line', data: { labels: lab, datasets: [{ label: 'EXPENSES', data: days.map(d => dm[d]), borderColor: '#F93976', backgroundColor: 'rgba(249,57,118,.2)', fill: true, tension: .1 }] }, options: { plugins: TIP } });

  const names = new Set([...Object.keys(cm), ...categories().filter(c => b.cats[norm(c)])]);
  const rows = [...names].filter(c => c !== 'LAINNYA' || cm[c]).map(c => ({ c, e: cm[c] || 0, bg: b.cats[norm(c)] || 0 })).sort((x, y) => y.e - x.e || y.bg - x.bg);
  $('#category-table tbody').innerHTML = rows.map(({ c, e, bg }) => {
    const p = bg ? Math.round(e / bg * 100) : 0;
    return `<tr><td>${esc(c)}</td><td data-label="Expenses">${rp(e)}</td><td data-label="Budget">${bg ? rp(bg) : '-'}</td>
      <td data-label="Saldo" class="${bg && e > bg ? 'neg' : ''}">${bg ? rp(bg - e) : '-'}</td>
      <td data-label="Persentase">${bg ? `<span class="mini"><i style="width:${Math.min(p, 100)}%"></i></span>${p}%` : '-'}</td></tr>`;
  }).join('');
  $('#date-table tbody').innerHTML = days.map((d, i) => `<tr><td>${lab[i]}</td><td data-label="Total">${rp(dm[d])}</td></tr>`).join('');
}

/* ---------- TRANSACTION ---------- */
function renderTx() {
  const T = txs().filter(inPeriod).reverse().sort((a, b) => b.d - a.d);
  const ex = sum(T.filter(t => t.type === 'EXPENSES').map(t => t.amt)), sv = sum(T.filter(t => t.type === 'SAVING').map(t => t.amt));
  $('#tx-summary').innerHTML = `<div class="stat-card primary-card"><h3>Expenses</h3><h2>${rp(ex)}</h2></div><div class="stat-card"><h3>Saving</h3><h2>${rp(sv)}</h2></div><div class="stat-card"><h3>Jumlah Transaksi</h3><h2>${T.length}</h2></div>`;
  let html = '', last = null;
  T.forEach(t => {
    if (t.d !== last) { last = t.d; html += `<div class="tx-day">${new Date(t.y || state.year, t.m, t.d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>`; }
    const s = t.type !== 'EXPENSES';
    html += `<div class="tx" data-i="${t.i}"><div><b>${esc(t.desc || (t.type === 'INCOME' ? 'Pemasukan' : '-'))}</b><small>${esc(t.needs)} · ${t.type || '-'}</small></div><span class="${s ? 'pos' : 'neg'}">${s ? '+' : '-'}${rp(t.amt)}</span></div>`;
  });
  $('#tx-list').innerHTML = html || '<p class="note">Belum ada transaksi di bulan ini.</p>';
}

/* ---------- BUDGET ---------- */
function renderBudget() {
  const b = budgetFor(state.year, state.month);
  $('#budget-card').innerHTML = `<h3>Budget ${MONTHS[state.month]} ${state.year}</h3>${b.extra ? `<p class="note">+ ${rp(b.extra)} dari pemasukan bulan ini</p>` : ''}
    <div class="input-group"><label>Total budget bulan ini</label><input type="number" id="b-total" inputmode="numeric" value="${b.base || ''}" placeholder="0"></div>
    <h3 class="sub">Budget per kategori</h3>
    ${categories().map(c => `<div class="cat-row"><span>${esc(c)}</span><input type="number" inputmode="numeric" data-cat="${esc(c)}" value="${b.cats[norm(c)] || ''}" placeholder="0">
      <button class="icon-btn" data-edit="${esc(c)}" aria-label="Ubah">✎</button><button class="icon-btn" data-del="${esc(c)}" aria-label="Hapus">🗑</button></div>`).join('')}
    <div class="cat-row"><input id="new-cat" placeholder="Kategori baru"><button class="btn-sm" id="add-cat">Tambah</button></div>
    <button class="btn-submit" id="save-budget">Simpan Budget</button>`;
}
function ready() { if (!backendCats) { toast('Apps Script belum diperbarui (pakai Code.gs terbaru)'); return false; } return true; }
function afterChange(msg) { toast(msg); renderBudget(); setTimeout(loadDashboardData, 1500); }

$('#budget-card').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || !ready()) return;
  if (t.id === 'add-cat') {
    const name = $('#new-cat').value.trim().toUpperCase();
    if (!name || categories().some(c => norm(c) === norm(name))) return toast('Nama kosong atau sudah ada');
    post({ action: 'addCategory', name }); backendCats.push(name); afterChange('Kategori ditambahkan');
  } else if (t.dataset.edit) {
    const old = t.dataset.edit, nn = (prompt('Nama baru untuk kategori ' + old, old) || '').trim().toUpperCase();
    if (!nn || nn === old) return;
    post({ action: 'renameCategory', oldName: old, newName: nn }); backendCats = backendCats.map(c => c === old ? nn : c); afterChange('Kategori diubah');
  } else if (t.dataset.del) {
    const c = t.dataset.del; if (!confirm(`Hapus kategori ${c}? Budget kategori ini ikut terhapus (transaksi lama tetap ada).`)) return;
    post({ action: 'deleteCategory', name: c }); backendCats = backendCats.filter(x => x !== c); afterChange('Kategori dihapus');
  } else if (t.id === 'save-budget') {
    const cats = {}; $$('#budget-card [data-cat]').forEach(i => cats[i.dataset.cat] = +i.value || 0);
    const total = +$('#b-total').value || sum(Object.values(cats));
    post({ action: 'saveBudget', month: MONTHS[state.month], year: state.year, budget: total, categories: cats });
    const row = { month: MONTHS[state.month], year: state.year, budget: total }; Object.keys(cats).forEach(k => row[k.toLowerCase()] = cats[k]);
    globalBudget = globalBudget.filter(r => monthIdx(pick(r, ['month', 'bulan'])) !== state.month).concat(row);
    afterChange('Budget disimpan');
  }
});

/* ---------- AKUN ---------- */
function renderAkun() {   // menu Statistik
  const all = txs(), sumBy = (arr, ty) => sum(arr.filter(t => t.type === ty).map(t => t.amt));
  const card = (h, v, cls = '') => `<div class="stat-card ${cls}"><h3>${h}</h3><h2>${v}</h2></div>`;
  $('#st-all').innerHTML = card('Total Expenses (all time)', rp(sumBy(all, 'EXPENSES')), 'primary-card') + card('Total Saving', rp(sumBy(all, 'SAVING'))) + card('Total Income', rp(sumBy(all, 'INCOME')));

  const Y = all.filter(t => t.y === state.year), E = Y.filter(t => t.type === 'EXPENSES');
  const byMonth = Array(12).fill(0), byDay = {}, cm = {}, items = {};
  E.forEach(t => {
    byMonth[t.m] += t.amt; const k = t.m * 100 + t.d; byDay[k] = (byDay[k] || 0) + t.amt; cm[t.needs] = (cm[t.needs] || 0) + t.amt;
    const n = String(t.desc).replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (n) { const e = items[n.toLowerCase()] ||= { n, c: 0, s: 0 }; e.c++; e.s += t.amt; }
  });
  const total = sum(byMonth), active = byMonth.filter(v => v > 0).length, ce = Object.entries(cm).sort((a, b) => b[1] - a[1]);
  const days = state.year < now.getFullYear() ? 365 : state.year === now.getFullYear() ? Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5) : 0;
  const td = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0], tm = byMonth.indexOf(Math.max(...byMonth));
  const box = (l, v) => `<div><small>${l}</small><b>${v}</b></div>`;
  $('#st-title').textContent = 'Tahun ' + state.year;
  $('#st-year').innerHTML = box('Total pengeluaran', rp(total)) + box('Jumlah transaksi', Y.length)
    + box('Rata-rata per bulan', active ? rp(Math.round(total / active)) : '-') + box('Rata-rata per hari', days && total ? rp(Math.round(total / days)) : '-')
    + box('Bulan terboros', total ? `${SHORT[tm]} · ${rp(byMonth[tm])}` : '-')
    + box('Hari terboros', td ? `${pad(td[0] % 100)} ${SHORT[Math.floor(td[0] / 100)]} · ${rp(td[1])}` : '-')
    + box('Kategori terbesar', ce.length ? `${ce[0][0]} · ${rp(ce[0][1])}` : '-');

  chart('akunCat', { type: 'bar', data: { labels: ce.map(e => e[0]), datasets: [{ label: 'Pengeluaran', data: ce.map(e => e[1]), backgroundColor: ce.map((_, i) => COLORS[i % COLORS.length]) }] },
    options: { indexAxis: 'y', plugins: { ...TIP, legend: { display: false } } } });
  chart('akunMonth', { type: 'bar', data: { labels: SHORT, datasets: [{ label: 'Pengeluaran', data: byMonth, backgroundColor: '#FF8A1F' },
    { type: 'line', label: 'Budget', data: MONTHS.map((_, i) => budgetFor(state.year, i).total), borderColor: '#F93976', tension: .2 }] }, options: { plugins: TIP } });
  // Perbandingan bulan berjalan vs bulan sebelumnya per kategori
  const cy = now.getFullYear(), cmn = now.getMonth(), py = cmn ? cy : cy - 1, pm = cmn ? cmn - 1 : 11;
  const agg = (y, m) => { const o = {}; all.filter(t => t.type === 'EXPENSES' && t.m === m && t.y === y).forEach(t => o[t.needs] = (o[t.needs] || 0) + t.amt); return o; };
  const cur = agg(cy, cmn), prv = agg(py, pm);
  const names = [...new Set([...Object.keys(cur), ...Object.keys(prv)])].sort((a, b) => (cur[b] || 0) - (cur[a] || 0) || (prv[b] || 0) - (prv[a] || 0));
  $('#cmp-title').textContent = `${SHORT[cmn]} ${cy} vs ${SHORT[pm]} ${py}`;
  chart('cmpChart', { type: 'bar', data: { labels: names, datasets: [
    { label: `${SHORT[pm]} ${py}`, data: names.map(n => prv[n] || 0), backgroundColor: '#dfe6e9' },
    { label: `${SHORT[cmn]} ${cy}`, data: names.map(n => cur[n] || 0), backgroundColor: '#FF8A1F' }] }, options: { indexAxis: 'y', plugins: TIP } });
  $('#cmp-list').innerHTML = names.map(n => {
    const c = cur[n] || 0, p = prv[n] || 0, d = c - p, pc = p ? (d > 0 ? '+' : '') + Math.round(d / p * 100) + '%' : 'baru';
    return `<div class="tx"><div><b>${esc(n)}</b><small>${rp(p)} → ${rp(c)}</small></div><span class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${rp(Math.abs(d))} (${pc})</span></div>`;
  }).join('') || '<p class="note">Belum ada data.</p>';
  const top = Object.values(items).sort((a, b) => b.c - a.c || b.s - a.s).slice(0, 5);
  $('#st-top').innerHTML = top.map((e, i) => `<div class="tx"><div><b>${i + 1}. ${esc(e.n)}</b><small>${e.c}x dibeli</small></div><span>${rp(e.s)}</span></div>`).join('') || '<p class="note">Belum ada data.</p>';
}

/* ---------- Modal input ---------- */
function openModal(ev) {
  editing = typeof ev === 'number' ? ev : null; $('#transaction-form').reset();
  $('#needs').innerHTML = '<option value="" disabled selected>Pilih Kategori...</option>' + [...new Set([...categories(), 'LAINNYA'])].map(c => `<option>${esc(c)}</option>`).join('');
  $('#date').value = new Date(Date.now() - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const et = editing === null ? null : txs()[editing];
  $('#modal-title').textContent = et ? 'Edit Transaction' : 'Input New Transaction';
  $('#btn-delete').hidden = !et; $('#quick-chips').hidden = !!et;
  if (et) {
    ensureNeeds(et.needs);
    if (et.m >= 0) $('#date').value = `${et.y || state.year}-${pad(et.m + 1)}-${pad(et.d)}`;
    $('#needs').value = et.needs; $('#amount').value = et.amt; $('#description').value = et.desc; $('#category').value = et.type || 'EXPENSES';
  } else renderQuick();
  syncType(); $('#modal').hidden = false; $('#nav-input').classList.add('active');
}
function closeModal() { editing = null; $('#modal').hidden = true; $('#nav-input').classList.remove('active'); }
$('#nav-input').addEventListener('click', () => openModal());
$('#tx-list').addEventListener('click', e => { const t = e.target.closest('[data-i]'); if (t) openModal(+t.dataset.i); });

function ensureNeeds(n) { if (![...$('#needs').options].some(o => o.value === n)) $('#needs').add(new Option(n)); }
function quickItems() {
  const m = {};
  txs().forEach(t => {
    if (t.type !== 'EXPENSES' || !t.desc) return;
    const name = String(t.desc).replace(/\s*\([^)]*\)\s*$/, '').trim(), k = name.toLowerCase(); if (!k) return;
    const e = m[k] || (m[k] = { n: 0 }); e.n++; Object.assign(e, { name, needs: t.needs, amt: t.amt, cat: t.type });
  });
  return Object.values(m).sort((a, b) => b.n - a.n);
}
function renderQuick() {
  quickList = quickItems();
  $('#desc-list').innerHTML = quickList.map(e => `<option value="${esc(e.name)}">`).join('');
  $('#quick-chips').innerHTML = quickList.slice(0, 6).map((e, i) => `<button type="button" class="chip" data-q="${i}">${esc(e.name)} · ${rp(e.amt)}</button>`).join('');
}
$('#quick-chips').addEventListener('click', ev => {
  const b = ev.target.closest('[data-q]'); if (!b) return;
  const e = quickList[+b.dataset.q]; ensureNeeds(e.needs);
  $('#description').value = e.name; $('#needs').value = e.needs; $('#amount').value = e.amt; $('#category').value = e.cat;
});
$('#description').addEventListener('change', ev => {
  const e = quickList.find(x => x.name.toLowerCase() === ev.target.value.trim().toLowerCase());
  if (!e || editing !== null) return;
  ensureNeeds(e.needs); if (!$('#amount').value) $('#amount').value = e.amt; if (!$('#needs').value) $('#needs').value = e.needs;
});

/* Income: kategori (needs) dan deskripsi tidak diperlukan */
function syncType() {
  const inc = $('#category').value === 'INCOME', nd = $('#needs'), box = nd.closest('.input-group') || nd.parentElement;
  box.hidden = inc; box.style.display = inc ? 'none' : '';   // income: hanya Needs yang disembunyikan
  nd.disabled = inc; nd.required = !inc; if (inc) nd.value = '';
  const dg = $('#description').closest('.input-group'); if (dg) { dg.hidden = false; dg.style.display = ''; }   // Description selalu tampil
  $('#description').required = !inc;   // untuk income boleh dikosongkan
}
['change', 'input'].forEach(ev => $('#category').addEventListener(ev, syncType));   // WAJIB: menghubungkan pilihan Category ke syncType

/* Edit & hapus transaksi */
const matchOf = r => ({ needs: pick(r, ['needs']), nominal: pick(r, ['nominal', 'amount']), keterangan: pick(r, ['keterangan', 'description', 'deskripsi']) });
function setField(r, names, val) { const k = Object.keys(r).find(k => names.includes(norm(k))); r[k === undefined ? names[0] : k] = val; }
function saveEdit(d, btn) {
  const r = globalData[editing]; d.action = 'editTransaction'; d.row = r._row; d.match = matchOf(r);
  post(d).then(() => {
    setField(r, ['tanggal', 'date'], d.tanggal); setField(r, ['needs'], d.needs); setField(r, ['nominal', 'amount'], d.nominal);
    setField(r, ['keterangan', 'description', 'deskripsi'], d.keterangan); setField(r, ['category', 'kategori'], d.category);
    closeModal(); toast('Transaksi diperbarui'); render(); setTimeout(loadDashboardData, 1500);
  }).catch(() => toast('Gagal menyimpan, coba lagi'))
    .finally(() => { btn.disabled = false; btn.textContent = 'Save Transaction'; });
}
$('#btn-delete').addEventListener('click', () => {
  if (editing === null || !confirm('Hapus transaksi ini?')) return;
  const r = globalData[editing];
  post({ action: 'deleteTransaction', row: r._row, match: matchOf(r) }).then(() => {
    globalData.splice(editing, 1); closeModal(); toast('Transaksi dihapus'); render(); setTimeout(loadDashboardData, 1500);
  }).catch(() => toast('Gagal menghapus'));
});
$('#close-modal').addEventListener('click', closeModal);
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
$$('.nav-item[data-view]').forEach(b => b.addEventListener('click', () => { closeModal(); setView(b.dataset.view); }));

$('#transaction-form').addEventListener('submit', e => {
  e.preventDefault();
  const btn = $('#btn-submit'); btn.disabled = true; btn.textContent = 'Saving...';
  const d = { action: 'addTransaction', tanggal: $('#date').value, needs: $('#needs').value.toUpperCase(), nominal: $('#amount').value, keterangan: $('#description').value, category: $('#category').value };
  if (editing !== null) return saveEdit(d, btn);
  post(d).then(() => { globalData.push(d); e.target.reset(); closeModal(); toast('Transaksi tersimpan'); render(); setTimeout(loadDashboardData, 1500); })
    .catch(() => toast('Gagal menyimpan, coba lagi'))
    .finally(() => { btn.disabled = false; btn.textContent = 'Save Transaction'; });
});

/* ---------- Ambil data ---------- */
const up = s => String(s).toUpperCase();
let dbCats = [], uid = null, isAdmin = false;
async function allTx() {
  let out = [], from = 0;
  for (;;) {
    const { data, error } = await sb.from('transactions').select('id,tx_date,type,category_id,amount,description,to_budget')
      .order('tx_date').order('created_at').order('id').range(from, from + 999);
    if (error) throw error;
    out = out.concat(data); if (data.length < 1000) return out; from += 1000;
  }
}
async function loadDashboardData() {
  try {
    const [c, t, b, cb] = await Promise.all([
      sb.from('categories').select('id,name,archived').order('name'), allTx(),
      sb.from('budgets').select('year,month,total_amount'), sb.from('category_budgets').select('year,month,category_id,amount')]);
    const err = c.error || b.error || cb.error; if (err) throw err;
    dbCats = c.data;
    const name = Object.fromEntries(c.data.map(x => [x.id, up(x.name)]));
    backendCats = c.data.filter(x => !x.archived).map(x => up(x.name));
    // Diubah ke bentuk yang dipakai tampilan (_row = id transaksi)
    globalData = t.map(x => ({ tanggal: x.tx_date, needs: name[x.category_id] || (x.type === 'expense' ? 'LAINNYA' : up(x.type)), nominal: x.amount,
      keterangan: x.description, category: x.type === 'expense' ? 'EXPENSES' : up(x.type), _row: x.id, _tb: x.to_budget }));
    const rows = {};
    b.data.forEach(x => rows[x.year + '-' + x.month] = { month: MONTHS[x.month - 1], year: x.year, budget: x.total_amount });
    cb.data.forEach(x => {
      const r = rows[x.year + '-' + x.month] ||= { month: MONTHS[x.month - 1], year: x.year, budget: 0 };
      if (name[x.category_id]) r[name[x.category_id].toLowerCase()] = x.amount;
    });
    globalBudget = Object.values(rows);
    buildPeriod(); render();
  } catch (e) { console.error(e); toast('Gagal memuat data'); }
}

/* ---------- Simpan ke Supabase ---------- */
const catId = n => (dbCats.find(c => up(c.name) === up(n) && !c.archived) || {}).id || null;
async function post(d) {
  const ok = r => { if (r.error) throw r.error; return r; };
  const tx = () => ({ tx_date: d.tanggal, type: d.category === 'EXPENSES' ? 'expense' : d.category.toLowerCase(), category_id: catId(d.needs),
    amount: Math.round(+d.nominal), description: d.keterangan });
  switch (d.action) {
    case 'addTransaction': return ok(await sb.from('transactions').insert(tx()));
    case 'editTransaction': return ok(await sb.from('transactions').update(tx()).eq('id', d.row));
    case 'deleteTransaction': return ok(await sb.from('transactions').delete().eq('id', d.row));
    case 'addCategory': {
      const old = dbCats.find(c => up(c.name) === up(d.name));   // aktifkan lagi jika pernah diarsipkan
      return ok(old ? await sb.from('categories').update({ archived: false }).eq('id', old.id) : await sb.from('categories').insert({ name: d.name }));
    }
    case 'renameCategory': return ok(await sb.from('categories').update({ name: d.newName }).eq('id', catId(d.oldName)));
    case 'deleteCategory': return ok(await sb.from('categories').update({ archived: true }).eq('id', catId(d.name)));   // diarsipkan, riwayat aman
    case 'saveBudget': {
      const m = MONTHS.indexOf(d.month) + 1;
      ok(await sb.from('budgets').upsert({ user_id: uid, year: d.year, month: m, total_amount: Math.round(d.budget) }, { onConflict: 'user_id,year,month' }));
      const rows = Object.entries(d.categories).map(([n, v]) => ({ user_id: uid, year: d.year, month: m, category_id: catId(n), amount: Math.round(v) })).filter(r => r.category_id);
      if (rows.length) ok(await sb.from('category_budgets').upsert(rows, { onConflict: 'user_id,year,month,category_id' }));
    }
  }
}
window.addEventListener('unhandledrejection', e => toast('Gagal: ' + (e.reason && e.reason.message || e.reason)));

/* ---------- Akun: kata sandi, keluar, panel admin ---------- */
async function adminCall(body) {
  const { data, error } = await sb.functions.invoke(ADMIN_FN, { body });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (_) {} throw new Error(m); }
  return data;
}
/* Sidebar profil (avatar di pojok kanan atas) */
const avatarHTML = cls => AVATAR_URL ? `<img class="${cls}" src="${esc(AVATAR_URL)}" alt="">` : `<div class="${cls}">${esc((ACCOUNT_NAME || '?')[0].toUpperCase())}</div>`;
function updateGreeting() {
  const firstName = ACCOUNT_NAME.trim().split(/\s+/)[0] || 'Teman';
  $('#greeting-name').textContent = firstName.toUpperCase();
}
function updateAvatar() { $('#avatar-btn').innerHTML = avatarHTML('avatar sm'); }
function renderSidebar() {
  $('#sb-user').innerHTML = `<div class="sb-user">${avatarHTML('avatar')}<div><b>${esc(ACCOUNT_NAME)}</b><small>${esc(ACCOUNT_EMAIL)}${isAdmin ? ' · admin' : ''}</small></div></div>`;
  $('#sb-body').innerHTML = `
    <details><summary>Ubah profil</summary><input id="pf-name" placeholder="Nama" value="${esc(ACCOUNT_NAME)}"><input type="file" id="pf-file" accept="image/*"><button class="btn-sm" id="save-profile">Simpan</button></details>
    <details><summary>Ganti kata sandi</summary><input type="password" id="new-pass" placeholder="Kata sandi baru (min. 8 karakter)" autocomplete="new-password"><button class="btn-sm" id="save-pass">Simpan</button></details>
    <details><summary>Impor dari spreadsheet (CSV)</summary><p class="note">Di Google Sheets: buka tab TRANSACTION (lalu BUDGET), pilih File &gt; Download &gt; Comma-separated values (.csv).</p>
      <label>Transaksi</label><input type="file" id="imp-trx" accept=".csv"><label>Budget (opsional)</label><input type="file" id="imp-bud" accept=".csv">
      <label>Tahun budget (jika tidak ada kolom year)</label><input type="number" id="imp-year" value="${state.year}"><button class="btn-sm" id="do-import">Impor</button></details>
    ${isAdmin ? `<details><summary>Kelola akun (admin)</summary><div id="admin-list" class="note">Memuat...</div>
      <label>Tambah akun baru</label><input id="na-name" placeholder="Nama"><input id="na-email" placeholder="Email"><input id="na-pass" placeholder="Sandi sementara (min. 8 karakter)"><button class="btn-sm" id="na-add">Tambah</button></details>` : ''}`;
  if (isAdmin) loadAdminList();
}
function openSidebar() { renderSidebar(); $('#sidebar').classList.add('open'); $('#sb-overlay').classList.add('open'); }
function closeSidebar() { $('#sidebar').classList.remove('open'); $('#sb-overlay').classList.remove('open'); }
$('#avatar-btn').addEventListener('click', openSidebar);
$('#sb-close').addEventListener('click', closeSidebar);
$('#sb-overlay').addEventListener('click', closeSidebar);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSidebar(); });
async function loadAdminList() {
  const box = $('#admin-list');
  try {
    const { users } = await adminCall({ action: 'list' });
    box.className = '';
    box.innerHTML = users.map(u => `<div class="tx"><div><b>${esc(u.name || u.email)}</b><small>${esc(u.email)} · ${u.is_admin ? 'admin' : u.active ? 'aktif' : 'nonaktif'}</small></div>
      ${u.is_admin ? '' : `<span class="adm"><button class="chip" data-a="toggle" data-id="${u.id}" data-active="${u.active}">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
      <button class="chip" data-a="pass" data-id="${u.id}">Sandi</button><button class="chip" data-a="data" data-id="${u.id}" data-email="${esc(u.email)}">Reset data</button>
      <button class="chip" data-a="del" data-id="${u.id}" data-email="${esc(u.email)}">Hapus</button></span>`}</div>`).join('');
  } catch (e) { box.textContent = 'Gagal memuat daftar akun: ' + e.message; }
}
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  try {
    if (t.id === 'logout') return void await sb.auth.signOut();
    if (t.id === 'save-profile') return void await saveProfile();
    if (t.id === 'do-import') return void await importSheet();
    if (t.id === 'save-pass') {
      const p = $('#new-pass').value; if (p.length < 8) return toast('Minimal 8 karakter');
      const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error;
      $('#new-pass').value = ''; return toast('Kata sandi diubah');
    }
    const a = t.id === 'na-add' ? 'add' : t.dataset.a; if (!a) return;
    const id = t.dataset.id, em = t.dataset.email, confirmEmail = () => prompt('Ketik email akun ini untuk konfirmasi:\n' + em);
    if (a === 'add') await adminCall({ action: 'create', name: $('#na-name').value.trim() || null, email: $('#na-email').value, password: $('#na-pass').value });
    else if (a === 'toggle') await adminCall({ action: 'set_active', user_id: id, active: t.dataset.active !== 'true' });
    else if (a === 'pass') { const p = prompt('Kata sandi baru (min. 8 karakter):'); if (!p) return; await adminCall({ action: 'reset_password', user_id: id, password: p }); }
    else if (a === 'data') {
      const s = (prompt('Reset apa? Ketik: transaksi, budget, kategori (pisahkan koma) atau semua') || '').toLowerCase();
      const scopes = s.includes('semua') ? ['transactions', 'budgets', 'categories']
        : [['transaksi', 'transactions'], ['budget', 'budgets'], ['kategori', 'categories']].filter(([k]) => s.includes(k)).map(x => x[1]);
      if (!scopes.length) return; const c = confirmEmail(); if (!c) return;
      await adminCall({ action: 'reset_data', user_id: id, scopes, confirm: c });
    } else if (a === 'del') { const c = confirmEmail(); if (!c) return; await adminCall({ action: 'delete', user_id: id, confirm: c }); }
    toast('Berhasil'); loadAdminList();
  } catch (err) { toast(err.message); }
});

/* ---------- Profil & impor spreadsheet ---------- */
let AVATAR_URL = null, ACCOUNT_EMAIL = '';
async function squareJpeg(file, size) {
  const bmp = await createImageBitmap(file), s = Math.min(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
}
async function saveProfile() {
  const name = $('#pf-name').value.trim(), f = $('#pf-file').files[0], patch = {}, oldPath = AVATAR_URL && AVATAR_URL.split('/avatars/')[1];
  if (name && name !== ACCOUNT_NAME) patch.display_name = name;
  if (f) {
    const path = `${uid}/${Date.now()}.jpg`, up2 = await sb.storage.from('avatars').upload(path, await squareJpeg(f, 256), { contentType: 'image/jpeg' });
    if (up2.error) throw up2.error;
    patch.avatar_url = sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
  }
  if (!Object.keys(patch).length) return toast('Tidak ada perubahan');
  const { error } = await sb.from('profiles').update(patch).eq('id', uid); if (error) throw error;
  if (patch.display_name) { ACCOUNT_NAME = name; $('#acc-name').textContent = name; updateGreeting(); }
  if (patch.avatar_url) { AVATAR_URL = patch.avatar_url; if (oldPath) sb.storage.from('avatars').remove([oldPath]); }
  toast('Profil disimpan'); updateAvatar(); renderSidebar();
}

function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
async function readCSV(file) {
  const r = parseCSV((await file.text()).replace(/^\uFEFF/, '')), raw = r.shift().map(h => h.trim()), keys = raw.map(norm);
  const rows = r.map(x => Object.fromEntries(keys.map((k, i) => [k, (x[i] ?? '').trim()])));
  rows.raw = Object.fromEntries(keys.map((k, i) => [k, raw[i]])); return rows;
}
async function importSheet() {
  const tf = $('#imp-trx').files[0], bf = $('#imp-bud').files[0], year = +$('#imp-year').value || state.year;
  if (!tf && !bf) return toast('Pilih file CSV dulu');
  const T = [], skipped = [], B = bf ? await readCSV(bf) : [];
  if (tf) (await readCSV(tf)).forEach((r, i) => {
    const d = parseDate(r.tanggal), amt = Math.round(num(r.nominal)), c = up(r.category);
    const type = /SAVING|TABUNGAN/.test(c) ? 'saving' : /EXPENSES|PENGELUARAN/.test(c) ? 'expense' : /INCOME|PEMASUKAN/.test(c) ? 'income' : null;
    if (!d || !d.y || !type || amt <= 0) return skipped.push(i + 2);
    T.push({ tx_date: `${d.y}-${pad(d.m + 1)}-${pad(d.d)}`, type, needs: up(r.needs), amount: amt, description: r.keterangan });
  });
  const bcols = B.length ? Object.keys(B[0]).filter(k => k && !RESERVED.includes(k) && B.some(r => num(r[k]) > 0)) : [];
  const want = new Map();   // nama kategori yang dibutuhkan (kunci huruf besar)
  T.forEach(t => { if (t.type !== 'income' && !['', 'SAVING', 'LAINNYA', 'INCOME'].includes(t.needs)) want.set(t.needs, t.needs); });
  bcols.forEach(k => { const n = up(B.raw[k]); if (![...want.keys()].some(w => norm(w) === norm(n))) want.set(n, n); });
  const have = (await sb.from('categories').select('id,name,archived')).data || [];
  const fresh = [...want.values()].filter(n => !have.some(h => norm(h.name) === norm(n)));
  const msg = `Akan mengimpor ${T.length} transaksi` + (skipped.length ? ` (${skipped.length} baris dilewati: kosong/tidak lengkap)` : '') +
    `, ${B.length} baris budget, dan ${fresh.length} kategori baru.` + (globalData.length ? `\n\nAkun ini SUDAH punya ${globalData.length} transaksi; impor ulang akan menggandakannya.` : '') + '\n\nLanjutkan?';
  if (!confirm(msg)) return;
  $('#do-import').disabled = true;
  try {
    if (fresh.length) { const r = await sb.from('categories').insert(fresh.map(name => ({ name }))); if (r.error) throw r.error; }
    const all = (await sb.from('categories').select('id,name,archived')).data, idOf = n => (all.find(c => norm(c.name) === norm(n)) || {}).id || null;
    const arch = all.filter(c => c.archived && [...want.values()].some(w => norm(w) === norm(c.name))).map(c => c.id);
    if (arch.length) await sb.from('categories').update({ archived: false }).in('id', arch);
    for (let i = 0; i < T.length; i += 500) {
      const r = await sb.from('transactions').insert(T.slice(i, i + 500).map(t => ({ tx_date: t.tx_date, type: t.type, category_id: want.has(t.needs) ? idOf(t.needs) : null, amount: t.amount, description: t.description })));
      if (r.error) throw r.error;
    }
    for (const r of B) {
      const mi = monthIdx(r.month || r.bulan); if (mi < 0) continue;
      const y = +(r.year || r.tahun) || year, tot = Math.round(num(r.budget || r.total)), cats = bcols.filter(k => num(r[k]) > 0);
      if (!tot && !cats.length) continue;
      let e = await sb.from('budgets').upsert({ user_id: uid, year: y, month: mi + 1, total_amount: tot }, { onConflict: 'user_id,year,month' }); if (e.error) throw e.error;
      if (cats.length) { e = await sb.from('category_budgets').upsert(cats.map(k => ({ user_id: uid, year: y, month: mi + 1, category_id: idOf(B.raw[k]), amount: Math.round(num(r[k])) })), { onConflict: 'user_id,year,month,category_id' }); if (e.error) throw e.error; }
    }
    toast(`Selesai: ${T.length} transaksi diimpor`); loadDashboardData();
  } finally { $('#do-import').disabled = false; }
}

/* ---------- Login & sesi ---------- */
async function startApp(session) {
  uid = session.user.id;
  const [p, a] = await Promise.all([sb.from('profiles').select('display_name,avatar_url').eq('id', uid).maybeSingle(), sb.from('admins').select('user_id').eq('user_id', uid).maybeSingle()]);
  ACCOUNT_NAME = (p.data && p.data.display_name) || session.user.email; AVATAR_URL = p.data && p.data.avatar_url; isAdmin = !!a.data;
  $('#acc-name').textContent = ACCOUNT_NAME; updateGreeting(); ACCOUNT_EMAIL = session.user.email; updateAvatar(); $('#login').hidden = true;
  buildPeriod(); setView('home'); loadDashboardData();
}
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault(); const btn = $('#login-btn'); btn.disabled = true; $('#login-err').textContent = '';
  const { data, error } = await sb.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-pass').value });
  btn.disabled = false;
  if (error) return void ($('#login-err').textContent = /banned/i.test(error.message) ? 'Akun dinonaktifkan. Hubungi admin.' : 'Email atau kata sandi salah.');
  $('#login-pass').value = ''; startApp(data.session);
});
sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload(); });
sb.auth.getSession().then(({ data }) => { if (data.session) startApp(data.session); });

// PWA: daftarkan service worker (hanya jalan lewat https atau localhost)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW gagal:', e));
