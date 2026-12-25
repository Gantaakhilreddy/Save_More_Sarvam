FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
COPY server ./server
COPY scripts ./scripts
COPY migrations ./migrations
COPY public ./public
COPY .grok/app-env.json ./.grok/app-env.json
COPY vite.config.ts tsconfig.json ./
ENV LIFEOS_NITRO_PRESET=node-server
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY --from=build /app/.output ./.output
EXPOSE 8080
CMD ["node", ".output/server/index.mjs"]
