# The server on Node. Build it from the top folder of the project:
#   docker build -f server/Dockerfile -t mobile-signal-map-server .

FROM node:26-alpine AS packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:26-alpine
# The sqlite3 command is for the operator: README.md says what to do with it.
RUN apk add --no-cache sqlite && mkdir /data && chown node /data
WORKDIR /app
COPY package.json ./
COPY --from=packages /app/node_modules/h3-js node_modules/h3-js
COPY core core
COPY networks networks
COPY server/app.js server/node.js server/countries.json server/schema.sql server/
ENV DB=/data/mobile-signal-map.sqlite HOST=0.0.0.0
VOLUME /data
USER node
CMD ["node", "server/node.js"]
