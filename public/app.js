// hola-starter frontend: plain JavaScript, relative URLs only, so the same
// files work on any project host (and on `hola dev`).
"use strict";

const $ = (sel) => document.querySelector(sel);

function check(name, ok, detail) {
  const cell = document.querySelector(`[data-check="${name}"] .st`);
  cell.textContent = ok ? "ok" : (detail || "failed");
  cell.className = "st " + (ok ? "ok" : "bad");
}

async function getJSON(url, options) {
  const r = await fetch(url, Object.assign({ credentials: "same-origin" }, options));
  let data = null;
  try { data = await r.json(); } catch (e) { /* not JSON */ }
  return { status: r.status, ok: r.ok, data };
}

function text(tag, value, cls) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (cls) el.className = cls;
  return el;
}

async function loadInfo() {
  const r = await getJSON("/api/info");
  check("lambda", r.ok && r.data, r.status);
  if (!r.ok || !r.data) return;
  $("#app").textContent = r.data.app;
  document.title = r.data.app;
  $("#welcome").textContent = r.data.welcome;
  check("config", !!r.data.welcome, "WELCOME not set");
  check("secret", r.data.admin_token_set, "run: hola secrets set ADMIN_TOKEN");
}

async function loadUser() {
  const box = $("#user");
  box.replaceChildren();
  const r = await getJSON("/auth/me");
  const back = encodeURIComponent(location.pathname);
  if (r.ok && r.data && r.data.id) {
    check("auth", true);
    box.append(text("div", r.data.nick || r.data.email || r.data.id));
    const out = text("a", "Log out");
    out.href = "/auth/logout?return_to=" + back;
    box.append(out);
    return;
  }
  // Glue answers /auth/* itself when the project has auth enabled (the
  // default); otherwise the path falls through to the static site.
  const enabled = r.status !== 404 && !(r.ok && !r.data);
  check("auth", enabled, "auth disabled in the project");
  if (enabled) $('[data-check="auth"] .st').textContent = "ok (not logged in)";
  const login = text("a", "Log in");
  // the local cloud (hola dev, *.localhost) has a development login
  login.href = location.hostname.endsWith("localhost") ? "/auth/fake-login" : "/auth/login?return_to=" + back;
  box.append(login);
}

async function loadMessages() {
  const r = await getJSON("/api/messages");
  check("db", r.ok, r.status);
  const list = $("#messages");
  list.replaceChildren();
  if (!r.ok) return;
  if (r.data.messages.length === 0) list.append(text("li", "No messages yet.", "muted"));
  for (const m of r.data.messages) {
    const li = text("li", m.text + " ");
    li.append(text("small", `— ${m.author}, ${new Date(m.created_at).toLocaleString()}`));
    list.append(li);
  }
}

async function loadExports() {
  const r = await getJSON("/api/exports");
  check("bucket", r.ok, r.status);
  const list = $("#exports");
  list.replaceChildren();
  if (!r.ok) return;
  for (const f of r.data.exports) {
    const li = document.createElement("li");
    const a = text("a", f.name);
    a.href = "/api/exports/" + encodeURIComponent(f.name);
    li.append(a, text("small", ` ${f.size} bytes`));
    list.append(li);
  }
}

async function loadContainer() {
  const r = await getJSON("/svc/");
  check("container", r.ok && r.data && r.data.service === "svc", r.status);
  $("#svc").textContent = r.data ? JSON.stringify(r.data, null, 2) : `HTTP ${r.status}`;
}

$("#post").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const input = $("#text");
  const r = await getJSON("/api/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: input.value }),
  });
  if (!r.ok) { alert((r.data && r.data.error) || `HTTP ${r.status}`); return; }
  input.value = "";
  loadMessages();
});

$("#export").addEventListener("click", async () => {
  const r = await getJSON("/api/exports", { method: "POST" });
  if (!r.ok) { alert((r.data && r.data.error) || `HTTP ${r.status}`); return; }
  loadExports();
});

loadInfo();
loadUser();
loadMessages();
loadExports();
loadContainer();
