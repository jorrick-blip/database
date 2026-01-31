const $ = (id) => document.getElementById(id);

const loginCard = $("loginCard");
const appCard = $("appCard");

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await res.json() : null;
  if (!res.ok) throw new Error((data && data.message) || "Request failed");
  return data;
}

function showMsg(el, text, ok = true) {
  el.textContent = text;
  el.style.color = ok ? "#9fb0d6" : "#ff9aa8";
}

let loggedIn = false;

$("loginBtn").addEventListener("click", async () => {
  try {
    const username = $("username").value.trim();
    const password = $("password").value.trim();
    await api("/api/login", { method: "POST", body: JSON.stringify({ username, password }) });
    loggedIn = true;
    loginCard.classList.add("hidden");
    appCard.classList.remove("hidden");
    await loadContacts();
  } catch (e) {
    showMsg($("loginMsg"), e.message, false);
  }
});

$("refreshBtn").addEventListener("click", loadContacts);

$("search").addEventListener("input", () => {
  // slight debounce
  clearTimeout(window.__t);
  window.__t = setTimeout(loadContacts, 250);
});

$("addBtn").addEventListener("click", async () => {
  try {
    const payload = {
      full_name: $("full_name").value,
      phone: $("phone").value,
      email: $("email").value,
      company: $("company").value,
      notes: $("notes").value
    };
    const row = await api("/api/contacts", { method: "POST", body: JSON.stringify(payload) });
    showMsg($("addMsg"), `Saved: ${row.full_name || "(no name)"} • Dubai, UAE`, true);
    ["full_name","phone","email","company","notes"].forEach((k) => $(k).value = "");
    await loadContacts();
  } catch (e) {
    showMsg($("addMsg"), e.message, false);
  }
});

$("importBtn").addEventListener("click", async () => {
  try {
    const file = $("csvFile").files[0];
    if (!file) return showMsg($("importMsg"), "Choose a CSV file first.", false);

    const form = new FormData();
    form.append("file", file);

    const res = await fetch("/api/import-csv", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Import failed");

    showMsg($("importMsg"), `Imported CSV rows: ${data.imported}. Country set to Dubai, UAE.`, true);
    $("csvFile").value = "";
    await loadContacts();
  } catch (e) {
    showMsg($("importMsg"), e.message, false);
  }
});

function renderList(rows) {
  $("count").textContent = `${rows.length} contacts shown (max 500)`;
  const list = $("list");
  list.innerHTML = "";

  for (const r of rows) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `
      <div class="name">${escapeHtml(r.full_name || "Unnamed Contact")}</div>
      <div class="meta">
        📞 <code>${escapeHtml(r.phone || "-")}</code> &nbsp; | &nbsp;
        ✉️ <code>${escapeHtml(r.email || "-")}</code><br/>
        🌍 ${escapeHtml(r.country || "Dubai, UAE")} &nbsp; | &nbsp;
        🏢 ${escapeHtml(r.company || "-")}<br/>
        📝 ${escapeHtml(r.notes || "-")}
      </div>
    `;
    list.appendChild(div);
  }
}

async function loadContacts() {
  if (!loggedIn) return;
  const q = $("search").value.trim();
  const url = q ? `/api/contacts?q=${encodeURIComponent(q)}` : "/api/contacts";
  const rows = await fetch(url).then((r) => r.json());
  renderList(rows);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
