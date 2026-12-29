FROM node:26.11.1-alpine3.24

WORKDIR /app/smartbundle
COPY ./smartbundle ./
# Install Linux-native production dependencies, never the host node_modules.
RUN npm install --omit=dev --omit=peer --package-lock=false --no-audit --no-fund

WORKDIR /app/source
COPY ./source ./
RUN npm install --package-lock=false --no-audit --no-fund

WORKDIR /app
COPY ./test.mjs ./test.mjs

ENTRYPOINT ["node", "./test.mjs"]
