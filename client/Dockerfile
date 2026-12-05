FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
RUN npm ci --no-audit --no-fund
COPY client client
COPY server/src/engines server/src/engines
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" || (echo "Set VITE_API_URL to the public API origin" >&2; exit 1)
RUN VITE_API_URL="$VITE_API_URL" npm run build --workspace client

FROM nginx:alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
