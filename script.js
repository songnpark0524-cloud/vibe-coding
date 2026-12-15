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
const todosCard = document.querySelector(".todos");
const filterTabs = document.getElementById("filterTabs");
const filteredEmpty = document.getElementById("filteredEmpty");
const CATEGORY_COLOR_COUNT = 6;
const PROJECT_COLOR_COUNT = 6;
const PRIORITY_LABELS = { high: "높음", normal: "보통", low: "낮음" };
const PRIORITY_ORDER = ["normal", "high", "low"];

progress.style.strokeDasharray = String(CIRC);

let durationMinutes = DEFAULT_MINUTES;
let totalSeconds = durationMinutes * 60;
let remaining = totalSeconds;
let running = false;
let timerId = null;
let draggedTodoId = null;
let activeFilter = "all";
const loadedTodos = loadTodos();
let todos = loadedTodos.todos;
let canWriteTodos = loadedTodos.canWrite;

function showTodoMessage(message) {
  todoMessage.textContent = message;
}

function isLeafTask(node, items) {
  const collection = items || todos;
  return !collection.some((item) => item.parentId === node.id);
}

function validTodoData(data) {
  if (!data || data.schemaVersion !== 2 || !Array.isArray(data.todos)) return false;
  const ids = new Set();
  for (const item of data.todos) {
    if (!item || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) return false;
    if (typeof item.text !== "string" || item.text.trim() !== item.text || item.text.length < 1 || item.text.length > 80) return false;
    if ("isExpanded" in item && typeof item.isExpanded !== "boolean") return false;
    ids.add(item.id);
    if (item.type === "category") {
      if (item.parentId !== null || ("done" in item && typeof item.done !== "boolean") ||
          "priority" in item && !Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, item.priority) ||
          "pomodoroCount" in item ||
          "colorIndex" in item && !validColorIndex(item.colorIndex, "category")) return false;
    } else if (item.type === "project") {
      if (typeof item.parentId !== "string" || typeof item.done !== "boolean" ||
          "priority" in item && !Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, item.priority) ||
          "pomodoroCount" in item ||
          "colorIndex" in item && !validColorIndex(item.colorIndex, "project")) return false;
    } else if (item.type === "task") {
      if (typeof item.parentId !== "string" || typeof item.done !== "boolean" ||
          "priority" in item && !Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, item.priority) ||
          "pomodoroCount" in item && (!Number.isInteger(item.pomodoroCount) || item.pomodoroCount < 0) ||
          item.isExpanded || "colorIndex" in item) return false;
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

function validColorIndex(value, type) {
  return Number.isInteger(value) && value >= 0 &&
    value < (type === "project" ? PROJECT_COLOR_COUNT : CATEGORY_COLOR_COUNT);
}

function normalizeTreeData(items) {
  let categoryIndex = 0;
  let projectIndex = 0;
  items.forEach((item) => {
    if (item.type === "category") {
      if (!validColorIndex(item.colorIndex, "category")) item.colorIndex = categoryIndex % CATEGORY_COLOR_COUNT;
      categoryIndex += 1;
    } else if (item.type === "project") {
      if (!validColorIndex(item.colorIndex, "project")) item.colorIndex = projectIndex % PROJECT_COLOR_COUNT;
      projectIndex += 1;
    }
    if (typeof item.isExpanded !== "boolean") item.isExpanded = item.type !== "task";
    if (item.type === "task") {
      if (!Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, item.priority)) item.priority = "normal";
      if (!Number.isInteger(item.pomodoroCount) || item.pomodoroCount < 0) item.pomodoroCount = 0;
    }
  });
  items.filter((item) => item.type === "category" || item.type === "project").forEach((item) => {
    const leaf = isLeafTask(item, items);
    if (leaf) item.isExpanded = true;
    if (item.type === "category") {
      if (!leaf) {
        delete item.done;
      } else {
        if (typeof item.done !== "boolean") item.done = false;
      }
    }
    if (leaf && !Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, item.priority)) item.priority = "normal";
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
  const original = JSON.stringify(saved.todos);
  normalizeTreeData(saved.todos);
  if (JSON.stringify(saved.todos) !== original) {
    try {
      localStorage.setItem("focus-todos", JSON.stringify(saved));
    } catch {
      return { todos: saved.todos, canWrite: false, message: "트리 상태를 저장하지 못했습니다. 저장소 공간을 확인해 주세요." };
    }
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
  const leafTasks = descendants.filter((child) => isLeafTask(child));
  return {
    total: leafTasks.length,
    done: leafTasks.filter((child) => child.done).length
  };
}

function toggleExpanded(item) {
  updateTodos(() => {
    const current = todos.find((todo) => todo.id === item.id);
    current.isExpanded = !current.isExpanded;
  });
}

function deleteNode(item) {
  if (!isLeafTask(item) && !window.confirm("이 항목과 하위 항목을 모두 삭제할까요?")) return;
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
    normalizeTreeData(todos);
  });
}

function treeDepth(type) {
  return type === "category" ? 1 : type === "project" ? 2 : 3;
}

function getSubtree(sourceId) {
  const root = todos.find((item) => item.id === sourceId);
  if (!root) return [];
  const result = [{ item: root, relativeDepth: 0 }];
  for (let index = 0; index < result.length; index += 1) {
    const current = result[index];
    childrenOf(current.item.id).forEach((child) => {
      result.push({ item: child, relativeDepth: current.relativeDepth + 1 });
    });
  }
  return result;
}

function subtreeHeight(sourceId) {
  const descendants = getSubtree(sourceId);
  return descendants.reduce((height, entry) => Math.max(height, entry.relativeDepth), 0);
}

function getDropValidation(sourceId, targetId, zone) {
  const source = todos.find((item) => item.id === sourceId);
  const target = todos.find((item) => item.id === targetId);
  if (!source || !target || sourceId === targetId) return false;
  const subtreeIds = new Set(getSubtree(sourceId).map((entry) => entry.item.id));
  if (subtreeIds.has(targetId)) return false;
  if (zone === "before" || zone === "after") return source.type === target.type;
  if (zone !== "into" || source.parentId === target.id) return false;
  const targetDepth = treeDepth(target.type);
  if (target.type === "task" || source.type === "category" && childrenOf(source.id).length > 0) return false;
  return targetDepth + 1 + subtreeHeight(sourceId) <= 3;
}

function convertNodeType(item, type) {
  if (item.type === type) return;
  const done = typeof item.done === "boolean" ? item.done : false;
  item.type = type;
  if (type === "category") {
    item.done = done;
    delete item.pomodoroCount;
    if (!validColorIndex(item.colorIndex, "category")) {
      item.colorIndex = todos.filter((todo) => todo.type === "category").length % CATEGORY_COLOR_COUNT;
    }
  } else if (type === "project") {
    item.done = done;
    delete item.pomodoroCount;
    if (!validColorIndex(item.colorIndex, "project")) {
      item.colorIndex = todos.filter((todo) => todo.type === "project").length % PROJECT_COLOR_COUNT;
    }
  } else {
    item.done = done;
    item.priority = ["high", "normal", "low"].includes(item.priority) ? item.priority : "normal";
    item.pomodoroCount = Number.isInteger(item.pomodoroCount) && item.pomodoroCount >= 0 ? item.pomodoroCount : 0;
    item.isExpanded = false;
    delete item.colorIndex;
  }
}

function normalizeGroupState() {
  todos.filter((item) => item.type === "category" || item.type === "project").forEach((item) => {
    const hasChildren = childrenOf(item.id).length > 0;
    if (!hasChildren) item.isExpanded = true;
    if (item.type === "category") {
      if (hasChildren) {
        delete item.done;
      } else {
        if (typeof item.done !== "boolean") item.done = false;
        if (!Object.prototype.hasOwnProperty.call(PRIORITY_LABELS, item.priority)) item.priority = "normal";
      }
    }
  });
}

function moveToRoot(sourceId) {
  if (subtreeHeight(sourceId) + 1 > 3) return;
  updateTodos(() => {
    const subtree = getSubtree(sourceId);
    const sourceIndex = todos.findIndex((item) => item.id === sourceId);
    const source = todos.splice(sourceIndex, 1)[0];
    source.parentId = null;
    subtree.forEach((entry) => {
      convertNodeType(entry.item, entry.relativeDepth === 0 ? "category" :
        entry.relativeDepth === 1 ? "project" : "task");
    });
    todos.unshift(source);
    normalizeGroupState();
  });
}

function moveToRow(sourceId, targetId, zone) {
  if (!getDropValidation(sourceId, targetId, zone)) return;
  updateTodos(() => {
    const subtree = getSubtree(sourceId);
    const source = todos.find((item) => item.id === sourceId);
    const target = todos.find((item) => item.id === targetId);
    const sourceDepth = treeDepth(source.type);
    const targetDepth = treeDepth(target.type);
    const destinationDepth = zone === "into" ? targetDepth + 1 : sourceDepth;
    const destinationParent = zone === "into" ? target.id : target.parentId;
    todos.splice(todos.indexOf(source), 1);
    source.parentId = destinationParent;
    subtree.forEach((entry) => {
      const newDepth = destinationDepth + entry.relativeDepth;
      const newType = newDepth === 1 ? "category" : newDepth === 2 ? "project" : "task";
      convertNodeType(entry.item, newType);
    });

    const targetIndex = todos.findIndex((item) => item.id === targetId);
    const insertionIndex = zone === "into" ? targetIndex + 1 : targetIndex + (zone === "after" ? 1 : 0);
    todos.splice(insertionIndex, 0, source);
    normalizeGroupState();
  });
}

function clearDropIndicators() {
  todosCard.classList.remove("root-drop-active");
  list.querySelectorAll(".drop-before, .drop-after, .drop-into, .drop-blocked").forEach((row) => {
    row.classList.remove("drop-before", "drop-after", "drop-into", "drop-blocked");
    delete row.dataset.dropZone;
  });
}

function isRootDropTarget(target) {
  if (!(target instanceof Element) || target.closest(".composer, .todos-head, .tree-row")) return false;
  return target === todosCard || target === list || list.contains(target) ||
    target === empty || target === todoMessage;
}

function dropZoneFor(row, clientY) {
  const bounds = row.getBoundingClientRect();
  const position = (clientY - bounds.top) / bounds.height;
  if (position < 0.24) return "before";
  if (position > 0.76) return "after";
  return "into";
}

todosCard.addEventListener("dragstart", (event) => {
  const row = event.target.closest(".tree-row");
  if (!row || !canWriteTodos) {
    event.preventDefault();
    return;
  }
  draggedTodoId = row.dataset.id;
  row.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", draggedTodoId);
});

todosCard.addEventListener("dragover", (event) => {
  if (!draggedTodoId) return;
  event.preventDefault();
  clearDropIndicators();
  const row = event.target.closest(".tree-row");
  if (row) {
    const zone = dropZoneFor(row, event.clientY);
    const allowed = getDropValidation(draggedTodoId, row.dataset.id, zone);
    row.dataset.dropZone = zone;
    row.classList.add(allowed ? "drop-" + zone : "drop-blocked");
    event.dataTransfer.dropEffect = allowed ? "move" : "none";
  } else if (isRootDropTarget(event.target) && subtreeHeight(draggedTodoId) + 1 <= 3) {
    todosCard.classList.add("root-drop-active");
    event.dataTransfer.dropEffect = "move";
  } else {
    event.dataTransfer.dropEffect = "none";
  }
});

todosCard.addEventListener("drop", (event) => {
  if (!draggedTodoId) return;
  event.preventDefault();
  const row = event.target.closest(".tree-row");
  if (row) {
    const zone = dropZoneFor(row, event.clientY);
    moveToRow(draggedTodoId, row.dataset.id, zone);
  } else if (isRootDropTarget(event.target)) {
    moveToRoot(draggedTodoId);
  }
  clearDropIndicators();
});

todosCard.addEventListener("dragend", () => {
  draggedTodoId = null;
  todosCard.querySelectorAll(".dragging").forEach((row) => row.classList.remove("dragging"));
  clearDropIndicators();
});

function createRow(item, visibleChildren, isExpanded) {
  const li = document.createElement("li");
  li.className = "tree-node";
  const row = document.createElement("div");
  const allChildren = isLeafTask(item) ? [] : childrenOf(item.id);
  const hasChildren = allChildren.length > 0;
  const expanded = isExpanded === undefined ? item.isExpanded : isExpanded;
  const isCollapsed = hasChildren && !expanded;
  const leafTask = isLeafTask(item);
  const isCategoryLeaf = item.type === "category" && leafTask;
  const hasProjectTasks = item.type === "project" && hasChildren;
  row.className = "tree-row " + item.type + "-row" +
    (isCategoryLeaf ? " category-leaf" : "") +
    (hasProjectTasks ? " has-tasks" : "") +
    (item.done ? " done" : "") + (isCollapsed ? " is-collapsed" : "");
  row.dataset.id = item.id;
  row.draggable = true;
  if (item.type === "category") row.style.setProperty("--node-color", "var(--category-color-" + item.colorIndex + ")");
  if (hasProjectTasks) row.style.setProperty("--project-color", "var(--project-color-" + item.colorIndex + ")");

  if (hasChildren) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "tree-toggle";
    toggle.setAttribute("aria-expanded", String(expanded));
    const temporarilyExpanded = expanded && !item.isExpanded;
    toggle.setAttribute("aria-label", item.text + (temporarilyExpanded ? " 펼침 (높은 우선순위 필터)" : expanded ? " 접기" : " 펼치기"));
    toggle.disabled = temporarilyExpanded;
    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevron.setAttribute("class", "chevron-icon");
    chevron.setAttribute("viewBox", "0 0 16 16");
    chevron.setAttribute("width", "16");
    chevron.setAttribute("height", "16");
    chevron.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "m6 3 5 5-5 5");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    chevron.append(path);
    toggle.append(chevron);
    toggle.addEventListener("click", () => toggleExpanded(item));
    row.append(toggle);
  }

  if (item.type !== "category" || isCategoryLeaf) {
    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "check";
    check.checked = Boolean(item.done);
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

  if (leafTask) {
    const priority = document.createElement("button");
    const priorityIndex = PRIORITY_ORDER.indexOf(item.priority);
    priority.type = "button";
    priority.className = "priority-badge priority-" + item.priority;
    priority.textContent = PRIORITY_LABELS[item.priority];
    priority.setAttribute("aria-label", PRIORITY_LABELS[item.priority] + " 우선순위. 클릭하여 변경");
    priority.title = "우선순위 변경";
    priority.addEventListener("click", () => {
      updateTodos(() => {
        const current = todos.find((todo) => todo.id === item.id);
        current.priority = PRIORITY_ORDER[(priorityIndex + 1) % PRIORITY_ORDER.length];
      });
    });
    row.append(priority);
  }

  if (isCollapsed) {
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

  if (hasChildren && expanded) {
    const children = visibleChildren || [];
    if (children.length) {
      const nested = document.createElement("ul");
      nested.className = "tree-children";
      children.forEach((child) => nested.append(child));
      li.append(nested);
    }
  }
  return li;
}

function matchesFilter(item) {
  if (activeFilter === "all") return true;
  return isLeafTask(item) && item.priority === "high";
}

function hasHighPriorityDescendant(item) {
  if (isLeafTask(item)) return item.priority === "high";
  const children = childrenOf(item.id);
  if (!children.length) return item.type === "category" && item.priority === "high";
  return children.some(hasHighPriorityDescendant);
}

function createFilteredRow(item) {
  const children = isLeafTask(item) ? [] : childrenOf(item.id);
  const expanded = item.isExpanded ||
    activeFilter === "high" && children.length > 0 && hasHighPriorityDescendant(item);
  if (children.length && !expanded) {
    return activeFilter === "all" ? createRow(item, [], false) : null;
  }
  const visibleChildren = children.map(createFilteredRow).filter(Boolean);
  if (activeFilter === "high" && children.length > 0 && visibleChildren.length === 0) return null;
  if (!children.length && !matchesFilter(item)) return null;
  return createRow(item, visibleChildren, expanded);
}

filterTabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  filterTabs.querySelectorAll("[data-filter]").forEach((tab) => {
    tab.setAttribute("aria-pressed", String(tab === button));
  });
  render();
});

function render() {
  list.replaceChildren();
  const left = todos.filter((item) => isLeafTask(item) && !item.done).length;
  countEl.textContent = "남은 할 일 " + left + "개";
  const categories = todos.filter((item) => item.type === "category");
  const visibleCategories = categories.map(createFilteredRow).filter(Boolean);
  visibleCategories.forEach((category) => list.append(category));
  empty.hidden = todos.length > 0;
  filteredEmpty.hidden = todos.length === 0 || activeFilter === "all" || visibleCategories.length > 0;
  input.disabled = !canWriteTodos;
  form.querySelector('button[type="submit"]').disabled = !canWriteTodos;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  const newItem = {
    id: makeId(),
    type: "category",
    text,
    parentId: null,
    done: false,
    priority: "normal",
    isExpanded: true,
    colorIndex: todos.filter((item) => item.type === "category").length % CATEGORY_COLOR_COUNT
  };
  const success = updateTodos(() => {
    todos.unshift(newItem);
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
