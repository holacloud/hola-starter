// POST /api/exports -> 201 {name, count}
//
// Copies every message into a JSON file of the bucket `exports`
// (${bucket.exports} is its id, written at deploy time).
var DB = "${db.main}";
var BUCKET = "${bucket.exports}";

function reply(status, data) {
  setHeader("Content-Type", "application/json; charset=utf-8");
  writeStatus(status);
  write(JSON.stringify(data));
}

var r = hola.fetch("inceptiondb", "/v1/databases/" + DB + "/collections/messages:find", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ index: "by-date", limit: -1 }),
});
if (r.error || (r.statusCode !== 200 && r.statusCode !== 204)) {
  console.error("export: read failed: " + (r.error || r.statusCode + " " + r.body));
  reply(502, { error: "could not read the messages" });
} else {
  var messages = String(r.body || "").split("\n").filter(function (l) { return l.trim() !== ""; }).map(function (l) { return JSON.parse(l); });
  var name = "messages-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  var up = hola.fetch("files", "/v1/buckets/" + BUCKET + "/files/" + name, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exported_at: new Date().toISOString(), messages: messages }, null, 2),
  });
  if (up.error || up.statusCode >= 300) {
    console.error("export: upload failed: " + (up.error || up.statusCode + " " + up.body));
    reply(502, { error: "could not write the export" });
  } else {
    console.log("export " + name + " written (" + messages.length + " messages)");
    reply(201, { name: name, count: messages.length });
  }
}
