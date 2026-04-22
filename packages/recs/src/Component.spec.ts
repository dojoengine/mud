import {
  defineComponent,
  setComponent,
  removeComponent,
  getComponentValue,
  hasComponent,
  withValue,
  componentValueEquals,
  getEntitiesWithValue,
  overridableComponent,
} from "./Component";
import { Type } from "./constants";
import { createEntity, getEntitySymbol } from "./Entity";
import { AnyComponent, Entity, World } from "./types";
import { createWorld } from "./World";

describe("Component", () => {
  let world: World;

  beforeEach(() => {
    world = createWorld();
  });

  it("emit changes to its stream", () => {
    const entity = createEntity(world);
    const component = defineComponent(world, { x: Type.Number, y: Type.Number });

    const mock = jest.fn();
    component.update$.subscribe((update) => {
      mock(update);
    });

    setComponent(component, entity, { x: 1, y: 2 });
    setComponent(component, entity, { x: 7, y: 2 });
    setComponent(component, entity, { x: 7, y: 2 });
    removeComponent(component, entity);

    expect(mock).toHaveBeenNthCalledWith(1, { entity, value: [{ x: 1, y: 2 }, undefined], component });
    expect(mock).toHaveBeenNthCalledWith(2, {
      entity,
      component,
      value: [
        { x: 7, y: 2 },
        { x: 1, y: 2 },
      ],
    });
    expect(mock).toHaveBeenNthCalledWith(3, {
      entity,
      component,
      value: [
        { x: 7, y: 2 },
        { x: 7, y: 2 },
      ],
    });
    expect(mock).toHaveBeenNthCalledWith(4, { entity, component, value: [undefined, { x: 7, y: 2 }] });
  });

  describe("defineComponent", () => {
    it("should register the component in the world", () => {
      expect(world.components.length).toBe(0);
      defineComponent(world, { value: Type.Boolean });
      expect(world.components.length).toBe(1);
    });
  });

  describe("setComponent", () => {
    let component: AnyComponent;
    let entity: Entity;
    let value: number;

    beforeEach(() => {
      component = defineComponent(world, { value: Type.Number });
      entity = createEntity(world);
      value = 1;
      setComponent(component, entity, { value });
    });

    it("should store the component value", () => {
      expect(component.values.value.get(getEntitySymbol(entity))).toBe(value);
    });

    it("should store the entity", () => {
      expect(hasComponent(component, entity)).toBe(true);
    });

    it.todo("should store the value array");
  });

  describe("removeComponent", () => {
    let component: AnyComponent;
    let entity: Entity;
    let value: number;

    beforeEach(() => {
      component = defineComponent(world, { value: Type.Number });
      entity = createEntity(world);
      value = 1;
      setComponent(component, entity, { value });
      removeComponent(component, entity);
    });

    it("should remove the component value", () => {
      expect(component.values.value.get(getEntitySymbol(entity))).toBe(undefined);
    });

    it("should remove the entity", () => {
      expect(hasComponent(component, entity)).toBe(false);
    });

    // it("shouldremove the component from the entity's component set", () => {
    //   expect(world.entities.get(entity)?.has(component)).toBe(false);
    // });
  });

  describe("hasComponent", () => {
    it("should return true if the entity has the component", () => {
      const component = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity = createEntity(world);
      const value = { x: 1, y: 2 };
      setComponent(component, entity, value);

      expect(hasComponent(component, entity)).toEqual(true);
    });
  });

  describe("getComponentValue", () => {
    it("should return the correct component value", () => {
      const component = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity = createEntity(world);
      const value = { x: 1, y: 2 };
      setComponent(component, entity, value);

      const receivedValue = getComponentValue(component, entity);
      expect(receivedValue).toEqual(value);
    });
  });

  describe("getComponentValueStrict", () => {
    it.todo("should return the correct component value");
    it.todo("should error if the component value does not exist");
  });

  describe("componentValueEquals", () => {
    const value1 = { x: 1, y: 2, z: "x" };
    const value2 = { x: 1, y: 2, z: "x" };
    const value3 = { x: "1", y: 2, z: "x" };

    expect(componentValueEquals(value1, value2)).toBe(true);
    expect(componentValueEquals(value2, value3)).toBe(false);
  });

  describe("withValue", () => {
    it("should return a ComponentWithValue", () => {
      const component = defineComponent(world, { x: Type.Number, y: Type.Number });
      const value = { x: 1, y: 2 };
      const componentWithValue = withValue(component, value);
      expect(componentWithValue).toEqual([component, value]);
    });
  });

  describe("getEntitiesWithValue", () => {
    it("Should return all and only entities with this value", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity1 = createEntity(world, [withValue(Position, { x: 1, y: 2 })]);
      createEntity(world, [withValue(Position, { x: 2, y: 1 })]);
      createEntity(world);
      const entity4 = createEntity(world, [withValue(Position, { x: 1, y: 2 })]);

      expect(getEntitiesWithValue(Position, { x: 1, y: 2 })).toEqual(new Set([entity1, entity4]));
    });
  });

  describe("overridableComponent", () => {
    it("should return a overridable component", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const OverridablePosition = overridableComponent(Position);
      expect("addOverride" in OverridablePosition).toBe(true);
      expect("addOverride" in OverridablePosition).toBe(true);
    });

    it("should mirror all values of the source component", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity1 = createEntity(world);
      setComponent(Position, entity1, { x: 1, y: 2 });

      const OverridablePosition = overridableComponent(Position);
      expect(getComponentValue(OverridablePosition, entity1)).toEqual({ x: 1, y: 2 });
    });

    it("the overridable component should be updated if the original component is updated", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity1 = createEntity(world);
      setComponent(Position, entity1, { x: 1, y: 2 });

      const OverridableComponent = overridableComponent(Position);

      setComponent(Position, entity1, { x: 2, y: 2 });
      expect(getComponentValue(OverridableComponent, entity1)).toEqual({ x: 2, y: 2 });

      const entity2 = createEntity(world, [withValue(Position, { x: 3, y: 3 })]);
      expect(getComponentValue(OverridableComponent, entity2)).toEqual({ x: 3, y: 3 });
    });

    it("should return the updated component value if there is a relevant update for the given entity", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity1 = createEntity(world);
      const entity2 = createEntity(world);
      setComponent(Position, entity1, { x: 1, y: 2 });
      setComponent(Position, entity2, { x: 5, y: 6 });

      const OverridableComponent = overridableComponent(Position);
      OverridableComponent.addOverride("firstOverride", { entity: entity1, value: { x: 2, y: 3 } });
      expect(getComponentValue(OverridableComponent, entity1)).toEqual({ x: 2, y: 3 });
      expect(getComponentValue(OverridableComponent, entity2)).toEqual({ x: 5, y: 6 });

      OverridableComponent.addOverride("secondOverride", { entity: entity1, value: { x: 3, y: 3 } });
      expect(getComponentValue(OverridableComponent, entity1)).toEqual({ x: 3, y: 3 });

      OverridableComponent.removeOverride("secondOverride");
      expect(getComponentValue(OverridableComponent, entity1)).toEqual({ x: 2, y: 3 });

      setComponent(Position, entity1, { x: 10, y: 20 });
      expect(getComponentValue(OverridableComponent, entity1)).toEqual({ x: 2, y: 3 });

      OverridableComponent.removeOverride("firstOverride");
      expect(getComponentValue(OverridableComponent, entity1)).toEqual({ x: 10, y: 20 });
    });

    it("adding an override should trigger reactions depending on the getComponentValue of the overriden component", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity1 = createEntity(world);
      setComponent(Position, entity1, { x: 1, y: 2 });

      const OverridablePosition = overridableComponent(Position);

      const spy = jest.fn();
      OverridablePosition.update$.subscribe(spy);

      expect(spy).toHaveBeenCalledTimes(0);

      OverridablePosition.addOverride("firstOverride", { entity: entity1, value: { x: 3, y: 3 } });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenLastCalledWith({
        entity: entity1,
        component: OverridablePosition,
        value: [
          { x: 3, y: 3 },
          { x: 1, y: 2 },
        ],
      });

      OverridablePosition.removeOverride("firstOverride");
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenLastCalledWith({
        entity: entity1,
        component: OverridablePosition,
        value: [
          { x: 1, y: 2 },
          { x: 3, y: 3 },
        ],
      });

      OverridablePosition.addOverride("secondOverride", {
        entity: "42" as Entity,
        value: { x: 2, y: 3 },
      });
      expect(spy).toHaveBeenLastCalledWith({
        entity: "42",
        component: OverridablePosition,
        value: [{ x: 2, y: 3 }, undefined],
      });
      expect(spy).toHaveBeenCalledTimes(3);
    });

    it("removeOverride: stays correct with many overrides on a single entity (per-entity index)", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const entity = createEntity(world);
      setComponent(Position, entity, { x: 0, y: 0 });

      const Overridable = overridableComponent(Position);

      const N = 1000;
      for (let i = 0; i < N; i++) {
        Overridable.addOverride(`o-${i}`, { entity, value: { x: i, y: i } });
      }
      expect(getComponentValue(Overridable, entity)).toEqual({ x: N - 1, y: N - 1 });

      // Remove non-top override; the highest remaining nonce still wins.
      Overridable.removeOverride(`o-${N - 1}`);
      expect(getComponentValue(Overridable, entity)).toEqual({ x: N - 2, y: N - 2 });

      // Remove a middle override; the top override is still the active one.
      Overridable.removeOverride(`o-${500}`);
      expect(getComponentValue(Overridable, entity)).toEqual({ x: N - 2, y: N - 2 });

      // Remove all remaining; falls back to the source value.
      for (let i = 0; i < N - 1; i++) {
        if (i === 500) continue;
        Overridable.removeOverride(`o-${i}`);
      }
      expect(getComponentValue(Overridable, entity)).toEqual({ x: 0, y: 0 });

      // Removing an unknown override id is a no-op.
      expect(() => Overridable.removeOverride("nope")).not.toThrow();
    });

    it("setComponent works directly on an overridable component (Map-proxy fix)", () => {
      // Regression: the per-key Map proxy returned unbound Map.prototype.set,
      // so any direct write threw `Method Map.prototype.set called on
      // incompatible receiver #<Map>`.
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const Overridable = overridableComponent(Position);
      const entity = createEntity(world);

      expect(() => setComponent(Overridable, entity, { x: 7, y: 8 })).not.toThrow();
      expect(getComponentValue(Overridable, entity)).toEqual({ x: 7, y: 8 });
      // The write went through to the source map, so reads on the source agree.
      expect(getComponentValue(Position, entity)).toEqual({ x: 7, y: 8 });
    });

    it("defineComponent accepts nested schemas and round-trips typed nested values (Dojo compat)", () => {
      // The fork we merged from allows sub-struct schemas like
      // `season_addresses_config: { season_pass_address: Type.BigInt, ... }`.
      // Verify this compiles without casts AND round-trips at runtime.
      const WorldConfig = defineComponent(world, {
        config_id: Type.Number,
        admin_address: Type.BigInt,
        season_addresses_config: {
          season_pass_address: Type.BigInt,
          realms_address: Type.BigInt,
        },
      });
      const entity = createEntity(world);
      setComponent(WorldConfig, entity, {
        config_id: 1,
        admin_address: 0xdeadbeefn,
        season_addresses_config: {
          season_pass_address: 42n,
          realms_address: 100n,
        },
      });

      const readback = getComponentValue(WorldConfig, entity);
      expect(readback).toEqual({
        config_id: 1,
        admin_address: 0xdeadbeefn,
        season_addresses_config: { season_pass_address: 42n, realms_address: 100n },
      });
      // Nested partial HasValue uses deep-compare — a fresh nested-object
      // literal with identical content must match.
      expect(
        getEntitiesWithValue(WorldConfig, {
          season_addresses_config: { season_pass_address: 42n, realms_address: 100n },
        }),
      ).toEqual(new Set([entity]));
    });

    it("componentValueEquals deep-compares nested objects (Dojo/Eternum WorldConfig shape)", () => {
      // Regression: before the nested-object branch in valueEquals, HasValue
      // checks against components that store nested sub-structs (e.g. Eternum
      // WorldConfig.season_addresses_config) silently returned false because
      // the stored value was a fresh object reference.
      const a = {
        config_id: 1,
        season_addresses_config: { season_pass_address: 42n, realms_address: 100n },
      };
      const b = {
        config_id: 1,
        season_addresses_config: { season_pass_address: 42n, realms_address: 100n },
      };
      const c = {
        config_id: 1,
        season_addresses_config: { season_pass_address: 42n, realms_address: 999n },
      };
      expect(componentValueEquals(a, b)).toBe(true);
      expect(componentValueEquals(a, c)).toBe(false);
      // Nested arrays inside objects are also deep-compared.
      expect(componentValueEquals({ ids: [1n, 2n] }, { ids: [1n, 2n] })).toBe(true);
      expect(componentValueEquals({ ids: [1n, 2n] }, { ids: [1n, 3n] })).toBe(false);
    });

    it("preserves a null override on a key (proxy.get respects 'in' over '!= null')", () => {
      // Regression: the per-key proxy used `!= null`, which silently fell back
      // to the source value when a partial override explicitly set null.
      const Position = defineComponent(world, { x: Type.Number, y: Type.OptionalNumber });
      const entity = createEntity(world);
      setComponent(Position, entity, { x: 1, y: 2 });

      const Overridable = overridableComponent(Position);
      Overridable.addOverride("clearY", {
        entity,
        // null override on `y`; x should fall through to source.
        value: { y: null as unknown as undefined },
      });

      // y in proxy reflects the override (null), not the source value (2).
      expect(Overridable.values.y.get(getEntitySymbol(entity))).toBeNull();
      // x falls through to source.
      expect(Overridable.values.x.get(getEntitySymbol(entity))).toEqual(1);
    });

    it("entities() yields each entity exactly once even when override and target overlap", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const e1 = createEntity(world);
      const e2 = createEntity(world);
      setComponent(Position, e1, { x: 1, y: 1 });
      setComponent(Position, e2, { x: 2, y: 2 });

      const Overridable = overridableComponent(Position);
      // Add an override for an entity that already exists in the source map.
      Overridable.addOverride("dup", { entity: e1, value: { x: 9, y: 9 } });
      // And one for an override-only entity.
      Overridable.addOverride("only", { entity: "999" as Entity, value: { x: 0, y: 0 } });

      const seen = new Map<Entity, number>();
      for (const e of Overridable.entities()) {
        seen.set(e, (seen.get(e) ?? 0) + 1);
      }

      expect(seen.get(e1)).toBe(1);
      expect(seen.get(e2)).toBe(1);
      expect(seen.get("999" as Entity)).toBe(1);
      expect(seen.size).toBe(3);
    });

    it("values[key].keys() excludes overrides that don't define that schema key", () => {
      const Position = defineComponent(world, { x: Type.Number, y: Type.Number });
      const e1 = createEntity(world);
      setComponent(Position, e1, { x: 1, y: 1 });

      const Overridable = overridableComponent(Position);
      // Partial override — sets x but not y, on an entity not yet in the source.
      Overridable.addOverride("xOnly", { entity: "111" as Entity, value: { x: 7 } });

      const xKeys = new Set(Overridable.values.x.keys());
      const yKeys = new Set(Overridable.values.y.keys());

      // x partial override surfaces in the x key set.
      expect(xKeys.has(getEntitySymbol("111" as Entity))).toBe(true);
      // y was not set in the override, so the override entity is NOT in y's keys.
      expect(yKeys.has(getEntitySymbol("111" as Entity))).toBe(false);
      // Source entity in both.
      expect(xKeys.has(getEntitySymbol(e1))).toBe(true);
      expect(yKeys.has(getEntitySymbol(e1))).toBe(true);
    });
  });
});
