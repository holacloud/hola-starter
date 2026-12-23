"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { platform, invoke } = require("./harness");

const CONFIG = { APP_NAME: "demo", WELCOME: "hi", MAX_MESSAGES: "2" };
const SECRETS = { ADMIN_TOKEN: "admin-token-123" };
const USER = { kind: "user", user: { id: "user-1", nick: "ana", email: "ana@example.com" } };

test("info shows config, never the secret", () => {
  const p = platform();
  const r = invoke(p, "info.js", { config: CONFIG, secrets: SECRETS, auth: USER });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.app, "demo");
  assert.strictEqual(r.json.welcome, "hi");
  assert.strictEqual(r.json.admin_token_set, true);
  assert.strictEqual(r.json.environment, "test");
  assert.strictEqual(r.json.user.nick, "ana");
  assert.ok(!r.body.includes(SECRETS.ADMIN_TOKEN));
  assert.ok(!r.logs.join("\n").includes(SECRETS.ADMIN_TOKEN));
  const anon = invoke(p, "info.js", {});
  assert.strictEqual(anon.json.admin_token_set, false);
  assert.strictEqual(anon.json.user, null);
});

test("create validates and lists newest first, limited by MAX_MESSAGES", () => {
  const p = platform();
  assert.strictEqual(invoke(p, "messages-create.js", { method: "POST", body: "{}" }).status, 400);
  assert.strictEqual(invoke(p, "messages-create.js", { method: "POST", body: "nope" }).status, 400);
  assert.strictEqual(invoke(p, "messages-create.js", { method: "POST", body: JSON.stringify({ text: "x".repeat(281) }) }).status, 400);
  const a = invoke(p, "messages-create.js", { method: "POST", body: JSON.stringify({ text: "first" }), auth: USER });
  assert.strictEqual(a.status, 201);
  assert.strictEqual(a.json.author, "ana");
  p.docs[0].created_at = "2026-01-01T00:00:00.000Z";
  invoke(p, "messages-create.js", { method: "POST", body: JSON.stringify({ text: "second" }) });
  p.docs[1].created_at = "2026-01-02T00:00:00.000Z";
  invoke(p, "messages-create.js", { method: "POST", body: JSON.stringify({ text: "third" }) });
  const list = invoke(p, "messages-list.js", { config: CONFIG });
  assert.strictEqual(list.status, 200);
  assert.deepStrictEqual(list.json.messages.map((m) => m.text), ["third", "second"]);
  assert.strictEqual(list.json.messages[1].author, "anonymous");
});

test("empty database lists nothing", () => {
  const r = invoke(platform(), "messages-list.js", {});
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.json.messages, []);
});

test("clear needs the admin token", () => {
  const p = platform();
  invoke(p, "messages-create.js", { method: "POST", body: JSON.stringify({ text: "hello" }) });
  assert.strictEqual(invoke(p, "messages-clear.js", { method: "DELETE" }).status, 503);
  const wrong = invoke(p, "messages-clear.js", { method: "DELETE", secrets: SECRETS, headers: { Authorization: "Bearer nope" } });
  assert.strictEqual(wrong.status, 401);
  assert.strictEqual(p.docs.length, 1);
  const ok = invoke(p, "messages-clear.js", { method: "DELETE", secrets: SECRETS, headers: { Authorization: "Bearer " + SECRETS.ADMIN_TOKEN } });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.json.deleted, 1);
  assert.strictEqual(p.docs.length, 0);
});

test("exports go to the bucket and can be listed and read", () => {
  const p = platform();
  invoke(p, "messages-create.js", { method: "POST", body: JSON.stringify({ text: "hello" }) });
  const c = invoke(p, "exports-create.js", { method: "POST" });
  assert.strictEqual(c.status, 201);
  assert.strictEqual(c.json.count, 1);
  assert.match(c.json.name, /^messages-[0-9TZ-]+\.json$/);
  const list = invoke(p, "exports-list.js", {});
  assert.deepStrictEqual(list.json.exports.map((f) => f.name), [c.json.name]);
  const got = invoke(p, "exports-get.js", { params: { name: c.json.name } });
  assert.strictEqual(got.status, 200);
  assert.strictEqual(got.json.messages[0].text, "hello");
  assert.strictEqual(invoke(p, "exports-get.js", { params: { name: "../x" } }).status, 400);
  assert.strictEqual(invoke(p, "exports-get.js", { params: { name: "messages-2026.json" } }).status, 404);
});

test("json() and hola.db() of the runtime work in the harness", () => {
  const p = platform();
  const code = `
    var c = hola.db("main").collection("messages");
    c.insert([{ id: "1", created_at: "1" }, { id: "2", created_at: "2" }]);
    json(200, { one: c.find().length, all: c.find({ limit: -1 }).length, first: c.findOne().id });`;
  const r = invoke(p, "inline.js", { code });
  assert.equal(r.status, 200);
  assert.deepEqual({ ...r.json }, { one: 1, all: 2, first: "1" });
});
