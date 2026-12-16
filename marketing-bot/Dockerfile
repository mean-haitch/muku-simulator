FROM node:22-bookworm-slim
# 릴스: ffmpeg(소리, 인코딩), chromium(화면 렌더링), python(가사 음성 인식)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg chromium python3 python3-venv ca-certificates fonts-noto-cjk \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY tools/requirements.txt tools/
RUN python3 -m venv .venv && .venv/bin/pip install --no-cache-dir -r tools/requirements.txt
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production DATA_DIR=/data HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium
VOLUME /data
EXPOSE 8080
CMD ["npm", "start"]
