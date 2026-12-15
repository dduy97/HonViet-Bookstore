#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

# Use an allowlist so local credentials, SQLite and uploads stay outside releases.
tar --force-local -czf "${1:-hon-viet.tar.gz}" -- \
  dist server package.json package-lock.json \
  data/banks.json data/books.json data/book-categories.json \
  data/book-subcategories.json data/book-expansion.json data/book-covers.json \
  data/book-galleries.json data/book-enrichment.json
