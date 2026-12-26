# Android runtime benchmark

**Host harness available, physical-device validation pending.** Which runtime can deliver a
correct first tool call quickly and leave room for CinchRT's model? Compare
deployable Android integrations on the same physical ARM64 phone. Keep
Windows results separate.

## Operator runbook

Use PowerShell from `experiments/android`. Install Node 24+, Git, JDK 17
(set `JAVA_HOME`), Android SDK platform 36.1, build-tools 36.1.0 and
platform-tools. Set `ANDROID_HOME` and put adb on PATH. Use the included
Gradle 9.3.1 wrapper. The first build needs network access. Install Chrome
for offline host smoke checks or set `$env:BENCH_BROWSER='msedge'`.
For a new demo checkout only, run these commands first.

```powershell
git clone --branch gh-pages https://github.com/joelseverin/linux-wasm.git ../../build/linux-demo
git -C ../../build/linux-demo checkout 855319c0fed3b98e23979e364a1d6270322d3975
```

Use a clean checkout and stop on any failed command. The asset task
checks the revision and input hashes. The APK verifier checks the signed
package, ABI, permissions, debug flag and packaged asset inventory. This
release build uses a local debug signing key for bench use only.

```powershell
npm ci --ignore-scripts
npm run assets
npm test
npm run smoke-assets
.\gradlew.bat :app:assembleRelease :app:lintRelease :app:testReleaseUnitTest
npm run verify-apk
npm run check-docs
```

### Provision the phone

Use a physical ARM64 Android 10+ phone with USB debugging authorized,
an unlocked screen, current WebView and sufficient storage for the staged
model and its private copy. Keep it offline for measurement. Install a
host Perfetto `trace_processor_shell` supporting `-Q` CSV output.
Use a trusted local LiteRT LM chat model that supports the requested
window, fixed prompt and 16-token decode. Record the actual quantization.

```powershell
adb devices -l
$serial = Read-Host 'Authorized device serial'
$model = Read-Host 'Full path of local .litertlm model'
adb -s $serial install -r app/build/outputs/apk/release/app-release.apk
adb -s $serial shell mkdir -p /sdcard/Android/data/org.toasteros.bench/files
adb -s $serial push $model /sdcard/Android/data/org.toasteros.bench/files/model.litertlm
$p = Get-Content host/profile.example.json -Raw | ConvertFrom-Json
$p.serial = $serial
$p.modelSha256 = (Get-FileHash -Algorithm SHA256 $model).Hash.ToLowerInvariant()
$p | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 local.json
```

Edit `local.json` from the [profile example](../android/host/profile.example.json).
Set safe device/model aliases, a unique run ID, quantization, CPU or GPU
delegate, and trace processor executable path. Set `budgets.firstCall`
in ms and `liveDelta`, `retainedDelta`, `liveVsNative`, `retainedVsNative`
in MiB before collecting candidates. Missing ceilings allow exploration
only. Use `finalists` for the lifecycle subset, for example `["javascript"]`.
An empty list skips lifecycle trials. Run the full configured sequence with

```powershell
node host/cli.mjs all --profile local.json
```

For staged screening replace `all` with `probe`, `matrix`, `lifecycle` and
`report` in order. Add finalists after screening. Use a new run ID for
different budgets, model, APK, driver, device, window or a lost multi-turn
session. Rerun a stopped phase with unchanged inputs to skip completed
attempts. A pending attempt is journaled as interrupted before retry.
Review unsupported probes and failed attempts even when the CLI exits
successfully. Missing PID ownership or trace access blocks qualification.

Under `results/<runId>` keep the manifest, attempts JSONL, sample sidecars,
traces and report private. The [reporter](../android/contracts/report.mjs)
uses primary attempts only for statistics, with separate rehearsal and
retry counts. Paired metrics subtract right from left in matching blocks.
Null indicates no observations. Qualification requires successful primary
trials including lifecycle, thermal consistency and resident budget compliance.
It permits further evaluation in CinchRT. There is no automatic runtime selection.
Cancellation, switch and pressure scenarios inject events after staging.
They do not demonstrate system low-memory eviction behavior.

After saving evidence, remove only the benchmark app and its private data
with `adb -s $serial uninstall org.toasteros.bench`. Close any leftover
benchmark forwarding rule by its specific port after an interrupted host run.
Keep `local.json`, models, signing keys and output out of Git.

## One host and four adapters

Use one release APK with a foreground activity, an Android controller, a
single WebView and a local bootstrap page. Bundle all assets offline. Load
only the selected adapter after dispatch. Give each adapter the same
request/reply bridge and one dedicated JS worker, plus any workers its
runtime requires. Include worker creation, asset reads, compilation, VM
setup and bridge round trips in the cost. Do not preload a backend in the
bootstrap page.

| ID | Initial configuration | Ready signal before the first call |
|---|---|---|
| javascript | quickjs-emscripten 0.32.0 | Context with Map-backed list/read/write installed |
| shell | just-bash 3.6.5 browser build | Bash instance and virtual filesystem constructed |
| python | Pyodide 314.0.8 with bundled stdlib | loadPyodide resolved |
| linux | linux-wasm demo 855319c0fed3b98e23979e364a1d6270322d3975, one CPU, 64 MiB | Interactive shell prompt received |

Use the [Android lockfile](../android/package-lock.json) and
[asset hashes](../android/assets/sha256.json).
Run the newer [Linux source build](../../docs/phase0.md) as a separate
variant when available. The Linux memory cap applies only to the guest.
Native QuickJS, CPython, v86 and restored snapshots would be separate
experiments.

Before measuring, test the actual APK offline on each WebView version.
Check worker asset resolution, cross-origin isolation, shared Wasm memory,
Atomics and nested worker messaging for Linux. Verify the browser bundles
can complete the task without Node. Record unsupported features per backend
and keep the remaining trials. Never silently move a failed adapter to
another host. Run capability probes outside measured processes.

## Trial and timing contract

An external driver force-stops the target between trials and verifies its
old app and dedicated renderer processes exited. Start a fresh app and
wait for the bridge handshake, the selected model condition and two seconds
idle. Use a fresh guest and empty workspace. Keep installed assets and OS
file caches intact. This measures a cold runtime in an initialized app.
Exclude app launch, WebView initialization and model loading from the timer.

Timestamp all events in the Android controller with elapsedRealtimeNanos().
Use trial and step IDs, one outstanding call and immediate dispatch of the
next call. Ignore stale replies and fail duplicate or out-of-order events.

| Event | Controller observation |
|---|---|
| t0 | Immediately before sending the adapter start request |
| ready | Ready message received, then send step 1 |
| t1 through t6 | Corresponding step reply validated |
| closed | Guest and worker shutdown acknowledged |

**Primary startup metric** is (t1 - t0) / 1e6 ms. This charges lazy setup
through the first successful file operation. Also report ready - t0,
t1 - ready, t6 - ready and t6 - t0 in ms, computed per trial. Keep the
guest alive across all six calls. Steps 2–6 perform different work and
cannot estimate a repeat of step 1.

Port the [Python and JS bodies](runtime.mjs) and reuse the
[six shell commands](../../scripts/phase0-workload.cjs). Require JS true,
Python completion with assertions enabled, or shell status zero. Linux
must return a per-call completion marker that cannot match echoed input
and includes the command status. Check that the search selects only a,
that the edit changes old to new while b stays unchanged, that searching
for the old line returns no match, and that restore succeeds. After t6
and memory snapshots, read back a, b and save and require exact contents
`TODO:old\n`, `keep\n`, `TODO:old\n` respectively. Invalidate the whole
trial on mismatch. Keep optional shell probes outside this run.

Use an external watchdog with 30 s for ready and 15 s per call. Log the
last event, stderr and exit reason on timeout, crash, renderer loss, model
eviction or incorrect output. Preserve failed attempts and partial traces.
Never substitute the timeout value for a latency.

## Memory pass

Repeat the trial separately for memory. Keep timing trials free of tracing,
memory dumps and snapshot waits. Mark controller events in the trace.
Identify the app, its isolated WebView renderer and any dedicated helpers
or model service by process lifetime and verified association with the
trial. Check renderer ownership using WebView service bindings before
and after execution. Include each process once even if it hosts many
workers. Exclude the external driver and shared system services. Record
excluded processes and accelerator allocations separately when observable.
If ownership or counters are missing, flag incomplete coverage and withhold
the affected aggregate.

1. **Primary footprint** uses [Android dumpsys meminfo](https://developer.android.com/tools/dumpsys#meminfo)
   for each included PID. Sum TOTAL PSS in KiB and divide by 1024 for MiB.
   Capture B after the idle wait before t0, R while paused at ready, F two
   seconds after t6 with the guest live and C two seconds after closed
   with WebView still open. Hold each barrier until all snapshots finish.
   Record per-PID acquisition times and reject snapshots spanning a process
   restart. Report absolute totals and R-B, F-B and C-B per trial. Keep
   negative deltas. C-B measures retained memory after cleanup.
2. **Transient pressure** uses a separate uninterrupted replay with
   [Perfetto process counters](https://perfetto.dev/docs/data-sources/memory-counters)
   (`linux.process_stats`, scan on start, 200 ms polling). Start before
   baseline and continue through two seconds after t6, delaying teardown.
   For each poll sum live processes' mem.rss, then take the maximum from
   t0 through that hold. Report sampled peak RSS and its delta from the
   median summed RSS during the two idle seconds. Never sum individual
   high-water marks. RSS counts shared pages repeatedly and sampling can
   miss short spikes. Flag missing polls or unobserved short-lived workers
   in separate processes. Do not infer peak PSS from RSS.

## Run matrix and decision

On each device run both an unloaded app and the same app with a pinned
LiteRT model resident. For the latter, load the same model, prefill the
same prompt, decode a fixed token count and pause generation while retaining
the session and KV cache before baseline. Verify the session resumes after
measurement. This isolates residency. Concurrent decoding needs a separate
series. Record model hash, quantization, delegate, context and token counts.

For each condition and pass, perform one discarded rehearsal per backend.
Then run 20 timing blocks, eight PSS blocks and eight RSS blocks. Each
block contains each supported backend once. Shuffle a starting order with
a recorded seed and rotate it one place per block. Record actual order.
Hold screen brightness, power mode, charging and background workload fixed.
Wait for the same nominal thermal status before each launch. Flag throttling
during a run and report it with the attempt. No forced GC or cache clearing.

Save one JSONL record per attempt with device/build/RAM, WebView and APK
versions, source and asset IDs, condition, pass, block, order, backend,
event timestamps, step count, validation, status, thermal state, process
identities, raw snapshot values and trace path as applicable. Store ns
timestamps as decimal strings. Retain a manifest for shared metadata.

Report by device, condition and backend. Show passes/attempts and failures
by cause first, then successful timing median and nearest-rank p90, memory
medians and ranges, and worst observed sampled RSS. Compare paired differences
only within complete matching blocks and give the pair count. Recheck any
incorrect result or model loss before recommending a runtime. Among reliable
options, compare first-call latency against absolute loaded footprint and
incremental live PSS. Set device budgets before selection. If no candidate
leads on both, report the tradeoff and retain compatibility requirements.

## CinchRT selection gate

Use a standalone release APK with LiteRT LM 0.19.1 for the initial comparison.
Request 4,096 tokens first and run 8,192 separately where supported. Match
the model and delegate to CinchRT. Record requested and verified window
separately, with provenance for prefill and decode counts (measured,
estimated or unavailable). Use distinct runtime and inference backend IDs.
Share task ID, attempt, status, timing units and memory definitions with
the harness evaluation records. Keep guest text out of telemetry.

Add a fresh native-only control per resident PSS block. Run the same model
setup and idle wait without constructing WebView. Measure its PSS N with
the same process rules. Report paired F-N and C-N alongside F-B and C-B.
The former include the cost of keeping WebView in an otherwise native app.
Before candidate runs, record numeric ceilings per device and model profile
for p90 first call and worst observed live and retained PSS deltas against
both baselines. Derive them from the interaction target and measured native
headroom. Leave selection open until those budgets and measurements exist.

For finalists, use a separate lifecycle test in one long-lived app. Repeat
20 turns without reloading the model. Record post-close PSS per turn,
compare with an idle control over the same interval and probe for stale
files and replies. Compare one-shot and turn-scoped workers using two
identical self-contained jobs with explicit input staging included in each
job's latency. Exercise cancellation, workspace switch and memory pressure
separately. Require cleanup, model resumption and no cross-turn access.
Do not infer a leak or safe reuse from one C-B sample.

After CinchRT Phase 3, take only qualifying adapters into paired native-only
and augmented trials in the real app. Match tasks, approvals, model and
context, and verify the final workspace diff. Keep native-only available
if no candidate qualifies. See the [integration boundary](../../docs/cinchrt.md#embedded-adapter-proposal).
