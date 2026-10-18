"use strict";

const STORAGE_KEY = "daymark.tasks.v1";
const BACKUP_DB_NAME = "daymark.backup.v1";
const BACKUP_STORE_NAME = "settings";
const BACKUP_DIRECTORY_KEY = "backupDirectory";
const PRIORITY_RANK = { low: 1, medium: 2, high: 3 };

let backupDirectoryHandle = null;
let backupQueue = Promise.resolve();

const state = {
  tasks: loadTasks(),
  filter: "all",
  search: "",
  sort: "created-desc",
  pendingAction: null,
  calendarDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedCalendarDate: null,
};

const el = {
  form: document.querySelector("#taskForm"),
  taskId: document.querySelector("#taskId"),
  title: document.querySelector("#title"),
  description: document.querySelector("#description"),
  dueDate: document.querySelector("#dueDate"),
  priority: document.querySelector("#priority"),
  titleError: document.querySelector("#titleError"),
  submitButton: document.querySelector("#submitButton"),
  cancelEdit: document.querySelector("#cancelEdit"),
  list: document.querySelector("#taskList"),
  empty: document.querySelector("#emptyState"),
  emptyTitle: document.querySelector("#emptyTitle"),
  emptyText: document.querySelector("#emptyText"),
  count: document.querySelector("#taskCount"),
  filters: document.querySelector("#filters"),
  search: document.querySelector("#search"),
  sort: document.querySelector("#sort"),
  exportButton: document.querySelector("#exportButton"),
  importInput: document.querySelector("#importInput"),
  clearCompleted: document.querySelector("#clearCompleted"),
  backupFolderButton: document.querySelector("#backupFolderButton"),
  backupNowButton: document.querySelector("#backupNowButton"),
  backupStatus: document.querySelector("#backupStatus"),
  toast: document.querySelector("#toast"),
  dialog: document.querySelector("#confirmDialog"),
  dialogTitle: document.querySelector("#dialogTitle"),
  dialogMessage: document.querySelector("#dialogMessage"),
  confirmAction: document.querySelector("#confirmAction"),
  calendarButton: document.querySelector("#calendarButton"),
  calendarDialog: document.querySelector("#calendarDialog"),
  calendarClose: document.querySelector("#calendarClose"),
  calendarPrevious: document.querySelector("#calendarPrevious"),
  calendarNext: document.querySelector("#calendarNext"),
  calendarMonth: document.querySelector("#calendarMonth"),
  calendarGrid: document.querySelector("#calendarGrid"),
  calendarDetailsTitle: document.querySelector("#calendarDetailsTitle"),
  calendarTaskDetails: document.querySelector("#calendarTaskDetails"),
};

function loadTasks() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter(isValidTask).map(normalizeTask) : [];
  } catch {
    return [];
  }
}

function isValidTask(task) {
  return task && typeof task === "object" && typeof task.title === "string" && task.title.trim().length > 0;
}

function normalizeTask(task) {
  return {
    id: String(task.id || makeId()),
    title: task.title.trim().slice(0, 120),
    description: typeof task.description === "string" ? task.description.slice(0, 500) : "",
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate || "") ? task.dueDate : "",
    priority: PRIORITY_RANK[task.priority] ? task.priority : "medium",
    completed: Boolean(task.completed),
    createdAt: Number.isFinite(Number(task.createdAt)) ? Number(task.createdAt) : Date.now(),
  };
}

function saveTasks(message = "Saved locally") {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
    showToast(message);
    queueDailyBackup(message);
    return true;
  } catch {
    showToast("Could not save in this browser", true);
    return false;
  }
}

function makeId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dailyBackupFileName(date = new Date()) {
  return `daymark-record-${localDateKey(date)}.json`;
}

function makeBackupPayload(reason = "Automatic save") {
  return JSON.stringify({
    app: "Daymark",
    version: 1,
    recordDate: localDateKey(),
    savedAt: new Date().toISOString(),
    reason,
    tasks: state.tasks,
  }, null, 2);
}

function setBackupStatus(message, type = "") {
  el.backupStatus.textContent = message;
  el.backupStatus.classList.toggle("backup-warning", type === "warning");
  el.backupStatus.classList.toggle("backup-error", type === "error");
}

function setAutoBackupEnabled(enabled) {
  el.backupNowButton.textContent = enabled ? "Auto-backup enabled" : "Enable auto-backup";
  el.backupNowButton.disabled = enabled || !backupDirectoryHandle;
  el.backupNowButton.classList.toggle("backup-enabled", enabled);
  el.backupNowButton.setAttribute("aria-pressed", String(enabled));
}

function openBackupDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable"));
      return;
    }
    const request = indexedDB.open(BACKUP_DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(BACKUP_STORE_NAME)) {
        request.result.createObjectStore(BACKUP_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open backup settings"));
  });
}

async function storeBackupDirectory(handle) {
  const database = await openBackupDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(BACKUP_STORE_NAME, "readwrite");
    transaction.objectStore(BACKUP_STORE_NAME).put(handle, BACKUP_DIRECTORY_KEY);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not remember backup folder"));
  });
  database.close();
}

async function loadBackupDirectory() {
  const database = await openBackupDatabase();
  const handle = await new Promise((resolve, reject) => {
    const request = database.transaction(BACKUP_STORE_NAME, "readonly").objectStore(BACKUP_STORE_NAME).get(BACKUP_DIRECTORY_KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read backup settings"));
  });
  database.close();
  return handle;
}

async function hasWritePermission(handle, requestPermission = false) {
  const options = { mode: "readwrite" };
  if ((await handle.queryPermission(options)) === "granted") return true;
  return requestPermission && (await handle.requestPermission(options)) === "granted";
}

async function writeDailyBackup(reason, requestPermission = false) {
  if (!backupDirectoryHandle) {
    setBackupStatus("Choose a folder to turn on daily backups.", "warning");
    setAutoBackupEnabled(false);
    return false;
  }

  if (!(await hasWritePermission(backupDirectoryHandle, requestPermission))) {
    setBackupStatus("Auto-backup is paused. Press Enable auto-backup to restore folder access.", "warning");
    setAutoBackupEnabled(false);
    return false;
  }

  const fileName = dailyBackupFileName();
  const fileHandle = await backupDirectoryHandle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(makeBackupPayload(reason));
  await writable.close();
  const savedTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date());
  setBackupStatus(`Auto-backup enabled · ${fileName} updated at ${savedTime}.`);
  setAutoBackupEnabled(true);
  return true;
}

function queueDailyBackup(reason) {
  backupQueue = backupQueue
    .then(() => writeDailyBackup(reason))
    .catch(() => {
      setBackupStatus("The browser copy was saved, but the daily JSON backup could not be updated.", "error");
      setAutoBackupEnabled(false);
    });
  return backupQueue;
}

async function restoreBackupFolder() {
  if (!("showDirectoryPicker" in window)) {
    setBackupStatus("Automatic folder backups require current Chrome or Edge. Export JSON still works.", "warning");
    el.backupFolderButton.disabled = true;
    return;
  }

  try {
    backupDirectoryHandle = await loadBackupDirectory();
    if (!backupDirectoryHandle) {
      setBackupStatus("Choose a folder once to begin daily backups.", "warning");
      setAutoBackupEnabled(false);
      return;
    }
    if (await hasWritePermission(backupDirectoryHandle)) {
      setBackupStatus(`Auto-backup enabled · Ready to update ${dailyBackupFileName()}.`);
      setAutoBackupEnabled(true);
    } else {
      setBackupStatus("Backup folder remembered. Press Enable auto-backup to restore permission.", "warning");
      setAutoBackupEnabled(false);
    }
  } catch {
    setBackupStatus("Choose a folder once to begin daily backups.", "warning");
    setAutoBackupEnabled(false);
  }
}

function render() {
  const visible = getVisibleTasks();
  el.count.textContent = state.tasks.length;
  el.list.replaceChildren(...visible.map(createTaskElement));
  el.empty.classList.toggle("hidden", visible.length > 0);
  updateEmptyState();
  el.clearCompleted.disabled = !state.tasks.some((task) => task.completed);
  renderCalendar();
}

function renderCalendar() {
  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dueSummary = state.tasks.reduce((summary, task) => {
    if (!task.dueDate) return summary;
    if (!summary[task.dueDate]) summary[task.dueDate] = { total: 0, completed: 0 };
    summary[task.dueDate].total += 1;
    if (task.completed) summary[task.dueDate].completed += 1;
    return summary;
  }, {});

  el.calendarMonth.textContent = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(state.calendarDate);
  const cells = [];
  for (let index = 0; index < firstWeekday; index += 1) {
    const blank = document.createElement("span");
    blank.className = "calendar-blank";
    blank.setAttribute("aria-hidden", "true");
    cells.push(blank);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const dateKey = localDateKey(date);
    const dueInfo = dueSummary[dateKey];
    const dueCount = dueInfo?.total || 0;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "calendar-day";
    button.dataset.date = dateKey;
    button.setAttribute("role", "gridcell");
    let dueStatus = "";
    if (dueInfo) {
      if (dueInfo.completed === dueInfo.total) dueStatus = "all completed";
      else if (dueInfo.completed > 0) dueStatus = `${dueInfo.completed} completed, ${dueInfo.total - dueInfo.completed} not completed`;
      else dueStatus = "none completed";
    }
    button.setAttribute("aria-label", `${formatFullDate(dateKey)}${dueCount ? `, ${dueCount} ${dueCount === 1 ? "task" : "tasks"} due, ${dueStatus}` : ", no tasks due"}`);
    button.textContent = String(day);
    if (dateKey === localDateKey()) button.classList.add("today");
    if (dateKey === state.selectedCalendarDate) button.classList.add("selected");
    if (dueCount) {
      button.classList.add("has-due");
      if (dueInfo.completed === dueInfo.total) button.classList.add("due-complete");
      else if (dueInfo.completed > 0) button.classList.add("due-mixed");
      const count = document.createElement("span");
      count.className = "calendar-day-count";
      count.textContent = String(dueCount);
      count.setAttribute("aria-hidden", "true");
      button.append(count);
    }
    cells.push(button);
  }

  el.calendarGrid.replaceChildren(...cells);
  renderCalendarDetails();
}

function renderCalendarDetails() {
  if (!state.selectedCalendarDate) {
    el.calendarDetailsTitle.textContent = "Select a highlighted date";
    const prompt = document.createElement("p");
    prompt.className = "calendar-prompt";
    prompt.textContent = "Choose a colored date to see the task information.";
    el.calendarTaskDetails.replaceChildren(prompt);
    return;
  }

  const tasks = state.tasks.filter((task) => task.dueDate === state.selectedCalendarDate);
  el.calendarDetailsTitle.textContent = formatFullDate(state.selectedCalendarDate);
  if (!tasks.length) {
    const prompt = document.createElement("p");
    prompt.className = "calendar-prompt";
    prompt.textContent = "No tasks are due on this date.";
    el.calendarTaskDetails.replaceChildren(prompt);
    return;
  }

  el.calendarTaskDetails.replaceChildren(...tasks.map(createCalendarTaskCard));
}

function createCalendarTaskCard(task) {
  const card = document.createElement("article");
  card.className = `calendar-task-card${task.completed ? " is-complete" : ""}`;
  const title = document.createElement("h4");
  title.textContent = task.title;
  card.append(title);
  if (task.description) {
    const description = document.createElement("p");
    description.textContent = task.description;
    card.append(description);
  }
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.append(makeBadge(task.priority, `priority-${task.priority}`));
  const status = document.createElement("span");
  status.className = "calendar-status";
  status.textContent = task.completed ? "Completed" : "Active";
  meta.append(status);
  card.append(meta);
  return card;
}

function getVisibleTasks() {
  const today = localDateKey();
  const query = state.search.toLocaleLowerCase();

  return state.tasks
    .filter((task) => {
      if (state.filter === "active" && task.completed) return false;
      if (state.filter === "completed" && !task.completed) return false;
      if (state.filter === "today" && task.dueDate !== today) return false;
      if (state.filter === "overdue" && (task.completed || !task.dueDate || task.dueDate >= today)) return false;
      return !query || `${task.title} ${task.description}`.toLocaleLowerCase().includes(query);
    })
    .sort(sortTasks);
}

function sortTasks(a, b) {
  if (state.sort === "created-asc") return a.createdAt - b.createdAt;
  if (state.sort === "due-asc") {
    if (!a.dueDate && !b.dueDate) return b.createdAt - a.createdAt;
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate) || b.createdAt - a.createdAt;
  }
  if (state.sort === "priority-desc") return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || b.createdAt - a.createdAt;
  return b.createdAt - a.createdAt;
}

function createTaskElement(task) {
  const article = document.createElement("article");
  article.className = `task${task.completed ? " completed" : ""}`;
  article.dataset.id = task.id;

  const check = document.createElement("button");
  check.className = "check";
  check.type = "button";
  check.dataset.action = "toggle";
  check.setAttribute("aria-label", task.completed ? `Mark ${task.title} active` : `Mark ${task.title} complete`);
  check.textContent = "✓";

  const content = document.createElement("div");
  content.className = "task-content";
  const title = document.createElement("h3");
  title.textContent = task.title;
  content.append(title);

  if (task.description) {
    const description = document.createElement("p");
    description.className = "description";
    description.textContent = task.description;
    content.append(description);
  }

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.append(makeBadge(task.priority, `priority-${task.priority}`));
  if (task.dueDate) {
    const isOverdue = !task.completed && task.dueDate < localDateKey();
    meta.append(makeBadge(`${isOverdue ? "Overdue · " : "Due "}${formatDate(task.dueDate)}`, isOverdue ? "overdue-badge" : ""));
  }
  content.append(meta);

  const actions = document.createElement("div");
  actions.className = "task-actions";
  actions.append(
    makeIconButton("✎", "edit", `Edit ${task.title}`),
    makeIconButton("×", "delete", `Delete ${task.title}`, "delete")
  );

  article.append(check, content, actions);
  return article;
}

function makeBadge(text, className = "") {
  const badge = document.createElement("span");
  badge.className = `badge ${className}`.trim();
  badge.textContent = text;
  return badge;
}

function makeIconButton(text, action, label, extraClass = "") {
  const button = document.createElement("button");
  button.className = `icon-button ${extraClass}`.trim();
  button.type = "button";
  button.dataset.action = action;
  button.setAttribute("aria-label", label);
  button.textContent = text;
  return button;
}

function formatDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: year !== new Date().getFullYear() ? "numeric" : undefined })
    .format(new Date(year, month - 1, day));
}

function formatFullDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(year, month - 1, day));
}

function updateEmptyState() {
  if (!state.tasks.length) {
    el.emptyTitle.textContent = "A clear slate";
    el.emptyText.textContent = "Add your first task above and take one small step forward.";
  } else {
    el.emptyTitle.textContent = "Nothing found";
    el.emptyText.textContent = "Try another filter or search phrase.";
  }
}

function resetForm() {
  el.form.reset();
  el.taskId.value = "";
  el.priority.value = "medium";
  el.submitButton.innerHTML = '<span aria-hidden="true">＋</span> Add task';
  el.cancelEdit.classList.add("hidden");
  clearValidation();
}

function clearValidation() {
  el.title.classList.remove("input-error");
  el.title.removeAttribute("aria-invalid");
  el.titleError.textContent = "";
}

function startEdit(task) {
  el.taskId.value = task.id;
  el.title.value = task.title;
  el.description.value = task.description;
  el.dueDate.value = task.dueDate;
  el.priority.value = task.priority;
  el.submitButton.textContent = "Save changes";
  el.cancelEdit.classList.remove("hidden");
  clearValidation();
  el.title.focus();
  el.form.closest(".composer").scrollIntoView({ behavior: "smooth", block: "start" });
}

function requestConfirmation({ title, message, button, action }) {
  state.pendingAction = action;
  el.dialogTitle.textContent = title;
  el.dialogMessage.textContent = message;
  el.confirmAction.textContent = button;
  if (typeof el.dialog.showModal === "function") el.dialog.showModal();
  else if (window.confirm(`${title}\n\n${message}`)) action();
}

function showToast(message, isError = false) {
  window.clearTimeout(showToast.timer);
  el.toast.textContent = message;
  el.toast.classList.toggle("error-toast", isError);
  el.toast.classList.add("show");
  showToast.timer = window.setTimeout(() => el.toast.classList.remove("show"), 1800);
}

el.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = el.title.value.trim();
  if (!title) {
    el.title.classList.add("input-error");
    el.title.setAttribute("aria-invalid", "true");
    el.titleError.textContent = "Please enter a task title.";
    el.title.focus();
    return;
  }

  clearValidation();
  const existing = state.tasks.find((task) => task.id === el.taskId.value);
  const values = {
    title,
    description: el.description.value.trim(),
    dueDate: el.dueDate.value,
    priority: el.priority.value,
  };

  if (existing) Object.assign(existing, values);
  else state.tasks.push({ id: makeId(), ...values, completed: false, createdAt: Date.now() });

  saveTasks(existing ? "Changes saved locally" : "Task saved locally");
  resetForm();
  render();
});

el.title.addEventListener("input", clearValidation);
el.cancelEdit.addEventListener("click", resetForm);

el.list.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  const taskElement = event.target.closest(".task");
  if (!button || !taskElement) return;
  const task = state.tasks.find((item) => item.id === taskElement.dataset.id);
  if (!task) return;

  if (button.dataset.action === "toggle") {
    task.completed = !task.completed;
    saveTasks(task.completed ? "Task completed" : "Task marked active");
    render();
  } else if (button.dataset.action === "edit") {
    startEdit(task);
  } else if (button.dataset.action === "delete") {
    requestConfirmation({
      title: "Delete this task?",
      message: `“${task.title}” will be permanently removed from this browser.`,
      button: "Delete",
      action: () => {
        state.tasks = state.tasks.filter((item) => item.id !== task.id);
        if (el.taskId.value === task.id) resetForm();
        saveTasks("Task deleted");
        render();
      },
    });
  }
});

el.filters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  state.filter = button.dataset.filter;
  el.filters.querySelectorAll(".filter").forEach((item) => item.classList.toggle("active", item === button));
  render();
});

el.search.addEventListener("input", () => {
  state.search = el.search.value.trim();
  render();
});

el.sort.addEventListener("change", () => {
  state.sort = el.sort.value;
  render();
});

el.clearCompleted.addEventListener("click", () => {
  const count = state.tasks.filter((task) => task.completed).length;
  if (!count) return;
  requestConfirmation({
    title: `Clear ${count} completed ${count === 1 ? "task" : "tasks"}?`,
    message: "Completed tasks will be permanently removed from this browser.",
    button: "Clear completed",
    action: () => {
      state.tasks = state.tasks.filter((task) => !task.completed);
      saveTasks("Completed tasks cleared");
      render();
    },
  });
});

el.dialog.addEventListener("close", () => {
  if (el.dialog.returnValue === "confirm" && state.pendingAction) state.pendingAction();
  state.pendingAction = null;
});

el.calendarButton.addEventListener("click", () => {
  state.calendarDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  state.selectedCalendarDate = null;
  renderCalendar();
  el.calendarButton.setAttribute("aria-expanded", "true");
  el.calendarDialog.showModal();
});

el.calendarClose.addEventListener("click", () => el.calendarDialog.close());
el.calendarDialog.addEventListener("close", () => {
  el.calendarButton.setAttribute("aria-expanded", "false");
  el.calendarButton.focus();
});

el.calendarPrevious.addEventListener("click", () => {
  state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() - 1, 1);
  state.selectedCalendarDate = null;
  renderCalendar();
});

el.calendarNext.addEventListener("click", () => {
  state.calendarDate = new Date(state.calendarDate.getFullYear(), state.calendarDate.getMonth() + 1, 1);
  state.selectedCalendarDate = null;
  renderCalendar();
});

el.calendarGrid.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-date]");
  if (!button) return;
  state.selectedCalendarDate = button.dataset.date;
  renderCalendar();
});

el.exportButton.addEventListener("click", () => {
  const payload = makeBackupPayload("Manual export");
  const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = dailyBackupFileName();
  link.click();
  URL.revokeObjectURL(url);
  showToast("Backup exported");
});

el.backupFolderButton.addEventListener("click", async () => {
  try {
    const handle = await window.showDirectoryPicker({ id: "daymark-daily-backups", mode: "readwrite" });
    if (!(await hasWritePermission(handle, true))) {
      setBackupStatus("The selected folder was not given write permission.", "warning");
      return;
    }
    backupDirectoryHandle = handle;
    await storeBackupDirectory(handle);
    await writeDailyBackup("Backup folder selected");
    showToast("Auto-backup enabled");
  } catch (error) {
    if (error?.name !== "AbortError") {
      setBackupStatus("Could not connect that folder. Your browser data is still safe.", "error");
    }
  }
});

el.backupNowButton.addEventListener("click", async () => {
  try {
    if (await writeDailyBackup("Auto-backup enabled", true)) showToast("Auto-backup enabled");
  } catch {
    setBackupStatus("Could not update the daily JSON record. Choose the backup folder again.", "error");
    setAutoBackupEnabled(false);
  }
});

el.importInput.addEventListener("change", async () => {
  const file = el.importInput.files?.[0];
  el.importInput.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed) ? parsed : parsed.tasks;
    if (!Array.isArray(incoming) || incoming.some((task) => !isValidTask(task))) throw new Error("Invalid backup");
    const normalized = incoming.map(normalizeTask);
    requestConfirmation({
      title: `Import ${normalized.length} ${normalized.length === 1 ? "task" : "tasks"}?`,
      message: "This will replace the tasks currently stored in this browser.",
      button: "Import backup",
      action: () => {
        state.tasks = normalized;
        resetForm();
        saveTasks("Import saved as today’s record");
        render();
      },
    });
  } catch {
    showToast("That file is not a valid Daymark backup", true);
  }
});

const now = new Date();
document.querySelector("#dayName").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(now);
document.querySelector("#dayNumber").textContent = now.getDate();
document.querySelector("#monthYear").textContent = new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).format(now);
el.calendarButton.setAttribute("aria-label", `Open due-date calendar. Today is ${new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now)}`);

render();
restoreBackupFolder();
