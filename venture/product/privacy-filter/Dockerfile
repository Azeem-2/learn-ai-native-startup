# The weights are built into the image, so a cold start never downloads them and the container needs no internet.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY download.ts ./
RUN node download.ts

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/models ./models
COPY package.json decode.ts detect.ts server.ts ./
USER node
EXPOSE 8080
CMD ["node", "server.ts"]
