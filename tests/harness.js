// A small stand-in for the hola.cloud lambda runtime, to unit test the
// scripts of api/ with Node (node --test tests/). It implements the globals
// the scripts use (body, param, header, auth, write, hola.fetch...) and an
// in-memory InceptionDB collection and files bucket behind hola.fetch.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const PRELUDE = fs.readFileSync(path.join(__dirname, "prelude.js"), "utf8");
const ROOT = path.join(__dirname, "..");
const IDS = { "db.main": "db-test", "bucket.exports": "bucket-test", env: "test" };

// platform: shared state of one test (database documents and bucket files)
function platform() {
  return { docs: [], files: {}, calls: [] };
}

function fakeFetch(p, service, url, opts) {
  opts = opts || {};
  const method = (opts.method || "GET").toUpperCase();
  p.calls.push(method + " " + service + url);
  const ok = (body, code) => ({ status: String(code || 200), statusCode: code || 200, body: body });
  if (service === "inceptiondb") {
    if (url === "/v1/databases") return ok(JSON.stringify([{ id: IDS["db.main"], name: "main" }]));
    const m = url.match(/^\/v1\/databases\/([^/]+)\/collections\/([^:]+):(\w+)$/);
    if (!m || m[1] !== IDS["db.main"] || m[2] !== "messages") return ok("not found", 404);
    if (m[3] === "insert") { opts.body.split("\n").forEach((l) => p.docs.push(JSON.parse(l))); return ok(opts.body, 201); }
    const q = JSON.parse(opts.body || "{}");
    if (m[3] === "find") {
      let docs = p.docs.slice().sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
      if (q.reverse) docs.reverse();
      if (q.limit !== -1) docs = docs.slice(0, q.limit || 1);
      return docs.length ? ok(docs.map((d) => JSON.stringify(d)).join("\n") + "\n") : ok("", 204);
    }
    if (m[3] === "remove") {
      const removed = p.docs; p.docs = [];
      return ok(removed.map((d) => JSON.stringify(d)).join("\n") + (removed.length ? "\n" : ""));
    }
  }
  if (service === "files") {
    const prefix = "/v1/buckets/" + IDS["bucket.exports"];
    if (!url.startsWith(prefix)) return ok("bucket not found", 404);
    const rest = url.slice(prefix.length);
    if (rest.startsWith("/list/")) {
      return ok(JSON.stringify(Object.keys(p.files).map((name) => ({ name, size: p.files[name].length, created_timestamp: 1e18 }))));
    }
    const name = rest.replace(/^\/files\//, "");
    if (method === "PUT") { p.files[name] = opts.body; return ok("{}"); }
    if (method === "GET") return name in p.files ? ok(p.files[name]) : ok("not found", 404);
  }
  return { error: "unexpected call " + method + " " + service + url };
}

// invoke runs api/<file> once (or req.code, a script given as text). req: {method, body, params, headers, auth,
// config, secrets}. Returns {status, headers, body, json, logs}.
function invoke(p, file, req) {
  req = req || {};
  let code = req.code || fs.readFileSync(path.join(ROOT, "api", file), "utf8");
  code = code.replace(/\$\{(db\.[\w-]+|bucket\.[\w-]+|env)\}/g, (all, name) => {
    if (!(name in IDS)) throw new Error("unknown placeholder " + all);
    return IDS[name];
  });
  const res = { status: 200, headers: {}, body: "", logs: [] };
  let bodyRead = false;
  const lower = {};
  Object.keys(req.headers || {}).forEach((k) => { lower[k.toLowerCase()] = req.headers[k]; });
  const log = (level) => (...args) => res.logs.push(level + ": " + args.join(" "));
  const sandbox = {
    method: () => req.method || "GET",
    body: () => { if (bodyRead) return ""; bodyRead = true; return req.body || ""; },
    param: (n) => (req.params || {})[n] || "",
    query: (n) => (req.query || {})[n] || "",
    header: (n) => lower[n.toLowerCase()] || "",
    auth: () => req.auth || null,
    requestId: () => "req-test",
    uuid: () => crypto.randomUUID(),
    write: (...v) => { res.body += v.join(""); },
    writeStatus: (c) => { res.status = c; },
    setHeader: (k, v) => { res.headers[k] = v; },
    console: { log: log("log"), info: log("info"), warn: log("warn"), error: log("error"), debug: log("debug") },
    hola: {
      config: (n) => (req.config || {})[n],
      secret: (n) => (req.secrets || {})[n],
      fetch: (service, url, opts) => fakeFetch(p, service, url, opts),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(PRELUDE + "(globalThis)", sandbox, { filename: "prelude.js" });
  vm.runInContext('"use strict";\n' + code, sandbox, { filename: file });
  try { res.json = JSON.parse(res.body); } catch (e) { res.json = undefined; }
  return res;
}

module.exports = { platform, invoke, IDS };
