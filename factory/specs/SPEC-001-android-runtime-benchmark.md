# SPEC-001: Android runtime benchmark and host driver

- **Status**: `gate1_approved`
- **Target Project**: `.`
- **Owner / Requester**: CinchRT and ToasterOS joint project, Track B
- **Created**: 2026-12-25
- **Track**: feature

## 1. Problem Statement

Desktop RSS and VM readiness cannot establish the cost of a correct first tool call on a phone with a loaded model. Measure both the incremental runtime and the full WebView feature against native operation.

## 2. Target Users & Context

CinchRT maintainers need comparable ARM64 release measurements and an explicit unsupported outcome for each of four runtime integrations.

## 3. Scope

### In Scope

Standalone APK, offline fixtures, resident controls, host automation, validation and reporting per the [technical spec](SPEC-001-android-runtime-benchmark-tech-spec.md).

### Domain scenarios and design decisions

The [glossary](../knowledge/GLOSSARY.md) defines startup, residency, controls and retries. Host fixtures qualify the runner. Device evidence separately qualifies candidates.

### Public Docs & Project Page Impact

Update `experiments/phase0/README.md`, `experiments/phase0/android.md` and `docs/cinchrt.md` with reproduction, interpretation and integration limits. No public site changes.

### Roadmap Alignment Check

- **Roadmap File**: `factory/knowledge/ROADMAP.md`
- **Matches Existing Roadmap Item?**: Yes
- **Classification**: roadmap_feature
- **Roadmap Spec Number Adjustment**: None

### Non-Goals (Explicitly Out of Scope)

No production CinchRT adapter, model redistribution, session persistence, v86 transport changes, publishing or automatic winner.

## 4. Functional Requirements & User Stories

An operator can build locally, probe offline support, run a seeded matrix, resume after a failed attempt and audit a report against immutable records. A reviewer can reproduce failures without accessing guest output.

## 5. Acceptance Criteria (Testable)

- **AC-1**: A clean wrapper build produces a locally signed, non-debuggable ARM64 release APK. Verify signature, manifest and four offline asset inventories against pinned hashes. A changed asset fails verification.
- **AC-2**: Offline device probes exercise worker and bridge support per adapter. Unsupported capabilities yield a reason code and allow other candidates to continue. Normal bootstrap loads no backend before dispatch.
- **AC-3**: All six calls pass in order and final readback matches all three files exactly. Wrong neighbor, echoed completion and failed status invalidate the attempt.
- **AC-4**: Controller tests enforce ordered monotonic events, stale reply rejection and watchdog outcomes. Timing runs exclude memory instrumentation and report validated first-call, ready, task and total costs.
- **AC-5**: Unloaded, resident and resident native-only controls are distinguishable. Confirm model session continuity and separate 4096 and 8192 profiles. Reject eviction and unverifiable residency.
- **AC-6**: PID fixtures and device snapshots yield B/R/F/C and paired N PSS totals and signed deltas. Missing controls, PID reuse or incomplete attribution cannot produce affected comparisons.
- **AC-7**: Perfetto replay computes the maximum simultaneous RSS sum and baseline delta. Offset peaks and dropped samples exercise the parser. Incomplete traces cannot qualify.
- **AC-8**: Fake adb tests verify seeded scheduling, fresh processes, watchdogs, append-only retries and resume. Real runs retain every failure, rehearsal and unsupported outcome.
- **AC-9**: Canonical v1 JSONL (modelId, inferenceBackendId) and ExecutionResult (schemaVersion 1, streamMode, uppercase status, constrained mutatedPaths) fixture tests reject unknown fields, guest text in telemetry, fabricated counts, invalid coverage and inconsistent event or control identities.
- **AC-10**: Golden reports verify denominators, paired differences, median, p90, ranges and budget decisions. Missing budgets or insufficient device evidence leave selection open.
- **AC-11**: Finalist mode records 20 turns per lifecycle strategy plus idle control and separate cancellation, workspace replacement and pressure cases. Stale state, replay or lost model disqualifies reuse.
- **AC-12**: The three scoped docs cover local build, model provisioning, device commands, budgets, interpretation and cleanup. Reproduce host checks and distinguish pending device evidence in QA.

## 6. Security, Privacy & Operational Requirements

Use synthetic files and trusted local assets only. Keep model, keys, traces and device identifiers outside Git. No host workspace access, arbitrary bridge commands or raw guest text in reports.

## 7. Open Questions & Decisions

No unresolved design questions. Device budgets are mandatory run inputs for selection. Missing hardware triggers a handoff after host verification.

## 8. Gate 1 Approval

- **Approved By**: `CinchRT project coordinator`
- **Approved At**: `2026-12-26T02:07:22Z`
- **Run ID**: `RUN-20261226-001`