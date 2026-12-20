# Shortcuts for the hola CLI. Every target works on any project: the
# environment `app` has no project id (it is the project of your API key,
# or HOLA_PROJECT_ID).
HOLA ?= hola

.PHONY: check test validate plan deploy secrets logs open dev clean
check:            ## offline checks: hola validate + unit tests
	HOLA=$(HOLA) scripts/check.sh

test:             ## unit tests only (lambdas with node, container with go)
	node --test tests/*.test.js
	cd svc && go test ./...

validate:
	$(HOLA) validate

plan:
	$(HOLA) plan

deploy:
	$(HOLA) deploy

secrets:          ## store ADMIN_TOKEN from .env (copy .env.example to .env first)
	@test -f .env || { echo "copy .env.example to .env and set ADMIN_TOKEN"; exit 1; }
	@set -a; . ./.env; set +a; $(HOLA) secrets set ADMIN_TOKEN --from-env ADMIN_TOKEN

logs:
	$(HOLA) logs -f

open:
	$(HOLA) open

dev:              ## local cloud on 127.0.0.1:18000 (needs the platform binaries)
	$(HOLA) dev

clean:            ## local state of hola dev
	rm -rf .hola/dev
