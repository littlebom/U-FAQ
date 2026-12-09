#!/bin/sh
# Starts the development services without Docker, on the same ports docker-compose.yml publishes:
# Redis 6380 (its own instance: other projects share the default 6379) and Mailpit SMTP 1026 / UI 8026.
# PostgreSQL is the machine's own server on 5432 (with pgvector); see README "Requirements" and "Ports in development".
# Safe to run again: a service that already answers is left alone.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)/.local-services"
mkdir -p "$DIR"

if redis-cli -h 127.0.0.1 -p 6380 ping >/dev/null 2>&1; then
  echo "redis: already running on 6380"
else
  redis-server --port 6380 --bind 127.0.0.1 --save "" --appendonly no --maxmemory-policy noeviction \
    --daemonize yes --dir "$DIR" --logfile "$DIR/redis.log" --pidfile "$DIR/redis.pid"
  echo "redis: started on 6380"
fi

if curl -fsS http://127.0.0.1:8026/api/v1/info >/dev/null 2>&1; then
  echo "mailpit: already running on 1026/8026"
else
  nohup mailpit --smtp 127.0.0.1:1026 --listen 127.0.0.1:8026 >"$DIR/mailpit.log" 2>&1 &
  echo $! >"$DIR/mailpit.pid"
  echo "mailpit: started on 1026/8026"
fi

if pg_isready -h localhost -p 5432 >/dev/null 2>&1; then
  echo "postgres: ready on 5432"
else
  echo "postgres: NOT reachable on localhost:5432 (start it, e.g. brew services start postgresql@17)" >&2
  exit 1
fi
