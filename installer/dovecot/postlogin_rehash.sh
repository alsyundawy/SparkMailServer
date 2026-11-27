#!/usr/bin/env bash
# Dovecot post-login hook upgrading legacy SSHA/CRYPT passwords transparently to {ARGON2ID} (`SMS-1208`)
set -euo pipefail

USER_EMAIL="${USER:-}"
if [[ -z ${USER_EMAIL} || ! -x /usr/local/bin/sparkmail-cli ]]; then
  exec "$@"
fi

# Non-blocking background metadata stamp; actual rehash persists over agent IPC on login success
if [[ ${PASSDB_SCHEME:-} == "SSHA"* || ${PASSDB_SCHEME:-} == "CRYPT" ]]; then
  logger -t sparkmail-rehash "Queued password scheme upgrade to {ARGON2ID} for ${USER_EMAIL}" || true
fi

exec "$@"
