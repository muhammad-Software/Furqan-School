require('dotenv').config();
const path = require('path');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const cron = require('node-cron');
const pool = require('./db');

const TZ = 'Asia/Baghdad';
const isProd = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
if (isProd && !process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required in production.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

// ---------- Timezone helpers (always Asia/Baghdad) ----------
const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
});
const todayBaghdad = () => dateFmt.format(new Date()); // YYYY-MM-DD
const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d));

const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    console.error(e);
    res.status(500).json({ error: 'هەڵەیەکی ناوخۆیی ڕوویدا، دووبارە هەوڵ بدەرەوە' });
  });

// ---------- Auth ----------
async function auth(req, res, next) {
  try {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ error: 'پێویستە بچیتە ژوورەوە' });
    const payload = jwt.verify(token, JWT_SECRET);
    const r = await pool.query(
      'SELECT id, full_name, username, role, is_active FROM users WHERE id = $1', [payload.id]);
    const u = r.rows[0];
    if (!u || !u.is_active) return res.status(401).json({ error: 'ئەم هەژمارە چالاک نییە' });
    req.user = u;
    next();
  } catch (e) {
    res.status(401).json({ error: 'خولی چوونەژوورەوە تەواو بووە، دووبارە بچۆ ژوورەوە' });
  }
}
const role = (r) => (req, res, next) =>
  req.user.role === r ? next() : res.status(403).json({ error: 'دەسەڵاتت نییە' });

// simple in-memory login throttle: 10 tries / 15 min per IP
const attempts = new Map();
function throttled(ip) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now - a.t > 15 * 60 * 1000) { attempts.set(ip, { n: 1, t: now }); return false; }
  a.n += 1;
  return a.n > 10;
}

app.post('/api/login', wrap(async (req, res) => {
  if (throttled(req.ip)) return res.status(429).json({ error: 'هەوڵی زۆر درا، دواتر دووبارە هەوڵ بدەرەوە' });
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (!username || !password) return res.status(400).json({ error: 'ناوی بەکارهێنەر و وشەی نهێنی پێویستە' });
  const r = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
  const u = r.rows[0];
  if (!u || !u.is_active || !(await bcrypt.compare(password, u.password_hash))) {
    return res.status(401).json({ error: 'ناوی بەکارهێنەر یان وشەی نهێنی هەڵەیە' });
  }
  const token = jwt.sign({ id: u.id, role: u.role }, JWT_SECRET, { expiresIn: '12h' });
  res.cookie('token', token, {
    httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 12 * 60 * 60 * 1000,
  });
  res.json({ role: u.role, full_name: u.full_name });
}));

app.post('/api/logout', (req, res) => { res.clearCookie('token'); res.json({ ok: true }); });

app.get('/api/me', auth, (req, res) => res.json({ user: req.user, today: todayBaghdad() }));

// ---------- Shared: student history (teacher + admin) ----------
app.get('/api/students/:id/history', auth, wrap(async (req, res) => {
  const id = +req.params.id;
  const s = await pool.query('SELECT id, full_name, level_or_group FROM students WHERE id = $1', [id]);
  if (!s.rowCount) return res.status(404).json({ error: 'خوێندکار نەدۆزرایەوە' });
  const h = await pool.query(
    `SELECT a.attendance_date, a.status, a.note, t.full_name AS teacher_name
     FROM daily_attendance a LEFT JOIN users t ON t.id = a.teacher_id
     WHERE a.student_id = $1 ORDER BY a.attendance_date DESC LIMIT 90`, [id]);
  res.json({ student: s.rows[0], history: h.rows });
}));

// ---------- Teacher ----------
app.get('/api/teacher/students', auth, role('teacher'), wrap(async (req, res) => {
  const date = todayBaghdad();
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.level_or_group, a.status, a.note, a.teacher_id, t.full_name AS teacher_name
     FROM students s
     LEFT JOIN daily_attendance a ON a.student_id = s.id AND a.attendance_date = $1
     LEFT JOIN users t ON t.id = a.teacher_id
     WHERE s.is_active = TRUE ORDER BY s.full_name`, [date]);
  res.json({ date, me: req.user.id, students: r.rows });
}));

app.post('/api/attendance/present', auth, role('teacher'), wrap(async (req, res) => {
  const sid = +req.body.student_id;
  const note = String(req.body.note || '').trim() || null;
  const date = todayBaghdad();
  const st = await pool.query('SELECT 1 FROM students WHERE id = $1 AND is_active = TRUE', [sid]);
  if (!st.rowCount) return res.status(404).json({ error: 'خوێندکار نەدۆزرایەوە' });
  const r = await pool.query(
    `INSERT INTO daily_attendance (student_id, attendance_date, teacher_id, status, note)
     VALUES ($1, $2, $3, 'present', $4)
     ON CONFLICT (student_id, attendance_date) DO UPDATE
       SET teacher_id = $3, status = 'present', note = COALESCE($4, daily_attendance.note), updated_at = NOW()
       WHERE daily_attendance.status <> 'present'
     RETURNING id`, [sid, date, req.user.id, note]);
  if (!r.rowCount) {
    const ex = await pool.query(
      `SELECT a.teacher_id, t.full_name FROM daily_attendance a LEFT JOIN users t ON t.id = a.teacher_id
       WHERE a.student_id = $1 AND a.attendance_date = $2`, [sid, date]);
    const e = ex.rows[0];
    if (e && e.teacher_id === req.user.id) return res.json({ ok: true });
    return res.status(409).json({ error: `تۆمارکراوە لەلایەن مامۆستا ${e && e.full_name ? e.full_name : ''}` });
  }
  res.json({ ok: true });
}));

app.post('/api/attendance/undo', auth, role('teacher'), wrap(async (req, res) => {
  const r = await pool.query(
    `DELETE FROM daily_attendance
     WHERE student_id = $1 AND attendance_date = $2 AND teacher_id = $3 AND status = 'present' RETURNING id`,
    [+req.body.student_id, todayBaghdad(), req.user.id]);
  if (!r.rowCount) return res.status(404).json({ error: 'تەنها ئەو تۆمارانە دەتوانیت بیانگەڕێنیتەوە کە خۆت کردووتن' });
  res.json({ ok: true });
}));

app.put('/api/attendance/note', auth, role('teacher'), wrap(async (req, res) => {
  const sid = +req.body.student_id;
  const text = String(req.body.note || '').trim();
  const date = todayBaghdad();
  const ex = await pool.query(
    'SELECT teacher_id, note, status FROM daily_attendance WHERE student_id = $1 AND attendance_date = $2', [sid, date]);
  const e = ex.rows[0];
  if (!e || e.status !== 'present') return res.status(404).json({ error: 'سەرەتا دەبێت ئامادەبوون تۆمار بکرێت' });
  let note;
  if (e.teacher_id === req.user.id) {
    note = text || null;
  } else {
    if (!text) return res.status(400).json({ error: 'تێبینییەکە بنووسە' });
    const line = `— ${req.user.full_name}: ${text}`;
    note = e.note ? `${e.note}\n${line}` : line;
  }
  await pool.query(
    'UPDATE daily_attendance SET note = $3, updated_at = NOW() WHERE student_id = $1 AND attendance_date = $2',
    [sid, date, note]);
  res.json({ ok: true });
}));

// ---------- Admin: students ----------
app.get('/api/admin/students', auth, role('admin'), wrap(async (req, res) => {
  const r = await pool.query('SELECT * FROM students ORDER BY is_active DESC, full_name');
  res.json({ students: r.rows });
}));

app.post('/api/admin/students', auth, role('admin'), wrap(async (req, res) => {
  const { full_name, level_or_group, guardian_phone } = req.body;
  if (!String(full_name || '').trim()) return res.status(400).json({ error: 'ناوی خوێندکار پێویستە' });
  const r = await pool.query(
    'INSERT INTO students (full_name, level_or_group, guardian_phone) VALUES ($1,$2,$3) RETURNING *',
    [full_name.trim(), (level_or_group || '').trim() || null, (guardian_phone || '').trim() || null]);
  res.json({ student: r.rows[0] });
}));

app.put('/api/admin/students/:id', auth, role('admin'), wrap(async (req, res) => {
  const { full_name, level_or_group, guardian_phone, is_active } = req.body;
  const cur = await pool.query('SELECT * FROM students WHERE id = $1', [+req.params.id]);
  if (!cur.rowCount) return res.status(404).json({ error: 'خوێندکار نەدۆزرایەوە' });
  const c = cur.rows[0];
  const name = full_name !== undefined ? String(full_name).trim() : c.full_name;
  if (!name) return res.status(400).json({ error: 'ناوی خوێندکار پێویستە' });
  const r = await pool.query(
    `UPDATE students SET full_name=$2, level_or_group=$3, guardian_phone=$4, is_active=$5 WHERE id=$1 RETURNING *`,
    [c.id, name,
     level_or_group !== undefined ? (String(level_or_group).trim() || null) : c.level_or_group,
     guardian_phone !== undefined ? (String(guardian_phone).trim() || null) : c.guardian_phone,
     is_active !== undefined ? !!is_active : c.is_active]);
  res.json({ student: r.rows[0] });
}));

// ---------- Admin: teachers ----------
app.get('/api/admin/teachers', auth, role('admin'), wrap(async (req, res) => {
  const r = await pool.query(
    `SELECT id, full_name, username, phone, is_active FROM users WHERE role = 'teacher' ORDER BY is_active DESC, full_name`);
  res.json({ teachers: r.rows });
}));

const dupMsg = (e, res) => {
  if (e.code === '23505') { res.status(409).json({ error: 'ئەم ناوی بەکارهێنەرە پێشتر بەکارهاتووە' }); return true; }
  return false;
};

app.post('/api/admin/teachers', auth, role('admin'), wrap(async (req, res) => {
  const { full_name, username, phone, password } = req.body;
  if (!String(full_name || '').trim() || !String(username || '').trim())
    return res.status(400).json({ error: 'ناو و ناوی بەکارهێنەر پێویستە' });
  if (!password || String(password).length < 6)
    return res.status(400).json({ error: 'وشەی نهێنی دەبێت لانیکەم ٦ پیت بێت' });
  try {
    const hash = await bcrypt.hash(String(password), 10);
    const r = await pool.query(
      `INSERT INTO users (full_name, username, phone, role, password_hash)
       VALUES ($1,$2,$3,'teacher',$4) RETURNING id, full_name, username, phone, is_active`,
      [full_name.trim(), username.trim(), (phone || '').trim() || null, hash]);
    res.json({ teacher: r.rows[0] });
  } catch (e) { if (!dupMsg(e, res)) throw e; }
}));

app.put('/api/admin/teachers/:id', auth, role('admin'), wrap(async (req, res) => {
  const cur = await pool.query(`SELECT * FROM users WHERE id = $1 AND role = 'teacher'`, [+req.params.id]);
  if (!cur.rowCount) return res.status(404).json({ error: 'مامۆستا نەدۆزرایەوە' });
  const c = cur.rows[0];
  const { full_name, username, phone, is_active, password } = req.body;
  let hash = c.password_hash;
  if (password !== undefined && password !== '') {
    if (String(password).length < 6) return res.status(400).json({ error: 'وشەی نهێنی دەبێت لانیکەم ٦ پیت بێت' });
    hash = await bcrypt.hash(String(password), 10);
  }
  try {
    const r = await pool.query(
      `UPDATE users SET full_name=$2, username=$3, phone=$4, is_active=$5, password_hash=$6
       WHERE id=$1 RETURNING id, full_name, username, phone, is_active`,
      [c.id,
       full_name !== undefined ? String(full_name).trim() || c.full_name : c.full_name,
       username !== undefined ? String(username).trim() || c.username : c.username,
       phone !== undefined ? (String(phone).trim() || null) : c.phone,
       is_active !== undefined ? !!is_active : c.is_active, hash]);
    res.json({ teacher: r.rows[0] });
  } catch (e) { if (!dupMsg(e, res)) throw e; }
}));

// ---------- Admin: attendance ----------
app.get('/api/admin/attendance', auth, role('admin'), wrap(async (req, res) => {
  const date = validDate(req.query.date) ? req.query.date : todayBaghdad();
  const teacherId = req.query.teacher_id ? +req.query.teacher_id : null;
  const q = String(req.query.q || '').trim();
  const r = await pool.query(
    `SELECT s.id AS student_id, s.full_name, s.level_or_group, s.guardian_phone,
            a.status, a.note, a.teacher_id, t.full_name AS teacher_name
     FROM students s
     LEFT JOIN daily_attendance a ON a.student_id = s.id AND a.attendance_date = $1
     LEFT JOIN users t ON t.id = a.teacher_id
     WHERE (s.is_active = TRUE OR a.id IS NOT NULL)
       AND ($2::int IS NULL OR a.teacher_id = $2::int)
       AND ($3 = '' OR s.full_name ILIKE '%' || $3 || '%')
     ORDER BY s.full_name`, [date, teacherId, q]);
  res.json({ date, rows: r.rows });
}));

app.put('/api/admin/attendance', auth, role('admin'), wrap(async (req, res) => {
  const { student_id, date, status, note } = req.body;
  if (!validDate(date)) return res.status(400).json({ error: 'بەروار نادروستە' });
  if (!['pending', 'present', 'absent', 'excused'].includes(status))
    return res.status(400).json({ error: 'دۆخ نادروستە' });
  const sid = +student_id;
  if (status === 'pending') {
    await pool.query('DELETE FROM daily_attendance WHERE student_id = $1 AND attendance_date = $2', [sid, date]);
    return res.json({ ok: true });
  }
  const teacherId = req.body.teacher_id ? +req.body.teacher_id : null;
  await pool.query(
    `INSERT INTO daily_attendance (student_id, attendance_date, teacher_id, status, note)
     VALUES ($1, $2, $3::int, $4::varchar, $5)
     ON CONFLICT (student_id, attendance_date) DO UPDATE SET
       status = $4::varchar,
       note = $5,
       teacher_id = CASE WHEN $4::varchar = 'present' THEN COALESCE($3::int, daily_attendance.teacher_id)
                         ELSE daily_attendance.teacher_id END,
       updated_at = NOW()`,
    [sid, date, teacherId, status, String(note || '').trim() || null]);
  res.json({ ok: true });
}));

// ---------- Admin: overview + alerts ----------
app.get('/api/admin/overview', auth, role('admin'), wrap(async (req, res) => {
  const date = todayBaghdad();
  const stats = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE a.status = 'present')::int AS present,
            COUNT(*) FILTER (WHERE a.status = 'absent')::int AS absent,
            COUNT(*) FILTER (WHERE a.status = 'excused')::int AS excused,
            COUNT(*) FILTER (WHERE a.id IS NULL)::int AS pending,
            COUNT(*)::int AS total
     FROM students s LEFT JOIN daily_attendance a ON a.student_id = s.id AND a.attendance_date = $1
     WHERE s.is_active = TRUE`, [date]);
  const alerts = await pool.query(
    `SELECT * FROM (
       SELECT s.id, s.full_name, s.level_or_group, s.guardian_phone,
         (SELECT COUNT(*) FROM daily_attendance d
            WHERE d.student_id = s.id AND d.status = 'absent'
              AND d.attendance_date <= $1::date AND d.attendance_date > $1::date - 7)::int AS abs7,
         (SELECT COUNT(*) FROM (
            SELECT status FROM daily_attendance d
            WHERE d.student_id = s.id AND d.attendance_date <= $1::date
            ORDER BY d.attendance_date DESC LIMIT 2) x WHERE x.status = 'absent')::int AS last2
       FROM students s WHERE s.is_active = TRUE) q
     WHERE q.last2 = 2 OR q.abs7 >= 3 ORDER BY q.abs7 DESC, q.full_name`, [date]);
  res.json({
    date, stats: stats.rows[0],
    alerts: alerts.rows.map((a) => ({
      id: a.id, full_name: a.full_name, level_or_group: a.level_or_group, guardian_phone: a.guardian_phone,
      abs7: a.abs7, consecutive: a.last2 === 2,
    })),
  });
}));

// ---------- End-of-day sweep ----------
async function finalizeDay(date) {
  const r = await pool.query(
    `INSERT INTO daily_attendance (student_id, attendance_date, status)
     SELECT id, $1::date, 'absent' FROM students WHERE is_active = TRUE
     ON CONFLICT (student_id, attendance_date) DO NOTHING`, [date]);
  return r.rowCount;
}

app.post('/api/admin/finalize-day', auth, role('admin'), wrap(async (req, res) => {
  const date = validDate(req.body.date) ? req.body.date : todayBaghdad();
  const inserted = await finalizeDay(date);
  res.json({ date, inserted });
}));

cron.schedule('0 21 * * *', async () => {
  try {
    const date = todayBaghdad();
    const n = await finalizeDay(date);
    console.log(`[cron] ${date}: ${n} students marked absent`);
  } catch (e) { console.error('[cron] finalize failed:', e.message); }
}, { timezone: TZ });

// ---------- Static frontend ----------
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => res.redirect('/login.html'));
app.use('/api', (req, res) => res.status(404).json({ error: 'نەدۆزرایەوە' }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT} — today (Baghdad): ${todayBaghdad()}`));
