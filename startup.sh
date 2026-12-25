#!/bin/sh
set -eu
cd "$(dirname "$0")"
if node -e "fetch('http://127.0.0.1:8080/', {signal: AbortSignal.timeout(2000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"; then
  exit 0
fi
npm run dev >>"${TMPDIR:-/tmp}/lifeos-startup.log" 2>&1 &
