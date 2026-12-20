// GET /api/exports/{name} -> the JSON file stored in the bucket.
var BUCKET = "${bucket.exports}";
var name = param("name");

if (!/^messages-[0-9TZ-]+\.json$/.test(name)) {
  writeStatus(400);
  write("invalid name");
} else {
  var r = hola.fetch("files", "/v1/buckets/" + BUCKET + "/files/" + name, { method: "GET" });
  if (r.error || r.statusCode >= 300) {
    writeStatus(r.statusCode === 404 ? 404 : 502);
    write(r.statusCode === 404 ? "not found" : "could not read the export");
  } else {
    setHeader("Content-Type", "application/json; charset=utf-8");
    write(r.body);
  }
}
