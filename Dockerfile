FROM node:24-bookworm-slim

WORKDIR /app
COPY --chown=node:node server.mjs app.mjs time.mjs ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node public ./public
RUN mkdir /data && chown node:node /data

USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server.mjs"]
