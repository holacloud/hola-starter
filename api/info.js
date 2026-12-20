// GET /api/info -> what the app knows about its project, at run time.
//
// hola.config() reads the project config (config: in hola.yaml, stored in
// Glue); hola.secret() reads a project secret (hola secrets set). Both are
// cached 30 s and return undefined when missing. Never write a secret value
// in a response or in the logs: here we only tell whether it is set.
var user = auth() && auth().kind === "user" ? auth().user : null;

console.log("info requested by " + (user ? user.id : "anonymous"));

setHeader("Content-Type", "application/json; charset=utf-8");
setHeader("Cache-Control", "no-store");
write(JSON.stringify({
  app: hola.config("APP_NAME") || "hola starter",
  welcome: hola.config("WELCOME") || "",
  max_messages: parseInt(hola.config("MAX_MESSAGES") || "50", 10),
  admin_token_set: hola.secret("ADMIN_TOKEN") !== undefined,
  environment: "${env}",
  user: user ? { id: user.id, nick: user.nick || "", email: user.email || "" } : null,
  request_id: requestId(),
}));
