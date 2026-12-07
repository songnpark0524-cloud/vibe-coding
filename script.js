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

progress.style.strokeDasharray = String(CIRC);

let durationMinutes = DEFAULT_MINUTES;
let totalSeconds = durationMinutes * 60;
let remaining = totalSeconds;
let running = false;
let timerId = null;
let todos = loadTodos();

function loadTodos() {
  try {
    const saved = JSON.parse(localStorage.getItem("focus-todos") || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveTodos() {
  localStorage.setItem("focus-todos", JSON.stringify(todos));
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
      if (next) item.text = next;
      saveTodos();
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

function render() {
  list.innerHTML = "";
  const left = todos.filter((item) => !item.done).length;
  countEl.textContent = "남은 할 일 " + left + "개";
  empty.hidden = todos.length > 0;

  todos.forEach((item) => {
    const li = document.createElement("li");
    if (item.done) li.classList.add("done");

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "check";
    check.checked = item.done;
    check.setAttribute("aria-label", "완료 표시");
    check.addEventListener("change", () => {
      item.done = check.checked;
      saveTodos();
      render();
    });

    const text = document.createElement("span");
    text.className = "text";
    text.textContent = item.text;
    text.title = "클릭하면 수정할 수 있어요";
    text.addEventListener("click", () => beginEdit(item, text));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "icon";
    del.textContent = "×";
    del.setAttribute("aria-label", "삭제");
    del.addEventListener("click", () => {
      todos = todos.filter((todo) => todo.id !== item.id);
      saveTodos();
      render();
    });

    li.append(check, text, del);
    list.append(li);
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  todos.unshift({ id: Date.now(), text, done: false });
  input.value = "";
  saveTodos();
  render();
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
paintTimer();
render();
