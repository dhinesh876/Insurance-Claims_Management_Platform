FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
RUN npm ci --workspace server --include-workspace-root --no-audit --no-fund
COPY --chown=node:node server server
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace", "server"]
