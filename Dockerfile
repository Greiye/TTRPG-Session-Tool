# Packaging (item 29): run the TTRPG Session Tool without installing Node on the host.
# Build:  docker build -t tavern-screen .
# Run:    docker run -d --name tavern --restart unless-stopped -p 3000:3000 -p 3443:3443 \
#           -v tavern-data:/app/data -v tavern-uploads:/app/uploads tavern-screen
# Health: docker inspect --format '{{.State.Health.Status}}' tavern   (GET /health, src/health.js)
# More:   docs/operations.md (install, upgrade, logs, rollback, backup). CI builds and smoke-tests this image.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .
RUN mkdir -p data uploads && chown -R node:node /app/data /app/uploads
USER node
EXPOSE 3000 3443
VOLUME ["/app/data", "/app/uploads"]
# The server flushes saves on SIGTERM (src/state.js), so `docker stop` loses nothing.
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=2s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
