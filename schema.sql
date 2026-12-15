-- Run this whole file in the Neon SQL Editor.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  username VARCHAR(60) UNIQUE NOT NULL,
  phone VARCHAR(30),
  role VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'teacher')),
  password_hash TEXT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  level_or_group VARCHAR(100),
  guardian_phone VARCHAR(30),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS daily_attendance (
  id SERIAL PRIMARY KEY,
  student_id INT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  teacher_id INT REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('present', 'absent', 'excused')),
  note TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_att_date_status ON daily_attendance (attendance_date, status);
CREATE INDEX IF NOT EXISTS idx_att_student_date ON daily_attendance (student_id, attendance_date DESC);

-- ===== Default admin: username "admin" / password "admin123" =====
-- !!! CHANGE THIS PASSWORD IMMEDIATELY after first login (Teachers tab is for teachers only;
-- to change the admin password run:  UPDATE users SET password_hash = crypt('NEW_PASSWORD', gen_salt('bf',10)) WHERE username='admin'; )
INSERT INTO users (full_name, username, phone, role, password_hash)
VALUES ('بەڕێوەبەر', 'admin', NULL, 'admin', crypt('admin123', gen_salt('bf', 10)))
ON CONFLICT (username) DO NOTHING;

-- ===== Sample teachers (password: teacher123) =====
INSERT INTO users (full_name, username, phone, role, password_hash) VALUES
 ('مامۆستا ئەحمەد', 'teacher1', '07501234567', 'teacher', crypt('teacher123', gen_salt('bf', 10))),
 ('مامۆستا فاتیمە', 'teacher2', '07507654321', 'teacher', crypt('teacher123', gen_salt('bf', 10)))
ON CONFLICT (username) DO NOTHING;

-- ===== Sample students (only inserted when the table is empty) =====
INSERT INTO students (full_name, level_or_group, guardian_phone)
SELECT * FROM (VALUES
 ('محەمەد ئەحمەد', 'گروپی ١ - حیفز', '07701111111'),
 ('ئایشە عەلی', 'گروپی ١ - حیفز', '07702222222'),
 ('یوسف حەسەن', 'گروپی ٢ - تەجوید', '07703333333'),
 ('مریەم کەریم', 'گروپی ٢ - تەجوید', '07704444444'),
 ('عومەر ڕەسوڵ', 'گروپی ٣ - دەستپێک', '07705555555'),
 ('زەینەب ئیبراهیم', 'گروپی ٣ - دەستپێک', '07706666666'),
 ('ئیبراهیم سەلام', 'گروپی ١ - حیفز', '07707777777'),
 ('خەدیجە نەجمەدین', 'گروپی ٢ - تەجوید', '07708888888')
) AS v(a, b, c)
WHERE NOT EXISTS (SELECT 1 FROM students);
