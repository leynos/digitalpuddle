FROM ghcr.io/k3d-io/k3d@sha256:0a9d521e3d14b740e2f407ef549db6a252ac37ac0f331e3dc39657859424d969 AS engine
FROM docker.io/oven/bun@sha256:ec06c3b6cea04192ae6770c434f668ca41d343ad19fa6472216c7b48be39c598
COPY --from=engine /bin/k3d /usr/local/bin/k3d
WORKDIR /app
COPY package.json bun.lock ./
COPY patches ./patches
RUN bun install --frozen-lockfile
COPY src ./src
ENTRYPOINT ["bun", "src/server.ts"]
