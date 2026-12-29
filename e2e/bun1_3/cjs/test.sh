set -e
cd /app/cjs
bun --silent install
bun ./test.js
