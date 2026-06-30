const STORAGE_KEY = "tugasku.tasks";
const THEME_KEY = "tugasku.theme";
const NOTIFIED_KEY = "tugasku.notified";
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_REMINDER_MINUTES = 60;

const els = {
  todayLine: document.querySelector("#todayLine"),
  statToday: document.querySelector("#statToday"),
  statOverdue: document.querySelector("#statOverdue"),
  statDone: document.querySelector("#statDone"),
  statFocus: document.querySelector("#statFocus"),
  urgentTasks: document.querySelector("#urgentTasks"),
  todayAgenda: document.querySelector("#todayAgenda"),
  taskForm: document.querySelector("#taskForm"),
  taskTitle: document.querySelector("#taskTitle"),
  taskCourse: document.querySelector("#taskCourse"),
  taskDeadline: document.querySelector("#taskDeadline"),
  taskPriority: document.querySelector("#taskPriority"),
  taskCategory: document.querySelector("#taskCategory"),
  taskReminder: document.querySelector("#taskReminder"),
  taskNotes: document.querySelector("#taskNotes"),
  submitTask: document.querySelector("#submitTask"),
  formTitle: document.querySelector("#formTitle"),
  cancelEdit: document.querySelector("#cancelEdit"),
  taskSearch: document.querySelector("#taskSearch"),
  priorityFilter: document.querySelector("#priorityFilter"),
  taskResultSummary: document.querySelector("#taskResultSummary"),
  taskList: document.querySelector("#taskList"),
  calendarTitle: document.querySelector("#calendarTitle"),
  calendarGrid: document.querySelector("#calendarGrid"),
  selectedDateTitle: document.querySelector("#selectedDateTitle"),
  selectedAgenda: document.querySelector("#selectedAgenda"),
  prevMonth: document.querySelector("#prevMonth"),
  nextMonth: document.querySelector("#nextMonth"),
  todayMonth: document.querySelector("#todayMonth"),
  notifyButton: document.querySelector("#notifyButton"),
  themeButton: document.querySelector("#themeButton"),
  toast: document.querySelector("#toast"),
  focusTaskTitle: document.querySelector("#focusTaskTitle"),
  focusStatus: document.querySelector("#focusStatus"),
  focusClock: document.querySelector("#focusClock"),
  focusStart: document.querySelector("#focusStart"),
  focusReset: document.querySelector("#focusReset"),
};

const state = {
  tasks: loadTasks(),
  filter: "all",
  searchQuery: "",
  priorityFilter: "all",
  editingId: null,
  calendarDate: startOfMonth(new Date()),
  selectedDate: startOfDay(new Date()),
  focusSeconds: 25 * 60,
  focusTimer: null,
  notified: loadJson(NOTIFIED_KEY, []),
};

init();

function init() {
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme) {
    document.documentElement.dataset.theme = savedTheme;
  }
  syncThemeButton();

  if (!localStorage.getItem(STORAGE_KEY)) {
    state.tasks = createSampleTasks();
    saveTasks();
  }

  els.todayLine.textContent = formatFullDate(new Date());
  setDefaultDeadline();
  bindEvents();
  renderAll();
  startReminderWatcher();

  if (window.lucide) {
    window.lucide.createIcons();
    document.body.classList.add("icons-ready");
  }
}

function bindEvents() {
  document.querySelectorAll("[data-view-link]").forEach((button) => {
    button.addEventListener("click", () => {
      showView(button.dataset.viewLink);
      if (button.hasAttribute("data-focus-form")) {
        setTimeout(() => els.taskTitle.focus(), 60);
      }
    });
  });

  els.taskForm.addEventListener("submit", handleTaskSubmit);
  els.cancelEdit.addEventListener("click", cancelEdit);
  els.taskSearch.addEventListener("input", () => {
    state.searchQuery = els.taskSearch.value.trim().toLowerCase();
    renderTaskList();
  });
  els.priorityFilter.addEventListener("change", () => {
    state.priorityFilter = els.priorityFilter.value;
    renderTaskList();
  });

  document.querySelectorAll("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((item) => item.classList.toggle("is-active", item === button));
      renderTaskList();
    });
  });

  els.prevMonth.addEventListener("click", () => {
    state.calendarDate = addMonths(state.calendarDate, -1);
    renderCalendar();
  });

  els.nextMonth.addEventListener("click", () => {
    state.calendarDate = addMonths(state.calendarDate, 1);
    renderCalendar();
  });

  els.todayMonth.addEventListener("click", () => {
    state.calendarDate = startOfMonth(new Date());
    state.selectedDate = startOfDay(new Date());
    renderCalendar();
  });

  els.notifyButton.addEventListener("click", requestNotifications);
  els.themeButton.addEventListener("click", toggleTheme);
  els.focusStart.addEventListener("click", toggleFocusTimer);
  els.focusReset.addEventListener("click", resetFocusTimer);
}

function showView(viewName) {
  document.querySelectorAll("[data-view]").forEach((view) => {
    view.classList.toggle("is-active", view.dataset.view === viewName);
  });

  document.querySelectorAll("[data-view-link]").forEach((button) => {
    const isActiveNav = button.dataset.viewLink === viewName && button.classList.contains("nav-item");
    button.classList.toggle("is-active", isActiveNav);
    if (button.classList.contains("nav-item")) {
      if (isActiveNav) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    }
  });
}

function handleTaskSubmit(event) {
  event.preventDefault();

  const task = {
    id: state.editingId || crypto.randomUUID(),
    title: els.taskTitle.value.trim(),
    course: els.taskCourse.value.trim(),
    deadline: els.taskDeadline.value,
    priority: els.taskPriority.value,
    category: els.taskCategory.value,
    reminderMinutes: Number(els.taskReminder.value),
    notes: els.taskNotes.value.trim(),
    done: false,
    createdAt: new Date().toISOString(),
  };

  if (!task.title || !task.course || !task.deadline) {
    showToast("Lengkapi nama tugas, mata kuliah, dan deadline.");
    return;
  }

  if (state.editingId) {
    const current = state.tasks.find((item) => item.id === state.editingId);
    task.done = Boolean(current?.done);
    task.createdAt = current?.createdAt || task.createdAt;
    state.tasks = state.tasks.map((item) => (item.id === state.editingId ? task : item));
    showToast("Tugas berhasil diperbarui.");
  } else {
    state.tasks.push(task);
    showToast("Tugas baru tersimpan.");
  }

  saveTasks();
  resetForm();
  renderAll();
}

function renderAll() {
  renderStats();
  renderUrgentTasks();
  renderTodayAgenda();
  renderTaskList();
  renderCalendar();
  renderFocusTask();
}

function renderStats() {
  const today = startOfDay(new Date());
  const activeTasks = state.tasks.filter((task) => !task.done);
  const todayCount = activeTasks.filter((task) => isSameDay(new Date(task.deadline), today)).length;
  const overdue = activeTasks.filter((task) => new Date(task.deadline) < new Date()).length;
  const done = state.tasks.filter((task) => task.done).length;
  const progress = state.tasks.length ? Math.round((done / state.tasks.length) * 100) : 0;

  els.statToday.textContent = todayCount;
  els.statOverdue.textContent = overdue;
  els.statDone.textContent = done;
  els.statFocus.textContent = `${progress}%`;
}

function renderUrgentTasks() {
  const urgent = getSortedTasks()
    .filter((task) => !task.done)
    .slice(0, 5);

  els.urgentTasks.innerHTML = urgent.length
    ? urgent.map((task) => taskTemplate(task, { compact: true })).join("")
    : emptyState("Belum ada tugas aktif. Tambahkan tugas pertama untuk mulai mengatur jadwal.");

  bindTaskButtons(els.urgentTasks);
}

function renderTodayAgenda() {
  const today = state.tasks
    .filter((task) => isSameDay(new Date(task.deadline), new Date()))
    .sort(byDeadline);

  els.todayAgenda.innerHTML = today.length
    ? today.map(agendaTemplate).join("")
    : emptyState("Tidak ada deadline hari ini.");
}

function renderTaskList() {
  let tasks = getSortedTasks();
  const total = tasks.length;

  if (state.filter === "active") {
    tasks = tasks.filter((task) => !task.done);
  }

  if (state.filter === "done") {
    tasks = tasks.filter((task) => task.done);
  }

  if (state.priorityFilter !== "all") {
    tasks = tasks.filter((task) => task.priority === state.priorityFilter);
  }

  if (state.searchQuery) {
    tasks = tasks.filter((task) => taskMatchesQuery(task, state.searchQuery));
  }

  updateTaskResultSummary(tasks.length, total);

  els.taskList.innerHTML = tasks.length
    ? tasks.map((task) => taskTemplate(task)).join("")
    : emptyState("Tidak ada tugas yang cocok dengan pencarian atau filter ini.");

  bindTaskButtons(els.taskList);
}

function renderCalendar() {
  const monthStart = startOfMonth(state.calendarDate);
  const gridStart = addDays(monthStart, -monthStart.getDay());
  const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));

  els.calendarTitle.textContent = monthStart.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });

  els.calendarGrid.innerHTML = days.map((day) => {
    const dayTasks = state.tasks.filter((task) => isSameDay(new Date(task.deadline), day));
    const classNames = [
      "calendar-day",
      day.getMonth() !== monthStart.getMonth() ? "is-muted" : "",
      isSameDay(day, new Date()) ? "is-today" : "",
      isSameDay(day, state.selectedDate) ? "is-selected" : "",
    ].filter(Boolean).join(" ");

    const dots = dayTasks.slice(0, 5).map((task) => `<span class="day-dot ${task.priority}"></span>`).join("");
    const count = dayTasks.length ? `<span class="day-count">${dayTasks.length} agenda</span>` : "";

    return `
      <button class="${classNames}" type="button" data-date="${toDateInput(day)}">
        <span class="day-number">${day.getDate()}</span>
        <span class="day-dots">${dots}</span>
        ${count}
      </button>
    `;
  }).join("");

  els.calendarGrid.querySelectorAll("[data-date]").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedDate = parseDateInput(button.dataset.date);
      renderCalendar();
    });
  });

  renderSelectedAgenda();
}

function renderSelectedAgenda() {
  const selectedTasks = state.tasks
    .filter((task) => isSameDay(new Date(task.deadline), state.selectedDate))
    .sort(byDeadline);

  els.selectedDateTitle.textContent = formatFullDate(state.selectedDate);
  els.selectedAgenda.innerHTML = selectedTasks.length
    ? selectedTasks.map(agendaTemplate).join("")
    : emptyState("Belum ada agenda pada tanggal ini.");
}

function renderFocusTask() {
  const nextTask = getSortedTasks().find((task) => !task.done);
  els.focusTaskTitle.textContent = nextTask ? nextTask.title : "Pilih tugas";
  els.focusStatus.textContent = nextTask ? dueLabel(nextTask.deadline) : "Siap";
}

function taskTemplate(task, options = {}) {
  const deadline = new Date(task.deadline);
  const compactClass = options.compact ? "compact-item" : "";
  const doneClass = task.done ? "is-done" : "";
  const notes = task.notes && !options.compact ? `<p class="task-notes">${escapeHtml(task.notes)}</p>` : "";
  const reminder = !options.compact
    ? `<span class="reminder-pill">${reminderLabel(getReminderMinutes(task))}</span>`
    : "";

  return `
    <article class="task-card task-priority-${task.priority} ${doneClass} ${compactClass}" data-task-id="${task.id}">
      <button class="check-button ${task.done ? "is-checked" : ""}" type="button" data-action="toggle" title="Checklist tugas" aria-label="Checklist tugas">
        <span class="icon-wrap" aria-hidden="true">
          <i data-lucide="${task.done ? "check" : "circle"}"></i>
          <span class="fallback-icon">${task.done ? "Y" : "O"}</span>
        </span>
      </button>
      <div class="task-main">
        <div class="task-title">${escapeHtml(task.title)}</div>
        <p class="task-meta">
          <span>${escapeHtml(task.course)}</span>
          <span>${formatShortDate(deadline)}</span>
          <span>${dueLabel(task.deadline)}</span>
        </p>
        <div class="button-row">
          <span class="priority-pill priority-${task.priority}">${priorityLabel(task.priority)}</span>
          <span class="category-pill">${escapeHtml(task.category)}</span>
          ${reminder}
        </div>
        ${notes}
      </div>
      <div class="task-actions">
        <button class="task-action" type="button" data-action="edit" title="Edit tugas" aria-label="Edit tugas">
          <span class="icon-wrap" aria-hidden="true">
            <i data-lucide="pencil"></i>
            <span class="fallback-icon">E</span>
          </span>
        </button>
        <button class="task-action" type="button" data-action="calendar" title="Unduh kalender" aria-label="Unduh kalender">
          <span class="icon-wrap" aria-hidden="true">
            <i data-lucide="download"></i>
            <span class="fallback-icon">D</span>
          </span>
        </button>
        <button class="task-action" type="button" data-action="delete" title="Hapus tugas" aria-label="Hapus tugas">
          <span class="icon-wrap" aria-hidden="true">
            <i data-lucide="trash-2"></i>
            <span class="fallback-icon">X</span>
          </span>
        </button>
      </div>
    </article>
  `;
}

function agendaTemplate(task) {
  const deadline = new Date(task.deadline);
  return `
    <article class="agenda-item">
      <span class="agenda-time">${deadline.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</span>
      <div>
        <strong>${escapeHtml(task.title)}</strong>
        <span class="task-meta">${escapeHtml(task.course)} - ${priorityLabel(task.priority)} - ${task.done ? "Selesai" : dueLabel(task.deadline)}</span>
      </div>
    </article>
  `;
}

function bindTaskButtons(container) {
  container.querySelectorAll("[data-task-id]").forEach((card) => {
    const id = card.dataset.taskId;
    card.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => handleTaskAction(id, button.dataset.action));
    });
  });

  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function handleTaskAction(id, action) {
  if (action === "toggle") {
    state.tasks = state.tasks.map((task) => task.id === id ? { ...task, done: !task.done } : task);
    saveTasks();
    renderAll();
    return;
  }

  if (action === "edit") {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;
    state.editingId = id;
    els.taskTitle.value = task.title;
    els.taskCourse.value = task.course;
    els.taskDeadline.value = task.deadline;
    els.taskPriority.value = task.priority;
    els.taskCategory.value = task.category;
    els.taskReminder.value = String(getReminderMinutes(task));
    els.taskNotes.value = task.notes;
    els.formTitle.textContent = "Edit tugas";
    els.submitTask.innerHTML = `
      <span class="icon-wrap" aria-hidden="true">
        <i data-lucide="save"></i>
        <span class="fallback-icon">S</span>
      </span>
      Perbarui Tugas
    `;
    els.cancelEdit.classList.remove("is-hidden");
    showView("tasks");
    els.taskTitle.focus();
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  if (action === "calendar") {
    const task = state.tasks.find((item) => item.id === id);
    if (task) exportIcs(task);
    return;
  }

  if (action === "delete") {
    const task = state.tasks.find((item) => item.id === id);
    if (!task) return;

    const confirmed = window.confirm(`Hapus tugas "${task.title}"?`);
    if (!confirmed) {
      showToast("Hapus tugas dibatalkan.");
      return;
    }

    state.tasks = state.tasks.filter((task) => task.id !== id);
    state.notified = state.notified.filter((key) => key !== id && !String(key).startsWith(`${id}:`));
    saveTasks();
    saveNotified();
    if (state.editingId === id) {
      resetForm();
    }
    renderAll();
    showToast("Tugas berhasil dihapus.");
  }
}

function cancelEdit() {
  resetForm();
}

function resetForm() {
  state.editingId = null;
  els.taskForm.reset();
  els.formTitle.textContent = "Tambah tugas";
  els.submitTask.innerHTML = `
    <span class="icon-wrap" aria-hidden="true">
      <i data-lucide="save"></i>
      <span class="fallback-icon">S</span>
    </span>
    Simpan Tugas
  `;
  els.cancelEdit.classList.add("is-hidden");
  setDefaultDeadline();
  els.taskReminder.value = String(DEFAULT_REMINDER_MINUTES);
  if (window.lucide) window.lucide.createIcons();
}

function setDefaultDeadline() {
  const nextHour = new Date();
  nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
  els.taskDeadline.value = toDatetimeLocal(nextHour);
}

function requestNotifications() {
  if (!("Notification" in window)) {
    showToast("Browser ini belum mendukung notifikasi.");
    return;
  }

  Notification.requestPermission().then((permission) => {
    showToast(permission === "granted" ? "Notifikasi aktif." : "Izin notifikasi belum diberikan.");
  });
}

function startReminderWatcher() {
  checkReminders();
  setInterval(checkReminders, 30 * 1000);
}

function checkReminders() {
  const now = new Date();

  state.tasks
    .filter((task) => !task.done)
    .filter((task) => getReminderMinutes(task) > 0)
    .filter((task) => !state.notified.includes(getNotificationKey(task)))
    .filter((task) => {
      const deadline = new Date(task.deadline);
      const remindAt = new Date(deadline.getTime() - getReminderMinutes(task) * 60 * 1000);
      return deadline >= now && remindAt <= now;
    })
    .forEach((task) => {
      const message = `${task.title} akan jatuh tempo ${dueLabel(task.deadline).toLowerCase()}.`;
      showToast(message);

      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Pengingat TugasKu", {
          body: message,
        });
      }

      state.notified.push(getNotificationKey(task));
      state.notified = state.notified.slice(-200);
      saveNotified();
    });
}

function toggleTheme() {
  const isDark = document.documentElement.dataset.theme === "dark";
  const nextTheme = isDark ? "light" : "dark";
  document.documentElement.dataset.theme = nextTheme;
  localStorage.setItem(THEME_KEY, nextTheme);
  syncThemeButton();
}

function syncThemeButton() {
  const isDark = document.documentElement.dataset.theme === "dark";
  const label = isDark ? "Ganti ke tema terang" : "Ganti ke tema gelap";
  els.themeButton.title = label;
  els.themeButton.setAttribute("aria-label", label);
  els.themeButton.innerHTML = `
    <span class="icon-wrap" aria-hidden="true">
      <i data-lucide="${isDark ? "sun" : "moon"}"></i>
      <span class="fallback-icon">${isDark ? "S" : "M"}</span>
    </span>
  `;

  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function toggleFocusTimer() {
  if (state.focusTimer) {
    clearInterval(state.focusTimer);
    state.focusTimer = null;
    els.focusStart.innerHTML = `
      <span class="icon-wrap" aria-hidden="true">
        <i data-lucide="play"></i>
        <span class="fallback-icon">&gt;</span>
      </span>
      Mulai
    `;
    els.focusStatus.textContent = "Jeda";
    if (window.lucide) window.lucide.createIcons();
    return;
  }

  state.focusTimer = setInterval(() => {
    state.focusSeconds -= 1;
    updateFocusClock();

    if (state.focusSeconds <= 0) {
      clearInterval(state.focusTimer);
      state.focusTimer = null;
      state.focusSeconds = 25 * 60;
      updateFocusClock();
      els.focusStatus.textContent = "Selesai";
      showToast("Sesi fokus selesai. Saatnya istirahat sebentar.");
    }
  }, 1000);

  els.focusStart.innerHTML = `
    <span class="icon-wrap" aria-hidden="true">
      <i data-lucide="pause"></i>
      <span class="fallback-icon">P</span>
    </span>
    Jeda
  `;
  els.focusStatus.textContent = "Berjalan";
  if (window.lucide) window.lucide.createIcons();
}

function resetFocusTimer() {
  if (state.focusTimer) {
    clearInterval(state.focusTimer);
    state.focusTimer = null;
  }

  state.focusSeconds = 25 * 60;
  updateFocusClock();
  els.focusStart.innerHTML = `
    <span class="icon-wrap" aria-hidden="true">
      <i data-lucide="play"></i>
      <span class="fallback-icon">&gt;</span>
    </span>
    Mulai
  `;
  renderFocusTask();
  if (window.lucide) window.lucide.createIcons();
}

function updateFocusClock() {
  const minutes = String(Math.floor(state.focusSeconds / 60)).padStart(2, "0");
  const seconds = String(state.focusSeconds % 60).padStart(2, "0");
  els.focusClock.textContent = `${minutes}:${seconds}`;
}

function exportIcs(task) {
  const start = new Date(task.deadline);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TugasKu//Reminder Mahasiswa//ID",
    "BEGIN:VEVENT",
    `UID:${task.id}@tugasku.local`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeIcs(task.title)}`,
    `DESCRIPTION:${escapeIcs(`${task.course} - ${task.notes || "Tidak ada catatan"}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([content], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(task.title)}.ics`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("File kalender berhasil dibuat.");
}

function getSortedTasks() {
  return [...state.tasks].sort((a, b) => {
    if (a.done !== b.done) return Number(a.done) - Number(b.done);
    return byDeadline(a, b);
  });
}

function taskMatchesQuery(task, query) {
  return [task.title, task.course, task.category, task.notes]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(query));
}

function updateTaskResultSummary(count, total) {
  const activeFilters = [
    state.filter !== "all",
    state.priorityFilter !== "all",
    state.searchQuery,
  ].filter(Boolean).length;

  if (!activeFilters) {
    els.taskResultSummary.textContent = `${total} tugas tersimpan`;
    return;
  }

  els.taskResultSummary.textContent = `${count} dari ${total} tugas ditampilkan`;
}

function getReminderMinutes(task) {
  const minutes = Number(task.reminderMinutes);
  return Number.isFinite(minutes) ? minutes : DEFAULT_REMINDER_MINUTES;
}

function getNotificationKey(task) {
  return `${task.id}:${task.deadline}:${getReminderMinutes(task)}`;
}

function reminderLabel(minutes) {
  if (!minutes) return "Tanpa reminder";
  if (minutes < 60) return `${minutes} menit sebelum`;
  if (minutes === 60) return "1 jam sebelum";
  if (minutes === 1440) return "1 hari sebelum";
  if (minutes % 1440 === 0) return `${minutes / 1440} hari sebelum`;
  if (minutes % 60 === 0) return `${minutes / 60} jam sebelum`;
  return `${minutes} menit sebelum`;
}

function byDeadline(a, b) {
  return new Date(a.deadline) - new Date(b.deadline);
}

function dueLabel(value) {
  const now = new Date();
  const deadline = new Date(value);
  const diff = deadline - now;
  const abs = Math.abs(diff);

  if (diff < 0) {
    if (abs < 60 * 60 * 1000) return "Baru lewat";
    if (abs < DAY_MS) return "Lewat hari ini";
    return `Lewat ${Math.ceil(abs / DAY_MS)} hari`;
  }

  if (diff < 60 * 60 * 1000) return `${Math.max(1, Math.ceil(diff / 60000))} menit lagi`;
  if (diff < DAY_MS) return `${Math.ceil(diff / (60 * 60 * 1000))} jam lagi`;
  if (diff < DAY_MS * 2) return "Besok";
  return `${Math.ceil(diff / DAY_MS)} hari lagi`;
}

function priorityLabel(priority) {
  return {
    high: "Tinggi",
    medium: "Sedang",
    low: "Rendah",
  }[priority] || "Sedang";
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 3200);
}

function emptyState(message) {
  return `<p class="empty-state">${message}</p>`;
}

function loadTasks() {
  return loadJson(STORAGE_KEY, []);
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
}

function saveNotified() {
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify(state.notified));
}

function loadJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function createSampleTasks() {
  const today = new Date();
  const tomorrow = addDays(today, 1);
  const nextWeek = addDays(today, 6);
  today.setHours(20, 0, 0, 0);
  tomorrow.setHours(9, 30, 0, 0);
  nextWeek.setHours(15, 0, 0, 0);

  return [
    {
      id: crypto.randomUUID(),
      title: "Laporan UI/UX minggu ke-5",
      course: "Interaksi Manusia Komputer",
      deadline: toDatetimeLocal(today),
      priority: "high",
      category: "Tugas",
      reminderMinutes: 60,
      notes: "Rapikan ide solusi, affinity diagram, prioritas ide, Crazy 8, dan user flow.",
      done: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: "Kuis basis data",
      course: "Basis Data",
      deadline: toDatetimeLocal(tomorrow),
      priority: "medium",
      category: "Kuis",
      reminderMinutes: 10,
      notes: "Review normalisasi dan query join.",
      done: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: "Presentasi kelompok",
      course: "Kewirausahaan",
      deadline: toDatetimeLocal(nextWeek),
      priority: "low",
      category: "Presentasi",
      reminderMinutes: 1440,
      notes: "Siapkan slide dan pembagian materi.",
      done: false,
      createdAt: new Date().toISOString(),
    },
  ];
}

function startOfDay(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function addMonths(date, amount) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function isSameDay(a, b) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

function toDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInput(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function toDatetimeLocal(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function toIcsDate(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function formatFullDate(date) {
  return date.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatShortDate(date) {
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeIcs(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;")
    .replaceAll("\n", "\\n");
}

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "tugas";
}
