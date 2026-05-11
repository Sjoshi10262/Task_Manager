/* dashboard.js – Task management UI + WebSocket real-time updates */

// ── State ─────────────────────────────────────────────────────────────────────
let allTasks = [];

// ── WebSocket ─────────────────────────────────────────────────────────────────
const socket = io();
const wsBar  = document.getElementById("ws-bar");

socket.on("connect", () => {
  wsBar.textContent = "⚡ Live updates connected";
  wsBar.className   = "ws-bar connected";
});
socket.on("disconnect", () => {
  wsBar.textContent = "⚡ Disconnected";
  wsBar.className   = "ws-bar disconnected";
});

// Real-time task updates from server
socket.on("task_update", ({ action, task, task_id }) => {
  if (action === "added") {
    allTasks.unshift(task);
    showToast(`New task added: ${task.title}`, "success");
  } else if (action === "updated") {
    const idx = allTasks.findIndex(t => t.id === task.id);
    if (idx !== -1) allTasks[idx] = task;
    showToast(`Task updated: ${task.title}`, "info");
  } else if (action === "deleted") {
    allTasks = allTasks.filter(t => t.id !== task_id);
    showToast("Task deleted", "warning");
  }
  renderTasks();
  loadAnalytics();
});

// ── API Helpers ───────────────────────────────────────────────────────────────
async function api(url, method = "GET", body = null) {
  const opts = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

// ── Load Tasks ────────────────────────────────────────────────────────────────
async function loadTasks() {
  try {
    allTasks = await api("/api/tasks");
    renderTasks();
  } catch (e) {
    console.error(e);
  }
}

// ── Render Tasks ──────────────────────────────────────────────────────────────
function renderTasks() {
  const filterStatus   = document.getElementById("filter-status").value;
  const filterPriority = document.getElementById("filter-priority").value;

  let filtered = allTasks.filter(t => {
    if (filterStatus   && t.status   !== filterStatus)   return false;
    if (filterPriority && t.priority !== filterPriority) return false;
    return true;
  });

  const list = document.getElementById("task-list");

  if (filtered.length === 0) {
    list.innerHTML = '<p class="empty-state">No tasks found. Add one above! 🎯</p>';
    return;
  }

  list.innerHTML = filtered.map(t => `
    <div class="task-card ${t.status === "completed" ? "completed-card" : ""}" data-id="${t.id}">
      <input type="checkbox" class="task-checkbox" ${t.status === "completed" ? "checked" : ""}
             onchange="toggleComplete(${t.id}, this.checked)"/>
      <div class="task-body">
        <div class="task-title">${escHtml(t.title)}</div>
        ${t.description ? `<div class="task-desc">${escHtml(t.description)}</div>` : ""}
        <div class="task-meta">
          <span class="badge badge-${t.priority}">${t.priority}</span>
          <span class="badge badge-${t.status}">${t.status.replace("_", " ")}</span>
        </div>
        <div class="task-date">Created: ${fmtDate(t.created_at)}</div>
      </div>
      <div class="task-actions">
        <button class="btn btn-ghost btn-sm" onclick="openEdit(${t.id})">✏️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteTask(${t.id})">🗑</button>
      </div>
    </div>
  `).join("");
}

// ── Analytics ─────────────────────────────────────────────────────────────────
async function loadAnalytics() {
  try {
    const data = await api("/api/analytics");
    document.getElementById("stat-total").textContent     = data.total;
    document.getElementById("stat-completed").textContent = data.completed;
    document.getElementById("stat-pending").textContent   = data.pending;
    document.getElementById("stat-inprogress").textContent= data.in_progress;
    document.getElementById("stat-pct").textContent       = data.completion_percentage + "%";

    const barsEl = document.getElementById("priority-bars");
    const total  = data.total || 1;
    barsEl.innerHTML = ["low", "medium", "high"].map(p => {
      const count = data.by_priority[p] || 0;
      const pct   = Math.round((count / total) * 100);
      return `
        <div class="priority-row">
          <span class="priority-label">${p}</span>
          <div class="priority-bar-bg">
            <div class="priority-bar-fill ${p}" style="width:${pct}%"></div>
          </div>
          <span class="priority-count">${count}</span>
        </div>`;
    }).join("");
  } catch (e) {
    console.error(e);
  }
}

// ── Add Task ──────────────────────────────────────────────────────────────────
document.getElementById("show-add-form").addEventListener("click", () => {
  document.getElementById("add-task-form").classList.toggle("hidden");
});
document.getElementById("cancel-task-btn").addEventListener("click", () => {
  document.getElementById("add-task-form").classList.add("hidden");
  clearAddForm();
});

document.getElementById("save-task-btn").addEventListener("click", async () => {
  const errEl = document.getElementById("form-error");
  errEl.classList.add("hidden");

  const title    = document.getElementById("new-title").value.trim();
  const desc     = document.getElementById("new-desc").value.trim();
  const priority = document.getElementById("new-priority").value;
  const status   = document.getElementById("new-status").value;

  if (!title) {
    errEl.textContent = "Title is required";
    errEl.classList.remove("hidden");
    return;
  }

  try {
    await api("/api/tasks", "POST", { title, description: desc, priority, status });
    clearAddForm();
    document.getElementById("add-task-form").classList.add("hidden");
    // WS event handles re-render
    await loadTasks();
    await loadAnalytics();
  } catch (e) {
    errEl.textContent = e.message;
    errEl.classList.remove("hidden");
  }
});

function clearAddForm() {
  document.getElementById("new-title").value    = "";
  document.getElementById("new-desc").value     = "";
  document.getElementById("new-priority").value = "medium";
  document.getElementById("new-status").value   = "pending";
  document.getElementById("form-error").classList.add("hidden");
}

// ── Toggle Complete ───────────────────────────────────────────────────────────
async function toggleComplete(id, checked) {
  try {
    await api(`/api/tasks/${id}`, "PUT", {
      status: checked ? "completed" : "pending",
    });
    await loadTasks();
    await loadAnalytics();
  } catch (e) {
    console.error(e);
  }
}

// ── Delete Task ───────────────────────────────────────────────────────────────
async function deleteTask(id) {
  if (!confirm("Delete this task?")) return;
  try {
    await api(`/api/tasks/${id}`, "DELETE");
    allTasks = allTasks.filter(t => t.id !== id);
    renderTasks();
    loadAnalytics();
  } catch (e) {
    alert(e.message);
  }
}

// ── Edit Task ─────────────────────────────────────────────────────────────────
function openEdit(id) {
  const task = allTasks.find(t => t.id === id);
  if (!task) return;
  document.getElementById("edit-id").value          = task.id;
  document.getElementById("edit-title").value       = task.title;
  document.getElementById("edit-desc").value        = task.description || "";
  document.getElementById("edit-priority").value    = task.priority;
  document.getElementById("edit-status").value      = task.status;
  document.getElementById("edit-error").classList.add("hidden");
  document.getElementById("edit-modal").classList.remove("hidden");
}

document.getElementById("cancel-edit-btn").addEventListener("click", () => {
  document.getElementById("edit-modal").classList.add("hidden");
});
document.getElementById("edit-modal").addEventListener("click", e => {
  if (e.target === document.getElementById("edit-modal"))
    document.getElementById("edit-modal").classList.add("hidden");
});

document.getElementById("save-edit-btn").addEventListener("click", async () => {
  const id       = document.getElementById("edit-id").value;
  const title    = document.getElementById("edit-title").value.trim();
  const desc     = document.getElementById("edit-desc").value.trim();
  const priority = document.getElementById("edit-priority").value;
  const status   = document.getElementById("edit-status").value;
  const errEl    = document.getElementById("edit-error");
  errEl.classList.add("hidden");

  try {
    await api(`/api/tasks/${id}`, "PUT", { title, description: desc, priority, status });
    document.getElementById("edit-modal").classList.add("hidden");
    await loadTasks();
    await loadAnalytics();
  } catch (e) {
    errEl.textContent = e.message;
    errEl.classList.remove("hidden");
  }
});

// ── Filters ───────────────────────────────────────────────────────────────────
document.getElementById("filter-status").addEventListener("change", renderTasks);
document.getElementById("filter-priority").addEventListener("change", renderTasks);

// ── Logout ────────────────────────────────────────────────────────────────────
document.getElementById("logout-btn").addEventListener("click", async () => {
  await api("/api/logout", "POST");
  window.location.href = "/login";
});

// ── Toast Notifications ───────────────────────────────────────────────────────
function showToast(msg, type = "info") {
  const toast = document.createElement("div");
  toast.textContent = msg;
  toast.style.cssText = `
    position:fixed; bottom:1.5rem; right:1.5rem; z-index:999;
    padding:.75rem 1.25rem; border-radius:10px; font-size:.9rem; font-weight:600;
    background:${type === "success" ? "#1a3a2a" : type === "warning" ? "#3a2a10" : "#1a1d3b"};
    border:1px solid ${type === "success" ? "#2ecc71" : type === "warning" ? "#f39c12" : "#6c63ff"};
    color:${type === "success" ? "#2ecc71" : type === "warning" ? "#f39c12" : "#a0a8ff"};
    box-shadow:0 4px 20px rgba(0,0,0,.4);
    animation: fadeIn .3s ease;
  `;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}
function fmtDate(iso) {
  return new Date(iso).toLocaleDateString("en-IN", { day:"2-digit", month:"short", year:"numeric" });
}

// ── Init ──────────────────────────────────────────────────────────────────────
loadTasks();
loadAnalytics();
