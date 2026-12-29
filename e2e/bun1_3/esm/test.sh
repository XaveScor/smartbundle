set -e
cd /app/esm
bun --silent install
bun ./test.js
