# Benchmark glossary

| Term | Meaning | Scenario | Decision / ADR | Acceptance criterion |
|---|---|---|---|---|
| First call | Validated t1 minus dispatch t0 | Ready without a valid file operation has no successful latency | [Timing](../specs/SPEC-001-android-runtime-benchmark.md) | AC-4 |
| Resident | Same model session alive with retained context | Reload after eviction fails the attempt | [Model](../specs/SPEC-001-android-runtime-benchmark.md) | AC-5 |
| Native control N | Matched resident process without WebView | Missing N prevents full-cost deltas even if B exists | [Memory](../specs/SPEC-001-android-runtime-benchmark.md) | AC-6 |
| Attempt | One scheduled execution including failures | Retry receives a new ID and cannot erase a timeout | [Driver](../specs/SPEC-001-android-runtime-benchmark.md) | AC-8 |
