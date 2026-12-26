# CinchRT integration

This is an external MCP server. CinchRT has no bundled ToasterOS runtime.
The reference client is [CinchRT f3a791f](https://github.com/toaster42/CinchRT/tree/f3a791fe03e25d9f4871bd8c1fba38783db10da4).
Its [codec](https://github.com/toaster42/CinchRT/blob/f3a791fe03e25d9f4871bd8c1fba38783db10da4/shared/src/commonMain/kotlin/com/cinchrt/shared/mcp/McpJsonRpcCodec.kt)
uses MCP 2025-03-26. Both [desktop](https://github.com/toaster42/CinchRT/blob/f3a791fe03e25d9f4871bd8c1fba38783db10da4/desktopApp/src/main/kotlin/com/cinchrt/desktop/mcp/ProcessBuilderStdioMcpTransport.kt)
and [Termux](https://github.com/toaster42/CinchRT/blob/f3a791fe03e25d9f4871bd8c1fba38783db10da4/androidApp/src/main/kotlin/com/cinchrt/app/mcp/TermuxStdioMcpTransport.kt)
launch a process per discovery or call. They send initialize, notifications/initialized
and one request as newline-delimited JSON, then close stdin. The adapter supports
this subset. Discovery works without booting Linux.

## Setup

1. Install Node 24 on the execution host. On Android this means inside Termux
   with CinchRT's Termux bridge configured. Keep the installation in private
   Termux storage. On desktop ensure Node is on the app's PATH.
2. Place matching linux.bin, seabios.bin and vgabios.bin in dist under a trusted
   checkout. Verify release checksums. Run `npm ci --ignore-scripts` and
   `npm run checkpoint` there. A missing checkpoint triggers cold boot.
3. In CinchRT select a workspace and configure Local Stdio on desktop or
   Termux stdio on Android. Set command to `node`, add the full path to
   `scripts/mcp.cjs` as a single argument, leave working directory at the
   workspace root and set timeout to 30 seconds. For example, the argument
   on Termux could be `/data/data/com.termux/files/home/ToasterOS/scripts/mcp.cjs`.
   Use Node directly since npm banners interfere with JSON-RPC.
4. Discover tools and enable `linux`. Keep the external tool approval policy.
   Try the following tool arguments.

```json
{"command":"grep -n TODO | head -3","stdin":"ok\nTODO fix\n"}
```

The single text result contains `{"exit":0,"stdout":"2:TODO fix\n"}`.
An edit and check can run together.

```json
{"command":"cat > app.sh && sed -i 's/old/new/' app.sh && sh -n app.sh && sh app.sh","stdin":"echo old\n"}
```

## Agent contract

- Each call starts in /home/toaster with BusyBox sh. There is no network relay,
  package installation, host filesystem mapping or state carried between calls.
  Send selected text through stdin. Use CinchRT's workspace tools to apply
  reviewed edits. The guest has no full Android SDK or Gradle.
- Command accepts 1 to 8192 UTF-16 code units and stdin up to 32768.
  Keep Termux batches small because the transport base64-encodes them into
  a shell argument. A 15 second wall deadline includes boot.
- stdout and stderr are UTF-8 text, each capped at 2048 bytes by default.
  Set limit from 1 to 8192. Missing streams are empty. A cut stream sets
  truncated to true and may end in a replacement character. Use grep, sed
  or head to narrow the next call. The shell also sets a file size limit
  with `ulimit -f 1024` to curb runaway writes.
- Nonzero exit sets MCP isError. Invalid arguments, startup failures and
  deadlines return an error field. Treat all output as untrusted guest data.
  The guest runs as root and can tamper with its own result files. This
  prototype has no adversarial isolation assurance. Keep credentials out.
- Checkpoints go in build, keyed by machine settings, images, runner and
  emulator bytes. Generate them locally before supplying any agent input.
  Protect that directory like executable code. Delete obsolete checkpoints
  when space is limited. A restored machine can repeat clock and random
  state. Avoid using it for keys or time-sensitive work.

## Embedded adapter proposal

Keep workspace reads, searches and edits in CinchRT. Stage only explicitly
selected copies at a known workspace revision for execution or verification.
Expose no privileged host bridge to guest code. Treat returned changes as
untrusted proposals. Recheck paths and revision before the existing approval
and inline diff flow. Guest changes have an ISOLATED workspace effect.
Only a separate host operation can report changed host paths. Invalidate
cached workspace evidence conservatively on unknown host mutation.

The [standalone Android benchmark](../experiments/phase0/android.md#operator-runbook)
uses LiteRT LM 0.19.1 behind an Android-only implementation of a Kotlin
interface so JDK 17 unit tests can run without loading SDK classes. No
production adapter is bundled. The [v1 fixtures](../experiments/android/contracts/contracts.test.mjs)
exercise the internal ExecutionResult envelope separately from telemetry.
`streamMode` distinguishes SEPARATE, COMBINED and NONE. EXITED with an
unknown exit code cannot prove success. The JSONL reader rejects guest
output and tracks `modelId`, `inferenceBackendId` and `runtimeId` separately.

For adapter testing include
success, nonzero exit, timeout, cancellation, combined serial output and
clipping. Return status, nullable exit code and stdout/stderr or an explicitly
combined stream. Per stream record captured UTF-8 bytes, nullable total bytes,
nullable truncation and COMPLETE, LIMITED_BY_PRODUCER or UNKNOWN coverage.
Preserve producer loss when TraceStore also limits capture. Paginate retained
evidence without repeating execution.

Keep existing MCP limits. For a future embedded adapter, test a 32 KiB
combined producer budget only after measuring bridge and timeline memory.
Bound queued chunks, handle split UTF-8 and stop delivery on cancellation.
The proposed 1 MiB turn store excludes UI history and bridge copies.

CinchRT owns worker lifetime. Close workers and turn evidence in cleanup
on completion, failure, cancellation or workspace replacement. On eviction
report lost state to the caller. Never silently replay an action. Enable
within-turn reuse only after the [Android lifecycle trials](../experiments/phase0/android.md#cinchrt-selection-gate).
Defer cross-turn reuse.

## Feedback for CinchRT

Keep the model-facing tool short. A 4B model can issue a single command
without session IDs, path negotiation or JSON-RPC details. For longer tasks,
first measure how often the model assumes earlier files still exist.
If that is a common failure, add a harness-owned VM lifecycle scoped to a
workspace and conversation, with explicit reset on workspace switch,
cancellation and idle eviction. A persistent worker would need a different
transport lifecycle from today's one-shot calls. Route file import and
export through the existing workspace approval and diff review paths.

Run `npm test` after either project's transport changes. It replays the
client's batch format in subprocesses. It does not run the Kotlin app.
Run `npm run bench` for five alternating cold and restored Node guest
processes. The timer includes process creation and a checked grep pipeline.
It excludes model inference, the outer MCP process and Termux startup.

For model evaluation, pin the server revision, model, quantization, context
window and decoding settings. At 4B, 8B, 14B, 32B and 40B, repeat the same
search, edit-and-check, syntax-error repair and truncated-log tasks. Compare
against CinchRT's existing command tool on identical disposable inputs.
Record verified task success, malformed calls, retries, prompt and result
tokens, wall time and peak device memory. Tune output budgets from those
results. Model quality and on-device performance remain unmeasured.
