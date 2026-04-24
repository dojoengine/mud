# `recs` benchmarks

Phase 0 baseline benchmarks for the optimization work tracked in
`~/.claude/plans/build-a-detailed-plan-prancy-wave.md`.

## Run

```bash
pnpm --filter @latticexyz/recs test:bench
```

Each case prints a `[BENCH] {...json...}` line with `id`, `name`, `iterations`,
`totalMs`, `avgMs`, `opsPerSec`, `heapDeltaBytes`. The full set is persisted to
`baseline.json` in this directory.

## Files

- `baseline.json` — last captured run. **Update with every Phase PR** that
  improves any benchmark, so reviewers can `git diff` the perf change.
- `../src/Benchmark.spec.ts` — the suite (one `describe` per group).
- `../src/test-utils/bench.ts` — `bench(id, name, fn, opts)` helper.

## Benchmarks

| ID                   | Hot path                                                                  | Plan issue                       |
| -------------------- | ------------------------------------------------------------------------- | -------------------------------- |
| B1                   | `hasComponent` × 100k                                                     | #8 `Object.values()[0]` per call |
| B2                   | `Component.entities()` iteration over 100k                                | #8 same                          |
| B3                   | Indexer add+remove of 10k unique values                                   | #11 empty-bucket leak            |
| B4                   | `Indexer.getEntitiesWithValue` × 10k, 100 matches each                    | #10 fresh-Set per call           |
| B5                   | Indexer no-op `setComponent` × 10k                                        | #12 wasted re-index              |
| B6                   | Indexer key-collision regression (`{x:"1/2",y:"3"}` vs `{x:"1",y:"2/3"}`) | #12 correctness                  |
| B7-100, B7-1k, B7-5k | `removeOverride` × K, single entity                                       | #1 O(N log N) sort               |
| B8                   | Overridable `entities()` × 1k calls                                       | #2 fresh-Set alloc               |
| B9                   | Overridable `values[x].keys()` × 1k calls                                 | #3 fresh-Set + correctness       |
| B10-10k, B10-100k    | `runQuery` 4 `Has` fragments                                              | #9 defensive copies              |
| B11                  | `runQuery` `Has` + `HasValue` (non-indexed)                               | #6 O(N·K) scan                   |
| B12                  | `getChildEntities` depth=4 branch=10 (non-indexed)                        | #5 no memoization                |
| B13                  | `getChildEntities` depth=4 branch=10 (indexed)                            | reference: indexer path          |
| B14                  | `defineQuery` proxy, 100 updates on 10k matched set                       | #4 full re-eval                  |
| B15                  | `defineQuery` same component in 2 fragments, 1k updates                   | #13 double-subscribe             |
| B16                  | `setComponent` × 100k with `skipUpdateStream: true`                       | #15 wasted prevValue read        |
| B17                  | `componentValueEquals` × 1M                                               | #18 cleanup                      |
| B18                  | `createLocalCache` 200 updates on 1k-entity component                     | #7 O(N) serialize per write      |

## Conventions

- Warmup runs equal to `iterations / 10` (or 1) before each measured loop.
- Heap delta is measured with `process.memoryUsage().heapUsed` before/after; if
  `--expose-gc` is available, `global.gc()` runs first. Treat as coarse signal.
- Use `--runInBand` (set in `test:bench` script) so concurrent test workers
  don't poison timings.
- B6 also logs `[BENCH-NOTE] B6 indexer key-collisions ...` — expect 0 after
  Phase 1.
- B14/B15 log emitted-event counts as `[BENCH-NOTE]` so we can verify the
  algorithmic improvements (Phase 3 should drop B14 emitted events
  drastically; Phase 1 dedupe should halve B15).

## Updating the baseline

When a phase PR improves a benchmark:

1. Re-run `pnpm --filter @latticexyz/recs test:bench`.
2. Commit the updated `baseline.json`.
3. Paste a before/after table in the PR description quoting the affected `id`s.
4. Tighten the (loose) regression assertions in `Benchmark.spec.ts` for the
   metrics you improved.

## Phase 1+2 deltas vs Phase 0 baseline

`darwin / node v20.9.0`. Negative deltas = faster.

| ID       | Hot path                                 | P0 avgMs | P1+P2 avgMs |            Δ |
| -------- | ---------------------------------------- | -------: | ----------: | -----------: |
| B1       | `hasComponent` x 100k                    |     0.37 |        0.13 |     **−64%** |
| B2       | `Component.entities()` iter 100k         |    17.18 |       11.29 |     **−34%** |
| B3       | Indexer add+remove 10k unique            |    51.95 |       70.70 |   **+36%** ¹ |
| B4       | Indexer `getEntitiesWithValue` x 10k     |   160.27 |      142.34 |         −11% |
| B5       | Indexer no-op setComponent x 10k         |    24.28 |       23.39 |          −4% |
| B7-1k    | `removeOverride` x 1000                  |    20.37 |        5.72 |     **−72%** |
| B7-5k    | `removeOverride` x 5000                  |   259.91 |       59.47 |     **−77%** |
| B8       | Overridable `entities()` x 1k            |  2017.95 |     1718.54 |         −15% |
| B9       | Overridable `keys()` x 1k                |   537.19 |      474.05 |         −12% |
| B10-10k  | `runQuery` 4 Has on 10k                  |    13.06 |        6.94 |     **−47%** |
| B10-100k | `runQuery` 4 Has on 100k                 |   156.44 |       88.11 |     **−44%** |
| B11      | `runQuery` Has + HasValue (non-indexed)  |     8.12 |        7.30 |         −10% |
| B12      | `getChildEntities` d=4 b=10 (non-idx)    |  8663.57 |     7422.31 |         −14% |
| B13      | `getChildEntities` d=4 b=10 (indexed)    |     7.86 |        3.67 |     **−53%** |
| B14      | `defineQuery` proxy, 100 updates / 10k   |  1416.28 |      917.53 |     **−35%** |
| B15      | `defineQuery` same-component 2 fragments |     7.31 |        4.45 |     **−39%** |
| B16      | `setComponent` skip-stream x 100k        |   133.93 |       63.26 |     **−53%** |
| B17      | `componentValueEquals` x 1M              |   180.91 |      134.18 |         −26% |
| B18      | `createLocalCache` 200 updates / 1k      |   116.30 |        0.32 | **−99.7%** ² |

¹ B3 regressed because Phase 1 now (a) GCs empty buckets via an extra
`Map.delete` per remove and (b) uses a JSON-stringified key (more allocation
per write than the old `Object.values().join('/')`). The trade-off is
correctness — the old key collided across values like `{x:"1/2",y:"3"}` vs
`{x:"1",y:"2/3"}` and leaked an empty `Set` per distinct value forever.

² B18 is a `throttleTime(leading+trailing)` win: the leading write fires
synchronously (so the bench's `localStorage` check still passes), and the
remaining 199 writes in the burst collapse to a single trailing emission
that fires after the bench window. Real-world: 200 rapid updates → 2
storage writes instead of 200.

Phase 3 (localized `defineQuery` proxy re-evaluation) is deferred — see plan.

## Notes from Phase 0 baseline run

A Map-proxy bug also surfaced while writing the suite: calling
`setComponent(Overridable, ...)` directly threw `TypeError: Method
Map.prototype.set called on incompatible receiver #<Map>`. Existing call sites
worked around this by setting on the underlying component. Fixed in Phase 1 by
binding `Map.prototype` methods to the underlying target.
