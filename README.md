# hola-starter

A small but complete [hola.cloud](https://hola.cloud) app that uses every
service the `hola` CLI deploys, described in one file, [`hola.yaml`](hola.yaml).
Clone it, create a project, deploy. The same checkout deploys unchanged to as
many projects as you want: there are no project ids or hosts in the code.

| Service | In this repo | How it is used |
|---|---|---|
| Static site (Files + Glue) | [`public/`](public/) | `static:` uploads it to the bucket `site` and serves it at `/` |
| Lambdas | [`api/*.js`](api/) | 7 JavaScript functions under `/api/` |
| Database (InceptionDB) | `databases.main` | collection `messages` with a `map` and a `btree` index; lambdas call it with `hola.fetch("inceptiondb", ...)` |
| Bucket (Files) | `buckets: [exports]` | `POST /api/exports` writes a JSON file to it |
| Container (Run) | [`svc/`](svc/) | a Go HTTP service built from its Dockerfile, served at `/svc/` |
| Project config (Glue) | `config:` | `hola.config("WELCOME")` in lambdas, env vars in the container |
| Project secrets (Glue) | `secrets: [ADMIN_TOKEN]` | `hola.secret("ADMIN_TOKEN")` protects `DELETE /api/messages`; env var in the container |
| Project logs (InstantLogs) | `console.log(...)` | `hola logs` |
| User login (Glue project auth) | [`public/app.js`](public/app.js) | `/auth/login`, `/auth/me`, `/auth/logout`; `auth()` in lambdas |

Not included: schedules. `hola.yaml` accepts `schedules:` but the platform has
no cron yet (`hola plan` lists them as `skip`); see the comment at the end of
[`hola.yaml`](hola.yaml).

The step-by-step guide with more explanations is in the documentation:
<https://hola.cloud/docs/cli/starter/>.

## What you need

- The `hola` CLI (`hola version`). With Go 1.26 or newer:
  `go install github.com/holacloud/hola/cmd/hola@latest`.
- Docker 25 or newer, running: `hola deploy` builds the container image of
  `svc/` locally and uploads it (no registry login, no `docker push`).
- A hola.cloud account (log in at <https://console.hola.cloud>).
- Optional, for the unit tests: Node.js 20+ and Go.

## Deploy it

```sh
git clone https://github.com/holacloud/hola-starter
cd hola-starter
```

1. **Create a project** in the console (<https://console.hola.cloud>, *New
   project*). Every new project gets a free host such as
   `bright-otter.holacloud.app` and has user login enabled.
2. **Create an API key of the project**: open the project's *Projects API*
   page (<https://projects.hola.cloud>), *API Keys*, *Generate API Key*. Copy the
   key and the secret: the secret is shown only once.
3. **Log in** with that key (it is stored in `~/.config/hola/credentials.json`,
   mode 0600):

   ```sh
   hola login            # asks for the API key and the secret (--domain <domain> for another installation)
   hola whoami           # project-... on hola.cloud
   ```

4. **Store the secret** the app needs. It is never written in git: keep it in
   `.env` (git-ignored) or type it.

   ```sh
   cp .env.example .env && $EDITOR .env      # ADMIN_TOKEN=<a long random value>
   make secrets                               # = hola secrets set ADMIN_TOKEN --from-env ADMIN_TOKEN
   # or: hola secrets set ADMIN_TOKEN         # reads the value from the terminal, no echo
   hola secrets list                          # ADMIN_TOKEN present
   ```

5. **Plan and deploy**:

   ```sh
   make check            # offline: hola validate + unit tests
   hola plan             # what will be created (about 21 changes)
   hola deploy           # asks for confirmation; --yes to skip it
   hola plan             # 0 to create, 0 to update, 0 to delete
   ```

   `hola plan` and `hola deploy` print the target project first
   (`Plan for app: project-... on hola.cloud`): check it.

6. **Open it**:

   ```sh
   hola open             # https://<your host>/
   scripts/smoke.sh      # checks every service with curl
   ```

   The page has a table with one live check per service, a message board
   (database), exports (bucket), the container's answer and a *Log in* link.

## Check each service by hand

```sh
URL=$(hola open); URL=${URL%/}
curl $URL/api/info                                    # lambda + config + secret set + your user
curl -X POST -H 'Content-Type: application/json' -d '{"text":"hi"}' $URL/api/messages   # database insert
curl $URL/api/messages                                # database find (btree index, newest first)
curl -X POST $URL/api/exports                         # bucket upload
curl $URL/api/exports                                 # bucket list
curl $URL/svc/                                        # container: config, secret set, project id
curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" $URL/api/messages   # needs the secret
```

User login: open the page and click *Log in* (`/auth/login`). Glue keeps the
session on your project's host; `/auth/me` returns the user and lambdas see it
with `auth()` (messages are signed with the user's nick).

## Config and secrets

- `config:` in `hola.yaml` is **not secret** and lives in git. `hola deploy`
  stores it as the project config in Glue. Lambdas read it at run time with
  `hola.config("NAME")` (cached 30 s), containers get it as environment
  variables. Change a value, `hola plan` shows `~ config WELCOME` and the
  container redeploy, `hola deploy` applies it.
- `secrets:` lists **names only**. Values are stored by you with `hola secrets
  set NAME` (stdin or `--from-env VAR`), encrypted in Glue and write-only: no
  API returns them. `hola deploy` refuses to run while a secret has no value
  (`missing_secrets`). Lambdas read them with `hola.secret("NAME")`, containers
  get them as environment variables at their next deploy. Never print them;
  values that a lambda reads with `hola.secret()` are redacted as `[secret]` in
  its logs.

## Logs

```sh
hola logs                      # last 100 events of the project
hola logs -f                   # follow
hola logs --source lambda      # console.log/console.error of the lambdas
hola logs --source run         # output of the container
hola logs --source glue        # access log of the project's hosts
```

## Deploy the same repo to a second project

Create another project and API key (steps 1 and 2), then:

```sh
hola login                     # the key of the second project (now the default)
hola secrets set ADMIN_TOKEN   # secrets are per project
hola deploy
hola open                      # another host, another database, bucket and container
```

`hola login` keeps the keys of every project. `HOLA_PROJECT_ID` picks one
without logging in again:

```sh
HOLA_PROJECT_ID=project-<first> hola plan
HOLA_PROJECT_ID=project-<second> hola logs -f
```

In CI, use environment variables instead of `hola login`:
`HOLA_API_KEY=... HOLA_API_SECRET=... hola deploy --yes`.

To give a project a fixed name in `hola.yaml` (for example `prod` and
`staging` with their ids), add environments in your fork:

```yaml
environments:
  app: {}
  prod:    { project_id: project-... }
  staging: { project_id: project-..., domain: fulldump.net }
```

and deploy with `hola deploy --env prod`. With a `project_id`, a key of another
project fails with `project_mismatch`.

## Local development: `hola dev`

`hola dev` runs a private hola.cloud on 127.0.0.1 (Glue, InceptionDB,
InstantLogs, Lambdas, Files), deploys this repo to it and redeploys when you
save a file.

```sh
HOLA_SRC=<checkout of the platform> hola dev install   # once: builds the platform binaries
hola dev                                               # http://hola-starter.localhost:18000/
# in another terminal:
hola secrets set ADMIN_TOKEN --env dev
hola deploy --env dev          # (or save any file) to deploy with the secret
hola logs --env dev -f
NO_CONTAINER=1 scripts/smoke.sh http://hola-starter.localhost:18000/
```

- `hola dev` does not run containers: `svc` is listed as `skip` and `/svc/`
  answers 404 locally. Everything else works.
- *Log in* uses the development login (`/auth/fake-login`, user `local`).
- State lives in `.hola/dev/` (git-ignored); `make clean` resets it.

## Tests

```sh
make check     # hola validate, lambda tests (node --test tests/), container tests (go test), no .env in git
make test      # only the unit tests
```

The lambda tests run each `api/*.js` script with Node against a small stand-in
of the lambda runtime ([`tests/harness.js`](tests/harness.js)): request and
response globals, `hola.config/secret`, and an in-memory database and bucket
behind `hola.fetch`.

## Project layout

```
hola.yaml            the whole project as code
public/              static site (index.html, app.js, style.css)
api/                 lambdas, one file each (see the header of every file)
svc/                 the container: main.go, Dockerfile, tests
tests/               unit tests of the lambdas (node --test)
scripts/check.sh     offline checks (make check)
scripts/smoke.sh     end-to-end checks of a deployed project
scripts/teardown.yaml   an empty project, to delete what the starter created
.env.example         the secrets the app needs (copy to .env, never commit it)
AGENTS.md            notes for AI coding agents
```

## Clean up

1. Delete what the starter created (lambdas, database, config, secrets, the
   empty bucket) and stop the container. **`--prune` deletes everything of the
   project that is not in the file**: use it only on a project made for the
   starter, and read the plan first.

   ```sh
   hola plan   -m scripts/teardown.yaml --prune
   hola deploy -m scripts/teardown.yaml --prune
   ```

   The bucket `site` keeps its files (hola only deletes empty buckets) and the
   container image stays in the registry.
2. Delete the project in the console. Its host stops answering at once.
3. `hola logout --project-id project-...` forgets its key.

## Troubleshooting

| Error | Fix |
|---|---|
| `missing_credentials` | `hola login` (or `HOLA_API_KEY`/`HOLA_API_SECRET`); for another installation, `hola login --domain <domain>` and `domain: <domain>` in the environment |
| `project_mismatch` | the key is of another project than `HOLA_PROJECT_ID`/`project_id`: `hola whoami` |
| `missing_secrets` | `hola secrets set ADMIN_TOKEN`, then deploy again |
| `docker_not_found`, `docker_failed` | start Docker (25+); the message has the docker output |
| `deploy_failed` (container) | `hola logs --source run`, fix `svc/`, deploy again |
| the page shows `failed` in a row | `hola logs --source lambda`; `hola plan` must show 0 changes |
| `/api/...` answers `404 lambda_not_found` | no lambda serves that path (typo, deleted, or not deployed yet): `hola plan` |
| `/api/...` answers `500 lambda_error` | the lambda threw an exception: `hola logs --request-id <request_id>` |
| `app_mismatch` | the project has another app: check the project and the key, or `hola deploy --replace-app <its name>` |
| `secrets_disabled` | the platform has no secrets key: tell its operator |

## License

The code of this repository is meant to be copied: use it as the start of
your own project.
