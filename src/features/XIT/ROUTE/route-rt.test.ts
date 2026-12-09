import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  addMaterials,
  subtractMaterials,
} from '@src/features/XIT/ACT/material-groups/resupply/milk-run';
import { buildRouteSpec, type RouteBuildInput } from '@src/features/XIT/ROUTE/route-rt';
import { parseRoutePayload, type RouteStep } from '@src/features/XIT/RTACT/route-spec';

const here = dirname(fileURLToPath(import.meta.url));

function input(loop: boolean | undefined): RouteBuildInput {
  return {
    stops: [
      { kind: 'cx', id: 'ANT' },
      { kind: 'base', id: 'ZV-307d' },
      { kind: 'cx', id: 'BEN' },
      { kind: 'base', id: 'ZV-759c' },
    ],
    loop,
    legs: [
      { fuelUsage: 80, gateway: true },
      { fuelUsage: 40, reactorUsage: 50, gateway: false },
      { fuelUsage: 20 },
      { fuelUsage: 10, reactorUsage: 30, gateway: true },
    ],
    bills: [
      { id: 'ZV-307d', bill: { RAT: 2, DW: 4 } },
      { id: 'ZV-759c', bill: { DW: 1, SF: 0 } },
    ],
    sourced: { DW: 3 },
    loadedByStop: new Map<string, Record<string, number>>([
      ['ZV-307d', { FE: 10 }],
      ['ZV-759c', {}],
    ]),
    refuelStl: [false, true, false, false],
    refuelFtl: [false, false, false, true],
  };
}

describe('buildRouteSpec', () => {
  it('builds a looping route without repeating the origin', () => {
    const built = buildRouteSpec(input(undefined));
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const loadSource = readFileSync(join(here, 'route-load.ts'), 'utf8');
    const departureFn = loadSource.slice(loadSource.indexOf('export function departureBill'));
    expect(departureFn).toContain('addMaterials');
    expect(departureFn).toContain('subtractMaterials');
    let summed: Record<string, number> = {};
    for (const base of input(undefined).bills) {
      summed = addMaterials(summed, base.bill);
    }
    const departure = subtractMaterials(summed, { DW: 3 });
    expect(built.spec.loop).toBe(true);
    expect(built.spec.stops.map(stop => stop.query)).toEqual(['ANT', 'ZV-307d', 'BEN', 'ZV-759c']);
    expect(built.spec.stops[0]?.steps).toEqual([
      { kind: 'unload-all' },
      {
        kind: 'refuel',
        tank: 'STL',
        source: 'local',
        min: { mode: 'capacity' },
        max: { mode: 'capacity' },
      },
      {
        kind: 'refuel',
        tank: 'FTL',
        source: 'local',
        min: { mode: 'capacity' },
        max: { mode: 'capacity' },
      },
      {
        kind: 'load',
        ticker: 'DW',
        min: { mode: 'units', amount: departure.DW },
        max: { mode: 'units', amount: departure.DW },
      },
      {
        kind: 'load',
        ticker: 'RAT',
        min: { mode: 'units', amount: departure.RAT },
        max: { mode: 'units', amount: departure.RAT },
      },
    ]);
    // Waypoints hold the leg that flies to them; the origin holds the return leg.
    expect(built.spec.stops[0]).toMatchObject({ fuelUsage: 10, reactorUsage: 30, gateway: true });
    // Each input: unload up to the bill amount (no minimum), then load excess with that bill retained.
    expect(built.spec.stops[1]?.steps).toEqual([
      {
        kind: 'unload',
        ticker: 'DW',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'units', amount: 4 },
        inventory: 'base',
      },
      {
        kind: 'load',
        ticker: 'DW',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'capacity' },
        retain: 4,
        inventory: 'base',
      },
      {
        kind: 'unload',
        ticker: 'RAT',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'units', amount: 2 },
        inventory: 'base',
      },
      {
        kind: 'load',
        ticker: 'RAT',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'capacity' },
        retain: 2,
        inventory: 'base',
      },
      {
        kind: 'load',
        ticker: 'FE',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'capacity' },
        inventory: 'base',
      },
      {
        kind: 'refuel',
        tank: 'STL',
        source: 'local',
        min: { mode: 'capacity' },
        max: { mode: 'capacity' },
      },
    ]);
    expect(built.spec.stops[1]).toMatchObject({ fuelUsage: 80, gateway: true });
    expect(built.spec.stops[1]?.reactorUsage).toBeUndefined();
    expect(built.spec.stops[2]?.steps).toEqual([]);
    expect(built.spec.stops[2]).toMatchObject({
      fuelUsage: 40,
      reactorUsage: 50,
      gateway: false,
    });
    expect(built.spec.stops[3]).toMatchObject({ fuelUsage: 20 });
    expect(built.spec.stops[3]?.steps.map(step => step.kind)).toEqual(['unload', 'load', 'refuel']);
    expect(built.spec.stops[3]?.steps[2]).toMatchObject({ kind: 'refuel', tank: 'FTL' });
  });

  it('keeps a CX origin load on the game default and pins base steps to the base store', () => {
    const built = buildRouteSpec(input(true));
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const originLoads = (built.spec.stops[0]?.steps ?? []).filter(step => step.kind === 'load');
    expect(originLoads.length).toBeGreaterThan(0);
    for (const step of originLoads) {
      expect(step.inventory).toBeUndefined();
    }
    expect(built.spec.stops[0]?.steps[0]).toEqual({ kind: 'unload-all' });
    const baseCargo = (built.spec.stops[1]?.steps ?? []).filter(
      step => step.kind === 'load' || step.kind === 'unload',
    );
    expect(baseCargo.length).toBeGreaterThan(0);
    for (const step of baseCargo) {
      expect(step.inventory).toBe('base');
    }
  });

  it('pins departure loads to the base store when the origin is a base', () => {
    const source = input(true);
    source.stops = [{ kind: 'base', id: 'ZV-194a' }, ...source.stops.slice(1)];
    const built = buildRouteSpec(source);
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const loads = (built.spec.stops[0]?.steps ?? []).filter(step => step.kind === 'load');
    expect(loads.length).toBeGreaterThan(0);
    for (const step of loads) {
      expect(step.inventory).toBe('base');
    }
    expect(built.spec.stops[0]?.steps[0]).toEqual({ kind: 'unload-all' });
  });

  it('unloads picked-up outputs at the final stop when the route does not loop', () => {
    const built = buildRouteSpec(input(false));
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    expect(built.spec.loop).toBe(false);
    expect(built.spec.stops.map(stop => stop.query)).toEqual(['ANT', 'ZV-307d', 'BEN', 'ZV-759c']);
    // Nothing flies to the first stop of a one-way route.
    const first = built.spec.stops[0];
    expect([first?.fuelUsage, first?.reactorUsage, first?.gateway]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    const last = built.spec.stops[3]?.steps ?? [];
    expect(last[last.length - 1]).toEqual({ kind: 'unload-all' });
  });

  it('adds no unload-all where the ship has nothing to drop', () => {
    const built = buildRouteSpec({
      ...input(false),
      bills: [],
      loadedByStop: new Map(),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const kinds = built.spec.stops.flatMap(stop => stop.steps.map(step => step.kind));
    expect(kinds).not.toContain('unload-all');
    expect(kinds).not.toContain('unload');
  });

  it('unloads only each input bill amount and interleaves unload then load per material', () => {
    const built = buildRouteSpec(input(true));
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const cargo = (built.spec.stops[1]?.steps ?? []).filter(
      step => step.kind === 'unload' || step.kind === 'load',
    );
    expect(cargo.map(step => [step.kind, step.ticker])).toEqual([
      ['unload', 'DW'],
      ['load', 'DW'],
      ['unload', 'RAT'],
      ['load', 'RAT'],
      ['load', 'FE'],
    ]);
    for (const step of cargo) {
      if (step.kind !== 'unload') {
        continue;
      }
      // No minimum, so a ship carrying less than the bill does not block the step.
      expect(step.min).toEqual({ mode: 'units', amount: 0 });
      expect(step.max).toEqual({ mode: 'units', amount: step.ticker === 'DW' ? 4 : 2 });
    }
  });

  it('leaves the same cargo on the base and ship as unload-all then load with retain', () => {
    type Hold = Record<string, number>;
    // Unload moves up to max (all carried for 'all') and blocks below min; load
    // takes what the base holds above retain. Hold capacity is not modeled.
    function run(steps: RouteStep[], ship: Hold, base: Hold) {
      ship = { ...ship };
      base = { ...base };
      for (const step of steps) {
        const t = step.kind === 'load' || step.kind === 'unload' ? step.ticker : '';
        if (step.kind === 'unload') {
          const carried = ship[t] ?? 0;
          const min = step.min.mode === 'units' ? step.min.amount : carried;
          if (carried < min) {
            return 'blocked';
          }
          const moved = step.max.mode === 'units' ? Math.min(carried, step.max.amount) : carried;
          ship[t] = carried - moved;
          base[t] = (base[t] ?? 0) + moved;
        } else if (step.kind === 'load') {
          const moved = Math.max(0, (base[t] ?? 0) - (step.retain ?? 0));
          base[t] = (base[t] ?? 0) - moved;
          ship[t] = (ship[t] ?? 0) + moved;
        }
      }
      return { ship, base };
    }
    const cases: { bill: Hold; ownUse: Hold; ship: Hold; base: Hold }[] = [
      // Bill below what the ship carries, nothing on the base.
      { bill: { DW: 4 }, ownUse: {}, ship: { DW: 10 }, base: {} },
      // Bill above what the ship carries.
      { bill: { DW: 4 }, ownUse: {}, ship: { DW: 2 }, base: {} },
      // Base already holds more than the bill; ship carries nothing of it.
      { bill: { DW: 4 }, ownUse: {}, ship: {}, base: { DW: 7 } },
      // Several materials with an output and its own use; RAT has no bill (retain 0).
      {
        bill: { DW: 4, RAT: 2, SF: 0 },
        ownUse: { FE: 3 },
        ship: { DW: 5, RAT: 1, SF: 6 },
        base: { DW: 1, RAT: 3, FE: 10 },
      },
    ];
    for (const c of cases) {
      const built = buildRouteSpec({
        stops: [
          { kind: 'cx', id: 'ANT' },
          { kind: 'base', id: 'ZV-307d' },
        ],
        loop: true,
        legs: [{}, {}],
        bills: [{ id: 'ZV-307d', bill: c.bill }],
        sourced: {},
        loadedByStop: new Map([['ZV-307d', { FE: 10 }]]),
        ownUseByStop: new Map([['ZV-307d', c.ownUse]]),
        refuelStl: [false, false],
        refuelFtl: [false, false],
      });
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }
      const inputs = Object.keys(c.bill)
        .filter(t => (c.bill[t] ?? 0) > 0)
        .sort();
      const previous: RouteStep[] = [
        ...inputs.map(
          (ticker): RouteStep => ({
            kind: 'unload',
            ticker,
            min: { mode: 'all' },
            max: { mode: 'all' },
          }),
        ),
        ...inputs.map(
          (ticker): RouteStep => ({
            kind: 'load',
            ticker,
            min: { mode: 'units', amount: 0 },
            max: { mode: 'capacity' },
            retain: c.bill[ticker],
          }),
        ),
        {
          kind: 'load',
          ticker: 'FE',
          min: { mode: 'units', amount: 0 },
          max: { mode: 'capacity' },
          retain: c.ownUse.FE,
        },
      ];
      const steps = built.spec.stops[1]?.steps ?? [];
      expect(run(steps, c.ship, c.base)).toEqual(run(previous, c.ship, c.base));
    }
  });

  it('loads an output stack and retains what the base uses of it itself', () => {
    const built = buildRouteSpec({
      ...input(true),
      loadedByStop: new Map<string, Record<string, number>>([
        ['ZV-307d', { FE: 10, AL: 4 }],
        ['ZV-759c', {}],
      ]),
      ownUseByStop: new Map([['ZV-307d', { FE: 7 }]]),
    });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const steps = built.spec.stops[1]?.steps.filter(
      step =>
        (step.kind === 'load' || step.kind === 'unload') && ['FE', 'AL'].includes(step.ticker),
    );
    expect(steps).toEqual([
      {
        kind: 'load',
        ticker: 'AL',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'capacity' },
        inventory: 'base',
      },
      {
        kind: 'load',
        ticker: 'FE',
        min: { mode: 'units', amount: 0 },
        max: { mode: 'capacity' },
        retain: 7,
        inventory: 'base',
      },
    ]);
  });

  it('loads the departure extra on top of the bill without changing drop-offs', () => {
    const plain = buildRouteSpec(input(true));
    const buffered = buildRouteSpec({ ...input(true), departureExtra: { DW: 2 } });
    expect(plain.ok && buffered.ok).toBe(true);
    if (!plain.ok || !buffered.ok) {
      return;
    }
    const dwLoad = (spec: typeof plain.spec) =>
      spec.stops[0]?.steps.find(step => step.kind === 'load' && step.ticker === 'DW');
    expect(dwLoad(plain.spec)).toMatchObject({ max: { mode: 'units', amount: 2 } });
    expect(dwLoad(buffered.spec)).toMatchObject({
      min: { mode: 'units', amount: 4 },
      max: { mode: 'units', amount: 4 },
    });
    expect(buffered.spec.stops.slice(1)).toEqual(plain.spec.stops.slice(1));
  });

  it('types a station name when the stored stop is an exchange code', () => {
    const built = buildRouteSpec({
      ...input(true),
      stops: [
        { kind: 'cx', id: 'AI1', query: 'Antares Station' },
        { kind: 'base', id: 'ZV-759c' },
      ],
    });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    expect(built.spec.stops.map(stop => stop.query)).toEqual(['Antares Station', 'ZV-759c']);
  });

  it('does not add a wait when the route has none', () => {
    const built = buildRouteSpec(input(true));
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    expect(built.spec.stops.some(stop => stop.steps.some(step => step.kind === 'wait'))).toBe(
      false,
    );
  });

  it('sends a fractional day wait as whole minutes', () => {
    const built = buildRouteSpec({ ...input(false), wait: { amount: 1.5, unit: 'days' } });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    expect(built.spec.stops.at(-1)?.steps.at(-1)).toEqual({
      kind: 'wait',
      amount: 2160,
      unit: 'minutes',
    });
  });

  it('appends a wait to the last waypoint', () => {
    const plain = buildRouteSpec(input(false));
    const built = buildRouteSpec({ ...input(false), wait: { amount: 2, unit: 'hours' } });
    expect(plain.ok && built.ok).toBe(true);
    if (!plain.ok || !built.ok) {
      return;
    }
    const last = built.spec.stops.at(-1);
    expect(last?.steps.at(-1)).toEqual({ kind: 'wait', amount: 120, unit: 'minutes' });
    expect(last?.steps.slice(0, -1)).toEqual(plain.spec.stops.at(-1)?.steps);
  });

  it('reloads at a later origin for the next stretch only', () => {
    const built = buildRouteSpec({
      ...input(false),
      stops: [
        { kind: 'cx', id: 'ANT', query: 'Antares Station' },
        { kind: 'base', id: 'ZV-307d' },
        { kind: 'cx', id: 'ANT', query: 'Antares Station' },
        { kind: 'base', id: 'ZV-759c' },
      ],
      refuelStl: [false, false, false, false],
      refuelFtl: [false, false, false, false],
      segments: [
        {
          originIndex: 0,
          bills: [{ id: 'ZV-307d', bill: { RAT: 2 } }],
          sourced: {},
          loadedByStop: new Map([['ZV-307d', { FE: 10 }]]),
        },
        {
          originIndex: 2,
          bills: [{ id: 'ZV-759c', bill: { DW: 1 } }],
          sourced: {},
          loadedByStop: new Map([['ZV-759c', {}]]),
        },
      ],
    });
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const loads = built.spec.stops.map(stop =>
      stop.steps.filter(step => step.kind === 'load').map(step => step.ticker),
    );
    expect(loads[0]).toEqual(['RAT']);
    expect(loads[2]).toEqual(['DW']);
    expect(built.spec.stops[2]?.steps.slice(0, 3)).toEqual([
      { kind: 'unload-all' },
      {
        kind: 'refuel',
        tank: 'STL',
        source: 'local',
        min: { mode: 'capacity' },
        max: { mode: 'capacity' },
      },
      {
        kind: 'refuel',
        tank: 'FTL',
        source: 'local',
        min: { mode: 'capacity' },
        max: { mode: 'capacity' },
      },
    ]);
  });

  it('flies a one-way route home with no tasks but the wait', () => {
    const stops: RouteBuildInput['stops'] = [
      { kind: 'cx', id: 'ANT', query: 'Antares Station' },
      { kind: 'base', id: 'ZV-307d' },
      { kind: 'base', id: 'ZV-759c' },
      { kind: 'cx', id: 'ANT', query: 'Antares Station' },
    ];
    const base = {
      ...input(false),
      stops,
      refuelStl: [false, false, false, true],
      refuelFtl: [false, false, false, true],
      wait: { amount: 1, unit: 'hours' as const },
    };
    const single = buildRouteSpec(base);
    const segmented = buildRouteSpec({
      ...base,
      segments: [
        {
          originIndex: 0,
          bills: [{ id: 'ZV-307d', bill: { RAT: 2 } }],
          sourced: {},
          loadedByStop: new Map([['ZV-307d', { FE: 10 }]]),
        },
        { originIndex: 3, bills: [], sourced: {}, loadedByStop: new Map() },
      ],
    });
    for (const built of [single, segmented]) {
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }
      expect(built.spec.stops.at(-1)?.query).toBe('Antares Station');
      expect(built.spec.stops.at(-1)?.steps).toEqual([
        { kind: 'wait', amount: 60, unit: 'minutes' },
      ]);
    }
  });

  describe('five trips with distinct fuel usage', () => {
    const fiveStops: RouteBuildInput['stops'] = [
      { kind: 'cx', id: 'ANT' },
      { kind: 'base', id: 'ZV-307d' },
      { kind: 'base', id: 'ZV-759c' },
      { kind: 'cx', id: 'BEN' },
      { kind: 'base', id: 'LS-300c' },
    ];
    const fuel = [0.11, 0.22, 0.33, 0.44, 0.55];
    const legs = fuel.map(fuelUsage => ({ fuelUsage }));
    const noRefuel = [false, false, false, false, false, false];

    it('puts each trip on the waypoint it flies to, the return trip on the first', () => {
      const built = buildRouteSpec({
        ...input(true),
        stops: fiveStops,
        legs,
        refuelStl: noRefuel,
        refuelFtl: noRefuel,
      });
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }
      expect(built.spec.stops.map(stop => [stop.query, stop.fuelUsage])).toEqual([
        ['ANT', 0.55],
        ['ZV-307d', 0.11],
        ['ZV-759c', 0.22],
        ['BEN', 0.33],
        ['LS-300c', 0.44],
      ]);
    });

    it('keeps trip order on a one-way route that flies home', () => {
      const built = buildRouteSpec({
        ...input(false),
        stops: [...fiveStops, { kind: 'cx', id: 'ANT' }],
        legs,
        refuelStl: noRefuel,
        refuelFtl: noRefuel,
      });
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }
      expect(built.spec.stops.map(stop => stop.fuelUsage)).toEqual([
        undefined,
        0.11,
        0.22,
        0.33,
        0.44,
        0.55,
      ]);
    });

    it('leaves a trip with no recorded fuel usage unset', () => {
      const gaps = [{ fuelUsage: 0.11 }, {}, { fuelUsage: 0.33 }, {}, { fuelUsage: 0.55 }];
      const built = buildRouteSpec({
        ...input(true),
        stops: fiveStops,
        legs: gaps,
        refuelStl: noRefuel,
        refuelFtl: noRefuel,
      });
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }
      expect(built.spec.stops.map(stop => stop.fuelUsage)).toEqual([
        0.55,
        0.11,
        undefined,
        0.33,
        undefined,
      ]);
      expect(built.spec.stops.map(stop => 'fuelUsage' in stop)).toEqual([
        true,
        true,
        false,
        true,
        false,
      ]);
    });
  });

  it('rejects a route with one stop', () => {
    const built = buildRouteSpec({
      ...input(false),
      stops: [{ kind: 'base', id: 'ANT' }],
    });
    expect(built.ok).toBe(false);
  });
});

describe('parseRoutePayload', () => {
  it('keeps flight fields and the loop flag', () => {
    const built = buildRouteSpec(input(true));
    expect(built.ok).toBe(true);
    if (!built.ok) {
      return;
    }
    const parsed = parseRoutePayload(JSON.stringify(built.spec));
    expect(parsed).toEqual(built);
  });

  it('rejects a payload that is not two stops', () => {
    expect(parseRoutePayload('[]').ok).toBe(false);
    expect(parseRoutePayload(JSON.stringify({ stops: [{ query: 'ANT', steps: [] }] })).ok).toBe(
      false,
    );
  });
});
