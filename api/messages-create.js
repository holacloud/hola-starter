// POST /api/messages {"text": "..."} -> 201 {id, text, author, created_at}
//
// Logged-in users (Glue project login, /auth/login) sign with their nick;
// everybody else posts as "anonymous". auth() is the caller Glue verified.
var DB = "${db.main}";

function reply(status, data) {
  setHeader("Content-Type", "application/json; charset=utf-8");
  writeStatus(status);
  write(JSON.stringify(data));
}

var input;
try { input = JSON.parse(body() || "{}"); } catch (e) { input = null; }
var text = input && typeof input.text === "string" ? input.text.trim() : "";

if (text === "" || text.length > 280) {
  reply(400, { error: "text is required (at most 280 characters)" });
} else {
  var who = auth();
  var msg = {
    id: uuid(),
    text: text,
    author: who && who.kind === "user" ? (who.user.nick || who.user.id) : "anonymous",
    created_at: new Date().toISOString(),
  };
  var r = hola.fetch("inceptiondb", "/v1/databases/" + DB + "/collections/messages:insert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(msg),
  });
  if (r.error || r.statusCode >= 300) {
    console.error("insert failed: " + (r.error || r.statusCode + " " + r.body));
    reply(502, { error: "could not save the message" });
  } else {
    console.log("message " + msg.id + " created by " + msg.author);
    reply(201, msg);
  }
}
