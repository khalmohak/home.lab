FROM node:22-bookworm-slim

# systemctl client + dbus (talks to host's systemd via mounted /var/run/dbus).
# build-essential + python3 only needed if better-sqlite3 can't find a prebuilt
# binary; it ships prebuilt for linux-x64 node 22, so this is a safety net.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      systemd dbus curl ca-certificates gnupg \
      build-essential python3 \
      postgresql-client \
      sudo zsh bash less vim nano htop iproute2 procps git \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/debian/gpg \
      | gpg --dearmor -o /etc/apt/keyrings/docker.gpg \
 && chmod a+r /etc/apt/keyrings/docker.gpg \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/debian bookworm stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
      docker-ce-cli docker-compose-plugin \
 && rm -rf /var/lib/apt/lists/*

# Create a user matching the host's UID/GID so files in the bind-mounted home
# are owned correctly when we drop privileges in the global terminal. NOPASSWD
# sudo so the user can elevate freely. HOST_USER/UID/GID come from .env via
# docker-compose build args.
ARG HOST_USER=mohak
ARG HOST_UID=1000
ARG HOST_GID=1000
# The base image ships with a `node` user/group at uid 1000 — drop it so the
# host user (typically also uid 1000) can take that slot. The container still
# runs as root, so node doesn't need its own login user.
RUN userdel -r node 2>/dev/null || true \
 && groupdel node 2>/dev/null || true \
 && groupadd -g ${HOST_GID} ${HOST_USER} \
 && useradd  -m -u ${HOST_UID} -g ${HOST_GID} -s /bin/zsh ${HOST_USER} \
 && echo "${HOST_USER} ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/${HOST_USER} \
 && chmod 0440 /etc/sudoers.d/${HOST_USER}

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src

ENV NODE_ENV=production
ENV PORT=3737
ENV DB_PATH=/data/homelab.db
EXPOSE 3737
CMD ["node", "src/server.js"]
