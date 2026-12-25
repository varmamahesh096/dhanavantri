import express from 'express';
import nodemailer from 'nodemailer';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const { PORT = 3000, ADMIN_EMAIL = 'varmamahesh096@gmail.com', SMTP_HOST, SMTP_PORT = 587, SMTP_USER, SMTP_PASS, SMTP_FROM, NODE_ENV } = process.env;
const prod = NODE_ENV === 'production';
if (prod && !SMTP_HOST) throw new Error('SMTP_HOST is required in production');

const db = new DatabaseSync('dhanvantri.db');
db.exec(`
CREATE TABLE IF NOT EXISTS otps(email TEXT PRIMARY KEY, hash TEXT, expires INTEGER, sent INTEGER, tries INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, email TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, name TEXT, country TEXT,
  treat TEXT, travel_date TEXT, visa INTEGER, status INTEGER DEFAULT 0);
INSERT INTO sqlite_sequence(name,seq) SELECT 'cases',1000 WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='cases');
`);
const sql = (q, ...a) => db.prepare(q).get(...a);
const run = (q, ...a) => db.prepare(q).run(...a);
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const mail = SMTP_HOST && nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT), auth: { user: SMTP_USER, pass: SMTP_PASS } });

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static('public'));

const hits = new Map();
setInterval(() => hits.clear(), 15 * 60e3).unref();
const limit = (req, res, next) => {
  const n = (hits.get(req.ip) || 0) + 1; hits.set(req.ip, n);
  n > 30 ? res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' }) : next();
};
const text = v => typeof v === 'string' ? v.trim().slice(0, 100) : '';

app.post('/api/otp', limit, async (req, res) => {
  const email = text(req.body.email).toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  const old = sql('SELECT sent FROM otps WHERE email=?', email);
  if (old && Date.now() - old.sent < 60e3) return res.status(429).json({ error: 'Wait a minute before asking for another code.' });
  const code = String(crypto.randomInt(100000, 1000000));
  try {
    if (mail) await mail.sendMail({ from: `Dhanvantri <${SMTP_FROM}>`, to: email, subject: 'Your Dhanvantri sign-in code', text: `Your code is ${code}. It expires in 10 minutes.` });
    else console.log(`Code for ${email}: ${code}`);
  } catch (e) {
    console.error('Email failed:', e.message);
    return res.status(502).json({ error: 'Could not send the email. See the server terminal.' });
  }
  run('INSERT OR REPLACE INTO otps VALUES(?,?,?,?,0)', email, hash(code), Date.now() + 600e3, Date.now());
  res.json({ ok: true });
});

app.post('/api/verify', limit, (req, res) => {
  const email = text(req.body.email).toLowerCase();
  const o = sql('SELECT * FROM otps WHERE email=?', email);
  if (!o || o.expires < Date.now() || o.tries >= 5) return res.status(400).json({ error: 'Code expired. Send a new one.' });
  if (o.hash !== hash(text(req.body.code))) {
    run('UPDATE otps SET tries=tries+1 WHERE email=?', email);
    return res.status(400).json({ error: 'Wrong code.' });
  }
  run('DELETE FROM otps WHERE email=?', email);
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions VALUES(?,?,?)', hash(token), email, Date.now() + 8 * 3600e3);
  res.cookie('sid', token, { httpOnly: true, sameSite: 'strict', secure: prod, maxAge: 8 * 3600e3 });
  res.json({ ok: true });
});

const token = req => (req.headers.cookie || '').match(/(?:^|; )sid=([a-f0-9]{64})/)?.[1];
const auth = (req, res, next) => {
  const t = token(req);
  const s = t && sql('SELECT email FROM sessions WHERE token=? AND expires>?', hash(t), Date.now());
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  req.email = s.email; req.admin = s.email === ADMIN_EMAIL.trim().toLowerCase();
  next();
};

app.get('/api/me', auth, (req, res) => res.json({ email: req.email, admin: req.admin }));
app.post('/api/logout', auth, (req, res) => {
  run('DELETE FROM sessions WHERE token=?', hash(token(req)));
  res.clearCookie('sid').json({ ok: true });
});
app.get('/api/cases', auth, (req, res) => {
  const all = req.admin && req.query.all === '1';
  res.json(db.prepare(`SELECT * FROM cases ${all ? '' : 'WHERE email=?'} ORDER BY id`).all(...(all ? [] : [req.email])));
});
app.post('/api/cases', auth, (req, res) => {
  const b = req.body, name = text(b.name), country = text(b.country), treat = text(b.treat);
  if (!name || !country || !treat) return res.status(400).json({ error: 'Fill in name, country and treatment.' });
  const r = run('INSERT INTO cases(email,name,country,treat,travel_date,visa) VALUES(?,?,?,?,?,?)',
    req.email, name, country, treat, text(b.date), b.visa ? 1 : 0);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.patch('/api/cases/:id', auth, (req, res) => {
  const s = req.body.status;
  if (!req.admin) return res.status(403).json({ error: 'Admins only.' });
  if (!Number.isInteger(s) || s < 0 || s > 7) return res.status(400).json({ error: 'Invalid status.' });
  run('UPDATE cases SET status=? WHERE id=?', s, Number(req.params.id));
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`Dhanvantri running at http://localhost:${PORT}`));
