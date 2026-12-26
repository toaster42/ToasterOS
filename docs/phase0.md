# Phase 0 — direct WebAssembly Linux

The production path remains v86. This experiment targets upstream linux-wasm
at 3103d5c, the wasm32 NOMMU kernel at 039e5f3 and LLVM at 30dfc8f.
The build script pins source commits and applies the upstream musl and BusyBox
patches to matching source archives. Use a fresh dedicated Linux directory
without spaces on a case-sensitive filesystem. Cached archives and build
outputs must be trusted. The first LLVM build can take hours.

The [four-runtime comparison](../experiments/phase0/README.md) covers
linux-wasm, Python, JavaScript and a virtual shell. The Linux suite also
runs its workspace test automatically at 64 MiB with one virtual CPU.

## Reproduce

On Ubuntu 24.04 with Node 24+ and build-essential, git, python3, curl,
ca-certificates, cmake, ninja-build, patch, flex, bison, bc, cpio, rsync,
libelf-dev and libssl-dev installed, run from the project root as an
unprivileged user.

```sh
work="$HOME/toaster-phase0"
JOBS=3 bash scripts/phase0-build.sh "$work" > phase0-build.log 2>&1
bash scripts/phase0-test.sh "$work" > phase0-results.jsonl
```

Only run validation after build success. Rerun the build command to resume
an interrupted LLVM compilation. See the [upstream build notes](https://github.com/joelseverin/linux-wasm/tree/3103d5c877a8f6251b4b451c866a46941fd1fab3)
for its known compiler-rt rebuild issue. Supply a new work directory when
changing compiler or kernel revisions.

For the historical baseline alone, clone the upstream gh-pages branch
at 855319c0fed3b98e23979e364a1d6270322d3975 and use the checkout as the
probe directory. The probe executes trusted upstream JS in Node workers.
It does not expose a command service or mount a host workspace.

```sh
node scripts/phase0.cjs build/linux-demo 64 10
PHASE0_SINGLE=1 node scripts/phase0.cjs build/linux-demo 24 10
PHASE0_SINGLE=1 PHASE0_SUBSTITUTION=1 node scripts/phase0.cjs build/linux-demo 32 2
```

The probe caps shared WebAssembly memory in 64 KiB pages. It waits for a
shell prompt, creates /work/n, then checks and updates the previous value
across shell commands. Every round requires a pipeline and a completion
marker absent from the input echo. The timeout is 15 seconds per step.
The substitution variant exercises shell command substitution. The suite
requires ordinary and substitution runs at 64 MiB and treats smaller caps
as exploratory. A pass demonstrates in-session state only. Restart persistence,
host-backed file exchange and VM isolation need separate tests.

## Initial observations

Windows Node 26, Linux 6.4.16 published demo only. These are individual
runs, with host RSS sampled at completion. Results include the Node runtime
and workers. Guest memory limits do not cap total host memory.

| Guest cap | CPU limit | Commands passed | Peak live workers | Host RSS |
|---|---:|---:|---:|---:|
| 16 MiB | 3 | init failed with ENOMEM | unrecorded | 491 MiB |
| 24 MiB | 3 | 10/10 | 57 | 762 MiB |
| 24 MiB | 1 | 10/10 | 44 | 612 MiB |
| 64 MiB | 3 | 10/10 | 57 | 777 MiB |

Command substitution with cat failed on the second round with an explicit
vfork error. Retain this test for the newer source build. The demo's 64 MiB
run took 2875 ms. A local unkernel 0.3.0-261211-8c60aa6 base guest with the
same cap and ten equivalent file and pipeline operations took 408 ms and
ended at 132 MiB RSS. The unkernel sample used vm.exec with a fresh sh
per command, while linux-wasm used the interactive console. These numbers
include VM startup and different host transports. Repeat under matched
conditions before making a performance decision.

## Decision still open

Check the kernel version, command substitution, repeated execution and worker
counts on the source build. Test the runtime inside Android WebView with
shared memory and worker support, then measure total app memory under model
load on ARM64 hardware. Validate transfer of selected project files and
recovery across a restart. The demo results alone cannot justify adopting
or rejecting the Linux 7.0 port.
