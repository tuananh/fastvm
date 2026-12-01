#!/bin/sh
# First-boot runner configuration. Runs as root before the runner starts.
set -eu

if [ -f /home/runner/.runner ]; then
  exit 0
fi

# The official actions-runner image installs config.sh and creates the runner
# user. Configure as that user so every runner file is owned correctly.
sudo -u runner env HOME=/home/runner /home/runner/config.sh \
  --unattended \
  --replace \
  --url "$REPO_URL" \
  --token "$RUNNER_TOKEN" \
  --name "$RUNNER_NAME" \
  --labels "$RUNNER_LABELS" \
  --work /home/runner/_work
