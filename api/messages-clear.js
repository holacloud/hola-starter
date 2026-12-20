// DELETE /api/messages  (Authorization: Bearer <ADMIN_TOKEN>) -> {deleted}
//
// The admin token is a project secret: `hola secrets set ADMIN_TOKEN`.
var DB = "${db.main}";

function reply(status, data) {
  setHeader("Content-Type", "application/json; charset=utf-8");
  writeStatus(status);
  write(JSON.stringify(data));
}

var token = hola.secret("ADMIN_TOKEN");
if (token === undefined || token === "") {
  reply(503, { error: "ADMIN_TOKEN is not set: hola secrets set ADMIN_TOKEN" });
} else if (header("Authorization") !== "Bearer " + token) {
  console.warn("clear refused: wrong admin token");
  reply(401, { error: "wrong admin token" });
} else {
  var r = hola.fetch("inceptiondb", "/v1/databases/" + DB + "/collections/messages:remove", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filter: {}, limit: -1 }),
  });
  if (r.error || r.statusCode >= 300) {
    console.error("clear failed: " + (r.error || r.statusCode + " " + r.body));
    reply(502, { error: "could not delete the messages" });
  } else {
    var n = String(r.body || "").split("\n").filter(function (l) { return l.trim() !== ""; }).length;
    console.log("messages cleared: " + n);
    reply(200, { deleted: n });
  }
}
