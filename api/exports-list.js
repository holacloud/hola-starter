// GET /api/exports -> {exports: [{name, size, created}]}, newest first.
var BUCKET = "${bucket.exports}";

function reply(status, data) {
  setHeader("Content-Type", "application/json; charset=utf-8");
  setHeader("Cache-Control", "no-store");
  writeStatus(status);
  write(JSON.stringify(data));
}

var r = hola.fetch("files", "/v1/buckets/" + BUCKET + "/list/", { method: "GET" });
if (r.error || r.statusCode >= 300) {
  console.error("exports list failed: " + (r.error || r.statusCode + " " + r.body));
  reply(502, { error: "could not list the exports" });
} else {
  var files = JSON.parse(r.body || "[]") || [];
  var out = files.map(function (f) {
    return { name: f.name, size: f.size, created: new Date(f.created_timestamp / 1e6).toISOString() };
  });
  out.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
  reply(200, { exports: out });
}
