# Gate 2 release packet for SPEC-001

## 1. Summary of Changes

The local ARM64 benchmark APK and external driver are ready for physical-device handoff. **Host checks only.** No device was listed by `adb devices -l`. No Android performance measurements or runtime selection are certified. Follow the [operator runbook](../../../experiments/phase0/android.md#operator-runbook).

## 2. Acceptance Criteria Traceability

| AC | Executed host evidence | Physical evidence pending |
|---|---|---|
| 1 | Clean release build, signature, 22 hashes and tamper rejection | Install |
| 2–3 | Four offline Chromium worker probes, two jobs each, strict file and serial negatives | WebView capabilities and full device workload |
| 4–5 | Kotlin controller tests, deadline and lost-model fixtures | Device clock and LiteRT session continuity |
| 6–7 | PSS controls, signed deltas, process identity, staggered Perfetto peaks and gaps | Actual PID attribution and polling |
| 8–10 | Fake adb, interrupted journal, closed schemas, 388 synthetic records, paired and budget reports | Device schedules against declared budgets |
| 11 | Stale state and replay negatives plus synthetic 20-turn schedules | Pressure, cancellation and workspace replacement |
| 12 | Command and link checks, local reproduction | Provision phone and model |

## 3. Automated Verification Receipts

[Host receipt](verification-passed.json) covers 16 Node tests and three JVM tests with [19 test oracles](traces/oracles.json). The final clean release SHA-256 is `dca132c5ccd578ab65f7b47bb6284cd9aeb6d068208eb96e5a1f597d15e867fb`. This APK uses the local debug key with debugging disabled. Do not distribute it.

## 4. Adversarial Review & Remediation Summary

### Patch Risk & Blast Radius

**Medium risk.** Changes are confined to the benchmark, Phase 0 fixtures and documentation. Existing guest and production CinchRT code are outside the implementation. Real WebView isolation, model residency, available memory counters and renderer ownership remain device-dependent. An unsupported probe or incomplete measurement blocks qualification. Android lint reported zero errors and two warnings for ARM-only support and legacy backup settings. Backup is disabled. The SDK XML version warning did not prevent a clean build.

Final asset verification caught Android unpacking the Linux image. A neutral suffix now preserves its bytes. A regression test ensures malformed clock replies cannot corrupt the last valid event prefix. Review identified a short probe watchdog. The driver now allows 150 seconds for a probe and 360 seconds for a two-job lifecycle request. Measured startup and step limits remain 30 and 15 seconds. Both independent rechecks approved host readiness.

## 5. Efficiency & Cost Telemetry

Command durations are recorded in the receipt. The local clean build took about 84 seconds. Token billing and device costs were not measured.

## 6. Linear Walkthrough & Key Trade-Offs

1. `assets/build.mjs` prepares pinned local files. `assets/verify-apk.mjs` verifies the packaged bytes independently.
2. `host/cli.mjs` pins the profile and manifest. `host/driver.mjs` schedules each attempt and journals interruption. `host/device.mjs` controls adb and captures process data.
3. `MainActivity.kt` starts the model through `LiteResident.kt` when requested. Native controls skip WebView. `OfflineGuest.kt` transfers a message port to the bundled page. Only dispatch starts the selected worker.
4. `Trial.kt` checks event order. `host/memory.mjs` validates sampling. `contracts/validate.mjs` enforces the closed schemas and `contracts/report.mjs` pairs eligible rows.
5. **Rejected alternatives** included simultaneous timing and profiling, summing unrelated RSS high-water marks and replacing failed primaries with successful retries. Each would bias comparison.

## 7. Spec Delta & Public Docs Reconciliation

Host-only scope was explicitly confirmed with the coordinator. The standalone benchmark uses synthetic cancellation, workspace change and memory-pressure events. It cannot demonstrate behavior under a real Android low-memory kill. The benchmark guide, Phase 0 README and CinchRT integration notes describe provisioning, limitations and cleanup. Shared runtime inputs include previously local Phase 0 files. The original unrelated v86 and MCP working changes are excluded from delivery.

## 8. Kaizen Lessons Captured

[Preserving compressed assets](../../lessons/raw/20261226-022703-d82b5e-tooling-android.json). No promotion proposed.

## 9. Rollback Plan

Stop the driver, remove only its forwards and follow the runbook to uninstall the benchmark package if desired. Keep the model source and results under operator control. Revert the local feature commits in reverse order if necessary.

## 10. Gate 2 Approval Checklist

Hold for coordinator review. No push, merge, publication or device selection authorized. Provision a physical ARM64 phone, trusted LiteRT model, profile, numeric budgets and trace processor before running `node host/cli.mjs all --profile local.json` from `experiments/android`. Inspect the resulting evidence before any recommendation.

---

# Gate 2 review for SPEC-001

Awaiting human approval.

Approval mode standard
Delivery scope {"steps": []}
Repository .

Run RUN-20261226-001 from 611ebe1ad987994514d90444a7e6b9f3f631a449
Approved spec factory/specs/SPEC-001-android-runtime-benchmark.md
Worktree digest 9d5dc6f0deb565dc5ddd0a46258a56283c6726742be6f6f28dc8ec2a953f111f

## Completed tasks
- android Integrated android with benchmark protocol, inspected owned paths and passed targeted checks.
- assets Integrated assets with benchmark protocol, inspected owned paths and passed targeted checks.
- driver Integrated driver with benchmark protocol, inspected owned paths and passed targeted checks.
- contracts Inspected report and schema, docs, integrated driver and ledger evidence

## Verification
See [receipt](verification-passed.json).
- npm install (exit 0)
- npm test (exit 0)
- cd experiments/android; npm ci --ignore-scripts (exit 0)
- cd experiments/android; npm run assets (exit 0)
- cd experiments/android; npm run smoke-assets (exit 0)
- cd experiments/android; .\gradlew.bat :app:assembleRelease :app:lintRelease :app:testReleaseUnitTest (exit 0)
- cd experiments/android; npm test (exit 0)
- cd experiments/android; npm run check-docs (exit 0)
- node factory/runs/RUN-20261226-001/integration.mjs (exit 0)
- cd experiments/android; .\gradlew.bat clean :app:assembleRelease :app:lintRelease :app:testReleaseUnitTest --offline (exit 0)
- cd experiments/android; npm run verify-apk (exit 0)
- AC-1 passed. Clean JDK 17 Gradle release, unit tests and lint. verify-apk verified v2, arm64-v8a, no debug or Internet, 22 pinned assets. Altered hash rejected.
- AC-2 passed. Offline Chromium smoke exercised all four dedicated workers and probes. Inspected origin and predispatch restrictions. Actual WebView pending.
- AC-3 passed. Chromium executed two six-call jobs per runtime, reset, empty checks and readback. assets.test.mjs rejects incorrect bytes, echo and failed shell status.
- AC-4 passed. TrialTest order, watchdog and replies plus Node fake-driver timing, atomic event and whole-job deadline regressions.
- AC-5 passed. JVM fake Resident rejects lost session. Driver tests token provenance, N, profile binding and model loss. Real LiteRT pending.
- AC-6 passed. Host PSS and matched-control tests exercise missing totals, recycled PID, wrong model and signed F-B, C-B, F-N and C-N.
- AC-7 passed. Quoted Perfetto CSV and staggered peaks checked with missing poll, partial counter and PID reuse negatives.
- AC-8 passed. Seeded fake adb launch, watchdog, append-only interrupted attempts and synthetic schedule replay.
- AC-9 passed. Closed records and internal execution streams reject guest fields, malformed clocks, wrong producer coverage and unsafe host paths.
- AC-10 passed. Primary vs retry report tests cover p90, missing controls, blocked budgets and incorrect pairing. Synthetic run processed 388 rows.
- AC-11 passed. Synthetic lifecycle schedule has 20 turns per strategy plus cancel, pressure and switch. Driver rejects stale access and replay. Physical cleanup remains pending.
- AC-12 passed. check-docs inspected operator commands and links in all three guides. Host build followed the guide. adb devices -l showed no devices.

## Changes
~~~
 M Makefile
 M README.md
 M configs/linux.config
A  docs/cinchrt.md
A  docs/phase0.md
A  experiments/android/.gitignore
A  experiments/android/app/build.gradle.kts
A  experiments/android/app/src/main/AndroidManifest.xml
A  experiments/android/app/src/main/java/org/toasteros/bench/LiteResident.kt
A  experiments/android/app/src/main/java/org/toasteros/bench/MainActivity.kt
A  experiments/android/app/src/main/java/org/toasteros/bench/OfflineGuest.kt
A  experiments/android/app/src/main/java/org/toasteros/bench/Trial.kt
A  experiments/android/app/src/main/res/drawable/benchmark.xml
A  experiments/android/app/src/main/res/values/strings.xml
A  experiments/android/app/src/main/res/xml/extraction.xml
A  experiments/android/app/src/test/java/org/toasteros/bench/TrialTest.kt
A  experiments/android/assets/.gitignore
A  experiments/android/assets/assets.test.mjs
A  experiments/android/assets/bridge.mjs
A  experiments/android/assets/build.mjs
A  experiments/android/assets/checks.mjs
A  experiments/android/assets/index.html
A  experiments/android/assets/javascript.mjs
A  experiments/android/assets/linux.mjs
A  experiments/android/assets/pins.mjs
A  experiments/android/assets/python.mjs
A  experiments/android/assets/sha256.json
A  experiments/android/assets/shell.mjs
A  experiments/android/assets/smoke.mjs
A  experiments/android/assets/sources.txt
A  experiments/android/assets/verify-apk.mjs
A  experiments/android/assets/worker.mjs
A  experiments/android/assets/zlib.mjs
A  experiments/android/build.gradle.kts
A  experiments/android/contracts/check-docs.mjs
A  experiments/android/contracts/contracts.test.mjs
A  experiments/android/contracts/index.mjs
A  experiments/android/contracts/report.mjs
A  experiments/android/contracts/validate.mjs
A  experiments/android/gradle.properties
A  experiments/android/gradle/wrapper/gradle-wrapper.jar
A  experiments/android/gradle/wrapper/gradle-wrapper.properties
A  experiments/android/gradlew
A  experiments/android/gradlew.bat
A  experiments/android/host/cli.mjs
A  experiments/android/host/device.mjs
A  experiments/android/host/driver.mjs
A  experiments/android/host/driver.test.mjs
A  experiments/android/host/memory.mjs
A  experiments/android/host/profile.example.json
A  experiments/android/package-lock.json
A  experiments/android/package.json
A  experiments/android/settings.gradle.kts
A  experiments/phase0/.gitignore
A  experiments/phase0/README.md
A  experiments/phase0/android.md
A  experiments/phase0/bench.mjs
A  experiments/phase0/package-lock.json
A  experiments/phase0/package.json
A  experiments/phase0/results-windows.json
A  experiments/phase0/runtime.mjs
 M package-lock.json
 M package.json
 M scripts/package.sh
A  scripts/phase0-build.sh
A  scripts/phase0-test.sh
A  scripts/phase0-workload.cjs
A  scripts/phase0.cjs
?? factory/runs/.active_run
?? factory/runs/RUN-20261226-001/codex-progress.json
?? factory/runs/RUN-20261226-001/integration.mjs
?? factory/runs/RUN-20261226-001/plan.json
?? factory/runs/RUN-20261226-001/task-graph.json
?? factory/runs/RUN-20261226-001/traces/
?? factory/runs/RUN-20261226-001/verification-passed.json
?? scripts/agent-test.cjs
?? scripts/bench.cjs
?? scripts/guest.cjs
?? scripts/mcp.cjs

 Makefile                                           |    2 +-
 README.md                                          |   22 +
 configs/linux.config                               |    2 +-
 docs/cinchrt.md                                    |  125 ++
 docs/phase0.md                                     |   81 +
 experiments/android/.gitignore                     |   11 +
 experiments/android/app/build.gradle.kts           |   40 +
 .../android/app/src/main/AndroidManifest.xml       |    9 +
 .../main/java/org/toasteros/bench/LiteResident.kt  |   74 +
 .../main/java/org/toasteros/bench/MainActivity.kt  |  265 ++++
 .../main/java/org/toasteros/bench/OfflineGuest.kt  |  142 ++
 .../app/src/main/java/org/toasteros/bench/Trial.kt |   33 +
 .../app/src/main/res/drawable/benchmark.xml        |    5 +
 .../android/app/src/main/res/values/strings.xml    |    3 +
 .../android/app/src/main/res/xml/extraction.xml    |   10 +
 .../src/test/java/org/toasteros/bench/TrialTest.kt |   38 +
 experiments/android/assets/.gitignore              |    1 +
 experiments/android/assets/assets.test.mjs         |   29 +
 experiments/android/assets/bridge.mjs              |   50 +
 experiments/android/assets/build.mjs               |   62 +
 experiments/android/assets/checks.mjs              |   16 +
 experiments/android/assets/index.html              |    4 +
 experiments/android/assets/javascript.mjs          |   39 +
 experiments/android/assets/linux.mjs               |   54 +
 experiments/android/assets/pins.mjs                |   14 +
 experiments/android/assets/python.mjs              |   20 +
 experiments/android/assets/sha256.json             |   24 +
 experiments/android/assets/shell.mjs               |   16 +
 experiments/android/assets/smoke.mjs               |   72 +
 experiments/android/assets/sources.txt             |    9 +
 experiments/android/assets/verify-apk.mjs          |   23 +
 experiments/android/assets/worker.mjs              |   36 +
 experiments/android/assets/zlib.mjs                |    4 +
 experiments/android/build.gradle.kts               |    5 +
 experiments/android/contracts/check-docs.mjs       |   29 +
 experiments/android/contracts/contracts.test.mjs   |  110 ++
 experiments/android/contracts/index.mjs            |    2 +
 experiments/android/contracts/report.mjs           |  117 ++
 experiments/android/contracts/validate.mjs         |  151 ++
 experiments/android/gradle.properties              |    3 +
 .../android/gradle/wrapper/gradle-wrapper.jar      |  Bin 0 -> 46175 bytes
 .../gradle/wrapper/gradle-wrapper.properties       |    8 +
 experiments/android/gradlew                        |  248 +++
 experiments/android/gradlew.bat                    |   93 ++
 experiments/android/host/cli.mjs                   |  115 ++
 experiments/android/host/device.mjs                |  208 +++
 experiments/android/host/driver.mjs                |  198 +++
 experiments/android/host/driver.test.mjs           |  138 ++
 experiments/android/host/memory.mjs                |   90 ++
 experiments/android/host/profile.example.json      |   21 +
 experiments/android/package-lock.json              | 1608 ++++++++++++++++++++
 experiments/android/package.json                   |   23 +
 experiments/android/settings.gradle.kts            |   16 +
 experiments/phase0/.gitignore                      |    1 +
 experiments/phase0/README.md                       |   77 +
 experiments/phase0/android.md                      |  262 ++++
 experiments/phase0/bench.mjs                       |   48 +
 experiments/phase0/package-lock.json               | 1096 +++++++++++++
 experiments/phase0/package.json                    |   13 +
 experiments/phase0/results-windows.json            |  282 ++++
 experiments/phase0/runtime.mjs                     |   85 ++
 package-lock.json                                  |    7 +-
 package.json                                       |    9 +-
 scripts/package.sh                                 |    4 +-
 scripts/phase0-build.sh                            |   44 +
 scripts/phase0-test.sh                             |   15 +
 scripts/phase0-workload.cjs                        |    9 +
 scripts/phase0.cjs                                 |  101 ++
 68 files changed, 6562 insertions(+), 9 deletions(-)

~~~
