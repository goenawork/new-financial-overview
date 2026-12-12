/* export.js - Export laporan bulanan / tahunan (PDF & Excel).
   Memakai fungsi dari script.js (txs, budgetFor, rp, dll). Kartu "Export Laporan" muncul di menu Statistik. */
const XR = n => rp(n).replace(/\u00a0/g, ' ');
const XC = s => String(s == null ? '' : s).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');   // PDF hanya mendukung karakter Latin
const typeLabel = { EXPENSES: 'Pengeluaran', INCOME: 'Pemasukan', SAVING: 'Tabungan' };
const byType = (arr, ty) => sum(arr.filter(t => t.type === ty).map(t => t.amt));
const spendBy = (arr, key) => { const o = {}; arr.filter(t => t.type === 'EXPENSES').forEach(t => o[key(t)] = (o[key(t)] || 0) + t.amt); return o; };
const dateStr = t => `${t.y}-${pad(t.m + 1)}-${pad(t.d)}`;
const catOf = t => t.type === 'INCOME' ? '-' : t.needs, descOf = t => t.desc || (t.type === 'INCOME' ? 'Pemasukan' : '');
const fmtV = ([l, v]) => typeof v !== 'number' ? v : /Jumlah/.test(l) ? String(v) : /\(%\)/.test(l) ? v + '%' : XR(v);
const R = { halign: 'right' };

/* ---------- Data laporan ---------- */
function monthReport(y, m) {
  const all = txs(), T = all.filter(t => t.y === y && t.m === m).sort((a, b) => a.d - b.d || a.i - b.i);
  const b = budgetFor(y, m), cm = spendBy(T, t => t.needs), py = m ? y : y - 1, pm = m ? m - 1 : 11;
  const pv = spendBy(all.filter(t => t.y === py && t.m === pm), t => t.needs);
  const names = [...new Set([...Object.keys(cm), ...categories().filter(c => b.cats[norm(c)])])].filter(c => c !== 'LAINNYA' || cm[c]).sort((a, z) => (cm[z] || 0) - (cm[a] || 0));
  const rows = names.map(n => { const e = cm[n] || 0, bg = b.cats[norm(n)] || 0; return { n, e, bg, left: bg ? bg - e : null, pct: bg ? Math.round(e / bg * 100) : null, prev: pv[n] || 0 }; });
  const exp = byType(T, 'EXPENSES'), dim = new Date(y, m + 1, 0).getDate(), cur = now.getFullYear() === y && now.getMonth() === m;
  const sumry = [['Total pengeluaran', exp], ['Total pemasukan', byType(T, 'INCOME')], ['Total tabungan', byType(T, 'SAVING')], ['Budget bulan ini', b.total],
    ['Sisa budget', b.total - exp], ['Budget terpakai (%)', b.total ? Math.round(exp / b.total * 100) : 0],
    ['Rata-rata pengeluaran per hari', Math.round(exp / (cur ? now.getDate() : dim))], ['Jumlah transaksi', T.length]];
  return { T, rows, sumry, title: `Laporan Keuangan - ${MONTHS[m]} ${y}`, prevLabel: `${SHORT[pm]} ${py}` };
}
function yearReport(y) {
  const T = txs().filter(t => t.y === y).sort((a, b) => a.m - b.m || a.d - b.d || a.i - b.i);
  const mon = MONTHS.map((_, m) => { const A = T.filter(t => t.m === m), e = byType(A, 'EXPENSES'), bg = budgetFor(y, m).total; return { m, e, bg, inc: byType(A, 'INCOME'), sv: byType(A, 'SAVING'), left: bg ? bg - e : null }; });
  const cats = [...new Set(T.filter(t => t.type === 'EXPENSES').map(t => t.needs))];
  const mat = cats.map(c => { const row = Array(12).fill(0); T.forEach(t => { if (t.type === 'EXPENSES' && t.needs === c) row[t.m] += t.amt; }); return { c, row, tot: sum(row) }; }).sort((a, b) => b.tot - a.tot);
  const exp = sum(mon.map(x => x.e)), active = mon.filter(x => x.e > 0).length, top = mon.reduce((a, x) => x.e > a.e ? x : a, mon[0]);
  const sumry = [['Total pengeluaran', exp], ['Total pemasukan', byType(T, 'INCOME')], ['Total tabungan', byType(T, 'SAVING')],
    ['Rata-rata pengeluaran per bulan', active ? Math.round(exp / active) : 0], ['Bulan terboros', top.e ? `${MONTHS[top.m]} (${XR(top.e)})` : '-'], ['Jumlah transaksi', T.length]];
  return { T, mon, mat, sumry, title: `Laporan Keuangan Tahunan ${y}` };
}

/* ---------- PDF ---------- */
function pdfDoc(r, landscape) {
  const doc = new jspdf.jsPDF({ unit: 'pt', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(45, 52, 54); doc.text(r.title, 40, 44);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(99, 110, 114);
  doc.text(XC(ACCOUNT_NAME) + '  |  dibuat ' + new Date().toLocaleDateString('id-ID'), 40, 60);
  return doc;
}
function tbl(doc, title, head, body, extra = {}) {
  let y = doc.lastAutoTable ? doc.lastAutoTable.finalY + 26 : 82;
  if (y > doc.internal.pageSize.getHeight() - 90) { doc.addPage(); y = 50; }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(45, 52, 54); doc.text(title, 40, y);
  doc.autoTable({ startY: y + 6, head: [head], body, theme: 'striped', headStyles: { fillColor: [255, 138, 31] }, styles: { fontSize: 8.5, cellPadding: 4 }, margin: { left: 40, right: 40 },
    didParseCell: d => { const cs = (extra.columnStyles || {})[d.column.index]; if (d.section === 'head' && cs && cs.halign) d.cell.styles.halign = cs.halign; }, ...extra });
}
function footer(doc) {
  const n = doc.getNumberOfPages(), w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(150); doc.text(`Halaman ${i} / ${n}`, w - 40, h - 22, { align: 'right' }); }
  return doc;
}
function pdfMonth(r) {
  const doc = pdfDoc(r, false);
  tbl(doc, 'Ringkasan', ['Keterangan', 'Nilai'], r.sumry.map(s => [s[0], fmtV(s)]), { columnStyles: { 1: R } });
  tbl(doc, 'Per Kategori', ['Kategori', 'Pengeluaran', 'Budget', 'Sisa', 'Terpakai', r.prevLabel],
    r.rows.map(x => [XC(x.n), XR(x.e), x.bg ? XR(x.bg) : '-', x.left === null ? '-' : XR(x.left), x.pct === null ? '-' : x.pct + '%', XR(x.prev)]), { columnStyles: { 1: R, 2: R, 3: R, 4: R, 5: R } });
  tbl(doc, 'Daftar Transaksi', ['Tanggal', 'Tipe', 'Kategori', 'Deskripsi', 'Nominal'],
    r.T.map(t => [dateStr(t), typeLabel[t.type] || '-', XC(catOf(t)), XC(descOf(t)), (t.type === 'EXPENSES' ? '-' : '+') + XR(t.amt)]), { columnStyles: { 4: R } });
  return footer(doc);
}
function pdfYear(r) {
  const doc = pdfDoc(r, true);
  tbl(doc, 'Ringkasan', ['Keterangan', 'Nilai'], r.sumry.map(s => [s[0], fmtV(s)]), { columnStyles: { 1: R } });
  tbl(doc, 'Per Bulan', ['Bulan', 'Pengeluaran', 'Budget', 'Sisa', 'Pemasukan', 'Tabungan'],
    r.mon.map(x => [MONTHS[x.m], XR(x.e), x.bg ? XR(x.bg) : '-', x.left === null ? '-' : XR(x.left), XR(x.inc), XR(x.sv)]), { columnStyles: { 1: R, 2: R, 3: R, 4: R, 5: R } });
  const nr = v => v ? XR(v).replace('Rp ', '') : '-';
  tbl(doc, 'Pengeluaran per Kategori per Bulan (Rp)', ['Kategori', ...SHORT, 'Total'], r.mat.map(x => [XC(x.c), ...x.row.map(nr), nr(x.tot)]),
    { styles: { fontSize: 7, cellPadding: 3 }, columnStyles: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [i + 1, R])) });
  return footer(doc);
}
function sharePdf(doc, name, share) {
  if (share && navigator.canShare) {
    const f = new File([doc.output('blob')], name, { type: 'application/pdf' });
    if (navigator.canShare({ files: [f] })) return void navigator.share({ files: [f], title: name }).catch(() => {});
  }
  doc.save(name);
}

/* ---------- Excel ---------- */
function xlsxWb(r, yearly) {
  const wb = XLSX.utils.book_new();
  const add = (name, aoa, w) => {
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = w.map(x => ({ wch: x }));
    Object.keys(ws).forEach(k => { if (k[0] !== '!' && ws[k].t === 'n') ws[k].z = '#,##0'; });
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add('Ringkasan', [[r.title], [], ['Keterangan', 'Nilai'], ...r.sumry], [34, 24]);
  if (yearly) {
    add('Per Bulan', [['Bulan', 'Pengeluaran', 'Budget', 'Sisa', 'Pemasukan', 'Tabungan'], ...r.mon.map(x => [MONTHS[x.m], x.e, x.bg, x.left == null ? '' : x.left, x.inc, x.sv])], [14, 16, 16, 16, 16, 16]);
    add('Kategori x Bulan', [['Kategori', ...SHORT, 'Total'], ...r.mat.map(x => [x.c, ...x.row, x.tot])], [18, ...Array(13).fill(12)]);
  } else {
    add('Kategori', [['Kategori', 'Pengeluaran', 'Budget', 'Sisa', 'Terpakai (%)', 'Bulan lalu (' + r.prevLabel + ')'],
      ...r.rows.map(x => [x.n, x.e, x.bg || '', x.left == null ? '' : x.left, x.pct == null ? '' : x.pct, x.prev])], [20, 16, 16, 16, 14, 24]);
  }
  add('Transaksi', [['Tanggal', 'Tipe', 'Kategori', 'Deskripsi', 'Nominal'], ...r.T.map(t => [dateStr(t), typeLabel[t.type] || '-', catOf(t), descOf(t), t.amt])], [12, 13, 18, 40, 14]);
  return wb;
}

/* ---------- Kartu di menu Statistik ---------- */
function renderExport() {
  const box = document.getElementById('export-card'); if (!box) return;
  const q = id => box.querySelector('#' + id);
  const keep = { t: q('ex-type') ? q('ex-type').value : 'm', y: q('ex-y') ? q('ex-y').value : state.year, m: q('ex-m') ? q('ex-m').value : state.month };
  const ys = [...new Set([now.getFullYear(), state.year, ...txs().map(t => t.y).filter(Boolean)])].sort((a, b) => b - a);
  box.innerHTML = `<h3>Export Laporan</h3>
    <div class="header-filters" style="flex-wrap:wrap">
      <div class="filter-group"><label>Jenis</label><select id="ex-type"><option value="m">Bulanan</option><option value="y">Tahunan</option></select></div>
      <div class="filter-group"><label>Tahun</label><select id="ex-y">${ys.map(y => `<option>${y}</option>`).join('')}</select></div>
      <div class="filter-group" id="ex-mg"><label>Bulan</label><select id="ex-m">${MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('')}</select></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
      <button class="btn-sm" data-ex="pdf">Unduh PDF</button>
      ${navigator.canShare ? '<button class="btn-sm" data-ex="share">Bagikan PDF</button>' : ''}
      <button class="btn-sm" data-ex="xlsx">Unduh Excel</button>
    </div>`;
  q('ex-type').value = keep.t; q('ex-y').value = keep.y; q('ex-m').value = keep.m; q('ex-mg').hidden = keep.t === 'y';
}
document.addEventListener('change', e => { if (e.target.id === 'ex-type') document.getElementById('ex-mg').hidden = e.target.value === 'y'; });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ex]'); if (!b) return;
  const yearly = $('#ex-type').value === 'y', y = +$('#ex-y').value, m = +$('#ex-m').value;
  const r = yearly ? yearReport(y) : monthReport(y, m);
  if (!r.T.length) return toast('Tidak ada transaksi pada periode ini');
  const base = yearly ? `Laporan-${y}` : `Laporan-${y}-${pad(m + 1)}`;
  try {
    if (b.dataset.ex === 'xlsx') { if (!window.XLSX) throw new Error('pustaka Excel belum termuat'); XLSX.writeFile(xlsxWb(r, yearly), base + '.xlsx'); }
    else { if (!window.jspdf) throw new Error('pustaka PDF belum termuat'); sharePdf(yearly ? pdfYear(r) : pdfMonth(r), base + '.pdf', b.dataset.ex === 'share'); }
  } catch (err) { console.error(err); toast('Gagal membuat laporan: ' + err.message); }
});
const _renderAkun = renderAkun;
renderAkun = function () { _renderAkun(); renderExport(); };
