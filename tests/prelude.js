// Copy of jsprelude/prelude.js of the lambda service: json() and hola.db().
// Helpers of the lambda runtime written in JavaScript, on top of the
// globals that write the response and hola.fetch. Shared by the platform
// runtime (api) and the local runner (lambdaexec).
(function (global) {
  "use strict";

  var UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  var stringify = JSON.stringify, parse = JSON.parse;

  // json(status, data): the whole response as JSON
  global.json = function json(status, data) {
    if (typeof status !== "number" || status % 1 !== 0 || status < 200 || status > 599) {
      throw new TypeError("json(status, data): status must be an HTTP status code (200 to 599)");
    }
    var text = stringify(data === undefined ? null : data);
    setHeader("Content-Type", "application/json; charset=utf-8");
    writeStatus(status);
    if (status !== 204 && status !== 304) write(text);
  };

  function failure(what, r) {
    var e = new Error(what + ": " + (r.error || "HTTP " + r.statusCode));
    e.status = r.statusCode || 0;
    e.code = r.error ? "network_error" : "http_" + r.statusCode;
    if (r.error === "response payload too big" && r.statusCode < 300) {
      // the service did answer: only reading was cut (1 MiB)
      e.code = "response_too_big";
      e.message += /\.find$/.test(what) ? ", use a smaller limit" : ", but the change was applied";
    }
    if (!r.error) {
      try {
        var b = parse(r.body).error;
        if (b && b.code) e.code = b.code;
        if (b && b.message) e.message += " " + b.message;
        if (b && b.hint) e.message += " (" + b.hint + ")";
      } catch (ignored) {} // not a JSON error
    }
    return e;
  }

  function lines(body) { // JSONL: one document per line
    return String(body || "").split("\n")
      .filter(function (l) { return l.trim() !== ""; })
      .map(function (l) { return parse(l); });
  }

  var ids = {}; // database name -> id, for this invocation

  function databaseId(name) {
    if (UUID.test(name)) return name; // "${db.main}"
    if (Object.prototype.hasOwnProperty.call(ids, name)) return ids[name];
    var r = global.hola.fetch("inceptiondb", "/v1/databases", {});
    if (r.error || r.statusCode !== 200) throw failure("hola.db(" + stringify(name) + ")", r);
    var found = parse(r.body).filter(function (d) { return d.name === name; });
    if (found.length === 0) {
      var e = new Error("hola.db: the project has no database named " + stringify(name) + " (databases: in hola.yaml)");
      e.code = "database_not_found";
      e.status = 404;
      throw e;
    }
    return (ids[name] = found[0].id);
  }

  function Collection(db, name) { this._db = db; this.name = name; }

  Collection.prototype._call = function (action, body, type) {
    var r = global.hola.fetch("inceptiondb",
      "/v1/databases/" + encodeURIComponent(databaseId(this._db)) + "/collections/" + encodeURIComponent(this.name) + ":" + action,
      { method: "POST", headers: { "Content-Type": type || "application/json" }, body: body });
    if (r.error || r.statusCode < 200 || r.statusCode > 299) {
      throw failure("hola.db " + this.name + "." + action, r);
    }
    return lines(r.body);
  };

  function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

  function query(fn, q) {
    if (!isObject(q)) throw new TypeError(fn + " needs a query object, for example {filter: {id: \"1\"}, limit: 20}");
    return q;
  }

  // insert(doc) returns the stored document, insert([docs]) an array
  Collection.prototype.insert = function (docs) {
    var many = Array.isArray(docs), list = many ? docs : [docs];
    if (!list.every(isObject)) throw new TypeError("insert needs a document or an array of documents");
    if (list.length === 0) return [];
    var out = this._call("insert", list.map(function (d) { return stringify(d); }).join("\n"), "application/x-ndjson");
    return many ? out : out[0];
  };

  // find({index, filter, reverse, skip, limit...}): an array, [] when
  // nothing matches. limit is 20 unless given (the HTTP API uses 1).
  Collection.prototype.find = function (q) {
    q = Object.assign({ limit: 20 }, q === undefined ? {} : query("find", q));
    return this._call("find", stringify(q));
  };

  // findOne(query): the first document, or null
  Collection.prototype.findOne = function (q) {
    q = Object.assign({}, q === undefined ? {} : query("findOne", q), { limit: 1 });
    var out = this._call("find", stringify(q));
    return out.length ? out[0] : null;
  };

  // patch({filter, patch, limit}) and remove({filter, limit}) return the
  // documents changed. As in the HTTP API, limit is 1 unless given.
  Collection.prototype.patch = function (q) {
    if (!isObject(query("patch", q).patch)) throw new TypeError("patch needs {filter: {...}, patch: {...}}");
    return this._call("patch", stringify(q));
  };
  Collection.prototype.remove = function (q) {
    return this._call("remove", stringify(query("remove", q)));
  };

  // hola.db(database).collection(name): database is a name of hola.yaml
  // ("main") or an id ("${db.main}")
  global.hola.db = function db(database) {
    if (typeof database !== "string" || database === "") throw new TypeError("hola.db needs a database name");
    return {
      id: function () { return databaseId(database); },
      collection: function (name) {
        if (typeof name !== "string" || name === "") throw new TypeError("collection needs a name");
        return new Collection(database, name);
      },
    };
  };
})
