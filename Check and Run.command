#!/bin/bash
# Double-click in Finder: installs packages, runs the type check, tests and build, then starts the
# game at http://127.0.0.1:47321. Everything is also written to check-log.txt for Claude to read.
cd "$(dirname "$0")" || exit 1
LOG="check-log.txt"
: > "$LOG"
step() {
  echo "" | tee -a "$LOG"
  echo "=== $1 ===" | tee -a "$LOG"
  shift
  "$@" 2>&1 | tee -a "$LOG"
  local code=${PIPESTATUS[0]}
  echo "--- exit code $code ---" | tee -a "$LOG"
  return $code
}
date | tee -a "$LOG"
echo "node $(node -v 2>&1), npm $(npm -v 2>&1)" | tee -a "$LOG"
ok=1
step "npm install" npm install --no-audit --no-fund || ok=0
[ $ok = 1 ] && { step "type check" npx tsc --noEmit || ok=0; }
[ $ok = 1 ] && { step "tests" npm test || ok=0; }
[ $ok = 1 ] && { step "build" npm run build || ok=0; }
if [ $ok = 1 ]; then
  echo "" | tee -a "$LOG"
  echo "ALL CHECKS PASSED. Starting the game; this window keeps it running (close it to stop)." | tee -a "$LOG"
  (sleep 3; open "http://127.0.0.1:47321") &
  npm run dev
else
  echo "" | tee -a "$LOG"
  echo "SOMETHING FAILED (see above). Tell Claude: it can read check-log.txt." | tee -a "$LOG"
  read -r -p "Press Return to close this window."
fi
