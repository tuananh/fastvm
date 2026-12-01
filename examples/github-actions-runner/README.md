# GitHub Actions runner

Runs a self-hosted GitHub Actions runner inside a fastvm sandbox.

The sandbox uses the official runner image and registers itself on first boot
using a short-lived GitHub registration token.

## 1. Get a registration token

From the repository:

```text
Settings -> Actions -> Runners -> New self-hosted runner
```

Or with the GitHub CLI:

```sh
gh api -X POST repos/OWNER/REPO/actions/runners/registration-token --jq .token
```

The token is short-lived. Do not use a personal access token.

## 2. Start the runner

```sh
export REPO_URL=https://github.com/OWNER/REPO
export RUNNER_TOKEN=...

fastvmctl run -d --root-size-gb 32 \
  -f examples/github-actions-runner/runner.fvmfile
```

Runner downloads and tool caches can exceed the default image size, so the
example uses a 32 GiB writable root disk.

Check it:

```sh
fastvmctl get github-runner
fastvmctl logs --source console github-runner
fastvmctl exec github-runner -- ps aux
```

## 3. Use it from a workflow

Use the label from `runner.fvmfile`:

```yaml
jobs:
  test:
    runs-on: [self-hosted, fastvm]
    steps:
      - uses: actions/checkout@v5
      - run: make test
```

A complete sample is in [`workflow.yml`](workflow.yml).

## Caveats

- The runner is **persistent** and stays registered until you delete the
  sandbox and remove the runner in GitHub settings.
- Registration tokens are one-time/short-lived. Restarting or cloning the
  sandbox after configuration reuses the existing runner credentials.
- The image includes the Docker CLI but not a Docker daemon. Jobs that need
  nested containers require a Docker-in-VM setup.
- Actions need unrestricted egress to GitHub and action download hosts.
- Pin the runner image tag for reproducible CI.
- Delete stale self-hosted runners from GitHub after removing the sandbox.
