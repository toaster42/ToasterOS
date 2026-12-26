# Technical Spec: SPEC-001 — Android runtime benchmark and host driver

- **Linked PRD**: [SPEC-001](SPEC-001-android-runtime-benchmark.md)
- **Target Project**: `.`
- **Stack Profile**: `detect_stack.ps1` reports JavaScript, npm, `npm install`, `npm test`, host_hint `t3_code`, no root build/lint/typecheck commands. Linux CI uses `npm ci --ignore-scripts` and `make release` for the existing guest. New isolated project uses Gradle wrapper 9.3.1, AGP 9.0.1, JDK 17, Kotlin, compile SDK 36.1, Node 24+ and npm.

## 1. Architecture Overview

Implement the [Phase 0 protocol](../../experiments/phase0/android.md) and [integration boundary](../../docs/cinchrt.md#embedded-adapter-proposal). Keep the standalone app separate from production. Use an app-local HTTPS origin with an asset allowlist and isolation headers, no network permission or file access. A foreground activity owns one WebView and an origin-restricted message port. Only typed fixture requests and responses cross it. The adb driver selects a serial, uses a local forwarded control channel with a per-launch nonce and exposes no remote listener. Use a user-selected local model copied to app-private storage. Keep release signing local and verify bundled asset licenses and hashes before packaging.

Load a fresh dedicated worker after t0. Bundle quickjs-emscripten 0.32.0 with Map bindings, just-bash 3.6.5 browser VFS, Pyodide 314.0.8 with stdlib and linux-wasm demo 855319c0fed3b98e23979e364a1d6270322d3975 with one CPU and 64 MiB. Pin fixture hashes from Phase 0. Probe each in a disposable process, including shared Wasm, Atomics, cross-origin isolation and nested workers for Linux. Record unsupported features without substitution.

Use LiteRT LM `litertlm-android:0.19.1` with pinned artifact, quantization, delegate, prompt and decode settings. Request 4096 first and 8192 separately. Pause after fixed prefill/decode, retain the session, verify resumption after sampling and fail if continuity cannot be established. Never initialize WebView in native controls.

The driver force-stops the app, verifies old dedicated processes exited, waits for handshake and two idle seconds. Dispatch start, validate ready, then issue six sequential steps in one guest. Create a and b, select only a, copy to save and edit a, check both, require old text absent, restore and verify. Require true JS, Python assertions enabled or exit zero with a non-echoable serial marker for Linux. After measurements before close require a, b, save equal `TODO:old\n`, `keep\n`, `TODO:old\n`. Controller timestamps receipts with `elapsedRealtimeNanos()`. Reject duplicate or reordered events and ignore stale IDs. External watchdog allows 30 s to ready and 15 s per call. Separate barrier and shutdown watchdogs use 30 s each. Cleanup in finally.

Rotate a seeded starting order each block, one rehearsal per candidate per pass and profile. Run 20 timing, eight PSS and eight independent RSS blocks. Native N runs once per resident PSS block. Hold thermal and power settings per protocol. Resume only unfinished schedules, assigning new attempts to retries. Persist an interrupted attempt before retrying.

## 2. Interfaces, Data Models & Contracts

### Proposed JSONL v1

One closed object per attempt. All keys required. `?` allows null, `u` means nonnegative integer, `n` finite number, `s` nonempty identifier, `ns` decimal nanosecond string. Braces denote closed nested objects. Limit strings to registered IDs, hashes, fixed enums and sanitized relative artifact references. No exception text, guest data or command arguments.

```text
schemaVersion:1, runId:s, attemptId:s, taskId:s, attempt:u, block:u, order:u, seed:u, rehearsal:boolean
pass:probe|timing|pss|rss|lifecycle, condition:unloaded|resident
runtimeId:javascript|shell|python|linux|native, inferenceBackendId:s?, delegate:s?
modelId:s?, modelSha256:s?, quantization:s?, contextWindowRequested:u?, contextWindowVerified:u?
prefillTokens:u?, prefillProvenance:measured|estimated|unavailable
decodeTokens:u?, decodeProvenance:measured|estimated|unavailable
status:ok|unsupported|timeout|crash|cancelled|invalid|model_lost|incomplete|interrupted
reasonCode:s?, completedSteps:u, validated:boolean, modelResumed:boolean?
manifestId:s, thermalStatus:s, throttled:boolean, traceRef:s?, samplesRef:s?, nativeAttemptId:s?
eventsNs:{t0:ns?,ready:ns?,t1:ns?,t2:ns?,t3:ns?,t4:ns?,t5:ns?,t6:ns?,closed:ns?}
timingMs:{ready:n?,firstCall:n?,firstStep:n?,task:n?,total:n?}
memoryMiB:{B:n?,R:n?,F:n?,C:n?,N:n?,readyDelta:n?,liveDelta:n?,retainedDelta:n?,liveVsNative:n?,retainedVsNative:n?,rssBaseline:n?,rssPeak:n?,rssDelta:n?}
lifecycle:{strategy:one_shot|turn|idle,scenario:repeat|cancel|switch|pressure,turn:u,job1Ms:n?,job2Ms:n?,postCloseMiB:n?,staleAccess:boolean?,replayed:boolean?}?
```

Use one-based attempts and measured blocks, block zero for rehearsal. Manifest pins device alias/build/RAM, WebView, APK, assets, inference settings, fixture, schedule, budgets and tool versions. Pair by run, manifest, condition, profile and block. Native control has runtimeId native, pass pss, N only and null guest timing. Run N first so immutable PSS rows can reference its attempt. Unloaded model fields are null. Unavailable provenance iff count null. Never infer verified capacity from a request. Null unavailable metrics, preserve partial events and require reasonCode for every non-ok outcome. Ordinary successful trials require all six steps, validation and ordered timestamps. Probe, control and lifecycle rows use their own completion checks. Lifecycle emits one row per turn, with post-close PSS in the lifecycle object.

Compute timingMs in listed order from ready-t0, t1-t0, t1-ready, t6-ready and t6-t0 divided by 1e6 only for successful timing trials. Sum TOTAL PSS KiB / 1024 across verified app, renderer and dedicated service lifetimes. Save timestamps and PID/start identities in the samples sidecar. B precedes t0, R pauses at ready, F holds two seconds after t6, C two seconds after close. Deltas in listed order are R-B, F-B, C-B, F-N and C-N. Preserve signs. Missing mandatory data makes the pass incomplete. RSS uses Perfetto linux.process_stats at 200 ms with no barriers. Subtract median summed idle RSS from maximum simultaneous sum through t6 plus two seconds. Reject attribution gaps, missing polls or lifetime ambiguity.

### Execution result v1, internal only

```text
schemaVersion:1, callId:s, streamMode:SEPARATE|COMBINED|NONE, status:EXITED|TIMED_OUT|CANCELLED|STARTUP_ERROR|ERROR, exitCode:integer?
stdout:Stream?, stderr:Stream?, combined:Stream?, workspaceEffect:ISOLATED|KNOWN_PATHS|UNKNOWN_MUTATION, mutatedPaths:s[]
Stream = {text:string,capturedBytes:u,totalBytes:u?,truncated:boolean?,coverage:COMPLETE|LIMITED_BY_PRODUCER|UNKNOWN}
```

SEPARATE uses stdout and stderr only. COMBINED uses combined only. NONE requires all null. EXITED zero or nonzero records an observed code, null means unobserved. STARTUP_ERROR precedes execution. ERROR covers other runtime or transport failures. Only KNOWN_PATHS has a nonempty list of validated workspace-relative paths. Count UTF-8 bytes, use null for unknown totals, truncation or exit codes. Complete implies exact capture, producer clipping implies truncated true. Store loss is a separate `LIMITED_BY_STORE` annotation. No execution output enters JSONL. Sandbox effects are ISOLATED with empty host paths. Only approved host writes can supply KNOWN_PATHS. Exercise fixtures only for future integration. Preserve current MCP limits, defer any experimental 32 KiB combined bridge until retention tests.

## 3. File Ownership Partitioning (Disjoint Parallel Waves)

1. Define versioned schemas, positive and negative vectors under `experiments/android/contracts/`.
2. Build `experiments/android/app/` and Gradle root files, offline bundles under `experiments/android/assets/`, and Node runner under `experiments/android/host/` against those contracts. Keep dependencies locked.
3. Integrate runner and device checks, update the three PRD docs and collect QA evidence. Preserve existing uncommitted Phase 0 inputs. No publication.

## 4. Verification & Test Strategy

Proposed commands from `experiments/android/` after approval. Require nonzero test counts and nonzero exit on failed checks.

| Criteria | Command and failure oracle |
|---|---|
| AC-1 | `npm ci --ignore-scripts`, `npm run assets`, `.\gradlew.bat :app:assembleRelease :app:lintRelease`, `npm run verify-apk`. Tamper with a fixture hash and expect rejection. |
| AC-2 through AC-5 | `.\gradlew.bat :app:testReleaseUnitTest` tests unsupported probes, wrong file bytes, stale markers, shuffled clocks and lost sessions. Confirm on device with probe and matrix. |
| AC-6 through AC-10 | `npm test` exercises fake adb, mismatched N, recycled PID, asynchronous peaks, timeout/resume, prohibited fields, arithmetic and missing budgets. |
| AC-11 | `npm test` injects stale handles and silent replay. Device lifecycle repeats two staged jobs per turn for 20 turns each with one-shot, turn reuse and idle control, plus separate cancellation, switch and pressure tests. |
| AC-12 | `npm run check-docs` checks links and commands. QA follows the documented procedure. |

Only after host verification run `adb devices -l`. Require authorized physical ARM64, matching model and a local profile. Run `node host/cli.mjs <probe|matrix|lifecycle|report> --profile local.json` in that order, screening finalists from matrix results before lifecycle. With no target, record pending device evidence and hand off. Never treat simulated results as measured.

Report every attempt separately from rehearsal and primary schedule statistics. Use first scheduled outcomes for pass rates, successful primary trials for median and nearest-rank p90 timing and memory median/range, worst sampled RSS and complete paired blocks only. Require a predeclared per-profile p90 first-call ceiling and worst live and retained ceilings against B and N. Reject incomplete schedules, unsupported requirements, failed correctness, model loss or stale access. Allow the report to recommend no runtime. Defer production selection to matched CinchRT trials.

## 5. Risks & Rollback Plan

Renderer attribution and model retention may be unavailable on some devices. Mark affected measurements incomplete. Cold runtime startup excludes app launch and PSS excludes unobserved accelerator allocations. Stop the driver, close control channels, remove forwards and uninstall only the benchmark package on operator request. Production remains untouched.
