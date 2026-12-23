const API = 'http://localhost:3000/api';
let token = localStorage.getItem('token') || '';
let categories = [];
let datePicker = null; // Ссылка на flatpickr

// ---------- Утилиты ----------
async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {})
    }
  });
  if (!res.ok) {
    let msg = 'Ошибка';
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }
  return res.json();
}
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const priorityLabel = (p) => ({
  high: '🔴 Высокий', medium: '🟡 Средний', low: '🟢 Низкий'
}[p] || p);

// ---------- Кастомные часы и минуты ----------
function initCustomTime() {
  const hourSel = $('task-due-hour');
  const minSel = $('task-due-minute');
  
  hourSel.innerHTML = Array.from({ length: 24 }, (_, i) => {
    const v = String(i).padStart(2, '0');
    return `<option value="${v}">${v}</option>`;
  }).join('');

  minSel.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const v = String(i * 5).padStart(2, '0');
    return `<option value="${v}">${v}</option>`;
  }).join('');
}

function getCustomTime() {
  return `${$('task-due-hour').value}:${$('task-due-minute').value}`;
}

function setCustomTimeNowPlusHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1);
  $('task-due-hour').value = String(d.getHours()).padStart(2, '0');
  $('task-due-minute').value = String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0');
}

// ---------- Форматирование ----------
// В этом формате мы будем хранить дату для отправки на сервер (YYYY-MM-DD)
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateDisplay(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`; // ДД.ММ.ГГГГ для отображения в списке
}

function formatTime(t) {
  if (!t) return '';
  const [hh = '0', mm = '0'] = String(t).split(':');
  return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
}

// ---------- Инициализация Flatpickr ----------
function initDatePicker() {
  datePicker = flatpickr("#task-due-date", {
    locale: "ru",           // Русский язык (месяцы, дни недели)
    dateFormat: "d.m.Y",    // Показываем пользователю как ДД.ММ.ГГГГ
    defaultDate: new Date(),
    allowInput: true,
    disableMobile: true,    // Отключаем нативный мобильный виджет, чтобы везде был наш красивый
  });
}

// Установить сегодняшнюю дату в календарь
function setDateToday() {
  if (datePicker) {
    datePicker.setDate(new Date(), false); // false = не триггерить onChange
  }
}

// Получить дату в формате для бэкенда (YYYY-MM-DD)
function getDateISO() {
  if (!datePicker || !datePicker.selectedDates.length) return null;
  const d = datePicker.selectedDates[0];
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Авторизация ----------
function resetAuthForm(mode = 'login') {
  const form = $('auth-form');
  form.dataset.mode = mode;
  const isLogin = mode === 'login';
  $('btn-submit').textContent = isLogin ? 'Войти' : 'Зарегистрироваться';
  $('btn-register').textContent = isLogin ? 'Регистрация' : 'У меня есть аккаунт';
  $('auth-error').textContent = '';
  form.reset();
}

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const mode = $('auth-form').dataset.mode || 'login';
  const endpoint = mode === 'register' ? '/register' : '/login';
  $('auth-error').textContent = '';
  try {
    const data = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify({ email: $('email').value.trim(), password: $('password').value })
    });
    token = data.token;
    localStorage.setItem('token', token);
    $('auth-form').reset();
    enterApp();
  } catch (err) {
    $('auth-error').textContent = err.message;
  }
});

$('btn-register').addEventListener('click', () => {
  const current = $('auth-form').dataset.mode || 'login';
  resetAuthForm(current === 'login' ? 'register' : 'login');
});

$('btn-logout').addEventListener('click', () => {
  token = '';
  localStorage.removeItem('token');
  categories = [];
  $('task-list').innerHTML = '';
  $('app-screen').classList.add('hidden');
  $('auth-screen').classList.remove('hidden');
  resetAuthForm('login');
});

// ---------- Приложение ----------
async function enterApp() {
  $('auth-screen').classList.add('hidden');
  $('app-screen').classList.remove('hidden');
  
  initCustomTime();
  initDatePicker(); // Инициализируем календарь
  setCustomTimeNowPlusHour();

  try {
    categories = await api('/categories');
    renderCategorySelects();
    loadTasks();
  } catch (err) {
    $('btn-logout').click();
    $('auth-error').textContent = 'Сессия истекла, войдите заново';
  }
}

function renderCategorySelects() {
  $('filter-category').innerHTML = '<option value="">Все категории</option>' +
    categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  $('task-category').innerHTML =
    categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
}

async function loadTasks() {
  const params = new URLSearchParams();
  if ($('filter-category').value) params.set('category', $('filter-category').value);
  if ($('filter-priority').value) params.set('priority', $('filter-priority').value);
  if ($('filter-done').value) params.set('done', $('filter-done').value);
  if ($('search').value) params.set('search', $('search').value);
  try {
    const tasks = await api('/tasks?' + params);
    renderTasks(tasks);
  } catch (err) {
    if (err.message === 'Не авторизован') {
      $('btn-logout').click();
      $('auth-error').textContent = 'Сессия истекла, войдите заново';
    }
  }
}

function renderTasks(tasks) {
  const list = $('task-list');
  if (!tasks.length) {
    list.innerHTML = '<p style="text-align:center;color:#94a3b8;padding:20px;">Задач пока нет ✨</p>';
    return;
  }
  list.innerHTML = tasks.map(t => {
    const parts = [];
    if (t.due_date) parts.push(formatDateDisplay(t.due_date));
    if (t.due_time) parts.push(formatTime(t.due_time));
    const due = parts.length ? `⏰ ${parts.join(' ')}` : '';

    return `
    <li class="task ${t.is_done ? 'done' : ''} priority-${t.priority}">
      <input type="checkbox" class="task-check" ${t.is_done ? 'checked' : ''} onchange="toggleTask(${t.id})">
      <div class="task-body">
        <div class="task-title">${esc(t.title)}</div>
        ${t.description ? `<div class="task-desc">${esc(t.description)}</div>` : ''}
        <div class="task-meta">
          ${t.category_name ? `<span class="badge" style="background:${t.category_color}22;color:${t.category_color}">${esc(t.category_name)}</span>` : ''}
          <span class="badge">${priorityLabel(t.priority)}</span>
          ${due ? `<span class="badge">${due}</span>` : ''}
        </div>
      </div>
      <div class="task-actions">
        <button class="secondary" onclick="deleteTask(${t.id})">🗑</button>
      </div>
    </li>`;
  }).join('');
}

$('task-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: $('task-title').value,
      description: $('task-desc').value,
      category_id: +$('task-category').value || null,
      priority: $('task-priority').value,
      due_date: getDateISO(), // Получаем ISO из Flatpickr
      due_time: getCustomTime()
    })
  });
  e.target.reset();
  setDateToday();
  setCustomTimeNowPlusHour();
  loadTasks();
});

window.toggleTask = async (id) => {
  await api(`/tasks/${id}/toggle`, { method: 'PATCH' });
  loadTasks();
};
window.deleteTask = async (id) => {
  if (confirm('Удалить задачу?')) {
    await api(`/tasks/${id}`, { method: 'DELETE' });
    loadTasks();
  }
};

['filter-category', 'filter-priority', 'filter-done']
  .forEach(id => $(id).addEventListener('change', loadTasks));

let searchTimer;
$('search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadTasks, 300);
});

// ---------- Старт ----------
if (token) enterApp();
else resetAuthForm('login');