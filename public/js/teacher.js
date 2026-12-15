const state = { students: [], me: null, filter: 'all', q: '', noteFor: null };
const PRESETS = ['خوێندنی باش بوو', 'دەرسی نوێ پێ درا', 'پێویستی بە پێداچوونەوەیە', 'تێبینی تەجوید'];

async function load(silent) {
  try {
    const d = await api('/api/teacher/students');
    state.students = d.students; state.me = d.me;
    $('#date').textContent = fmtDate(d.date);
    render();
  } catch (e) { if (!silent) toast(e.message, 'err'); }
}

function render() {
  const q = state.q.trim().toLowerCase();
  const present = state.students.filter((s) => s.status === 'present').length;
  $('#counter').textContent = `ئامادەبوو: ${present} / ${state.students.length}`;
  $$('#pills .pill').forEach((b) => b.classList.toggle('on', b.dataset.f === state.filter));
  let list = state.students.filter((s) => !q || s.full_name.toLowerCase().includes(q));
  if (state.filter === 'present') list = list.filter((s) => s.status === 'present');
  if (state.filter === 'pending') list = list.filter((s) => s.status !== 'present');
  $('#list').innerHTML = list.length ? list.map(card).join('') :
    '<p class="py-12 text-center text-slate-500">هیچ خوێندکارێک نەدۆزرایەوە</p>';
}

function card(s) {
  const mine = s.status === 'present' && s.teacher_id === state.me;
  const other = s.status === 'present' && !mine;
  let main;
  if (mine) {
    main = `<button data-act="undo" data-id="${s.id}" class="flex-1 rounded-2xl border border-rose-200 bg-rose-50 py-3.5 text-base font-semibold text-rose-700 active:bg-rose-100">پاشگەزبوونەوە</button>`;
  } else if (other) {
    main = `<div class="flex-1 rounded-2xl bg-emerald-50 px-3 py-3 text-center text-sm font-semibold text-emerald-800">تۆمارکراوە لەلایەن مامۆستا ${esc(s.teacher_name || '')}</div>`;
  } else {
    main = `<button data-act="mark" data-id="${s.id}" class="flex-1 rounded-2xl bg-emerald-700 py-3.5 text-base font-bold text-white shadow-sm active:bg-emerald-800">ئامادەبوو</button>`;
  }
  const noteBtn = s.status === 'present'
    ? `<button data-act="note" data-id="${s.id}" class="rounded-2xl border border-stone-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-700 active:bg-stone-100">تێبینی</button>` : '';
  return `
  <article class="rounded-2xl border ${s.status === 'present' ? 'border-emerald-300' : 'border-stone-200'} bg-white p-4 shadow-sm">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <h3 class="truncate text-lg font-bold">${esc(s.full_name)}</h3>
        ${s.level_or_group ? `<p class="text-sm text-slate-500">${esc(s.level_or_group)}</p>` : ''}
      </div>
      ${badge(s.status)}
    </div>
    ${s.note ? `<p class="mt-3 whitespace-pre-line rounded-xl bg-stone-50 p-3 text-sm leading-7 text-slate-700">${esc(s.note)}</p>` : ''}
    <div class="mt-3 flex gap-2">
      ${main}${noteBtn}
      <button data-act="history" data-id="${s.id}" class="rounded-2xl border border-stone-300 bg-white px-4 py-3.5 text-sm font-semibold text-emerald-800 active:bg-stone-100">مێژوو</button>
    </div>
  </article>`;
}

$('#list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const id = +b.dataset.id, act = b.dataset.act;
  if (act === 'history') return openHistory(id);
  if (act === 'note') return openNote(id);
  b.disabled = true;
  try {
    if (act === 'mark') { await api('/api/attendance/present', { method: 'POST', body: { student_id: id } }); toast('ئامادەبوون تۆمارکرا'); }
    if (act === 'undo') {
      if (!confirm('دڵنیایت لە پاشگەزبوونەوە لە تۆمارکردنی ئامادەبوون؟')) { b.disabled = false; return; }
      await api('/api/attendance/undo', { method: 'POST', body: { student_id: id } }); toast('تۆمارەکە گەڕایەوە');
    }
  } catch (ex) { toast(ex.message, 'err'); }
  load(true);
});

function openNote(id) {
  const s = state.students.find((x) => x.id === id);
  if (!s) return;
  state.noteFor = s;
  const mine = s.teacher_id === state.me;
  $('#noteTitle').textContent = 'تێبینی: ' + s.full_name;
  const ex = $('#noteExisting');
  if (!mine && s.note) { ex.textContent = s.note; ex.classList.remove('hidden'); } else ex.classList.add('hidden');
  $('#noteText').value = mine ? (s.note || '') : '';
  $('#noteText').placeholder = mine ? 'سورەت / ئایەت / لاپەڕە / تێبینی...' : 'تێبینییەکەت زیاد دەکرێت بۆ تێبینییەکانی تر...';
  $('#chips').innerHTML = PRESETS.map((p) => `<button type="button" class="chip rounded-full border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 active:bg-emerald-100">${p}</button>`).join('');
  $('#noteSheet').classList.add('open');
}
function closeNote() { $('#noteSheet').classList.remove('open'); state.noteFor = null; }

$('#chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip');
  if (!c) return;
  const t = $('#noteText');
  if (!t.value.includes(c.textContent)) t.value = (t.value.trim() ? t.value.trim() + '\n' : '') + c.textContent;
});

$('#noteSave').addEventListener('click', async () => {
  if (!state.noteFor) return;
  const b = $('#noteSave');
  b.disabled = true;
  try {
    await api('/api/attendance/note', { method: 'PUT', body: { student_id: state.noteFor.id, note: $('#noteText').value } });
    toast('تێبینی خەزنکرا');
    closeNote();
    load(true);
  } catch (ex) { toast(ex.message, 'err'); }
  b.disabled = false;
});

$('#search').addEventListener('input', (e) => { state.q = e.target.value; render(); });
$('#pills').addEventListener('click', (e) => {
  const b = e.target.closest('.pill');
  if (b) { state.filter = b.dataset.f; render(); }
});

load();
setInterval(() => { if (!document.hidden && !$('#noteSheet').classList.contains('open')) load(true); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#noteSheet').classList.contains('open')) load(true); });
