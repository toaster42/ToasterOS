# Phase 0 — four execution environments

Start with a small CinchRT-owned workspace API. QuickJS is the first
candidate to test on device for short scripts. The virtual shell is useful
when a model already knows shell syntax. Keep Python available for longer
analysis sessions if the device can keep the interpreter warm. Retain Linux
as a compatibility experiment pending actual toolchain and WebView trials.

## Reproduce

Install only the development experiment dependencies in this directory.
Use Node 24+ and trusted runtime files. From this directory, run

```sh
npm ci --ignore-scripts
git clone --branch gh-pages https://github.com/joelseverin/linux-wasm.git ../../build/linux-demo
git -C ../../build/linux-demo checkout 855319c0fed3b98e23979e364a1d6270322d3975
node bench.mjs > local-results.json
```

Skip cloning if the pinned checkout already exists. To use a completed
[Linux 7 source build](../../docs/phase0.md), run
`node bench.mjs /absolute/path/to/work-directory`. Set RUNS to change the
default of five trials. A failed main workload sets a nonzero exit code.
The shell-only capabilities appear as independent booleans in each sample.

## Measurements

[Raw trials](results-windows.json) on Windows x64 with Node 26.15.0,
while the LLVM build was active. Each trial starts a fresh Node process.
The launch order rotates. Values below are medians for five successful
runs per runtime. Columns are aggregated independently.

| Backend | Startup ms | Six steps after startup ms | Total ms | Peak process RSS MiB |
|---|---:|---:|---:|---:|
| QuickJS via quickjs-emscripten 0.32.0 | 31.12 | 11.89 | 43.54 | 44.96 |
| just-bash 3.6.5 | 253.56 | 87.07 | 339.05 | 69.77 |
| Linux 6.4.16 demo, one CPU, 64 MiB | 838 | 716 | 1555 | 594.37 |
| Pyodide 314.0.8, Python 3.14.2 | 2253.36 | 7.65 | 2261.01 | 159.89 |

Startup includes loading the runtime through a usable VM or shell prompt.
Node process launch and initial benchmark imports are excluded. Lazy imports
and first-use compilation can fall into the task time. Peak RSS includes
Node and worker memory, sampled via process.resourceUsage before optional
checks. Timings include each backend's transport. Desktop process RSS
cannot predict Android memory consumption.

The six calls create two files, find the one with a TODO, save and edit it,
check the resulting text and unchanged neighbor, confirm that the old value
no longer matches, and restore and validate the saved copy. They test
cross-call state within a process. Recovery here is explicit file copying.

- QuickJS uses a host Map exposed through list, read and write. It has
  neither a POSIX filesystem nor Node package compatibility in this test.
- Python uses pathlib in Pyodide's in-memory filesystem. An embedded
  native CPython distribution could have different costs.
- just-bash runs JS utilities in its virtual filesystem. A host-defined
  command successfully read and verified the edited then restored file.
  Command substitution worked. The CinchRT-style find format failed on
  every run because %y stayed literal. Compare the full output before
  trusting a zero exit code. Prefer a structured host listing operation.
  This experiment does not execute native Android utilities.
- Linux runs the identical shell commands through a serial-style console.
  Its older BusyBox rejects find -printf and the demo fails command
  substitution. The newer port must be evaluated separately.

## Decision limits

The [Android operator runbook](android.md#operator-runbook) builds the
standalone release APK, verifies offline workers and runs the device matrix.
Host smoke tests do not establish Android compatibility or device performance.

This test measures a tiny scripted workload. It does not establish agent
success, arbitrary code isolation, package availability, persistence across
restarts or the cost of running several engines together. The next decision
requires Android measurements under LiteRT load and model trials with the
same project, approval policy, context budget and verified final diff.
