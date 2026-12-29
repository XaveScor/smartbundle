set -e
cd /app/esm
npm --silent --prefer-offline install --save /test-lib
node ./test.js
