# syntax=docker/dockerfile:1
FROM node:24.22.1-bookworm-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build && npm prune --omit=dev

FROM node:24.22.1-bookworm-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205 AS runtime
ENV NODE_ENV=production \
    HOME=/home/hive \
    XDG_STATE_HOME=/state \
    HIVE_TV_STATE_DIR=/state/hive-tv \
    HIVE_TV_CONFIG=/state/hive-tv/server.env \
    HIVE_SERVER_HOST=0.0.0.0 \
    HIVE_SERVER_PORT=4174 \
    PLAYWRIGHT_BROWSERS_PATH=/opt/playwright
WORKDIR /app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
# Browser revision comes from the installed, lockfile-pinned Playwright package.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl ffmpeg qrencode python3 tini \
    && npx --no-install playwright install --with-deps chromium \
    && curl --fail --location --retry 3 \
      https://github.com/yt-dlp/yt-dlp/releases/download/2026.10.21/yt-dlp \
      --output /usr/local/bin/yt-dlp \
    && echo 'b7af77f686e95f7845ce8d09d21957718febb8b48b30555adb9dd2292ad7bf14  /usr/local/bin/yt-dlp' | sha256sum --check - \
    && chmod 755 /usr/local/bin/yt-dlp \
    && chmod -R a+rX /opt/playwright \
    && useradd --system --uid 99 --gid 100 --home-dir /home/hive --no-create-home --shell /usr/sbin/nologin hive \
    && install -d -o 99 -g 100 -m 700 /state/hive-tv /home/hive \
    && rm -rf /var/lib/apt/lists/* /root/.npm
COPY --from=build /app/dist ./dist
COPY server ./server
COPY scripts ./scripts
COPY src/data ./src/data
COPY src/lib/schedule.ts ./src/lib/schedule.ts
COPY src/lib/automation.ts ./src/lib/automation.ts
COPY src/lib/calendar.ts ./src/lib/calendar.ts
COPY src/lib/calendar-text.ts ./src/lib/calendar-text.ts
USER 99:100
EXPOSE 4174
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const port=process.env.HIVE_SERVER_PORT||4174; const host=process.env.HIVE_PUBLIC_ORIGIN?new URL(process.env.HIVE_PUBLIC_ORIGIN).host:'127.0.0.1:'+port; fetch('http://127.0.0.1:'+port+'/healthz',{headers:{Host:host}}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "scripts/production.mjs"]
