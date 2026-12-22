#!/usr/bin/env bash
# Load the chat path with simulated users and a scripted model.
#
#   CHAT_GEOLANG_IMAGE=... CHAT_SIBYL_IMAGE=... loadtest/chat.sh             # 1 5 10 25 50 users
#   CHAT_GEOLANG_IMAGE=... CHAT_SIBYL_IMAGE=... loadtest/chat.sh 5 10
#
# Starts its own stack with throwaway secrets and removes it at the end.
# Results land in loadtest/out/chat/$CHAT_LABEL/.
set -euo pipefail
cd "$(dirname "$0")"

USER_COUNTS=("$@")
if [ ${#USER_COUNTS[@]} -eq 0 ]; then
  USER_COUNTS=(1 5 10 25 50)
fi
LABEL="${CHAT_LABEL:-latest}"
OUT="out/chat/$LABEL"
mkdir -p "$OUT"

PLATFORM_JWT_SECRET="$(openssl rand -hex 32)"
GEOLANG_EXECUTOR_SECRET="$(openssl rand -hex 32)"
CHAT_USER="$(id -u):$(id -g)"
export PLATFORM_JWT_SECRET GEOLANG_EXECUTOR_SECRET CHAT_USER

stack() {
  docker compose --progress quiet -f chat/compose.yml "$@"
}

sampler=""
clean_up() {
  [ -z "$sampler" ] || kill "$sampler" 2>/dev/null || true
  stack logs --no-color --timestamps > "$OUT/stack.log" 2>&1 || true
  stack --profile users down --volumes --timeout 5
}
trap clean_up EXIT

sample_containers() {
  while true; do
    docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' \
      $(stack ps --quiet) 2>/dev/null || true
  done
}

stack up --quiet-pull --detach --wait model sibyl geolang-executor geolang-api

for users in "${USER_COUNTS[@]}"; do
  echo "── $users users ──"
  uptime | tee "$OUT/$users-uptime.txt"
  sample_containers > "$OUT/$users-containers.txt" &
  sampler=$!
  stack run --rm --no-TTY users "$users" "/out/chat/$LABEL/$users.json"
  kill "$sampler"
  wait "$sampler" 2>/dev/null || true
  sampler=""
  uptime | tee -a "$OUT/$users-uptime.txt"
  awk '{ cpu = $2 + 0; total[$1] += cpu; count[$1]++; if (cpu > peak[$1]) peak[$1] = cpu; memory[$1] = $3 }
    END { for (name in total) printf "%-30s cpu mean %4d%% peak %4d%%  memory %s\n", name, total[name] / count[name], peak[name], memory[name] }' \
    "$OUT/$users-containers.txt" | sort
done
