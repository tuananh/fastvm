#!/usr/bin/env bash
# Measure fastvm cold boot, shallow-resume (Paused) and deep-resume (Dormant).
#
# Usage:
#   benchmark/boot.sh
#   ITERATIONS=10 IMAGE=alpine:3.21 benchmark/boot.sh
#   FASTVMCTL='sudo fastvmctl' benchmark/boot.sh
#
# The image is pulled before timing so image pulls do not dominate cold-boot
# numbers. Use IMAGE=alpine:latest to track the latest Alpine release.

set -euo pipefail

read -r -a FASTVMCTL_CMD <<< "${FASTVMCTL:-fastvmctl}"

fastvmctl() {
  "${FASTVMCTL_CMD[@]}" "$@"
}
IMAGE=${IMAGE:-alpine:latest}
ITERATIONS=${ITERATIONS:-5}
WARMUP=${WARMUP:-1}
CPU=${CPU:-1}
MEMORY_MB=${MEMORY_MB:-128}
NETWORK=${NETWORK:-0}
PREFIX=${PREFIX:-fastvm-bench-$$}

if [[ ! "$ITERATIONS" =~ ^[0-9]+$ ]] || ((ITERATIONS < 1)); then
  echo "bench: ITERATIONS must be a positive integer" >&2
  exit 1
fi
if [[ ! "$WARMUP" =~ ^[0-9]+$ ]]; then
  echo "bench: WARMUP must be a non-negative integer" >&2
  exit 1
fi
if ((WARMUP >= ITERATIONS)); then
  echo "bench: WARMUP must be smaller than ITERATIONS" >&2
  exit 1
fi
if [[ "$NETWORK" != "0" && "$NETWORK" != "1" ]]; then
  echo "bench: NETWORK must be 0 or 1" >&2
  exit 1
fi

NET_FLAG=--no-net
if [[ "$NETWORK" == "1" ]]; then
  NET_FLAG=--net
fi

COLD_NAME=""
PERSIST_NAME="${PREFIX}-persist"

cleanup() {
  if [[ -n "${COLD_NAME:-}" ]]; then
    fastvmctl rm "$COLD_NAME" >/dev/null 2>&1 || true
  fi
  fastvmctl rm "$PERSIST_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

now_us() {
  date +%s%N | awk '{ printf "%d\n", $1 / 1000 }'
}

require() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "bench: required command not found: $1" >&2
    exit 1
  }
}

require "${FASTVMCTL_CMD[0]}"
require date
require awk

echo "fastvm boot benchmark"
echo "  image:       $IMAGE"
echo "  iterations:  $ITERATIONS (+ $WARMUP warmup)"
echo "  resources:   ${CPU} vCPU, ${MEMORY_MB} MiB"
echo "  networking:  disabled"

fastvmctl ps >/dev/null
fastvmctl image pull "$IMAGE" >/dev/null 2>&1 || {
  echo "bench: failed to prepare image $IMAGE" >&2
  exit 1
}

# Values in microseconds.
cold_us=()
paused_us=()
dormant_us=()

record() {
  local array_name=$1 value=$2
  eval "${array_name}+=(\"$value\")"
}

cold_boot() {
  COLD_NAME="${PREFIX}-cold-$1"
  local started ended
  started=$(now_us)
  if ! fastvmctl run -d $NET_FLAG --cpu "$CPU" --memory "$MEMORY_MB" \
    --image "$IMAGE" --name "$COLD_NAME" -- sh -c 'sleep 3600' >/dev/null 2>&1; then
    echo "bench: cold boot failed on iteration $1" >&2
    exit 1
  fi
  # Count the boot complete only once the guest agent is reachable.
  fastvmctl exec "$COLD_NAME" -- true >/dev/null 2>&1
  ended=$(now_us)
  fastvmctl rm "$COLD_NAME" >/dev/null 2>&1
  COLD_NAME=""
  record cold_us $((ended - started))
}

create_persistent() {
  fastvmctl run -d $NET_FLAG --cpu "$CPU" --memory "$MEMORY_MB" \
    --image "$IMAGE" --name "$PERSIST_NAME" -- sh -c 'sleep 3600' >/dev/null 2>&1
  fastvmctl exec "$PERSIST_NAME" -- true >/dev/null 2>&1
}

state_of() {
  fastvmctl get "$1" 2>/dev/null | grep -o '"state": "[^"]*"' | head -1 | cut -d'"' -f4
}

pause_resume() {
  local deep=$1 label=$2 expected=Paused
  local started ended state
  if [[ "$deep" == "1" ]]; then
    expected=Dormant
    if ! fastvmctl pause "$PERSIST_NAME" --deep >/dev/null; then
      echo "bench: deep pause failed for $PERSIST_NAME" >&2
      exit 1
    fi
  else
    if ! fastvmctl pause "$PERSIST_NAME" >/dev/null; then
      echo "bench: pause failed for $PERSIST_NAME" >&2
      exit 1
    fi
  fi
  state=$(state_of "$PERSIST_NAME")
  if [[ "$state" != "$expected" ]]; then
    echo "bench: expected $expected after pause, got '${state:-unknown}'" >&2
    exit 1
  fi
  started=$(now_us)
  if ! fastvmctl resume "$PERSIST_NAME" >/dev/null; then
    echo "bench: resume failed for $PERSIST_NAME" >&2
    exit 1
  fi
  ended=$(now_us)
  state=$(state_of "$PERSIST_NAME")
  if [[ "$state" != "Running" && "$state" != "Idle" ]]; then
    echo "bench: expected Running after resume, got '${state:-unknown}'" >&2
    exit 1
  fi
  fastvmctl exec "$PERSIST_NAME" -- true >/dev/null 2>&1 || {
    echo "bench: guest agent not reachable after resume" >&2
    exit 1
  }
  if [[ "$deep" == "1" ]]; then
    record dormant_us $((ended - started))
  else
    record paused_us $((ended - started))
  fi
  if [[ "$label" =~ \#[1-9][0-9]*$ ]]; then
    printf '  %-28s %6s\n' "$label" "$(format_ms $((ended - started)))" >&2
  fi
}

format_ms() {
  awk -v us="$1" 'BEGIN { printf "%.1f ms", us / 1000 }'
}

summary() {
  local label=$1
  shift
  local values=("$@")
  printf '%s\n' "${values[@]}" | sort -n | awk -v label="$label" '
    { a[NR] = $1; sum += $1 }
    END {
      if (NR == 0) exit 1
      median = (NR % 2 == 1) ? a[(NR + 1) / 2] : (a[NR / 2] + a[NR / 2 + 1]) / 2
      p95 = a[int((NR * 95 + 99) / 100)]
      printf "%-18s n=%d  min=%7.1f ms  median=%7.1f ms  mean=%7.1f ms  p95=%7.1f ms\n",
        label, NR, a[1] / 1000, median / 1000, sum / NR / 1000, p95 / 1000
    }'
}

# --- cold boot -----------------------------------------------------------------
for ((i = 0; i <= WARMUP + ITERATIONS - 1; i++)); do
  cold_boot "$i"
  if ((i >= WARMUP)); then
    printf '  %-28s %6s\n' "cold boot #$((i - WARMUP + 1))" "$(format_ms "${cold_us[${#cold_us[@]}-1]}")" >&2
  fi
done

# --- persistent VM: paused and dormant resume ---------------------------------
create_persistent
for ((i = 0; i <= WARMUP + ITERATIONS - 1; i++)); do
  pause_resume 0 "paused resume #$((i - WARMUP + 1))"
done
for ((i = 0; i <= WARMUP + ITERATIONS - 1; i++)); do
  pause_resume 1 "dormant resume #$((i - WARMUP + 1))"
done

# Discard warmup samples.
cold_us=("${cold_us[@]:WARMUP}")
paused_us=("${paused_us[@]:WARMUP}")
dormant_us=("${dormant_us[@]:WARMUP}")

echo
echo "Results:"
summary "cold boot" "${cold_us[@]}"
summary "resume (paused)" "${paused_us[@]}"
summary "resume (dormant)" "${dormant_us[@]}"
