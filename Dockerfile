FROM oven/bun:1-debian AS base
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

COPY tsconfig.json ./
COPY migrations ./migrations
COPY src ./src

# Pastikan direktori data & uploads dapat diakses oleh non-root user bun
RUN mkdir -p /app/data /app/uploads && chown -R bun:bun /app

USER bun
EXPOSE 3000

CMD ["bun", "run", "src/index.ts"]
