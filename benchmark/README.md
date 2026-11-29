# fastvm boot benchmark

Measure cold boot and resume latency against the running daemon.

```sh
benchmark/boot.sh
```

Example:

```sh
ITERATIONS=10 IMAGE=alpine:latest benchmark/boot.sh
```

## What it measures

- **Cold boot** — create a fresh Alpine VM, wait until its guest agent responds,
  then delete it.
- **Resume (paused)** — pause a VM with its RAM still resident, then measure the
  wake-up.
- **Resume (dormant)** — offload the VM memory to disk, then measure the
  restore/wake-up.

The image is pulled before timing begins. Each scenario does one warm-up
iteration by default.

## Example result

Reference host, `alpine:latest`, 1 vCPU, 128 MiB, networking disabled:

```text
Results:
cold boot          n=5  min= 463.8 ms  median= 510.1 ms  mean= 510.1 ms  p95= 556.3 ms
resume (paused)    n=5  min=   6.9 ms  median=   7.6 ms  mean=   7.6 ms  p95=   8.2 ms
resume (dormant)   n=5  min=   6.3 ms  median=   8.2 ms  mean=   8.2 ms  p95=   8.9 ms
```

Numbers depend on the host, image cache, CPU, memory and whether networking is
enabled.

## Options

| Variable | Default | Meaning |
|---|---|---|
| `IMAGE` | `alpine:latest` | OCI image |
| `ITERATIONS` | `5` | measured iterations |
| `WARMUP` | `1` | discarded warm-up iterations |
| `CPU` | `1` | vCPUs |
| `MEMORY_MB` | `128` | guest memory |
| `NETWORK` | `0` | set to `1` to attach networking |
| `FASTVMCTL` | `fastvmctl` | CLI command, e.g. `sudo fastvmctl` |

The script verifies the sandbox state after pause and wake, and checks that the
guest agent responds after each resume.
