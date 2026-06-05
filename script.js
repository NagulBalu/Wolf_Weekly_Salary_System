/* ── RK Sports Wear — Salary System JS ───────────────────── */
"use strict";

/* ═══════════════════════════════════════════════════════════
   STATE
   ─ employees      : entries for the current week's sheet
   ─ employeeMaster : saved employee profiles (persisted in localStorage)
   ─ ddIndex        : keyboard-selected dropdown index (-1 = none)
════════════════════════════════════════════════════════════ */
const employees = [];
let employeeMaster = {};   // { empId: { empId, name, phone, addr, rate } }
let ddIndex   = -1;         // autocomplete keyboard cursor
let editIndex = -1;         // index of row currently being edited (-1 = add-new mode)

/* ── Persistence helpers ────────────────────────────────── */
const MASTER_KEY = 'rk_emp_master';

function loadMaster() {
  try {
    const raw = localStorage.getItem(MASTER_KEY);
    if (raw) employeeMaster = JSON.parse(raw);
  } catch(e) { employeeMaster = {}; }
}

function saveMaster() {
  try { localStorage.setItem(MASTER_KEY, JSON.stringify(employeeMaster)); }
  catch(e) {}
}

function upsertMaster(emp) {
  employeeMaster[emp.empId] = {
    empId: emp.empId,
    name:  emp.name,
    phone: emp.phone,
    addr:  emp.addr,
    rate:  emp.rate
  };
  saveMaster();
}

/* ── Week string ────────────────────────────────────────── */
function getWeekStr() {
  const now = new Date();
  const day = now.getDay();
  const mon = new Date(now); mon.setDate(now.getDate() - ((day + 6) % 7));
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  const fmt = d => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  return fmt(mon) + ' – ' + fmt(sun);
}

/* ── Number helpers ─────────────────────────────────────── */
function inr(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
function calcNet(e) { return Math.max(0, e.days * e.rate - e.adv - e.oldAdv); }
function numberToWords(n) {
  const a = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine',
    'Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const b = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  if (n === 0) return 'Zero';
  if (n < 0) return 'Minus ' + numberToWords(-n);
  let str = '';
  if (Math.floor(n/10000000)) { str += numberToWords(Math.floor(n/10000000)) + ' Crore '; n %= 10000000; }
  if (Math.floor(n/100000))   { str += numberToWords(Math.floor(n/100000)) + ' Lakh '; n %= 100000; }
  if (Math.floor(n/1000))     { str += numberToWords(Math.floor(n/1000)) + ' Thousand '; n %= 1000; }
  if (Math.floor(n/100))      { str += numberToWords(Math.floor(n/100)) + ' Hundred '; n %= 100; }
  if (n >= 20) { str += b[Math.floor(n/10)] + (n%10 ? ' ' + a[n%10] : ''); }
  else if (n > 0) { str += a[n]; }
  return str.trim();
}

/* ── Init ───────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadMaster();

  // Set logos from base64 (loaded by logo.js)
  const weekStr = getWeekStr();
  document.getElementById('week-str-text').textContent = weekStr;
  if (window.RK_LOGO_B64) {
    const hdrImg = document.getElementById('header-logo-img');
    hdrImg.src = window.RK_LOGO_B64;
    hdrImg.style.display = 'block';
    const modalImg = document.getElementById('modal-logo');
    modalImg.src = window.RK_LOGO_B64;
    modalImg.style.display = 'block';
  }
  renderTable();

  // Close dropdown on outside click
  document.addEventListener('click', e => {
    const dd  = document.getElementById('id-dropdown');
    const inp = document.getElementById('f-id');
    if (!dd.contains(e.target) && e.target !== inp) closeIdDropdown();
  });
});

/* ═══════════════════════════════════════════════════════════
   AUTOCOMPLETE — Employee ID
════════════════════════════════════════════════════════════ */

function onIdFocus() {
  const val = document.getElementById('f-id').value.trim();
  showIdDropdown(val);
}

function onIdInput(val) {
  ddIndex = -1;
  showIdDropdown(val);
}

function onIdKeydown(e) {
  const dd    = document.getElementById('id-dropdown');
  const items = dd.querySelectorAll('.id-item');
  if (!items.length) return;

  if (e.key === 'ArrowDown') {
    e.preventDefault();
    ddIndex = Math.min(ddIndex + 1, items.length - 1);
    updateDdActive(items);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    ddIndex = Math.max(ddIndex - 1, 0);
    updateDdActive(items);
  } else if (e.key === 'Enter') {
    if (ddIndex >= 0 && items[ddIndex]) {
      items[ddIndex].click();
    }
  } else if (e.key === 'Escape') {
    closeIdDropdown();
  }
}

function updateDdActive(items) {
  items.forEach((el, i) => {
    el.classList.toggle('active', i === ddIndex);
    if (i === ddIndex) el.scrollIntoView({ block: 'nearest' });
  });
}

function showIdDropdown(query) {
  const dd = document.getElementById('id-dropdown');
  const back = document.getElementById('dropdown-backdrop');
  const q = (query || '').toLowerCase();

  const masterList = Object.values(employeeMaster);
  const filtered = q
    ? masterList.filter(m =>
        m.empId.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q))
    : masterList;

  if (!filtered.length) {
    // If there are no saved employees at all, just hide the dropdown
    if (!masterList.length) { closeIdDropdown(); return; }
    dd.innerHTML = `<div class="id-no-results">No match — will add as new employee</div>`;
    dd.style.display = 'block';
    back.style.display = 'block';
    return;
  }

  dd.innerHTML = `<div class="id-dropdown-hint">Saved Employees — tap to auto-fill</div>` +
    filtered.map(m => `
      <div class="id-item" onclick="selectEmployee('${escHtml(m.empId)}')">
        <span class="id-item-badge">${escHtml(m.empId)}</span>
        <span class="id-item-info">
          <span class="id-item-name">${escHtml(m.name)}</span>
          <span class="id-item-sub">${escHtml(m.phone || '—')}${m.addr ? ' · ' + escHtml(m.addr) : ''}</span>
        </span>
        <span class="id-item-rate">₹${Number(m.rate).toLocaleString('en-IN')}/day</span>
      </div>`).join('');

  dd.style.display = 'block';
  back.style.display = 'block';
  ddIndex = -1;
}

function selectEmployee(empId) {
  const m = employeeMaster[empId];
  if (!m) return;
  document.getElementById('f-id').value    = m.empId;
  document.getElementById('f-name').value  = m.name;
  document.getElementById('f-phone').value = m.phone || '';
  document.getElementById('f-addr').value  = m.addr  || '';
  document.getElementById('f-rate').value  = m.rate  || '';
  closeIdDropdown();
  // Move focus to days worked
  document.getElementById('f-days').focus();
}

function closeIdDropdown() {
  document.getElementById('id-dropdown').style.display = 'none';
  document.getElementById('dropdown-backdrop').style.display = 'none';
  ddIndex = -1;
}

function escHtml(s) {
  return String(s)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;')
    .replace(/'/g,'&#39;');
}

/* ═══════════════════════════════════════════════════════════
   ENTRY CRUD
════════════════════════════════════════════════════════════ */

function addEntry() {
  const get = id => document.getElementById(id).value.trim();
  const empId  = get('f-id');
  const name   = get('f-name');
  const phone  = get('f-phone');
  const addr   = get('f-addr');
  const days   = parseFloat(get('f-days'))  || 0;
  const rate   = parseFloat(get('f-rate'))  || 0;
  const adv    = parseFloat(get('f-adv'))   || 0;
  const oldAdv = parseFloat(get('f-oldadv'))|| 0;

  if (!empId) { alert('Please enter Employee ID.'); return; }
  if (!name)  { alert('Please enter Employee Name.'); return; }
  if (!rate)  { alert('Please enter Salary Per Day.'); return; }

  upsertMaster({ empId, name, phone, addr, rate });

  if (editIndex >= 0) {
    // ── UPDATE existing row ──
    employees[editIndex] = { empId, name, phone, addr, days, rate, adv, oldAdv };
    showToast(`✅ ${name} updated successfully.`);
    editIndex = -1;
  } else {
    // ── ADD new row ──
    employees.push({ empId, name, phone, addr, days, rate, adv, oldAdv });
  }

  renderTable();
  clearForm();
}

/* Load a row into the form for editing */
function editEntry(i) {
  const e = employees[i];
  editIndex = i;

  document.getElementById('f-id').value     = e.empId;
  document.getElementById('f-name').value   = e.name;
  document.getElementById('f-phone').value  = e.phone  || '';
  document.getElementById('f-addr').value   = e.addr   || '';
  document.getElementById('f-days').value   = e.days;
  document.getElementById('f-rate').value   = e.rate;
  document.getElementById('f-adv').value    = e.adv    || '';
  document.getElementById('f-oldadv').value = e.oldAdv || '';

  setEditMode(true);
  closeIdDropdown();

  // Scroll to form smoothly
  document.querySelector('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('f-days').focus();
}

/* Cancel edit and return to add-new mode */
function cancelEdit() {
  editIndex = -1;
  setEditMode(false);
  clearForm();
}

/* Toggle form UI between add-new and edit modes */
function setEditMode(on) {
  const card      = document.querySelector('.card');
  const title     = document.getElementById('form-title');
  const addBtn    = document.getElementById('btn-add');
  const cancelBtn = document.getElementById('btn-cancel-edit');
  const editBanner= document.getElementById('edit-banner');

  if (on) {
    card.classList.add('editing');
    title.textContent = 'Edit Employee Details';
    addBtn.innerHTML  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg> Update Employee`;
    cancelBtn.style.display = 'inline-flex';
    editBanner.style.display = 'flex';
    editBanner.textContent   = `✏️ Editing row ${editIndex + 1} — make changes and tap Update`;
  } else {
    card.classList.remove('editing');
    title.textContent = 'Add Employee Salary';
    addBtn.innerHTML  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Add Employee`;
    cancelBtn.style.display  = 'none';
    editBanner.style.display = 'none';
  }
}

function clearForm() {
  ['f-id','f-name','f-phone','f-addr','f-days','f-rate','f-adv','f-oldadv']
    .forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('f-id').focus();
  closeIdDropdown();
}

function removeEntry(i) {
  if (!confirm('Remove this employee from the sheet?')) return;
  if (editIndex === i) { editIndex = -1; setEditMode(false); clearForm(); }
  employees.splice(i, 1);
  renderTable();
}

/* Quick toast notification */
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(t._tid);
  t._tid = setTimeout(() => { t.style.display = 'none'; }, 3000);
}

/* ── Render table ───────────────────────────────────────── */
function renderTable() {
  const tbody = document.getElementById('sal-body');
  const tfoot = document.getElementById('sal-foot');
  const table = document.getElementById('sal-table');
  const empty = document.getElementById('empty-state');

  if (!employees.length) {
    table.style.display = 'none';
    empty.style.display = 'block';
    updateStats();
    return;
  }
  table.style.display = 'table';
  empty.style.display = 'none';

  tbody.innerHTML = employees.map((e, i) => {
    const gross = e.days * e.rate;
    const net   = calcNet(e);
    return `<tr${i === editIndex ? ' class="row-editing"' : ''}>
      <td><span class="emp-badge">${e.empId}</span></td>
      <td style="font-weight:600;white-space:nowrap;">${e.name}</td>
      <td class="hide-sm">${e.phone || '—'}</td>
      <td class="hide-sm" style="max-width:100px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${e.addr}">${e.addr || '—'}</td>
      <td>${e.days}</td>
      <td class="hide-xs">${inr(e.rate)}</td>
      <td class="hide-xs">${inr(gross)}</td>
      <td class="hide-xs">${inr(e.adv)}</td>
      <td class="hide-xs">${inr(e.oldAdv)}</td>
      <td class="net-pay">${inr(net)}</td>
      <td>
        <div class="row-actions">
          <button class="btn btn-edit" onclick="editEntry(${i})" title="Edit">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            Edit
          </button>
          <button class="btn btn-wa" onclick="shareWhatsApp(${i})" title="Share via WhatsApp">
            <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12.004 2.003c-5.514 0-9.997 4.486-9.997 9.997 0 1.762.461 3.419 1.268 4.859L2 22l5.234-1.237A9.953 9.953 0 0012.004 22c5.514 0 9.996-4.483 9.996-9.997s-4.482-9.997-9.996-9.997z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
            WA
          </button>
          <button class="btn btn-pdf" onclick="dlIndividual(${i})" title="Download PDF">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><path d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h4a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>
            PDF
          </button>
          <button class="del-btn" onclick="removeEntry(${i})" title="Remove">✕</button>
        </div>
      </td>
    </tr>`;
  }).join('');

  const tG = employees.reduce((s, e) => s + e.days * e.rate, 0);
  const tA = employees.reduce((s, e) => s + e.adv, 0);
  const tO = employees.reduce((s, e) => s + e.oldAdv, 0);
  const tN = employees.reduce((s, e) => s + calcNet(e), 0);

  tfoot.innerHTML = `<tr>
    <td colspan="5">Total — ${employees.length} emp${employees.length > 1 ? 's' : ''}</td>
    <td class="hide-xs">${inr(tG)}</td>
    <td class="hide-xs">${inr(tA)}</td>
    <td class="hide-xs">${inr(tO)}</td>
    <td>${inr(tN)}</td>
    <td></td>
  </tr>`;

  updateStats();
}

/* ── Update stats ───────────────────────────────────────── */
function updateStats() {
  document.getElementById('s-emp').textContent   = employees.length;
  document.getElementById('s-pay').textContent   = inr(employees.reduce((s, e) => s + calcNet(e), 0));
  document.getElementById('s-adv').textContent   = inr(employees.reduce((s, e) => s + e.adv + e.oldAdv, 0));
}

/* ── WhatsApp share ─────────────────────────────────────── */
function shareWhatsApp(i) {
  const e    = employees[i];
  const gross = e.days * e.rate;
  const net   = calcNet(e);
  const week  = getWeekStr();
  const phone = e.phone.replace(/\D/g, '');

  const msg = `*RK SPORTS WEAR*
_Sports is Our Identity_
Sri Complex, Udhayam Theatre, Manapparai – 621 306
📞 +91 99528 89854

━━━━━━━━━━━━━━━━━━━━━━
       *SALARY RECEIPT*
━━━━━━━━━━━━━━━━━━━━━━
*Week:* ${week}

*Employee ID  :* ${e.empId}
*Name          :* ${e.name}
*Phone          :* ${e.phone || '—'}
*Address        :* ${e.addr || '—'}

━━━━━━━━━━━━━━━━━━━━━━
*Days Worked    :* ${e.days} days
*Rate Per Day   :* ₹${e.rate.toLocaleString('en-IN')}
*Gross Salary   :* ₹${gross.toLocaleString('en-IN')}
*Advance (Week) :* ₹${e.adv.toLocaleString('en-IN')}
*Old Advance    :* ₹${e.oldAdv.toLocaleString('en-IN')}
━━━━━━━━━━━━━━━━━━━━━━
*NET PAYABLE    :* ₹${net.toLocaleString('en-IN')}
━━━━━━━━━━━━━━━━━━━━━━
_Indian Rupee ${numberToWords(net)} Only_

_This is a computer-generated salary receipt._`;

  const url = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
}

/* ── Individual PDF (Zoho-style) ────────────────────────── */
function dlIndividual(i) {
  const e = employees[i];
  buildIndividualPdf(e);
}

function buildIndividualPdf(emp) {
  const { jsPDF } = window.jspdf;
  const doc   = new jsPDF({ unit: 'mm', format: 'a4' });
  const W     = doc.internal.pageSize.getWidth();   // 210
  const H     = doc.internal.pageSize.getHeight();  // 297
  const week  = getWeekStr();
  const gross = emp.days * emp.rate;
  const net   = calcNet(emp);
  const words = numberToWords(net);
  const today = new Date().toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });

  const L = 14;          // left margin
  const R = W - L;       // right edge
  const CW = R - L;      // content width  (182 mm)
  const LBL = 38;        // label column width (left of colon)
  const VAL = L + LBL + 4; // value start x

  /* ─────────────────────────────────────────
     1. HEADER BAND  (navy, full width, 30 mm)
  ───────────────────────────────────────── */
  doc.setFillColor(14, 30, 60);
  doc.rect(0, 0, W, 30, 'F');

  // Logo — left
  if (window.RK_LOGO_B64) {
    try { doc.addImage(window.RK_LOGO_B64, 'PNG', L, 3, 24, 24); } catch(_) {}
  }

  // Company name + address + tagline — centre-left
  const cx = L + 28;
  doc.setFontSize(12); doc.setFont(undefined, 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('RK SPORTS WEAR', cx, 11);
  doc.setFontSize(7); doc.setFont(undefined, 'normal'); doc.setTextColor(180, 195, 220);
  doc.text('Sri Complex, Near Udhayam Theatre, Manapparai\u2013 621 306.  |  +91 99528 89854', cx, 17);
  doc.setFontSize(7.5); doc.setFont(undefined, 'italic'); doc.setTextColor(180, 195, 220);
  doc.text('Sports is Our Identity', cx, 23);

  // "Salary Receipt" label — top right (gold)
  doc.setFontSize(10); doc.setFont(undefined, 'bold'); doc.setTextColor(212, 168, 67);
  doc.text('Salary Receipt', R, 10, { align: 'right' });

  // Week string — right, below label
  doc.setFontSize(7.5); doc.setFont(undefined, 'normal'); doc.setTextColor(180, 195, 220);
  doc.text('Week: ' + week, R, 17, { align: 'right' });

  /* ─────────────────────────────────────────
     2. GROSS SALARY FLOATING BOX  (top-right)
  ───────────────────────────────────────── */
  const boxW = 56, boxH = 24;
  const boxX = R - boxW, boxY = 54;

  doc.setDrawColor(180, 215, 195); doc.setLineWidth(0.4);
  doc.setFillColor(234, 246, 239);
  doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, 'FD');

  doc.setFontSize(16); doc.setFont(undefined, 'bold'); doc.setTextColor(14, 107, 58);
  doc.text('Rs.' + gross.toLocaleString('en-IN'), boxX + boxW / 2, boxY + 13, { align: 'center' });
  doc.setFontSize(7); doc.setFont(undefined, 'normal'); doc.setTextColor(60, 140, 100);
  doc.text('Gross Salary', boxX + boxW / 2, boxY + 18, { align: 'center' });

  /* ─────────────────────────────────────────
     3. EMPLOYEE SUMMARY SECTION
  ───────────────────────────────────────── */
  let y = 36;

  doc.setFontSize(8); doc.setFont(undefined, 'bold'); doc.setTextColor(80, 90, 110);
  doc.text('EMPLOYEE SUMMARY', L, y + 5);

  // Thin underline
  doc.setDrawColor(214, 220, 232); doc.setLineWidth(0.3);
  doc.line(L, y + 7, R, y + 7);

  y += 12;
  const rowH = 9;

  const infoRows = [
    ['Employee Name',  emp.name],
    ['Employee ID',    emp.empId],
    ['Phone Number',   emp.phone || '\u2014'],
    ['Address',        emp.addr  || '\u2014'],
    ['Pay Period',     week],
    ['Pay Date',       today],
  ];

  infoRows.forEach(([lbl, val]) => {
    // label
    doc.setFontSize(8); doc.setFont(undefined, 'normal'); doc.setTextColor(120, 130, 145);
    doc.text(lbl, L, y);
    // colon
    doc.setTextColor(120, 130, 145);
    doc.text(':', L + LBL, y);
    // value — bold, navy; address can wrap
    doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
    const valMaxW = boxX - VAL - 4;
    if (lbl === 'Address' && doc.getTextWidth(val) > valMaxW) {
      const lines = doc.splitTextToSize(val, valMaxW);
      doc.text(lines, VAL, y);
      y += (lines.length - 1) * 5;
    } else {
      doc.text(val, VAL, y);
    }
    y += rowH;
  });

  y += 4;

  /* ─────────────────────────────────────────
     4. PAID DAYS / LOP DAYS  (two boxes)
  ───────────────────────────────────────── */
  const halfW = (CW - 4) / 2;

  // Left box
  doc.setDrawColor(214, 220, 232); doc.setLineWidth(0.3);
  doc.setFillColor(247, 248, 252);
  doc.roundedRect(L, y, halfW, 14, 1.5, 1.5, 'FD');
  doc.setFontSize(8); doc.setFont(undefined, 'normal'); doc.setTextColor(120, 130, 145);
  doc.text('Paid Days', L + 4, y + 6);
  doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
  doc.text(': ' + emp.days, L + 32, y + 6);

  // Right box
  const rx = L + halfW + 4;
  doc.setFillColor(247, 248, 252);
  doc.roundedRect(rx, y, halfW, 14, 1.5, 1.5, 'FD');
  doc.setFontSize(8); doc.setFont(undefined, 'normal'); doc.setTextColor(120, 130, 145);
  doc.text('LOP Days', rx + 4, y + 6);
  doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
  doc.text(': 0', rx + 32, y + 6);

  y += 22;

  /* ─────────────────────────────────────────
     5. EARNINGS / DEDUCTIONS TABLE
  ───────────────────────────────────────── */
  const tColW  = (CW - 4) / 2;   // half table width
  const tHdrH  = 10;
  const tRowH  = 10;
  const tFtrH  = 10;

  // ── Header row ──
  doc.setFillColor(14, 30, 60);
  doc.rect(L,            y, tColW,     tHdrH, 'F');
  doc.rect(L + tColW + 4, y, tColW,     tHdrH, 'F');

  doc.setFontSize(8); doc.setFont(undefined, 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('EARNINGS',    L + 3,                    y + 6.5);
  doc.text('AMOUNT',      L + tColW - 3,            y + 6.5, { align: 'right' });
  doc.text('DEDUCTIONS',  L + tColW + 7,            y + 6.5);
  doc.text('AMOUNT',      L + tColW * 2 + 4 - 3,   y + 6.5, { align: 'right' });
  y += tHdrH;

  // ── Data rows ──
  const earnings = [
    ['Basic Salary',   emp.rate],
    ['Days \u00d7 Salary', gross],
  ];
  const deductions = [
    ['Advance (Week)', emp.adv],
    ['Old Advance',    emp.oldAdv],
  ];
  const maxR = Math.max(earnings.length, deductions.length);

  for (let r = 0; r < maxR; r++) {
    const bg = r % 2 === 0 ? [252, 252, 252] : [245, 246, 250];
    doc.setFillColor(...bg);
    doc.rect(L,             y, tColW, tRowH, 'F');
    doc.rect(L + tColW + 4, y, tColW, tRowH, 'F');

    doc.setFontSize(8);
    if (earnings[r]) {
      doc.setFont(undefined, 'normal'); doc.setTextColor(40, 50, 70);
      doc.text(earnings[r][0], L + 3, y + 6.5);
      doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
      doc.text('Rs.' + Number(earnings[r][1]).toLocaleString('en-IN'), L + tColW - 3, y + 6.5, { align: 'right' });
    }
    if (deductions[r]) {
      doc.setFont(undefined, 'normal'); doc.setTextColor(40, 50, 70);
      doc.text(deductions[r][0], L + tColW + 7, y + 6.5);
      doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
      doc.text('Rs.' + Number(deductions[r][1]).toLocaleString('en-IN'), L + tColW * 2 + 4 - 3, y + 6.5, { align: 'right' });
    }
    // light border
    doc.setDrawColor(225, 228, 235); doc.setLineWidth(0.2);
    doc.line(L, y + tRowH, L + tColW, y + tRowH);
    doc.line(L + tColW + 4, y + tRowH, L + tColW * 2 + 4, y + tRowH);
    y += tRowH;
  }

  // ── Footer row (Gross / Total Deductions) ──
  doc.setFillColor(228, 233, 243);
  doc.rect(L,             y, tColW, tFtrH, 'F');
  doc.rect(L + tColW + 4, y, tColW, tFtrH, 'F');
  doc.setFontSize(8); doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
  doc.text('Gross Salary',     L + 3,                   y + 6.5);
  doc.text('Rs.' + gross.toLocaleString('en-IN'),        L + tColW - 3, y + 6.5, { align: 'right' });
  doc.text('Total Deductions', L + tColW + 7,           y + 6.5);
  doc.text('Rs.' + (emp.adv + emp.oldAdv).toLocaleString('en-IN'), L + tColW * 2 + 4 - 3, y + 6.5, { align: 'right' });
  y += tFtrH + 6;

  /* ─────────────────────────────────────────
     6. TOTAL NET PAYABLE BAND
  ───────────────────────────────────────── */
  const bandH = 18;
  doc.setFillColor(14, 30, 60);
  doc.rect(L, y, CW, bandH, 'F');

  doc.setFontSize(10); doc.setFont(undefined, 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('TOTAL NET PAYABLE', L + 4, y + 7.5);
  doc.setFontSize(7.5); doc.setFont(undefined, 'normal'); doc.setTextColor(170, 185, 210);
  doc.text('Gross Salary \u2013 Total Deductions', L + 4, y + 14);
  doc.setFontSize(13); doc.setFont(undefined, 'bold'); doc.setTextColor(212, 168, 67);
  doc.text('Rs.' + net.toLocaleString('en-IN'), R - 4, y + 12, { align: 'right' });

  y += bandH + 10;

  /* ─────────────────────────────────────────
     7. AMOUNT IN WORDS
  ───────────────────────────────────────── */
  doc.setFontSize(8); doc.setFont(undefined, 'normal'); doc.setTextColor(120, 130, 145);
  doc.text('Amount In Words :', R, y, { align: 'right' });
  y += 6;
  doc.setFontSize(8.5); doc.setFont(undefined, 'bold'); doc.setTextColor(14, 30, 60);
  const wordsLine = 'Indian Rupee ' + words + ' Only';
  const wrappedWords = doc.splitTextToSize(wordsLine, CW);
  doc.text(wrappedWords, R, y, { align: 'right' });

  /* ─────────────────────────────────────────
     8. FOOTER
  ───────────────────────────────────────── */
  doc.setDrawColor(214, 220, 232); doc.setLineWidth(0.3);
  doc.line(L, H - 14, R, H - 14);
  doc.setFontSize(6.5); doc.setFont(undefined, 'normal'); doc.setTextColor(160, 170, 185);
  doc.text(
    '-- This document has been automatically generated by RK Sports Wear Salary System; therefore, a signature is not required. --',
    W / 2, H - 8, { align: 'center' }
  );

  doc.save(week + 'Salary_' + emp.empId + '_' + emp.name.replace(/\s+/g, '_') + '.pdf');
}

/* ── Overall PDF (landscape A4) ─────────────────────────── */
function dlOverall() {
  if (!employees.length) { alert('Add at least one employee first.'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const week = getWeekStr();

  // Header
  doc.setFillColor(14, 30, 60);
  doc.rect(0, 0, W, 26, 'F');
  if (window.RK_LOGO_B64) {
    try { doc.addImage(window.RK_LOGO_B64, 'PNG', 8, 3, 30, 16); } catch(e) {}
  }
  doc.setFontSize(14); doc.setFont(undefined, 'bold'); doc.setTextColor(255,255,255);
  doc.text('RK SPORTS WEAR', W / 2, 10, { align: 'center' });
  doc.setFontSize(8); doc.setFont(undefined, 'normal'); doc.setTextColor(180, 190, 210);
  doc.text('Sri Complex,Near Udhayam Theatre, Manapparai– 621 306 |  +91 99528 89854', W / 2, 16, { align: 'center' });
  doc.setFontSize(9.5); doc.setFont(undefined, 'bold'); doc.setTextColor(212, 168, 67);
  doc.text('WEEKLY SALARY SHEET', W / 2, 23, { align: 'center' });

  doc.setFontSize(8); doc.setFont(undefined, 'normal'); doc.setTextColor(80, 90, 110);
  doc.text('Week: ' + week + '    |    Total Employees: ' + employees.length, W / 2, 32, { align: 'center' });

  const cols = [
    { h:'S.No',        w:8  },
    { h:'Emp ID',   w:20 },
    { h:'Name',     w:36 },
    { h:'Phone',    w:30 },
    { h:'Address',  w:50 },
    { h:'Days',     w:12 },
    { h:'Salary/Day', w:22 },
    { h:'Gross',    w:24 },
    { h:'Advance',  w:24 },
    { h:'Old Adv',  w:22 },
    { h:'Net Pay',  w:26 },
  ];
  const startX = 10;
  let y = 36;

  // Table header
  doc.setFillColor(14, 30, 60);
  doc.rect(startX, y, W - 20, 9, 'F');
  doc.setFontSize(7.5); doc.setFont(undefined, 'bold'); doc.setTextColor(180, 190, 210);
  let x = startX;
  cols.forEach(c => { doc.text(c.h, x + 1.5, y + 6); x += c.w; });
  y += 9;

  employees.forEach((e, idx) => {
    const gross = e.days * e.rate;
    const net   = calcNet(e);
    const vals  = [
      String(idx + 1), e.empId, e.name, e.phone || '—',
      e.addr || '—', String(e.days), inrPdf(e.rate), inrPdf(gross),
      inrPdf(e.adv), inrPdf(e.oldAdv), inrPdf(net)
    ];
    if (idx % 2 === 0) { doc.setFillColor(252, 252, 252); } else { doc.setFillColor(246, 247, 250); }
    doc.rect(startX, y, W - 20, 8, 'F');
    doc.setFontSize(7.5); doc.setFont(undefined, 'normal'); doc.setTextColor(14, 30, 60);
    x = startX;
    vals.forEach((v, vi) => {
      const maxW = cols[vi].w - 3;
      let txt = String(v);
      if (doc.getTextWidth(txt) > maxW) txt = txt.substring(0, Math.floor(maxW / doc.getTextWidth('A')) - 1) + '…';
      if (vi === 10) { doc.setFont(undefined, 'bold'); doc.setTextColor(14, 107, 58); }
      else            { doc.setFont(undefined, 'normal'); doc.setTextColor(14, 30, 60); }
      doc.text(txt, x + 1.5, y + 5.5);
      x += cols[vi].w;
    });
    doc.setDrawColor(214, 220, 232); doc.setLineWidth(0.2);
    doc.line(startX, y + 8, W - 10, y + 8);
    y += 8;
    if (y > H - 22) { doc.addPage('a4', 'landscape'); y = 16; }
  });

  // Totals row
  const tG = employees.reduce((s, e) => s + e.days * e.rate, 0);
  const tA = employees.reduce((s, e) => s + e.adv, 0);
  const tO = employees.reduce((s, e) => s + e.oldAdv, 0);
  const tN = employees.reduce((s, e) => s + calcNet(e), 0);
  doc.setFillColor(14, 30, 60);
  doc.rect(startX, y, W - 20, 11, 'F');
  doc.setFontSize(8); doc.setFont(undefined, 'bold'); doc.setTextColor(255, 255, 255);
  doc.text('TOTAL (' + employees.length + ' employees)', startX + 2, y + 7.5);
  x = startX + 8 + 20 + 36 + 30 + 50 + 12 + 22;
  [tG, tA, tO].forEach((v, vi) => {
    doc.setTextColor(180, 190, 210);
    doc.text(inrPdf(v), x + 1.5, y + 7.5);
    x += cols[vi + 7].w;
  });
  doc.setTextColor(212, 168, 67);
  doc.text(inrPdf(tN), x + 1.5, y + 7.5);

  // Footer
  doc.setFontSize(7); doc.setFont(undefined, 'normal'); doc.setTextColor(160, 170, 185);
  doc.text('Generated by RK Sports Wear Salary System — computer generated document', W / 2, H - 6, { align: 'center' });

  doc.save(week + 'RK_Sports_Wear_Weekly_Salary_Sheet.pdf');
}

/* ── PDF INR formatter ───────────────────────────────────── */
function inrPdf(n) {
  return 'Rs.' + Number(n).toLocaleString('en-IN');
}

/* ═══════════════════════════════════════════════════════════
   WEEK PREVIEW MODAL
════════════════════════════════════════════════════════════ */

function openPreview() {
  const modal = document.getElementById('preview-modal');
  document.getElementById('modal-week-label').textContent = getWeekStr();
  buildPreviewContent();
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closePreview() {
  document.getElementById('preview-modal').classList.remove('open');
  document.body.style.overflow = '';
}

function closePreviewOutside(e) {
  if (e.target === document.getElementById('preview-modal')) closePreview();
}

function buildPreviewContent() {
  const empty   = document.getElementById('modal-empty');
  const wrap    = document.getElementById('modal-table-wrap');
  const footer  = document.getElementById('modal-footer');
  const summary = document.getElementById('modal-summary');

  const tG = employees.reduce((s, e) => s + e.days * e.rate, 0);
  const tA = employees.reduce((s, e) => s + e.adv + e.oldAdv, 0);
  const tN = employees.reduce((s, e) => s + calcNet(e), 0);

  // Summary strip — always shown
  summary.innerHTML = `
    <div class="modal-stat">
      <div class="modal-stat-label">Employees</div>
      <div class="modal-stat-val">${employees.length}</div>
    </div>
    <div class="modal-stat">
      <div class="modal-stat-label">Total Gross</div>
      <div class="modal-stat-val">${inr(tG)}</div>
    </div>
    <div class="modal-stat">
      <div class="modal-stat-label">Total Advance</div>
      <div class="modal-stat-val red">${inr(tA)}</div>
    </div>
    <div class="modal-stat">
      <div class="modal-stat-label">Net Payable</div>
      <div class="modal-stat-val green">${inr(tN)}</div>
    </div>`;

  if (!employees.length) {
    empty.style.display  = 'block';
    wrap.style.display   = 'none';
    footer.style.display = 'none';
    return;
  }

  empty.style.display  = 'none';
  wrap.style.display   = 'block';
  footer.style.display = 'flex';

  const table = document.getElementById('modal-table');
  table.innerHTML = `
    <thead>
      <tr>
        <th>#</th>
        <th>Emp ID</th>
        <th>Name</th>
        <th>Days</th>
        <th>Rate/Day</th>
        <th>Gross</th>
        <th>Advance</th>
        <th>Old Adv</th>
        <th>Net Pay</th>
      </tr>
    </thead>
    <tbody>
      ${employees.map((e, i) => {
        const gross = e.days * e.rate;
        const net   = calcNet(e);
        return `<tr>
          <td style="color:var(--muted);font-size:11px;">${i + 1}</td>
          <td><span class="emp-badge">${e.empId}</span></td>
          <td style="font-weight:600;">${e.name}</td>
          <td>${e.days}</td>
          <td>${inr(e.rate)}</td>
          <td>${inr(gross)}</td>
          <td style="color:var(--accent);">${inr(e.adv)}</td>
          <td style="color:var(--accent);">${inr(e.oldAdv)}</td>
          <td class="modal-net">${inr(net)}</td>
        </tr>`;
      }).join('')}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="5">Total — ${employees.length} employee${employees.length > 1 ? 's' : ''}</td>
        <td>${inr(tG)}</td>
        <td>${inr(employees.reduce((s,e)=>s+e.adv,0))}</td>
        <td>${inr(employees.reduce((s,e)=>s+e.oldAdv,0))}</td>
        <td style="color:var(--gold);">${inr(tN)}</td>
      </tr>
    </tfoot>`;
}


// Close modal with Escape key
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closePreview(); closeMasterModal(); }
});

/* ═══════════════════════════════════════════════════════════
   EMPLOYEE MASTER MANAGEMENT MODAL
════════════════════════════════════════════════════════════ */

let masterEditId = null; // empId currently being edited in master modal

function openMasterModal() {
  renderMasterList();
  document.getElementById('master-modal').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeMasterModal() {
  cancelMasterEdit();
  document.getElementById('master-modal').classList.remove('open');
  document.body.style.overflow = '';
}

function closeMasterOutside(e) {
  if (e.target === document.getElementById('master-modal')) closeMasterModal();
}

function renderMasterList() {
  const list   = Object.values(employeeMaster);
  const empty  = document.getElementById('master-empty');
  const table  = document.getElementById('master-table');
  const tbody  = document.getElementById('master-tbody');
  const label  = document.getElementById('master-count-label');

  label.textContent = list.length
    ? list.length + ' saved employee' + (list.length > 1 ? 's' : '')
    : '';

  if (!list.length) {
    empty.style.display = 'block';
    table.style.display = 'none';
    return;
  }
  empty.style.display = 'none';
  table.style.display = 'table';

  tbody.innerHTML = list.map(m => `
    <tr id="master-row-${escHtml(m.empId)}">
      <td><span class="emp-badge">${escHtml(m.empId)}</span></td>
      <td style="font-weight:600;">${escHtml(m.name)}</td>
      <td>${escHtml(m.phone || '—')}</td>
      <td style="max-width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"
          title="${escHtml(m.addr || '')}">${escHtml(m.addr || '—')}</td>
      <td style="font-weight:600;color:var(--green);">₹${Number(m.rate).toLocaleString('en-IN')}/day</td>
      <td>
        <div class="row-actions">
          <button class="btn btn-edit" onclick="startMasterEdit('${escHtml(m.empId)}')" title="Edit this employee">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            Edit
          </button>
          <button class="del-btn master-del-btn" onclick="deleteMasterEntry('${escHtml(m.empId)}')" title="Delete from saved list">✕</button>
        </div>
      </td>
    </tr>`).join('');
}

function startMasterEdit(empId) {
  const m = employeeMaster[empId];
  if (!m) return;
  showConfirm({
    type: 'edit',
    empId,
    empName: m.name,
    onYes: () => doStartMasterEdit(empId)
  });
}

function doStartMasterEdit(empId) {
  const m = employeeMaster[empId];
  if (!m) return;
  masterEditId = empId;

  document.getElementById('me-id').value    = m.empId;
  document.getElementById('me-name').value  = m.name;
  document.getElementById('me-phone').value = m.phone || '';
  document.getElementById('me-addr').value  = m.addr  || '';
  document.getElementById('me-rate').value  = m.rate  || '';
  document.getElementById('master-edit-id-label').textContent = m.empId + ' · ' + m.name;

  // Show edit form, highlight row
  document.getElementById('master-edit-form').style.display = 'block';
  const row = document.getElementById('master-row-' + empId);
  if (row) row.classList.add('row-editing');

  // Scroll form into view
  document.getElementById('master-edit-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  document.getElementById('me-name').focus();
}

function cancelMasterEdit() {
  if (masterEditId) {
    const row = document.getElementById('master-row-' + masterEditId);
    if (row) row.classList.remove('row-editing');
  }
  masterEditId = null;
  document.getElementById('master-edit-form').style.display = 'none';
}

function saveMasterEdit() {
  if (!masterEditId) return;

  const name  = document.getElementById('me-name').value.trim();
  const phone = document.getElementById('me-phone').value.trim();
  const addr  = document.getElementById('me-addr').value.trim();
  const rate  = parseFloat(document.getElementById('me-rate').value) || 0;

  if (!name) { alert('Employee Name is required.'); return; }
  if (!rate) { alert('Salary per Day is required.'); return; }

  // Update master store
  employeeMaster[masterEditId] = {
    ...employeeMaster[masterEditId],
    name, phone, addr, rate
  };
  saveMaster();

  // Also update any matching row in the current week's sheet
  employees.forEach((e, i) => {
    if (e.empId === masterEditId) {
      employees[i] = { ...e, name, phone, addr, rate };
    }
  });
  renderTable();

  const savedName = name;
  cancelMasterEdit();
  renderMasterList();
  showSuccessBox(savedName);
}

/* ── Success message box after Update Employee Details ───── */
function showSuccessBox(name) {
  const existing = document.getElementById('success-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.className = 'confirm-overlay open';
  overlay.id = 'success-overlay';

  overlay.innerHTML = `
    <div class="confirm-box">
      <div class="confirm-icon-wrap">
        <div class="confirm-icon icon-success">✅</div>
      </div>
      <div class="confirm-body">
        <div class="confirm-title">Updated Successfully!</div>
        <div class="confirm-msg">
          <span class="confirm-emp-name">${escHtml(name)}</span>'s employee details have been updated successfully.
        </div>
      </div>
      <div class="confirm-footer" style="justify-content:center;">
        <button class="btn btn-confirm-yes-edit" id="success-ok-btn" style="max-width:160px;">OK</button>
      </div>
    </div>`;

  document.body.appendChild(overlay);

  document.getElementById('success-ok-btn').addEventListener('click', closeSuccessBox);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeSuccessBox(); });

  function onEsc(e) { if (e.key === 'Escape') { closeSuccessBox(); document.removeEventListener('keydown', onEsc); } }
  document.addEventListener('keydown', onEsc);
}

function closeSuccessBox() {
  const overlay = document.getElementById('success-overlay');
  if (overlay) overlay.remove();
  if (!document.querySelector('.modal-overlay.open')) {
    document.body.style.overflow = '';
  }
}

function deleteMasterEntry(empId) {
  const m = employeeMaster[empId];
  if (!m) return;
  showConfirm({
    type: 'delete',
    empId,
    empName: m.name,
    onYes: () => {
      delete employeeMaster[empId];
      saveMaster();
      if (masterEditId === empId) cancelMasterEdit();
      renderMasterList();
      showToast(`🗑️ ${m.name} removed from saved employees.`);
    }
  });
}

/* ═══════════════════════════════════════════════════════════
   CUSTOM CONFIRM DIALOG
════════════════════════════════════════════════════════════ */

function showConfirm({ type, empId, empName, onYes }) {
  // Remove any existing dialog first (clean slate every time)
  const existing = document.getElementById('confirm-overlay');
  if (existing) existing.remove();

  // Build fresh dialog
  const overlay = document.createElement('div');
  overlay.className = 'confirm-overlay open';
  overlay.id = 'confirm-overlay';

  const isDelete = type === 'delete';

  overlay.innerHTML = `
    <div class="confirm-box">
      <div class="confirm-icon-wrap">
        <div class="confirm-icon ${isDelete ? 'icon-delete' : 'icon-edit'}">${isDelete ? '🗑️' : '✏️'}</div>
      </div>
      <div class="confirm-body">
        <div class="confirm-title">${isDelete ? 'Delete Employee?' : 'Edit Employee?'}</div>
        <div class="confirm-msg">
          ${isDelete
            ? `Are you sure you want to remove <span class="confirm-emp-name">${escHtml(empName)}</span> from saved employees?<br><span class="confirm-emp-id">${escHtml(empId)}</span><br><br>This will <strong>not</strong> remove them from the current week's sheet.`
            : `Do you want to edit the details of <span class="confirm-emp-name">${escHtml(empName)}</span>?<br><span class="confirm-emp-id">${escHtml(empId)}</span><br><br>Changes will also update matching entries in the current week's sheet.`
          }
        </div>
      </div>
      <div class="confirm-footer">
        <button class="btn btn-confirm-no" id="confirm-no-btn">No, Cancel</button>
        <button class="btn ${isDelete ? 'btn-confirm-yes-delete' : 'btn-confirm-yes-edit'}" id="confirm-yes-btn">
          ${isDelete ? 'Yes, Delete' : 'Yes, Edit'}
        </button>
      </div>
    </div>`;

  document.body.appendChild(overlay);

  // Wire up buttons — assigned once, no stacking
  document.getElementById('confirm-no-btn').addEventListener('click', function() {
    closeConfirm();
  });

  document.getElementById('confirm-yes-btn').addEventListener('click', function() {
    closeConfirm();
    onYes();  // run the action after dialog is gone
  });

  // Close on backdrop click
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) closeConfirm();
  });

  // Close on Escape
  function onEsc(e) {
    if (e.key === 'Escape') { closeConfirm(); document.removeEventListener('keydown', onEsc); }
  }
  document.addEventListener('keydown', onEsc);
}

function closeConfirm() {
  const overlay = document.getElementById('confirm-overlay');
  if (overlay) overlay.remove();
  // Only restore scroll if no other modal is open
  if (!document.querySelector('.modal-overlay.open')) {
    document.body.style.overflow = '';
  }
}
