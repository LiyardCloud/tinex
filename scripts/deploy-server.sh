#!/usr/bin/env bash
# Deploy the Tinex API server to the VPS over SSH (no CI).
#
#   scripts/deploy-server.sh            build, upload a release, switch, restart, check /health; roll back on failure
#   scripts/deploy-server.sh --setup    one-time: user, dirs, env file, systemd units, nginx vhost, TLS certificate
#   scripts/deploy-server.sh --status   service state, current release, /health and /ready, last backup
#   scripts/deploy-server.sh --backup   run the nightly backup now (skips if today's exists) and show its log
#
# Env: TINEX_DEPLOY_HOST (default root@ssh.liyard.cloud).
# The service-account key is never uploaded by this script: put it on the server yourself at
# /etc/tinex-server/service-account.json (root:tinex-server, 640).
set -euo pipefail

HOST="${TINEX_DEPLOY_HOST:-root@ssh.liyard.cloud}"
DOMAIN="api.tinex.liyard.cloud"
BASE="/opt/tinex-server"
PORT=8790
KEEP=3
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST")

say() { printf '\033[1m%s\033[0m\n' "$*"; }

setup() {
  say "Setup on $HOST"
  scp -q "$ROOT/server/deploy/tinex-server.service" "$ROOT/server/deploy/tinex-backup.service" "$ROOT/server/deploy/tinex-backup.timer" \
    "$ROOT/server/deploy/nginx.conf" "$ROOT/server/deploy/nginx-http.conf" \
    "$ROOT/server/deploy/env.example" "$HOST:/tmp/"
  "${SSH[@]}" DOMAIN="$DOMAIN" BASE="$BASE" bash -s <<'REMOTE'
set -euo pipefail
id tinex-server >/dev/null 2>&1 || useradd --system --home-dir "$BASE" --shell /usr/sbin/nologin tinex-server
mkdir -p "$BASE/releases" /etc/tinex-server
chown root:root "$BASE" "$BASE/releases"
chmod 755 "$BASE" "$BASE/releases"
chown root:tinex-server /etc/tinex-server
chmod 750 /etc/tinex-server
if [ ! -f /etc/tinex-server/env ]; then
  install -o root -g tinex-server -m 640 /tmp/env.example /etc/tinex-server/env
  echo "created /etc/tinex-server/env"
fi
install -o root -g root -m 644 /tmp/tinex-server.service /etc/systemd/system/tinex-server.service
# Nightly backup (TNX-117): only tinex-server reads it.
install -d -o tinex-server -g tinex-server -m 700 /var/backups/tinex
install -o root -g root -m 644 /tmp/tinex-backup.service /etc/systemd/system/tinex-backup.service
install -o root -g root -m 644 /tmp/tinex-backup.timer /etc/systemd/system/tinex-backup.timer
systemctl daemon-reload
systemctl enable tinex-server >/dev/null
systemctl enable --now tinex-backup.timer >/dev/null

if [ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  install -m 644 /tmp/nginx.conf "/etc/nginx/sites-available/$DOMAIN"
else
  install -m 644 /tmp/nginx-http.conf "/etc/nginx/sites-available/$DOMAIN"
fi
ln -sfn "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
nginx -t -q && systemctl reload nginx

if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  if getent hosts "$DOMAIN" >/dev/null; then
    certbot certonly --webroot -w /var/www/certbot -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring
    install -m 644 /tmp/nginx.conf "/etc/nginx/sites-available/$DOMAIN"
    nginx -t -q && systemctl reload nginx
    echo "TLS certificate issued for $DOMAIN"
  else
    echo "DNS for $DOMAIN does not resolve yet: HTTP-only vhost installed; run --setup again after adding the record."
  fi
fi
hook=/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
if [ ! -f "$hook" ]; then
  mkdir -p "$(dirname "$hook")"
  printf '#!/bin/sh\n# Reload nginx so renewed webroot certificates are served.\nsystemctl reload nginx\n' > "$hook"
  chmod 755 "$hook"
fi
rm -f /tmp/tinex-server.service /tmp/tinex-backup.service /tmp/tinex-backup.timer /tmp/nginx.conf /tmp/nginx-http.conf /tmp/env.example
[ -f /etc/tinex-server/service-account.json ] && echo "key: present" || echo "key: MISSING — put it at /etc/tinex-server/service-account.json (root:tinex-server 640)"
REMOTE
}

status() {
  "${SSH[@]}" PORT="$PORT" BASE="$BASE" bash -s <<'REMOTE'
echo "service: $(systemctl is-active tinex-server)"
echo "release: $(readlink "$BASE/current" 2>/dev/null || echo none)"
echo "health:  $(curl -s -m 5 "http://127.0.0.1:$PORT/health" || echo down)"
echo "ready:   $(curl -s -m 10 "http://127.0.0.1:$PORT/ready" || echo down)"
echo "backup:  timer $(systemctl is-active tinex-backup.timer 2>/dev/null), last run $(systemctl show tinex-backup -p Result --value 2>/dev/null), next $(systemctl show tinex-backup.timer -p NextElapseUSecRealtime --value 2>/dev/null)"
echo "latest:  $(ls -1 /var/backups/tinex/daily 2>/dev/null | tail -n 1 || echo none)"
REMOTE
}

backup() {
  "${SSH[@]}" bash -s <<'REMOTE'
systemctl start tinex-backup || true
journalctl -u tinex-backup -n 5 --no-pager -o cat
ls -la /var/backups/tinex/daily 2>/dev/null | tail -n 5
REMOTE
}

deploy() {
  say "Build"
  (cd "$ROOT" && node scripts/build-server.mjs)
  local commit release
  commit="$(node -p "require('$ROOT/server/dist/release.json').commit")"
  release="$(date -u +%Y%m%d%H%M%S)-$commit"

  say "Upload $release to $HOST"
  "${SSH[@]}" "test -d $BASE/releases" || { echo "Run --setup first"; exit 1; }
  rsync -a --delete -e "ssh -o BatchMode=yes" "$ROOT/server/dist/" "$HOST:$BASE/releases/$release/"

  say "Install, switch, restart"
  "${SSH[@]}" BASE="$BASE" RELEASE="$release" COMMIT="$commit" PORT="$PORT" KEEP="$KEEP" bash -s <<'REMOTE'
set -euo pipefail
cd "$BASE/releases/$RELEASE"
npm ci --omit=dev --no-audit --no-fund --loglevel=error >/dev/null
chown -R root:root "$BASE/releases/$RELEASE"
chmod -R go-w "$BASE/releases/$RELEASE"
previous="$(readlink "$BASE/current" 2>/dev/null || true)"
ln -sfn "$BASE/releases/$RELEASE" "$BASE/current.new" && mv -T "$BASE/current.new" "$BASE/current"
systemctl restart tinex-server

ok=""
for _ in $(seq 1 20); do
  sleep 1
  body="$(curl -s -m 3 "http://127.0.0.1:$PORT/health" || true)"
  if printf '%s' "$body" | grep -q "\"commit\":\"$COMMIT\""; then ok=1; break; fi
done
if [ -z "$ok" ]; then
  echo "Health check failed for $RELEASE"
  journalctl -u tinex-server -n 30 --no-pager || true
  if [ -n "$previous" ]; then
    ln -sfn "$previous" "$BASE/current.new" && mv -T "$BASE/current.new" "$BASE/current"
    systemctl restart tinex-server
    echo "Rolled back to $previous"
  fi
  exit 1
fi
echo "health: $body"
echo "ready:  $(curl -s -m 10 "http://127.0.0.1:$PORT/ready" || true)"
ls -1dt "$BASE"/releases/*/ | tail -n +"$((KEEP + 1))" | xargs -r rm -rf
REMOTE
  say "Deployed $release"
}

case "${1:-}" in
  --setup) setup ;;
  --status) status ;;
  --backup) backup ;;
  "") deploy ;;
  *) echo "Usage: $0 [--setup|--status|--backup]"; exit 2 ;;
esac
