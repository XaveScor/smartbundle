set -e
cd /app/esm
deno install --quiet
deno run --allow-read ./test.js
