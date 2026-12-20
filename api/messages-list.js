// GET /api/messages -> {messages: [...]}, newest first.
//
// The database id is written into the code at deploy time (${db.main});
// hola.fetch calls InceptionDB with this lambda's workload credential: no
// API keys in the code.
var DB = "${db.main}";

function reply(status, data) {
  setHeader("Content-Type", "application/json; charset=utf-8");
  setHeader("Cache-Control", "no-store");
  writeStatus(status);
  write(JSON.stringify(data));
}

var limit = parseInt(hola.config("MAX_MESSAGES") || "50", 10);
var r = hola.fetch("inceptiondb", "/v1/databases/" + DB + "/collections/messages:find", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ index: "by-date", reverse: true, limit: limit }),
});

if (r.error || (r.statusCode !== 200 && r.statusCode !== 204)) {
  console.error("list failed: " + (r.error || r.statusCode + " " + r.body));
  reply(502, { error: "could not read the messages" });
} else {
  var messages = [];
  String(r.body || "").split("\n").forEach(function (line) {
    if (line.trim() === "") return;
    var m = JSON.parse(line);
    messages.push({ id: m.id, text: m.text, author: m.author, created_at: m.created_at });
  });
  reply(200, { messages: messages });
}
