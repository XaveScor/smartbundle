set -e
cd /app/cjs
deno install --quiet
deno run --allow-read ./test.js
