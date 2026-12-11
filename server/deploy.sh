#!/usr/bin/env bash
#
# WordFloat 服务端一键部署脚本（Docker Compose）
#
#   ./server/deploy.sh              # 构建并启动，自动生成 .env / JWT_SECRET
#   ./server/deploy.sh status       # 查看容器状态与健康检查
#   ./server/deploy.sh logs         # 跟踪日志
#   ./server/deploy.sh restart      # 重启容器
#   ./server/deploy.sh update       # 重新构建并滚动更新
#   ./server/deploy.sh down         # 停止并移除容器（保留数据卷）
#
# 首次运行需要提供 AI Key，可以交互输入，也可以：
#   AI_API_KEY=sk-xxx AI_MODEL=gpt-4o-mini ./server/deploy.sh
#
# 仅在缺少 Docker / Docker Compose 时失败；数据保存在命名卷 wordfloat-data。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.yml"
ENV_FILE="${WORDFLOAT_ENV_FILE:-$SCRIPT_DIR/.env}"
ENV_EXAMPLE="$SCRIPT_DIR/.env.example"
HEALTH_URL="${WORDFLOAT_HEALTH_URL:-http://127.0.0.1:3000/api/health}"
ENV_BACKED_UP=0

COMMAND="${1:-up}"
DRY_RUN="${DRY_RUN:-0}"

if [[ "${1:-}" == "--dry-run" ]]; then
  COMMAND="up"
  DRY_RUN=1
elif [[ "${2:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

log()  { printf '\033[1;34m[wordfloat]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[wordfloat]\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31m[wordfloat]\033[0m %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'EOF'
WordFloat 服务端一键部署

用法:
  ./server/deploy.sh [up|down|restart|update|logs|status|help] [--dry-run]

环境变量:
  AI_BASE_URL   覆盖 .env 中的模型地址
  AI_API_KEY    覆盖 .env 中的模型 Key（首次运行也可交互输入）
  AI_MODEL      覆盖 .env 中的模型名
  WORDFLOAT_ENV_FILE  指定 .env 路径（测试/CI 用，默认 server/.env）
  DRY_RUN=1     只做配置检查，不执行 docker 命令

示例:
  AI_API_KEY=sk-xxx AI_MODEL=gpt-4o-mini ./server/deploy.sh
  ./server/deploy.sh status
  ./server/deploy.sh logs
EOF
}

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 48 | tr -d '\r\n' | tr '/+' '_-'
  elif command -v node >/dev/null 2>&1; then
    node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64url'))"
  else
    LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 64
  fi
}

env_value() {
  local key="$1"
  [[ -f "$ENV_FILE" ]] || return 0
  sed -n "s/^${key}=//p" "$ENV_FILE" | tail -n 1 | tr -d '\r'
}

set_env() {
  local key="$1"
  local value="$2"
  local temp

  # 修改前自动备份，绝不静默覆盖用户的 .env
  if [[ "$ENV_BACKED_UP" != "1" && -f "$ENV_FILE" ]]; then
    local backup="${ENV_FILE}.bak.$(date +%Y%m%d-%H%M%S)"
    cp -p "$ENV_FILE" "$backup"
    chmod 600 "$backup" 2>/dev/null || true
    ENV_BACKED_UP=1
    log "已备份现有 .env -> $(basename "$backup")"
  fi

  temp="$(mktemp "${TMPDIR:-/tmp}/wordfloat-env.XXXXXX")"
  WF_KEY="$key" WF_VALUE="$value" awk '
    BEGIN { key = ENVIRON["WF_KEY"]; value = ENVIRON["WF_VALUE"]; done = 0 }
    index($0, key "=") == 1 { print key "=" value; done = 1; next }
    { print }
    END { if (!done) print key "=" value }
  ' "$ENV_FILE" > "$temp"
  mv "$temp" "$ENV_FILE"
  chmod 600 "$ENV_FILE" 2>/dev/null || true
}

ensure_env_file() {
  if [[ ! -f "$ENV_FILE" ]]; then
    cp "$ENV_EXAMPLE" "$ENV_FILE"
    log "已从 .env.example 创建 server/.env"
  fi

  # 允许通过环境变量覆盖，方便 CI/脚本化部署
  [[ -n "${AI_BASE_URL:-}" ]] && set_env AI_BASE_URL "$AI_BASE_URL"
  [[ -n "${AI_MODEL:-}" ]] && set_env AI_MODEL "$AI_MODEL"
  [[ -n "${AI_API_KEY:-}" ]] && set_env AI_API_KEY "$AI_API_KEY"

  local secret
  secret="$(env_value JWT_SECRET)"
  if [[ -z "$secret" || "$secret" == "change-me-to-a-long-random-secret" || ${#secret} -lt 16 ]]; then
    set_env JWT_SECRET "$(gen_secret)"
    log "已自动生成 JWT_SECRET（仅首次）"
  fi
}

ensure_ai_config() {
  local key model
  key="$(env_value AI_API_KEY)"
  model="$(env_value AI_MODEL)"

  # AI Key 现在是可选的：没配也能把服务起起来，
  # 模型改在管理后台「AI 管理」里配置，或由用户在桌面端自配供应商。
  if [[ -z "$key" || "$key" == "sk-your-key" ]]; then
    log "未配置 AI_API_KEY：服务会正常启动，但查词与学习需要先配置模型"
    log "  方式一：浏览器打开 http://<服务器地址>:3000/admin → AI 管理 → 新建平台供应商与模型"
    log "  方式二：用户在桌面端「设置 → AI」自配供应商并使用自己的 Key"
    log "  方式三：之后也可用环境变量再跑一次：AI_API_KEY=sk-xxx AI_MODEL=<模型名> ./server/deploy.sh update"
    return 0
  fi

  [[ -n "$model" ]] || die "已提供 AI_API_KEY 但缺少 AI_MODEL，请同时设置模型名（如 gpt-4o-mini）"
  log "AI 配置已就绪：$(env_value AI_BASE_URL) / $model"
}

detect_compose() {
  command -v docker >/dev/null 2>&1 || die "未找到 docker，请先安装 Docker Engine 或 Docker Desktop"

  if docker compose version >/dev/null 2>&1; then
    COMPOSE=(docker compose)
  elif command -v docker-compose >/dev/null 2>&1; then
    COMPOSE=(docker-compose)
  else
    die "未找到 Docker Compose（docker compose 或 docker-compose）"
  fi

  if [[ "$DRY_RUN" != "1" ]]; then
    docker info >/dev/null 2>&1 || die "Docker daemon 未运行，请先启动 Docker 后重试"
  fi
}

compose() {
  WORDFLOAT_COMPOSE_ENV_FILE="$ENV_FILE" "${COMPOSE[@]}" -f "$COMPOSE_FILE" "$@"
}

wait_health() {
  local attempts="${1:-30}"
  local i

  if ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; then
    warn "未找到 curl/wget，跳过健康检查；请手动访问 $HEALTH_URL"
    return 1
  fi

  for ((i = 1; i <= attempts; i++)); do
    if command -v curl >/dev/null 2>&1; then
      if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
        return 0
      fi
    else
      if wget -q -T 3 -O /dev/null "$HEALTH_URL" 2>/dev/null; then
        return 0
      fi
    fi
    sleep 2
  done
  return 1
}

start_stack() {
  log "开始构建并启动容器（首次构建需要几分钟）…"
  compose up -d --build

  if wait_health 30; then
    log "服务已就绪：$HEALTH_URL"
  else
    warn "服务尚未通过健康检查，请查看日志：./server/deploy.sh logs"
  fi
  compose ps
}

case "$COMMAND" in
  up)
    detect_compose
    ensure_env_file
    ensure_ai_config
    if [[ "$DRY_RUN" == "1" ]]; then
      log "Dry run：将执行 docker compose -f $COMPOSE_FILE up -d --build"
      exit 0
    fi
    start_stack
    ;;
  update)
    detect_compose
    ensure_env_file
    ensure_ai_config
    if [[ "$DRY_RUN" == "1" ]]; then
      log "Dry run：将执行 docker compose -f $COMPOSE_FILE up -d --build --force-recreate"
      exit 0
    fi
    log "重新构建并更新容器…"
    compose up -d --build --force-recreate
    if wait_health 30; then
      log "更新完成：$HEALTH_URL"
    else
      warn "更新后健康检查未通过，请查看日志：./server/deploy.sh logs"
    fi
    compose ps
    ;;
  down)
    detect_compose
    ensure_env_file
    log "停止并移除容器（数据卷 wordfloat-data 保留）…"
    compose down
    ;;
  restart)
    detect_compose
    ensure_env_file
    compose restart
    if wait_health 30; then
      log "重启完成：$HEALTH_URL"
    else
      warn "重启后健康检查未通过，请查看日志：./server/deploy.sh logs"
    fi
    ;;
  logs)
    detect_compose
    ensure_env_file
    compose logs -f --tail=200
    ;;
  status)
    detect_compose
    ensure_env_file
    compose ps
    if wait_health 1; then
      log "健康检查通过：$HEALTH_URL"
    else
      warn "健康检查未通过：$HEALTH_URL"
    fi
    ;;
  help | -h | --help)
    usage
    ;;
  *)
    warn "未知命令：$COMMAND"
    usage
    exit 1
    ;;
esac