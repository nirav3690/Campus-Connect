FROM node:24-alpine

WORKDIR /app

COPY package.json server.cjs index.html styles.css campus.css ./
COPY assets ./assets
COPY data ./data
COPY frontend ./frontend
COPY server ./server

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8137 \
    DATA_DIR=/data \
    TRUST_PROXY=1

RUN mkdir -p /data && chown -R node:node /app /data

USER node
EXPOSE 8137
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8137) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.cjs"]

