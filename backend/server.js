const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const db = require('./db');

const app = express();
const SECRET = 'diary-secret-change-me';
app.use(cors());
app.use(express.json());

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Не авторизован' });
  }
}

app.post('/api/register', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Заполните поля' });
  const hash = bcrypt.hashSync(password, 10);
  try {
    const info = db.prepare('INSERT INTO users (email, password) VALUES (?, ?)').run(email, hash);
    const addCat = db.prepare('INSERT INTO categories (user_id, name, color) VALUES (?, ?, ?)');
    addCat.run(info.lastInsertRowid, 'Работа', '#2563eb');
    addCat.run(info.lastInsertRowid, 'Личное', '#16a34a');
    addCat.run(info.lastInsertRowid, 'Учёба', '#ea580c');
    const token = jwt.sign({ id: info.lastInsertRowid, email }, SECRET);
    res.json({ token });
  } catch (e) {
    res.status(400).json({ error: 'Email уже занят' });
  }
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Неверные данные' });
  const token = jwt.sign({ id: user.id, email }, SECRET);
  res.json({ token });
});

app.get('/api/tasks', auth, (req, res) => {
  const { category, priority, done, search } = req.query;
  let sql = `SELECT t.*, c.name AS category_name, c.color AS category_color
             FROM tasks t LEFT JOIN categories c ON c.id = t.category_id
             WHERE t.user_id = ?`;
  const params = [req.user.id];
  if (category) { sql += ' AND t.category_id = ?'; params.push(category); }
  if (priority) { sql += ' AND t.priority = ?'; params.push(priority); }
  if (done !== undefined) { sql += ' AND t.is_done = ?'; params.push(done === 'true' ? 1 : 0); }
  if (search) { sql += ' AND t.title LIKE ?'; params.push(`%${search}%`); }
  sql += ' ORDER BY t.is_done, t.due_date IS NULL, t.due_date, t.due_time IS NULL, t.due_time, t.id DESC';
  res.json(db.prepare(sql).all(...params));
});

app.post('/api/tasks', auth, (req, res) => {
  const { title, description, category_id, priority, due_date, due_time } = req.body;
  const info = db.prepare(`INSERT INTO tasks (user_id, title, description, category_id, priority, due_date, due_time)
                           VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(req.user.id, title, description || '', category_id || null, priority || 'medium', due_date || null, due_time || null);
  res.json({ id: info.lastInsertRowid });
});

app.put('/api/tasks/:id', auth, (req, res) => {
  const { title, description, category_id, priority, due_date, due_time, is_done } = req.body;
  db.prepare(`UPDATE tasks SET title=?, description=?, category_id=?, priority=?, due_date=?, due_time=?, is_done=?
              WHERE id=? AND user_id=?`)
    .run(title, description, category_id, priority, due_date, due_time, is_done ? 1 : 0, req.params.id, req.user.id);
  res.json({ ok: true });
});

app.patch('/api/tasks/:id/toggle', auth, (req, res) => {
  db.prepare('UPDATE tasks SET is_done = 1 - is_done WHERE id=? AND user_id=?')
    .run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.delete('/api/tasks/:id', auth, (req, res) => {
  db.prepare('DELETE FROM tasks WHERE id=? AND user_id=?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.get('/api/categories', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM categories WHERE user_id=?').all(req.user.id));
});

app.listen(3000, () => console.log('API: http://localhost:3000'));