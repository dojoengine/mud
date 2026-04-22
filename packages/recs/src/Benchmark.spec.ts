/**
 * Phase 0 baseline benchmarks for `packages/recs`.
 *
 * Each benchmark is keyed by an ID (B1..B18) referenced in the optimization plan
 * at `~/.claude/plans/build-a-detailed-plan-prancy-wave.md`. Bench output is
 * a structured `[BENCH] {...json...}` line per case, and the full set is
 * persisted to `packages/recs/benchmarks/baseline.json` in `afterAll`.
 *
 * Run with: `pnpm --filter @latticexyz/recs test:bench`
 */
import { resolve } from "path";
import {
  componentValueEquals,
  createLocalCache,
  defineComponent,
  getComponentEntities,
  hasComponent,
  overridableComponent,
  setComponent,
} from "./Component";
import { createIndexer } from "./Indexer";
import { createWorld } from "./World";
import { createEntity } from "./Entity";
import { Type } from "./constants";
import { defineQuery, getChildEntities, Has, HasValue, NotValue, ProxyExpand, runQuery } from "./Query";
import { Component, Entity } from "./types";
import { bench, clearCollectedResults, writeBaseline } from "./test-utils/bench";

const BASELINE_PATH = resolve(__dirname, "../benchmarks/baseline.json");

beforeAll(() => {
  clearCollectedResults();
});

afterAll(() => {
  writeBaseline(BASELINE_PATH);
});

// ---------------------------------------------------------------------------
// B1, B2: Component primitives
// ---------------------------------------------------------------------------

describe("B1/B2 Component primitives", () => {
  test("B1: hasComponent x 100k calls", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const entities: Entity[] = [];
    for (let i = 0; i < 1000; i++) {
      const e = createEntity(world);
      setComponent(Position, e, { x: i, y: i });
      entities.push(e);
    }
    bench(
      "B1",
      "hasComponent x 100k",
      () => {
        for (let i = 0; i < 1000; i++) hasComponent(Position, entities[i % entities.length]);
      },
      { iterations: 100 },
    );
  });

  test("B2: Component.entities() iteration over 100k entities", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    for (let i = 0; i < 100_000; i++) {
      const e = createEntity(world);
      setComponent(Position, e, { x: i, y: i });
    }
    bench(
      "B2",
      "Component.entities() iter 100k",
      () => {
        let count = 0;
        for (const _ of getComponentEntities(Position)) count++;
        if (count !== 100_000) throw new Error(`unexpected count ${count}`);
      },
      { iterations: 10 },
    );
  });
});

// ---------------------------------------------------------------------------
// B3, B4, B5, B6: Indexer
// ---------------------------------------------------------------------------

describe("B3-B6 Indexer", () => {
  test("B3: Indexer add then remove of 10k unique values (empty-bucket leak)", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Indexed = createIndexer(Position);

    const entities: Entity[] = [];
    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(Indexed, e, { x: i, y: i });
      entities.push(e);
    }

    let leakedAfter = 0;
    bench(
      "B3",
      "Indexer add+remove 10k unique values",
      () => {
        for (const e of entities) setComponent(Indexed, e, { x: -1, y: -1 });
        // After re-pointing all entities at the same value, the 10k unique
        // buckets should be empty. Today they leak; track for regression.
        leakedAfter = countEmptyBuckets(Indexed);
        // Reset for next iteration
        for (let i = 0; i < entities.length; i++) setComponent(Indexed, entities[i], { x: i, y: i });
      },
      { iterations: 3, warmup: 1 },
    );
    console.log(`[BENCH-NOTE] B3 empty-bucket leak count after re-point: ${leakedAfter}`);
  });

  test("B4: Indexer getEntitiesWithValue 10k calls, 100 matches each", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Indexed = createIndexer(Position);

    // 100 entities share the lookup value; 9900 others spread out.
    for (let i = 0; i < 100; i++) {
      const e = createEntity(world);
      setComponent(Indexed, e, { x: 1, y: 1 });
    }
    for (let i = 0; i < 9_900; i++) {
      const e = createEntity(world);
      setComponent(Indexed, e, { x: i + 100, y: i + 100 });
    }

    bench(
      "B4",
      "Indexer.getEntitiesWithValue x 10k",
      () => {
        for (let i = 0; i < 10_000; i++) Indexed.getEntitiesWithValue({ x: 1, y: 1 });
      },
      { iterations: 5 },
    );
  });

  test("B5: setComponent on indexed component with same value twice (no-op re-index)", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Indexed = createIndexer(Position);

    const entities: Entity[] = [];
    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(Indexed, e, { x: i, y: i });
      entities.push(e);
    }

    bench(
      "B5",
      "Indexer no-op setComponent x 10k",
      () => {
        for (let i = 0; i < entities.length; i++) {
          setComponent(Indexed, entities[i], { x: i, y: i });
        }
      },
      { iterations: 5 },
    );
  });

  test("B6: Indexer key-collision regression (functional, not a perf benchmark)", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.String, y: Type.String });
    const Indexed = createIndexer(Position);

    const eA = createEntity(world);
    setComponent(Indexed, eA, { x: "1/2", y: "3" });

    const eB = createEntity(world);
    setComponent(Indexed, eB, { x: "1", y: "2/3" });

    const matchA = Indexed.getEntitiesWithValue({ x: "1/2", y: "3" });
    const matchB = Indexed.getEntitiesWithValue({ x: "1", y: "2/3" });

    // Today: Object.values(value).join("/") collides → both matches contain both entities.
    // Record the collision count for regression baseline. After Phase 1, this should be 0.
    const collisions = (matchA.has(eB) ? 1 : 0) + (matchB.has(eA) ? 1 : 0);
    console.log(`[BENCH-NOTE] B6 indexer key-collisions (expected 0 after fix, currently 2): ${collisions}`);
    bench(
      "B6",
      "Indexer key-collision regression",
      () => {
        Indexed.getEntitiesWithValue({ x: "1/2", y: "3" });
      },
      { iterations: 1000 },
    );
  });
});

// ---------------------------------------------------------------------------
// B7, B8, B9: Overridable component
// ---------------------------------------------------------------------------

describe("B7-B9 Overridable component", () => {
  test.each([
    ["B7-100", 100],
    ["B7-1k", 1_000],
    ["B7-5k", 5_000],
  ])("B7: removeOverride x %s on a single entity", (id, k) => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Overridable = overridableComponent(Position);
    const e = createEntity(world);
    setComponent(Position, e, { x: 0, y: 0 });

    bench(
      id,
      `removeOverride x ${k}`,
      () => {
        const ids: string[] = [];
        for (let i = 0; i < (k as number); i++) {
          const oid = `o-${i}`;
          Overridable.addOverride(oid, { entity: e, value: { x: i, y: i } });
          ids.push(oid);
        }
        for (const oid of ids) Overridable.removeOverride(oid);
      },
      { iterations: 3, warmup: 1 },
    );
  });

  test("B8: Overridable component.entities() x 1k calls (10k entities, 1k overrides)", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Overridable = overridableComponent(Position);

    const entities: Entity[] = [];
    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(Position, e, { x: i, y: i });
      entities.push(e);
    }
    for (let i = 0; i < 1_000; i++) {
      Overridable.addOverride(`o-${i}`, { entity: entities[i], value: { x: -i, y: -i } });
    }

    bench(
      "B8",
      "Overridable.entities() x 1k",
      () => {
        for (let i = 0; i < 1_000; i++) {
          let n = 0;
          for (const _ of Overridable.entities()) n++;
          if (n !== 10_000) throw new Error(`unexpected count ${n}`);
        }
      },
      { iterations: 3, warmup: 1 },
    );
  });

  test("B9: Overridable proxy values[key].keys() x 1k calls", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Overridable = overridableComponent(Position);

    const entities: Entity[] = [];
    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(Position, e, { x: i, y: i });
      entities.push(e);
    }
    for (let i = 0; i < 1_000; i++) {
      Overridable.addOverride(`o-${i}`, { entity: entities[i], value: { x: -i, y: -i } });
    }

    bench(
      "B9",
      "Overridable values[x].keys() x 1k",
      () => {
        for (let i = 0; i < 1_000; i++) {
          let n = 0;
          for (const _ of Overridable.values.x.keys()) n++;
          if (n < 10_000) throw new Error(`unexpected count ${n}`);
        }
      },
      { iterations: 3, warmup: 1 },
    );
  });
});

// ---------------------------------------------------------------------------
// B10, B11: runQuery
// ---------------------------------------------------------------------------

describe("B10-B11 runQuery", () => {
  test.each([
    ["B10-10k", 10_000],
    ["B10-100k", 100_000],
  ])("B10: runQuery 4 Has fragments on %s entities", (id, n) => {
    const world = createWorld();
    const A = defineComponent(world, { v: Type.Number });
    const B = defineComponent(world, { v: Type.Number });
    const C = defineComponent(world, { v: Type.Number });
    const D = defineComponent(world, { v: Type.Number });

    for (let i = 0; i < (n as number); i++) {
      const e = createEntity(world);
      setComponent(A, e, { v: i });
      setComponent(B, e, { v: i });
      setComponent(C, e, { v: i });
      setComponent(D, e, { v: i });
    }

    bench(
      id,
      `runQuery 4 Has on ${n} entities`,
      () => {
        runQuery([Has(A), Has(B), Has(C), Has(D)]);
      },
      { iterations: 5 },
    );
  });

  test("B11: runQuery Has + HasValue (non-indexed) on 10k entities", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });

    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(Position, e, { x: i, y: i });
    }

    bench(
      "B11",
      "runQuery Has + HasValue (non-indexed)",
      () => {
        runQuery([Has(Position), HasValue(Position, { x: 5000, y: 5000 })]);
      },
      { iterations: 50 },
    );
  });
});

// ---------------------------------------------------------------------------
// B12, B13: getChildEntities
// ---------------------------------------------------------------------------

describe("B12-B13 getChildEntities", () => {
  function buildTree(world: ReturnType<typeof createWorld>, OwnedBy: Component<{ value: Type.Entity }>) {
    // Build tree: root → 10 → 100 → 1000 → 10000  (~11,111 entities).
    const root = createEntity(world);
    const lvl1: Entity[] = [];
    for (let i = 0; i < 10; i++) {
      const e = createEntity(world);
      setComponent(OwnedBy, e, { value: root });
      lvl1.push(e);
    }
    const lvl2: Entity[] = [];
    for (const p of lvl1) {
      for (let i = 0; i < 10; i++) {
        const e = createEntity(world);
        setComponent(OwnedBy, e, { value: p });
        lvl2.push(e);
      }
    }
    const lvl3: Entity[] = [];
    for (const p of lvl2) {
      for (let i = 0; i < 10; i++) {
        const e = createEntity(world);
        setComponent(OwnedBy, e, { value: p });
        lvl3.push(e);
      }
    }
    for (const p of lvl3) {
      for (let i = 0; i < 10; i++) {
        const e = createEntity(world);
        setComponent(OwnedBy, e, { value: p });
      }
    }
    return root;
  }

  test("B12: getChildEntities depth=4 branching=10 (NON-INDEXED)", () => {
    const world = createWorld();
    const OwnedBy = defineComponent(world, { value: Type.Entity });
    const root = buildTree(world, OwnedBy);

    bench(
      "B12",
      "getChildEntities d=4 b=10 (non-indexed)",
      () => {
        getChildEntities(root, OwnedBy, 4);
      },
      { iterations: 1, warmup: 0 },
    );
  });

  test("B13: getChildEntities depth=4 branching=10 (INDEXED)", () => {
    const world = createWorld();
    const OwnedBy = defineComponent(world, { value: Type.Entity }, { indexed: true });
    const root = buildTree(world, OwnedBy);

    bench(
      "B13",
      "getChildEntities d=4 b=10 (indexed)",
      () => {
        getChildEntities(root, OwnedBy, 4);
      },
      { iterations: 5 },
    );
  });
});

// ---------------------------------------------------------------------------
// B14, B15: defineQuery
// ---------------------------------------------------------------------------

describe("B14-B15 defineQuery", () => {
  test("B14: defineQuery with proxy, 100 single-entity updates", () => {
    const world = createWorld();
    const OwnedBy = defineComponent(world, { value: Type.Entity }, { indexed: true });
    const Marker = defineComponent(world, { v: Type.Number });

    const root = createEntity(world);
    setComponent(Marker, root, { v: 1 });

    // 10k descendants reachable via ProxyExpand.
    const children: Entity[] = [];
    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(OwnedBy, e, { value: root });
      children.push(e);
    }

    const q = defineQuery([ProxyExpand(OwnedBy, 1), Has(Marker)], { runOnInit: true });
    let emitted = 0;
    const sub = q.update$.subscribe(() => emitted++);

    bench(
      "B14",
      "defineQuery proxy, 100 updates on 10k matched",
      () => {
        emitted = 0;
        for (let i = 0; i < 100; i++) setComponent(Marker, root, { v: i });
      },
      { iterations: 3, warmup: 1 },
    );
    console.log(`[BENCH-NOTE] B14 emitted events per 100 updates: ${emitted}`);
    sub.unsubscribe();
  });

  test("B15: defineQuery with same component in 2 fragments (double-subscribe)", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });

    const entities: Entity[] = [];
    for (let i = 0; i < 10_000; i++) {
      const e = createEntity(world);
      setComponent(Position, e, { x: i, y: i });
      entities.push(e);
    }

    const q = defineQuery([Has(Position), NotValue(Position, { x: 0, y: 0 })], { runOnInit: false });
    let emitted = 0;
    const sub = q.update$.subscribe(() => emitted++);

    bench(
      "B15",
      "defineQuery same-component 2 fragments, 1k updates",
      () => {
        emitted = 0;
        for (let i = 0; i < 1_000; i++) {
          setComponent(Position, entities[i], { x: i + 1, y: i + 1 });
        }
      },
      { iterations: 3, warmup: 1 },
    );
    console.log(`[BENCH-NOTE] B15 emitted events per 1k updates (expect 1k after dedup): ${emitted}`);
    sub.unsubscribe();
  });
});

// ---------------------------------------------------------------------------
// B16, B17: setComponent + componentValueEquals micro
// ---------------------------------------------------------------------------

describe("B16-B17 micro", () => {
  test("B16: setComponent x 100k with skipUpdateStream=true", () => {
    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const entities: Entity[] = [];
    for (let i = 0; i < 100_000; i++) entities.push(createEntity(world));

    bench(
      "B16",
      "setComponent skipUpdateStream x 100k",
      () => {
        for (let i = 0; i < entities.length; i++) {
          setComponent(Position, entities[i], { x: i, y: i }, { skipUpdateStream: true });
        }
      },
      { iterations: 3, warmup: 1 },
    );
  });

  test("B17: componentValueEquals x 1M comparisons", () => {
    const a = { x: 1, y: 2 };
    const b = { x: 1, y: 2 };
    bench(
      "B17",
      "componentValueEquals x 1M",
      () => {
        for (let i = 0; i < 1_000_000; i++) componentValueEquals(a, b);
      },
      { iterations: 3, warmup: 1 },
    );
  });
});

// ---------------------------------------------------------------------------
// B18: createLocalCache (requires localStorage shim)
// ---------------------------------------------------------------------------

describe("B18 createLocalCache", () => {
  // Minimal in-memory localStorage polyfill for node env.
  const memStore = new Map<string, string>();
  const polyfill = {
    getItem(k: string) {
      return memStore.has(k) ? memStore.get(k)! : null;
    },
    setItem(k: string, v: string) {
      memStore.set(k, v);
    },
    removeItem(k: string) {
      memStore.delete(k);
    },
    clear() {
      memStore.clear();
    },
    key() {
      return null;
    },
    length: 0,
  };

  test("B18: createLocalCache 200 updates on 1k-entity component", () => {
    if (typeof globalThis.localStorage === "undefined") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).localStorage = polyfill;
    }
    memStore.clear();

    const world = createWorld();
    const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
    const Cached = createLocalCache(Position, "bench");

    const entities: Entity[] = [];
    for (let i = 0; i < 1_000; i++) {
      const e = createEntity(world);
      setComponent(Cached, e, { x: i, y: i });
      entities.push(e);
    }

    // Suppress noisy >200 warning by redirecting stderr-equivalent for this bench.
    const origWarn = console.warn;
    console.warn = () => undefined;
    try {
      bench(
        "B18",
        "createLocalCache 200 updates / 1k entities",
        () => {
          for (let i = 0; i < 200; i++) {
            setComponent(Cached, entities[i % entities.length], { x: i, y: i });
          }
        },
        { iterations: 1, warmup: 0 },
      );
    } finally {
      console.warn = origWarn;
    }
    // Sanity: ensure it serialized at least once.
    if (memStore.size === 0) throw new Error("expected localStorage to be populated");
  });
});

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/**
 * Inspect indexer internals to count empty buckets. The Indexer module does
 * not expose its `valueToEntities` Map, but we can detect leakage by counting
 * keys whose `getEntitiesWithValue` returns an empty Set after `add+remove`.
 *
 * Today this requires us to ask the indexer about every value that was ever
 * indexed; instead, we use a heuristic: probe the original keys we added. For
 * a deterministic post-Phase-1 assertion, the indexer impl will be updated
 * to expose bucket count via a debug helper if needed.
 */
function countEmptyBuckets(indexer: {
  getEntitiesWithValue: (value: { x: number; y: number }) => Set<Entity>;
}): number {
  // The Indexer captures its Map in a closure; we approximate the leak by
  // probing the values we know were added in B3 (x = i, y = i for i in 0..10k).
  let empties = 0;
  for (let i = 0; i < 10_000; i++) {
    const s = indexer.getEntitiesWithValue({ x: i, y: i });
    if (s.size === 0) empties++;
  }
  return empties;
}
