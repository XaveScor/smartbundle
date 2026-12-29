set -e
cd /app/cjs
npm --silent --prefer-offline install --save /test-lib
node ./test.js
