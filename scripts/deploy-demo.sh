#!/usr/bin/env bash
set -euo pipefail

commit=${1:?Pass the full Git commit SHA}
[[ "$commit" =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid commit SHA' >&2; exit 1; }
root="$HOME/hon-viet"
[[ -f "$root/shared/.env" ]] || { echo 'Missing hon-viet/shared/.env' >&2; exit 1; }
mkdir -p -- "$root/releases" "$root/shared/uploads" "$root/shared/backups"
exec 9>"$root/deploy.lock"
flock -n 9 || { echo 'Another deployment is running' >&2; exit 1; }

release=$(mktemp -d "$root/releases/$commit.XXXXXX")
tar -xzf - -C "$release"
ln -s -- "$root/shared/.env" "$release/.env"
(cd "$release" && npm ci --omit=dev)

previous=$(readlink "$root/current" || true)
activate() {
  ln -s -- "$1" "$release/current-link"
  mv -Tf -- "$release/current-link" "$root/current"
}
healthy() {
  for attempt in {1..25}; do
    if curl --fail --silent --max-time 2 http://127.0.0.1:3001/api/health >/dev/null &&
      curl --fail --silent --max-time 2 http://127.0.0.1:3001/ >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# Online backup includes data already committed to SQLite's WAL.
if [[ -f "$root/shared/bookstore.sqlite" ]]; then
  node --input-type=module -e '
    import { DatabaseSync, backup } from "node:sqlite";
    const db = new DatabaseSync(process.argv[1], { readOnly: true });
    try { await backup(db, process.argv[2]); } finally { db.close(); }
  ' "$root/shared/bookstore.sqlite" "$root/shared/backups/$(basename "$release").sqlite"
fi

systemctl --user stop hon-viet.service
activate "$release"
if systemctl --user start hon-viet.service && healthy; then
  echo "Deployed $commit"
else
  echo "New release failed its health checks. Inspect journalctl --user -u hon-viet." >&2
  systemctl --user stop hon-viet.service
  if [[ -n "$previous" ]]; then
    activate "$previous"
    systemctl --user start hon-viet.service
    healthy || echo 'Previous release also failed its health checks.' >&2
  fi
  exit 1
fi
