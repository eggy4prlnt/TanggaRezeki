# Tangga Rezeki by Yuyun — server room (WebSocket /ws) + situs statis dalam satu container (Ruling R42).
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 DB_PATH=/data/tangga-rezeki.db
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY index.html main.html style.css landing.css landing.js landing-sky.js ./
COPY src ./src
COPY assets ./assets
COPY server ./server
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "server/main.mjs"]
