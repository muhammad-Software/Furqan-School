const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

async function api(url, opts = {}) {
  const r = await fetch(url, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  let d = {};
  try { d = await r.json(); } catch (e) {}
  if (r.status === 401 && url !== '/api/me' && !url.endsWith('/login')) {
    location.href = '/login.html';
    throw new Error('auth');
  }
  if (!r.ok) { const e = new Error(d.error || 'هەڵەیەک ڕوویدا'); e.status = r.status; throw e; }
  return d;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const telHref = (p) => 'tel:' + String(p || '').replace(/[^\d+]/g, '');

const STATUS = {
  present: ['ئامادە', 'bg-emerald-100 text-emerald-800'],
  absent: ['غایب', 'bg-rose-100 text-rose-800'],
  excused: ['مۆڵەت', 'bg-amber-100 text-amber-800'],
  pending: ['چاوەڕوان', 'bg-slate-100 text-slate-600'],
};
const badge = (s) => {
  const [t, c] = STATUS[s || 'pending'];
  return `<span class="inline-block rounded-full px-3 py-1 text-xs font-semibold ${c}">${t}</span>`;
};

function fmtDate(d) {
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('ckb-IQ', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  } catch (e) { return d; }
}
function fmtShort(d) {
  try { return new Date(d + 'T12:00:00').toLocaleDateString('ckb-IQ', { weekday: 'short', month: 'short', day: 'numeric' }); }
  catch (e) { return d; }
}

function toast(msg, type) {
  let box = $('#toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.className = 'fixed top-3 inset-x-3 z-[100] flex flex-col items-center gap-2 pointer-events-none';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  el.className = 'pointer-events-auto max-w-md w-full rounded-2xl px-4 py-3 text-sm font-medium shadow-lg ' +
    (type === 'err' ? 'bg-rose-600 text-white' : 'bg-emerald-700 text-white');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function logout() {
  try { await api('/api/logout', { method: 'POST' }); } catch (e) {}
  location.href = '/login.html';
}

async function openHistory(studentId) {
  const sheet = $('#historySheet');
  sheet.classList.remove('hidden');
  $('#historyBody').innerHTML = '<p class="py-10 text-center text-slate-500">چاوەڕێ بکە...</p>';
  try {
    const d = await api(`/api/students/${studentId}/history`);
    $('#historyTitle').textContent = d.student.full_name;
    $('#historyBody').innerHTML = d.history.length ? d.history.map((h) => `
      <div class="rounded-2xl border border-stone-200 bg-white p-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-semibold">${esc(fmtShort(h.attendance_date))} <span class="text-xs font-normal text-slate-500">${esc(h.attendance_date)}</span></span>
          ${badge(h.status)}
        </div>
        ${h.teacher_name ? `<p class="mt-1 text-xs text-slate-500">مامۆستا: ${esc(h.teacher_name)}</p>` : ''}
        ${h.note ? `<p class="mt-2 whitespace-pre-line text-sm leading-7 text-slate-700">${esc(h.note)}</p>` : ''}
      </div>`).join('') : '<p class="py-10 text-center text-slate-500">هێشتا هیچ تۆمارێک نییە</p>';
  } catch (e) { $('#historyBody').innerHTML = `<p class="py-10 text-center text-rose-600">${esc(e.message)}</p>`; }
}
function closeHistory() { $('#historySheet').classList.add('hidden'); }
