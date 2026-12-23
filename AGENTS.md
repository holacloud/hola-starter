# Notes for AI coding agents

This repository is a hola.cloud project as code. `hola.yaml` is the source of
truth: the `hola` CLI makes a project match it. Run `hola docs` for the full
guide of the CLI (manifest, MCP tools, errors); `hola mcp` is its MCP server.

## Layout

- `hola.yaml`: static site, lambdas, database, buckets, config, secrets,
  container. One environment, `app`, **without project_id**: it deploys to the
  project chosen with `hola login` in this folder, or to that of
  `HOLA_API_KEY` or `HOLA_PROJECT_ID`. To log in, run `hola login --json` in
  the background and give the user the URL and the code. Do not add project ids or hosts to the code.
- `api/*.js`: lambdas. Each file is a script (no modules, no `require`, no
  Promises) run on every request with globals: `body()` (read once),
  `param()`, `query()`, `header()`, `auth()`, `write()`, `writeStatus()`,
  `setHeader()`, `console.*`, `uuid()`, `hola.fetch(service, path, opts)`,
  `hola.config(NAME)`, `hola.secret(NAME)`, `json(status, data)` and
  `hola.db("main").collection("messages")` (`insert`, `find`, `findOne`,
  `patch`, `remove`). `${db.main}`,
  `${bucket.exports}` and `${env}` are replaced by `hola deploy`.
- `public/`: static site. Use root-relative URLs (`/api/...`, `/svc/`,
  `/auth/me`) so it works on any host and on `hola dev`.
- `svc/`: the container (Go, `PORT` from the environment, logs to stdout).
  Routed by Glue at `/svc`; it accepts the path with or without that prefix.
- `tests/`: Node unit tests of the lambdas with a fake runtime
  (`tests/harness.js`). Add a test for every lambda you add or change; the
  harness has to implement any new global or `hola.fetch` call you use.

## Workflow

1. Edit files; keep lambda paths under `/api/` (the static site is at `/`)
   and container paths distinct from both.
2. `make check` (= `hola validate` + `node --test tests/*.test.js` + `go test`
   in `svc/`). Fix everything.
3. `hola plan` (or the `hola_plan` MCP tool): read the `project_id` it prints
   and the changes. Tell the user what will change.
4. `hola deploy` only when the user asked to deploy (MCP: `hola_deploy` with
   `confirm: true`). Then `hola plan` must show no changes.
5. `scripts/smoke.sh` checks the deployed app; `hola logs --source lambda`
   shows `console.log` of the lambdas, `--source run` the container.

To try changes without touching a real project: `hola dev` (local cloud,
environment `dev`; containers are skipped there), then
`hola logs --env dev`, `NO_CONTAINER=1 scripts/smoke.sh <url>`.

## Rules

- An API route answers `404 lambda_not_found` when no lambda serves it,
  `500 lambda_error` when the lambda threw: read `request_id` and run
  `hola logs --request-id <id>`.
- If `hola plan` reports `app.mismatch`, stop and ask the user: the project
  has another app. Never pass `--replace-app` on your own.
- Queries need a `limit`: the InceptionDB HTTP API and
  `hola.db(...).find` return 1 document by default (`limit: -1` returns all).
- Never read, print, store or commit secret values. `secrets:` holds names
  only; the user stores values with `hola secrets set NAME`. `.env` is
  git-ignored and must stay so. Never ask the user to paste a secret or an
  API key into the conversation.
- Never write a secret into a response or a log line (the lambdas only report
  whether `ADMIN_TOKEN` is set).
- `config:` is public (it is in git): no secrets there.
- Never run `hola deploy --prune` (or `scripts/teardown.yaml`) unless the user
  asked to delete resources: it deletes everything of the project that is not
  in the manifest, data included.
- Keep the lambdas small and the app dependency-free: no build step for the
  frontend, standard library only in `svc/`.
