import { getComponentEntities, getComponentValue } from "./Component";
import { getEntityString, getEntitySymbol } from "./Entity";
import { Component, ComponentValue, Entity, EntitySymbol, Indexer, Metadata, Schema } from "./types";

/**
 * `JSON.stringify` replacer that converts BigInts to their decimal string.
 * Used by the indexer's `getValueKey` so BigInt fields (very common in
 * Dojo/Eternum components — entity ids, token amounts) don't crash the first
 * write. Collision-safe within one schema because every field has a fixed Type.
 */
function bigIntReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

export type IndexerStats = {
  /** Number of distinct value buckets currently live. */
  bucketCount: number;
};

// Per-indexer stats accessor registered at `createIndexer` time. Lets
// `getDiagnostics` peek into bucket counts without exposing the internal Map
// or promoting the indexer's shape to the public type.
const indexerStatsByComponent = new WeakMap<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Component<any, any, any>,
  () => IndexerStats
>();

/**
 * Read live stats from an indexed component. Returns `undefined` for
 * non-indexed components. Intended for long-running-session health checks
 * (e.g. alert if bucket count grows without entity count growing → leak).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getIndexerStats(component: Component<any, any, any>): IndexerStats | undefined {
  return indexerStatsByComponent.get(component)?.();
}

/**
 * Create an indexed component from a given component.
 *
 * @remarks
 * An indexed component keeps a "reverse mapping" from {@link ComponentValue} to the Set of {@link createEntity Entities} with this value.
 * This adds a performance overhead to modifying component values and a memory overhead since in the worst case there is one
 * Set per entity (if every entity has a different component value).
 * In return the performance for querying for entities with a given component value is close to O(1) (instead of O(#entities) in a regular non-indexed component).
 * As a rule of thumb only components that are added to many entities and are queried with {@link HasValue} a lot should be indexed (eg. the Position component).
 *
 * @dev This could be made more (memory) efficient by using a hash of the component value as key, but would require handling hash collisions.
 *
 * @param component {@link defineComponent Component} to index.
 * @returns Indexed version of the component.
 */
export function createIndexer<S extends Schema, M extends Metadata, T = unknown>(
  component: Component<S, M, T>,
): Indexer<S, M, T> {
  const valueToEntities = new Map<string, Set<EntitySymbol>>();
  // Stable, schema-ordered keys built once per indexer.
  const schemaKeys = Object.keys(component.schema);

  function getEntitiesWithValue(value: ComponentValue<S, T>) {
    const entities = valueToEntities.get(getValueKey(value));
    const result = new Set<Entity>();
    if (!entities) return result;
    for (const e of entities) result.add(getEntityString(e));
    return result;
  }

  // Schema-ordered + JSON-encoded segments separated by U+0001 (a control char
  // that cannot appear in a valid JSON-encoded value). Eliminates collisions
  // like `{x:"1/2",y:"3"}` vs `{x:"1",y:"2/3"}` and stable across object key
  // insertion order. BigInt handled via a replacer because
  // `JSON.stringify(1n)` throws `TypeError: Do not know how to serialize a
  // BigInt` — relevant for any Dojo/Eternum BigInt-keyed component.
  function getValueKey(value: ComponentValue<S, T>): string {
    if (schemaKeys.length === 1) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return JSON.stringify((value as any)[schemaKeys[0]], bigIntReplacer);
    }
    let key = "";
    for (let i = 0; i < schemaKeys.length; i++) {
      if (i > 0) key += "\u0001";
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      key += JSON.stringify((value as any)[schemaKeys[i]], bigIntReplacer);
    }
    return key;
  }

  function add(entity: EntitySymbol, value: ComponentValue<S, T> | undefined) {
    if (!value) return;
    const valueKey = getValueKey(value);
    let entitiesWithValue = valueToEntities.get(valueKey);
    if (!entitiesWithValue) {
      entitiesWithValue = new Set<EntitySymbol>();
      valueToEntities.set(valueKey, entitiesWithValue);
    }
    entitiesWithValue.add(entity);
  }

  function remove(entity: EntitySymbol, value: ComponentValue<S, T> | undefined) {
    if (!value) return;
    const valueKey = getValueKey(value);
    const entitiesWithValue = valueToEntities.get(valueKey);
    if (!entitiesWithValue) return;
    entitiesWithValue.delete(entity);
    // GC empty buckets — without this, components with many unique values
    // (e.g. positions) leak the bucket Map entry forever.
    if (entitiesWithValue.size === 0) valueToEntities.delete(valueKey);
  }

  // Initial indexing
  for (const entity of getComponentEntities(component)) {
    const value = getComponentValue(component, entity);
    add(getEntitySymbol(entity), value);
  }

  // Keeping index up to date
  const subscription = component.update$.subscribe(({ entity, value }) => {
    // Skip churn when the value didn't actually change (common during
    // re-hydration). Cheaper than a re-bucket for stable values.
    const [next, prev] = value;
    if (next && prev && getValueKey(next) === getValueKey(prev)) return;

    // Remove from previous location
    remove(getEntitySymbol(entity), prev);

    // Add to new location
    add(getEntitySymbol(entity), next);
  });

  component.world.registerDisposer(() => subscription?.unsubscribe());

  const indexer = { ...component, getEntitiesWithValue };
  indexerStatsByComponent.set(indexer, () => ({ bucketCount: valueToEntities.size }));
  return indexer;
}
