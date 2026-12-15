let teachers = [], students = [], TODAY = '';
const INP = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-emerald-500';
const LBL = 'mb-1 block text-sm font-medium';
const SUBMIT = 'w-full rounded-xl bg-emerald-700 py-3 text-base font-semibold text-white active:bg-emerald-800 disabled:opacity-60';

// ---------- modal ----------
function openModal(title, html, onSubmit) {
  $('#mTitle').textContent = title;
  $('#mBody').innerHTML = html;
  $('#modal').classList.remove('hidden');
  const f = $('#mBody form');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(f))); closeModal(); }
    catch (err) { toast(err.message, 'err'); }
    finally { btn.disabled = false; }
  };
}
function closeModal() { $('#modal').classList.add('hidden'); }

// ---------- tabs ----------
const LOADERS = { overview: loadOverview, logs: loadLogs, students: loadStudents, teachers: loadTeachers };
function showTab(t) {
  Object.keys(LOADERS).forEach((x) => {
    $('#tab-' + x).classList.toggle('hidden', x !== t);
    $(`[data-tab="${x}"]`).className = 'tab' + (x === t ? ' on' : '');
  });
  location.hash = t;
  LOADERS[t]().catch((e) => toast(e.message, 'err'));
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });

// ---------- overview ----------
async function loadOverview() {
  const d = await api('/api/admin/overview');
  $('#ovDate').textContent = fmtDate(d.date);
  $('#finDate').value = d.date;
  const S = d.stats;
  const box = (n, label, cls) => `<div class="rounded-2xl border border-stone-200 bg-white p-4 text-center shadow-sm"><div class="text-3xl font-bold ${cls}">${n}</div><div class="mt-1 text-sm text-slate-600">${label}</div></div>`;
  $('#stats').innerHTML = box(S.present, 'ئامادە', 'text-emerald-700') + box(S.absent, 'غایب', 'text-rose-600') +
    box(S.excused, 'مۆڵەت', 'text-amber-600') + box(S.pending, 'چاوەڕوان', 'text-slate-500');
  $('#alerts').innerHTML = d.alerts.length ? d.alerts.map((a) => `
    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3">
      <div class="min-w-0">
        <p class="font-bold">${esc(a.full_name)}</p>
        <p class="text-xs text-slate-500">${esc(a.level_or_group || '')}</p>
        <div class="mt-1 flex flex-wrap gap-1">
          ${a.consecutive ? '<span class="rounded-full bg-rose-200 px-2 py-0.5 text-xs font-semibold text-rose-800">٢ غیابی ڕیزبەند</span>' : ''}
          ${a.abs7 >= 3 ? `<span class="rounded-full bg-rose-200 px-2 py-0.5 text-xs font-semibold text-rose-800">${a.abs7} غیاب لە ٧ ڕۆژدا</span>` : ''}
        </div>
      </div>
      <div class="flex gap-2">
        ${a.guardian_phone ? `<a href="${telHref(a.guardian_phone)}" dir="ltr" class="rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white">${esc(a.guardian_phone)}</a>` : '<span class="text-xs text-slate-400">ژمارە نییە</span>'}
        <button onclick="openHistory(${a.id})" class="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-800">مێژوو</button>
      </div>
    </div>`).join('') : '<p class="py-4 text-center text-sm text-slate-500">هیچ ئاگادارکردنەوەیەک نییە ✓</p>';
}
$('#finBtn').addEventListener('click', async () => {
  const date = $('#finDate').value;
  if (!date) return toast('بەروار هەڵبژێرە', 'err');
  if (!confirm(`هەموو خوێندکارە چالاکەکانی بێ تۆمار لە ${date} وەک غایب تۆمار دەکرێن. دڵنیایت؟`)) return;
  const b = $('#finBtn'); b.disabled = true;
  try {
    const d = await api('/api/admin/finalize-day', { method: 'POST', body: { date } });
    toast(`${d.inserted} خوێندکار وەک غایب تۆمارکران`);
    loadOverview();
  } catch (e) { toast(e.message, 'err'); }
  b.disabled = false;
});

// ---------- logs ----------
async function ensureTeachers() {
  if (!teachers.length) teachers = (await api('/api/admin/teachers')).teachers;
  const sel = $('#logTeacher'), cur = sel.value;
  sel.innerHTML = '<option value="">هەموو مامۆستاکان</option>' + teachers.map((t) => `<option value="${t.id}">${esc(t.full_name)}</option>`).join('');
  sel.value = cur;
}
let logRows = [];
async function loadLogs() {
  await ensureTeachers();
  if (!$('#logDate').value) $('#logDate').value = TODAY;
  const p = new URLSearchParams({ date: $('#logDate').value, teacher_id: $('#logTeacher').value, q: $('#logQ').value.trim() });
  const d = await api('/api/admin/attendance?' + p);
  logRows = d.rows;
  $('#logList').innerHTML = d.rows.length ? d.rows.map((r, i) => `
    <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0"><h3 class="truncate font-bold">${esc(r.full_name)}</h3><p class="text-xs text-slate-500">${esc(r.level_or_group || '')}</p></div>
        ${badge(r.status)}
      </div>
      ${r.teacher_name ? `<p class="mt-1 text-xs text-slate-500">مامۆستا: ${esc(r.teacher_name)}</p>` : ''}
      ${r.note ? `<p class="mt-2 whitespace-pre-line rounded-xl bg-stone-50 p-3 text-sm leading-7">${esc(r.note)}</p>` : ''}
      <div class="mt-3 flex gap-2">
        <button onclick="editLog(${i})" class="flex-1 rounded-xl bg-emerald-700 py-2.5 text-sm font-semibold text-white active:bg-emerald-800">دەستکاری</button>
        <button onclick="quickExcuse(${i})" class="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800">مۆڵەت</button>
        <button onclick="openHistory(${r.student_id})" class="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800">مێژوو</button>
      </div>
    </article>`).join('') : '<p class="col-span-full py-12 text-center text-slate-500">هیچ تۆمارێک نەدۆزرایەوە</p>';
}
async function saveLog(body) {
  await api('/api/admin/attendance', { method: 'PUT', body });
  toast('خەزنکرا');
  loadLogs();
}
function quickExcuse(i) {
  const r = logRows[i];
  saveLog({ student_id: r.student_id, date: $('#logDate').value, status: 'excused', note: r.note || '' }).catch((e) => toast(e.message, 'err'));
}
function editLog(i) {
  const r = logRows[i];
  const st = r.status || 'pending';
  const opt = (v, l) => `<option value="${v}" ${st === v ? 'selected' : ''}>${l}</option>`;
  openModal(r.full_name, `
    <form class="space-y-3">
      <div><label class="${LBL}">دۆخ</label>
        <select name="status" class="${INP}">${opt('pending', 'چاوەڕوان (بێ تۆمار)')}${opt('present', 'ئامادە')}${opt('absent', 'غایب')}${opt('excused', 'مۆڵەت')}</select></div>
      <div><label class="${LBL}">مامۆستا</label>
        <select name="teacher_id" class="${INP}"><option value="">—</option>
          ${teachers.map((t) => `<option value="${t.id}" ${r.teacher_id === t.id ? 'selected' : ''}>${esc(t.full_name)}</option>`).join('')}</select></div>
      <div><label class="${LBL}">تێبینی</label><textarea name="note" rows="4" class="${INP}">${esc(r.note || '')}</textarea></div>
      <button type="submit" class="${SUBMIT}">خەزنکردن</button>
    </form>`, async (v) => {
    await api('/api/admin/attendance', { method: 'PUT', body: { student_id: r.student_id, date: $('#logDate').value, status: v.status, note: v.note, teacher_id: v.teacher_id } });
    toast('خەزنکرا'); loadLogs();
  });
}
['logDate', 'logTeacher'].forEach((id) => $('#' + id).addEventListener('change', () => loadLogs().catch((e) => toast(e.message, 'err'))));
let logT; $('#logQ').addEventListener('input', () => { clearTimeout(logT); logT = setTimeout(() => loadLogs().catch(() => {}), 300); });

// ---------- students ----------
async function loadStudents() { students = (await api('/api/admin/students')).students; renderStudents(); }
function renderStudents() {
  const q = $('#stQ').value.trim().toLowerCase();
  const list = students.filter((s) => !q || s.full_name.toLowerCase().includes(q));
  $('#stList').innerHTML = list.length ? list.map((s) => `
    <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm ${s.is_active ? '' : 'opacity-60'}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0"><h3 class="truncate font-bold">${esc(s.full_name)}</h3><p class="text-xs text-slate-500">${esc(s.level_or_group || '—')}</p></div>
        <span class="rounded-full px-3 py-1 text-xs font-semibold ${s.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">${s.is_active ? 'چالاک' : 'ناچالاک'}</span>
      </div>
      ${s.guardian_phone ? `<a href="${telHref(s.guardian_phone)}" dir="ltr" class="mt-2 inline-block text-sm font-medium text-emerald-700">${esc(s.guardian_phone)}</a>` : ''}
      <div class="mt-3 flex gap-2">
        <button onclick="editStudent(${s.id})" class="flex-1 rounded-xl bg-emerald-700 py-2.5 text-sm font-semibold text-white">دەستکاری</button>
        <button onclick="toggleStudent(${s.id})" class="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold">${s.is_active ? 'ناچالاککردن' : 'چالاککردن'}</button>
        <button onclick="openHistory(${s.id})" class="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800">مێژوو</button>
      </div>
    </article>`).join('') : '<p class="col-span-full py-12 text-center text-slate-500">هیچ خوێندکارێک نەدۆزرایەوە</p>';
}
function studentForm(s) {
  s = s || {};
  return `<form class="space-y-3">
    <div><label class="${LBL}">ناوی تەواو</label><input name="full_name" required value="${esc(s.full_name || '')}" class="${INP}"></div>
    <div><label class="${LBL}">ئاست / گروپ</label><input name="level_or_group" value="${esc(s.level_or_group || '')}" class="${INP}"></div>
    <div><label class="${LBL}">ژمارەی مۆبایلی سەرپەرشتیار</label><input name="guardian_phone" type="tel" dir="ltr" value="${esc(s.guardian_phone || '')}" class="${INP} text-left"></div>
    <button type="submit" class="${SUBMIT}">خەزنکردن</button></form>`;
}
$('#stAdd').addEventListener('click', () => openModal('خوێندکاری نوێ', studentForm(), async (v) => {
  await api('/api/admin/students', { method: 'POST', body: v }); toast('خوێندکار زیادکرا'); loadStudents();
}));
function editStudent(id) {
  const s = students.find((x) => x.id === id);
  openModal('دەستکاری خوێندکار', studentForm(s), async (v) => {
    await api('/api/admin/students/' + id, { method: 'PUT', body: v }); toast('خەزنکرا'); loadStudents();
  });
}
async function toggleStudent(id) {
  const s = students.find((x) => x.id === id);
  try { await api('/api/admin/students/' + id, { method: 'PUT', body: { is_active: !s.is_active } }); loadStudents(); }
  catch (e) { toast(e.message, 'err'); }
}
$('#stQ').addEventListener('input', renderStudents);

// ---------- teachers ----------
async function loadTeachers() { teachers = (await api('/api/admin/teachers')).teachers; renderTeachers(); }
function renderTeachers() {
  $('#tcList').innerHTML = teachers.length ? teachers.map((t) => `
    <article class="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm ${t.is_active ? '' : 'opacity-60'}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0"><h3 class="truncate font-bold">${esc(t.full_name)}</h3><p dir="ltr" class="text-right text-xs text-slate-500">@${esc(t.username)}</p></div>
        <span class="rounded-full px-3 py-1 text-xs font-semibold ${t.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">${t.is_active ? 'چالاک' : 'ناچالاک'}</span>
      </div>
      ${t.phone ? `<a href="${telHref(t.phone)}" dir="ltr" class="mt-2 inline-block text-sm font-medium text-emerald-700">${esc(t.phone)}</a>` : ''}
      <div class="mt-3 flex gap-2">
        <button onclick="editTeacher(${t.id})" class="flex-1 rounded-xl bg-emerald-700 py-2.5 text-sm font-semibold text-white">دەستکاری</button>
        <button onclick="toggleTeacher(${t.id})" class="rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold">${t.is_active ? 'ناچالاککردن' : 'چالاککردن'}</button>
      </div>
    </article>`).join('') : '<p class="col-span-full py-12 text-center text-slate-500">هیچ مامۆستایەک نییە</p>';
}
function teacherForm(t) {
  const isNew = !t; t = t || {};
  return `<form class="space-y-3">
    <div><label class="${LBL}">ناوی تەواو</label><input name="full_name" required value="${esc(t.full_name || '')}" class="${INP}"></div>
    <div><label class="${LBL}">ناوی بەکارهێنەر</label><input name="username" required dir="ltr" autocapitalize="none" value="${esc(t.username || '')}" class="${INP} text-left"></div>
    <div><label class="${LBL}">ژمارەی مۆبایل</label><input name="phone" type="tel" dir="ltr" value="${esc(t.phone || '')}" class="${INP} text-left"></div>
    <div><label class="${LBL}">${isNew ? 'وشەی نهێنی (لانیکەم ٦ پیت)' : 'وشەی نهێنی نوێ (بەتاڵ بێت ئەگەر نایگۆڕیت)'}</label>
      <input name="password" type="text" dir="ltr" autocomplete="new-password" ${isNew ? 'required' : ''} minlength="6" class="${INP} text-left"></div>
    <button type="submit" class="${SUBMIT}">خەزنکردن</button></form>`;
}
$('#tcAdd').addEventListener('click', () => openModal('مامۆستای نوێ', teacherForm(), async (v) => {
  await api('/api/admin/teachers', { method: 'POST', body: v }); toast('مامۆستا زیادکرا'); teachers = []; loadTeachers();
}));
function editTeacher(id) {
  const t = teachers.find((x) => x.id === id);
  openModal('دەستکاری مامۆستا', teacherForm(t), async (v) => {
    await api('/api/admin/teachers/' + id, { method: 'PUT', body: v }); toast('خەزنکرا'); loadTeachers();
  });
}
async function toggleTeacher(id) {
  const t = teachers.find((x) => x.id === id);
  try { await api('/api/admin/teachers/' + id, { method: 'PUT', body: { is_active: !t.is_active } }); loadTeachers(); }
  catch (e) { toast(e.message, 'err'); }
}

// ---------- init ----------
(async () => {
  try {
    const me = await api('/api/me');
    if (me.user.role !== 'admin') { location.href = '/teacher.html'; return; }
    TODAY = me.today;
    const h = location.hash.replace('#', '');
    showTab(LOADERS[h] ? h : 'overview');
  } catch (e) {}
})();
