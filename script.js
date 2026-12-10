const DEFAULT_MINUTES = 25;
const CIRC = 2 * Math.PI * 52;

const themeBtn = document.getElementById("themeBtn");
const durationOptions = document.querySelectorAll(".duration-option");
const timeEl = document.getElementById("time");
const statusEl = document.getElementById("status");
const progress = document.getElementById("progress");
const toggleBtn = document.getElementById("toggleBtn");
const resetBtn = document.getElementById("resetBtn");
const form = document.getElementById("form");
const input = document.getElementById("input");
const list = document.getElementById("list");
const empty = document.getElementById("empty");
const countEl = document.getElementById("count");
const todoMessage = document.getElementById("todoMessage");
const itemType = document.getElementById("itemType");
const parentSelect = document.getElementById("parentSelect");

progress.style.strokeDasharray = String(CIRC);

let durationMinutes = DEFAULT_MINUTES;
let totalSeconds = durationMinutes * 60;
let remaining = totalSeconds;
let running = false;
let timerId = null;
const loadedTodos = loadTodos();
let todos = loadedTodos.todos;
let canWriteTodos = loadedTodos.canWrite;

function showTodoMessage(message) {
  todoMessage.textContent = message;
}

function validTodoData(data) {
  if (!data || data.schemaVersion !== 2 || !Array.isArray(data.todos)) return false;
  const ids = new Set();
  for (const item of data.todos) {
    if (!item || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) return false;
    if (typeof item.text !== "string" || item.text.trim() !== item.text || item.text.length < 1 || item.text.length > 80) return false;
    if (typeof item.isExpanded !== "boolean") return false;
    ids.add(item.id);
    if (item.type === "category") {
      if (item.parentId !== null || "done" in item || "priority" in item || "pomodoroCount" in item) return false;
    } else if (item.type === "project") {
      if (typeof item.parentId !== "string" || typeof item.done !== "boolean" || "priority" in item || "pomodoroCount" in item) return false;
    } else if (item.type === "task") {
      if (typeof item.parentId !== "string" || typeof item.done !== "boolean" ||
          !["high", "normal", "low"].includes(item.priority) ||
          !Number.isInteger(item.pomodoroCount) || item.pomodoroCount < 0 || item.isExpanded) return false;
    } else {
      return false;
    }
  }
  return data.todos.every((item) => {
    if (item.type === "category") return true;
    const parent = data.todos.find((candidate) => candidate.id === item.parentId);
    return parent && parent.type === (item.type === "project" ? "category" : "project");
  });
}

function loadTodos() {
  let raw;
  try {
    raw = localStorage.getItem("focus-todos");
  } catch {
    return { todos: [], canWrite: false, message: "저장된 할 일에 접근할 수 없습니다. 브라우저 저장소 설정을 확인해 주세요." };
  }
  if (raw === null) {
    const initial = { schemaVersion: 2, todos: [] };
    try {
      localStorage.setItem("focus-todos", JSON.stringify(initial));
      return { todos: [], canWrite: true };
    } catch {
      return { todos: [], canWrite: false, message: "할 일 저장에 실패했습니다. 변경 사항이 저장되지 않습니다." };
    }
  }
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    return { todos: [], canWrite: false, message: "저장된 할 일 데이터가 올바른 JSON이 아닙니다. 기존 데이터를 덮어쓰지 않았습니다." };
  }
  if (Array.isArray(saved)) {
    const initial = { schemaVersion: 2, todos: [] };
    try {
      localStorage.setItem("focus-todos", JSON.stringify(initial));
      return { todos: [], canWrite: true, message: "기존 할 일 목록을 초기화하고 새 트리 데이터로 시작합니다." };
    } catch {
      return { todos: [], canWrite: false, message: "기존 할 일 목록은 초기화 대상이지만 저장에 실패했습니다. 기존 데이터는 유지됩니다." };
    }
  }
  if (!validTodoData(saved)) {
    return { todos: [], canWrite: false, message: "저장된 할 일 데이터의 버전 또는 구조를 지원하지 않습니다. 기존 데이터를 덮어쓰지 않았습니다." };
  }
  return { todos: saved.todos, canWrite: true };
}

function saveTodos() {
  if (!canWriteTodos) return false;
  try {
    localStorage.setItem("focus-todos", JSON.stringify({ schemaVersion: 2, todos }));
    return true;
  } catch {
    showTodoMessage("할 일 저장에 실패했습니다. 변경 사항은 저장되지 않았습니다.");
    return false;
  }
}

function updateTodos(change) {
  if (!canWriteTodos) {
    showTodoMessage("저장된 데이터 오류를 먼저 해결해야 할 일을 변경할 수 있습니다.");
    return false;
  }
  const previous = JSON.stringify(todos);
  change();
  if (!saveTodos()) {
    todos = JSON.parse(previous);
    render();
    return false;
  }
  render();
  return true;
}

function makeId() {
  let id;
  do {
    id = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  } while (todos.some((item) => item.id === id));
  return id;
}

function format(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return m + ":" + s;
}

function paintTimer() {
  timeEl.textContent = format(remaining);
  const ratio = remaining / totalSeconds;
  progress.style.strokeDashoffset = String(CIRC * (1 - ratio));
  document.title = running ? format(remaining) + " · 집중 할 일" : "집중 할 일";
}

function setStatus(text) {
  statusEl.textContent = text;
}

function stopTick() {
  clearInterval(timerId);
  timerId = null;
  running = false;
  toggleBtn.textContent = remaining === totalSeconds ? "시작" : "계속";
  durationOptions.forEach((option) => {
    option.disabled = false;
  });
}

function finish() {
  stopTick();
  remaining = 0;
  paintTimer();
  toggleBtn.textContent = "시작";
  toggleBtn.disabled = true;
  setStatus(durationMinutes + "분 집중을 마쳤어요. 잠깐 쉬어 가도 좋아요.");
  document.title = "집중 완료 · 집중 할 일";
}

function tick() {
  if (remaining <= 1) {
    finish();
    return;
  }
  remaining -= 1;
  paintTimer();
}

function start() {
  if (remaining <= 0) return;
  running = true;
  toggleBtn.textContent = "일시정지";
  durationOptions.forEach((option) => {
    option.disabled = true;
  });
  setStatus("집중하는 중이에요.");
  timerId = setInterval(tick, 1000);
  paintTimer();
}

toggleBtn.addEventListener("click", () => {
  if (running) {
    stopTick();
    setStatus("잠시 멈췄어요. 준비되면 계속을 눌러 주세요.");
    paintTimer();
  } else {
    start();
  }
});

durationOptions.forEach((option) => {
  option.addEventListener("click", () => {
    if (running) return;
    durationMinutes = Number(option.dataset.minutes);
    totalSeconds = durationMinutes * 60;
    remaining = totalSeconds;
    toggleBtn.disabled = false;
    toggleBtn.textContent = "시작";
    durationOptions.forEach((durationOption) => {
      durationOption.setAttribute("aria-pressed", String(durationOption === option));
    });
    setStatus(durationMinutes + "분 집중으로 설정했어요. 시작을 눌러 주세요.");
    paintTimer();
  });
});

resetBtn.addEventListener("click", () => {
  stopTick();
  remaining = totalSeconds;
  toggleBtn.disabled = false;
  toggleBtn.textContent = "시작";
  setStatus("준비됐어요. 시작을 눌러 주세요.");
  paintTimer();
});

function beginEdit(item, textEl) {
  const editor = document.createElement("input");
  editor.type = "text";
  editor.className = "edit";
  editor.value = item.text;
  editor.maxLength = 80;
  editor.setAttribute("aria-label", "할 일 수정");
  textEl.replaceWith(editor);
  editor.focus();
  editor.select();

  let closed = false;
  function finishEdit(save) {
    if (closed) return;
    closed = true;
    if (save) {
      const next = editor.value.trim();
      if (next && next !== item.text) {
        updateTodos(() => {
          const current = todos.find((todo) => todo.id === item.id);
          if (current) current.text = next;
        });
        return;
      }
    }
    render();
  }

  editor.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      finishEdit(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      finishEdit(false);
    }
  });
  editor.addEventListener("blur", () => finishEdit(true));
}

function childrenOf(parentId, type) {
  return todos.filter((item) => item.parentId === parentId && (!type || item.type === type));
}

function descendantStats(item) {
  const descendants = [];
  const pending = childrenOf(item.id);
  while (pending.length) {
    const child = pending.pop();
    descendants.push(child);
    pending.push(...childrenOf(child.id));
  }
  return {
    total: descendants.length,
    done: descendants.filter((child) => child.type === "task" && child.done).length
  };
}

function toggleExpanded(item) {
  updateTodos(() => {
    const current = todos.find((todo) => todo.id === item.id);
    current.isExpanded = !current.isExpanded;
  });
}

function deleteNode(item) {
  if (item.type !== "task" && !window.confirm("이 항목과 하위 항목을 모두 삭제할까요?")) return;
  const ids = new Set([item.id]);
  let changed = true;
  while (changed) {
    changed = false;
    todos.forEach((todo) => {
      if (ids.has(todo.parentId) && !ids.has(todo.id)) {
        ids.add(todo.id);
        changed = true;
      }
    });
  }
  updateTodos(() => {
    todos = todos.filter((todo) => !ids.has(todo.id));
  });
}

function createRow(item) {
  const li = document.createElement("li");
  li.className = "tree-node";
  const row = document.createElement("div");
  row.className = "tree-row " + item.type + "-row" + (item.done ? " done" : "");

  if (item.type !== "task") {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tree-toggle";
    toggle.textContent = item.isExpanded ? "▼" : "▶";
    toggle.setAttribute("aria-expanded", String(item.isExpanded));
    toggle.setAttribute("aria-label", item.text + (item.isExpanded ? " 접기" : " 펼치기"));
    toggle.addEventListener("click", () => toggleExpanded(item));
    row.append(toggle);
  }

  if (item.type !== "category") {
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "check";
    check.checked = item.done;
    check.setAttribute("aria-label", item.text + " 완료 표시");
    check.addEventListener("change", () => {
      updateTodos(() => {
        const current = todos.find((todo) => todo.id === item.id);
        current.done = check.checked;
        if (current.type === "project") {
          childrenOf(current.id, "task").forEach((task) => { task.done = check.checked; });
        }
      });
    });
    row.append(check);
  }

  const text = document.createElement("span");
  text.className = "text";
  text.textContent = item.text;
  text.title = "클릭하면 수정할 수 있어요";
  text.addEventListener("click", () => beginEdit(item, text));
  row.append(text);

  if (item.type !== "task" && !item.isExpanded) {
    const stats = descendantStats(item);
    const summary = document.createElement("span");
    summary.className = "tree-summary";
    summary.textContent = "하위 " + stats.total + "개 / 완료 " + stats.done + "개";
    row.append(summary);
  }

  const del = document.createElement("button");
  del.type = "button";
  del.className = "icon";
  del.textContent = "×";
  del.setAttribute("aria-label", item.text + " 삭제");
  del.addEventListener("click", () => deleteNode(item));
  row.append(del);
  li.append(row);

  if (item.type !== "task" && item.isExpanded) {
    const children = childrenOf(item.id);
    if (children.length) {
      const nested = document.createElement("ul");
      nested.className = "tree-children";
      children.forEach((child) => nested.append(createRow(child)));
      li.append(nested);
    }
  }
  return li;
}

function updateParentOptions() {
  const type = itemType.value;
  const parentType = type === "project" ? "category" : type === "task" ? "project" : null;
  parentSelect.replaceChildren();
  parentSelect.hidden = !parentType;
  if (!parentType) return;

  const parents = todos.filter((item) => item.type === parentType);
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = parentType === "category" ? "대분류 선택" : "프로젝트 선택";
  parentSelect.append(placeholder);
  parents.forEach((parent) => {
    const option = document.createElement("option");
    option.value = parent.id;
    option.textContent = parent.text;
    parentSelect.append(option);
  });
  parentSelect.disabled = parents.length === 0 || !canWriteTodos;
  if (!parents.length) {
    placeholder.textContent = parentType === "category" ? "먼저 대분류를 추가하세요" : "먼저 프로젝트를 추가하세요";
  }
}

function render() {
  list.replaceChildren();
  const left = todos.filter((item) => item.type === "task" && !item.done).length;
  countEl.textContent = "남은 할 일 " + left + "개";
  empty.hidden = todos.length > 0;
  todos.filter((item) => item.type === "category").forEach((category) => list.append(createRow(category)));
  itemType.disabled = !canWriteTodos;
  input.disabled = !canWriteTodos;
  form.querySelector('button[type="submit"]').disabled = !canWriteTodos;
  updateParentOptions();
}

itemType.addEventListener("change", () => {
  input.placeholder = itemType.value === "category" ? "대분류 이름을 입력하세요" :
    itemType.value === "project" ? "프로젝트 이름을 입력하세요" : "세부 할 일을 입력하세요";
  updateParentOptions();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = input.value.trim();
  const type = itemType.value;
  if (!text) return;
  const parentId = type === "category" ? null : parentSelect.value;
  if (type !== "category" && !parentId) {
    showTodoMessage(type === "project" ? "프로젝트를 추가하려면 먼저 대분류를 만들어 주세요." : "할 일을 추가하려면 먼저 프로젝트를 만들어 주세요.");
    return;
  }
  const newItem = {
    id: makeId(),
    type,
    text,
    parentId,
    isExpanded: type !== "task"
  };
  if (type !== "category") newItem.done = false;
  if (type === "task") {
    newItem.priority = "normal";
    newItem.pomodoroCount = 0;
  }
  const success = updateTodos(() => {
    if (parentId) {
      const parent = todos.find((item) => item.id === parentId);
      parent.isExpanded = true;
      if (parent.type === "project") {
        const category = todos.find((item) => item.id === parent.parentId);
        category.isExpanded = true;
      }
    }
    const firstSibling = todos.findIndex((item) => item.parentId === parentId && item.type === type);
    if (firstSibling < 0) todos.push(newItem);
    else todos.splice(firstSibling, 0, newItem);
  });
  if (success) {
    input.value = "";
    showTodoMessage("");
  }
});

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  themeBtn.textContent = dark ? "라이트 모드" : "다크 모드";
  themeBtn.setAttribute("aria-pressed", String(dark));
  localStorage.setItem("focus-theme", theme);
}

themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
});

const savedTheme = localStorage.getItem("focus-theme");
const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
applyTheme(savedTheme || (prefersDark ? "dark" : "light"));
if (loadedTodos.message) showTodoMessage(loadedTodos.message);
paintTimer();
render();
