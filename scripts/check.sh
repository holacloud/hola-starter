#!/usr/bin/env bash
# Offline checks: the manifest and the unit tests. No platform needed.
#   scripts/check.sh            (or: make check)
# HOLA=<path of hola> picks another hola binary.
set -euo pipefail
cd "$(dirname "$0")/.."
HOLA=${HOLA:-hola}

step() { printf '\n== %s\n' "$*"; }

step "hola validate"
if command -v "$HOLA" >/dev/null 2>&1; then
  "$HOLA" validate
else
  echo "hola not found: install it (see README) or set HOLA=<path>" >&2
  exit 1
fi

step "lambda tests (node --test)"
if command -v node >/dev/null 2>&1; then
  node --test tests/*.test.js
else
  echo "skipped: node is not installed"
fi

step "container tests (go test)"
if command -v go >/dev/null 2>&1; then
  (cd svc && go vet ./... && go test ./...)
else
  echo "skipped: go is not installed"
fi

step "no secrets in the repository"
if git ls-files --error-unmatch .env >/dev/null 2>&1; then
  echo ".env is tracked by git: remove it (git rm --cached .env)" >&2
  exit 1
fi
echo ok
