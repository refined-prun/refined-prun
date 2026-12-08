// Route padding, burn countdown, fuel reserve, and day fit.
// Plain numbers in, plain numbers out. The buffers only supply the inputs.

export const ROUTE_DAY_STEP = 0.1;
// Stored supply days, FIT, and the supply-days field. Unset flight time stays on ROUTE_DAY_STEP.
export const SUPPLY_DAY_STEP = 0.01;
export const ROUTE_DAY_MAX = 999;
export const FUEL_RESERVE_RATIO = 0.2;
export const SECONDS_PER_DAY = 86400;
const TWO_HOURS_SECONDS = 2 * 60 * 60;

export interface TankStop {
  level: number;
  refuel: boolean;
  loaded: number;
}

export interface FuelLoad {
  stl: number;
  ftl: number;
}

// Per leg: 25% or two hours, whichever adds more time.
export function padLegSeconds(seconds: number) {
  return Math.max(seconds * 1.25, seconds + TWO_HOURS_SECONDS);
}

export function paddedLegSeconds(legs: readonly { ok: boolean; seconds?: number }[]) {
  return legs.map(leg => (leg.ok && leg.seconds !== undefined ? padLegSeconds(leg.seconds) : 0));
}

// Lowest burn days among the route's bases. Undefined when no base has a figure.
export function minBurn(burnDays: readonly (number | undefined)[]) {
  let min: number | undefined;
  for (const days of burnDays) {
    if (days !== undefined && (min === undefined || days < min)) {
      min = days;
    }
  }
  return min;
}

// Stored days win. Otherwise the padded flight time, snapped to the 0.1 day step.
export function routeSupplyDays(stored: number | undefined, paddedSeconds: number) {
  if (stored !== undefined && !isNaN(stored)) {
    return stored;
  }
  return snapDays(paddedSeconds / SECONDS_PER_DAY);
}

function snapToStep(days: number, step: number, places: number) {
  if (!Number.isFinite(days)) {
    return 0;
  }
  const snapped = Math.round(days / step) * step;
  return Math.min(ROUTE_DAY_MAX, Math.max(0, Number(snapped.toFixed(places))));
}

export function snapDays(days: number) {
  return snapToStep(days, ROUTE_DAY_STEP, 1);
}

export function snapSupplyDays(days: number) {
  return snapToStep(days, SUPPLY_DAY_STEP, 2);
}

// Largest supply duration at SUPPLY_DAY_STEP whose plan still fits.
// `fits` must be monotonic: if N fits, every smaller duration fits too.
export function maxDaysAtStep(fits: (days: number) => boolean) {
  const maxUnits = Math.round(ROUTE_DAY_MAX / SUPPLY_DAY_STEP);
  let lo = 0;
  let hi = maxUnits;
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2);
    if (fits(snapSupplyDays(mid * SUPPLY_DAY_STEP))) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return snapSupplyDays(lo * SUPPLY_DAY_STEP);
}

// Start full. If a leg would land below the reserve, top up at the stop
// before that leg, only as far as the tank can hold and only enough that the
// rest of the route can finish at the reserve. A full tank that still cannot
// hold that much is flagged and filled to capacity; the next stop tries again.
export function planTank(
  capacity: number,
  burns: readonly number[],
  reserveRatio = FUEL_RESERVE_RATIO,
): TankStop[] {
  if (capacity <= 0) {
    const empty: TankStop[] = [];
    for (let i = 0; i < burns.length + 1; i++) {
      empty.push({ level: 0, refuel: false, loaded: 0 });
    }
    return empty;
  }
  const reserve = capacity * reserveRatio;
  const stops: TankStop[] = [{ level: capacity, refuel: false, loaded: 0 }];
  let remaining = capacity;
  for (let i = 0; i < burns.length; i++) {
    const burn = burns[i] ?? 0;
    if (remaining - burn < reserve) {
      let ahead = 0;
      for (let j = i; j < burns.length; j++) {
        ahead += burns[j] ?? 0;
      }
      const target = Math.min(capacity, reserve + ahead);
      const loaded = Math.max(0, target - remaining);
      remaining += loaded;
      const current = stops[i]!;
      stops[i] = { level: current.level, refuel: true, loaded };
    }
    remaining -= burn;
    if (remaining < 0) {
      remaining = 0;
    }
    stops.push({ level: remaining, refuel: false, loaded: 0 });
  }
  return stops;
}

export function planRouteTanks(
  stlCapacity: number,
  ftlCapacity: number,
  legs: readonly { ok: boolean; stl?: number; ftl?: number }[],
) {
  return {
    stl: planTank(
      stlCapacity,
      legs.map(leg => (leg.ok ? (leg.stl ?? 0) : 0)),
    ),
    ftl: planTank(
      ftlCapacity,
      legs.map(leg => (leg.ok ? (leg.ftl ?? 0) : 0)),
    ),
  };
}

export interface SegmentArrival {
  stl: number;
  ftl: number;
}

// One tank plan per stretch between origin visits. Each visit starts full and
// fills in place. A single origin is the whole-route plan.
export function planSegmentTanks(
  stlCapacity: number,
  ftlCapacity: number,
  legs: readonly { ok: boolean; stl?: number; ftl?: number }[],
  originIndexes: readonly number[],
) {
  const starts = originIndexes.length > 0 ? originIndexes : [0];
  const stl: TankStop[] = [];
  const ftl: TankStop[] = [];
  const arrivals: SegmentArrival[] = [];
  for (let s = 0; s < starts.length; s++) {
    const start = starts[s] ?? 0;
    const next = starts[s + 1];
    const last = next === undefined;
    const planned = planRouteTanks(
      stlCapacity,
      ftlCapacity,
      legs.slice(start, last ? legs.length : next),
    );
    arrivals.push({
      stl: planned.stl.at(-1)?.level ?? stlCapacity,
      ftl: planned.ftl.at(-1)?.level ?? ftlCapacity,
    });
    const keep = last ? planned.stl.length : Math.max(0, next - start);
    for (let i = 0; i < keep; i++) {
      const stlStop = planned.stl[i];
      const ftlStop = planned.ftl[i];
      if (stlStop !== undefined) {
        stl[start + i] = stlStop;
      }
      if (ftlStop !== undefined) {
        ftl[start + i] = ftlStop;
      }
    }
  }
  return { stl, ftl, arrivals };
}

const WAIT_UNIT_SECONDS: Record<string, number> = {
  seconds: 1,
  minutes: 60,
  hours: 60 * 60,
  days: 24 * 60 * 60,
};

// Seconds added to the route duration. Zero when the route has no wait.
export function waitSeconds(wait: { amount: number; unit: string } | undefined) {
  if (wait === undefined || !Number.isFinite(wait.amount) || wait.amount <= 0) {
    return 0;
  }
  const unit = WAIT_UNIT_SECONDS[wait.unit];
  if (unit === undefined) {
    return 0;
  }
  return wait.amount * unit;
}

// Fuel bought onto the ship as cargo. An origin visit fills the tank in place,
// so that stop's load is not cargo. With no list, only the first stop is an origin.
export function fuelCargoLoads(
  stl: readonly TankStop[],
  ftl: readonly TankStop[],
  inPlace?: readonly number[],
) {
  const parked = new Set(inPlace ?? [0]);
  const count = Math.max(stl.length, ftl.length);
  const loads: FuelLoad[] = [];
  for (let i = 0; i < count; i++) {
    const home = parked.has(i);
    loads.push({
      stl: home ? 0 : (stl[i]?.loaded ?? 0),
      ftl: home ? 0 : (ftl[i]?.loaded ?? 0),
    });
  }
  return loads;
}

// The game stores flight settings on the waypoint a leg flies to. legs[i] flies from
// stop i to stop i + 1, and a looping route's last leg flies home, so the first
// waypoint takes that return leg. A route that does not loop never flies to its first stop.
export function arrivingLeg<T>(
  legs: readonly T[] | undefined,
  index: number,
  stopCount: number,
  looping: boolean,
) {
  if (legs === undefined) {
    return undefined;
  }
  if (index > 0) {
    return legs[index - 1];
  }
  // Only the TRANSITS run of a looping route records the return leg as legs[stopCount - 1].
  return looping && legs.length === stopCount ? legs[stopCount - 1] : undefined;
}

// TRANSITS stop list. A loop adds the origin once more so the return leg
// is part of the flight time. The saved route stops stay as the player ordered them.
export function transitStopIds(stops: readonly { id: string }[], loop: boolean | undefined) {
  const ids = stops.map(stop => stop.id);
  if (loop === false || ids.length === 0) {
    return ids;
  }
  const origin = ids[0];
  if (origin !== undefined) {
    ids.push(origin);
  }
  return ids;
}

export interface LegLoadSegment {
  originIndex: number;
  departure: Record<string, number>;
  bills: Map<string, Record<string, number>>;
  loaded: Map<string, Record<string, number>>;
}

// The hold weight on each TRANSITS leg. legs[i] flies from stop i, so it carries
// the stretch's departure load minus every bill unloaded through stop i, plus every
// pick-up. A later origin visit starts its stretch with that stretch's own load.
export function legPayloads(
  stops: readonly { kind: 'cx' | 'base'; id: string }[],
  segments: readonly LegLoadSegment[],
  loop: boolean | undefined,
  weightOf: (record: Record<string, number>) => number,
) {
  const weights: number[] = [];
  let segment: LegLoadSegment | undefined;
  let weight = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const starts = segments.find(x => x.originIndex === i);
    if (starts !== undefined) {
      segment = starts;
      weight = weightOf(starts.departure);
    }
    // A later origin visit is not billed in its stretch, so it only loads.
    if (segment !== undefined && stop?.kind === 'base') {
      const bill = segment.bills.get(stop.id);
      if (bill !== undefined) {
        weight -= weightOf(bill);
        weight += weightOf(segment.loaded.get(stop.id) ?? {});
      }
    }
    weights.push(Math.max(0, weight));
  }
  return loop === false ? weights.slice(0, -1) : weights;
}

export function formatFuelCell(stl: TankStop | undefined, ftl: TankStop | undefined) {
  if (stl === undefined && ftl === undefined) {
    return '--';
  }
  if (stl?.refuel === true || ftl?.refuel === true) {
    return 'refuel';
  }
  return `${Math.round(stl?.level ?? 0)} STL / ${Math.round(ftl?.level ?? 0)} FTL`;
}
