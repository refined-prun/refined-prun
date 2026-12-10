import type { MaterialFilter } from '@src/features/XIT/ACT/material-groups/resupply/config';
import { snapSupplyDays } from '@src/features/XIT/ROUTE/route-calc';
import { checkSupply, parseStopSteps } from '@src/features/XIT/ROUTE/route-cargo';
import { linkedRtId } from '@src/features/XIT/ROUTE/route-delete';
import { repeatOriginKey, stopIdentity } from '@src/features/XIT/ROUTE/route-stops';
import type { WaitUnit } from '@src/features/XIT/RTACT/route-spec';

const MATERIAL_FILTERS: readonly MaterialFilter[] = ['All', 'Workforce', 'Production'];

// The shareable JSON for one ROUTECONFIG route. Stops are natural ids (AI1, ZV-759c), so a
// route moves between players. Flight times stay behind: they belong to one player's ship,
// and TRANSITS measures them again. A linked game route's id goes with the file so another
// PC can link the import to that saved game route. The id is not written onto the route
// here: import only links it after the game still has that route.
export const ROUTE_SHARE_FORMAT = 'rpr-route';
export const ROUTE_SHARE_VERSION = 1;

export interface RouteShareJson {
  format: typeof ROUTE_SHARE_FORMAT;
  version: typeof ROUTE_SHARE_VERSION;
  name: string;
  stops: RouteShareStop[];
  ship?: string;
  supplyDays?: number;
  loop: boolean;
  returnToOrigin?: boolean;
  wait?: { amount: number; unit: WaitUnit };
  rtId?: string;
}

export interface RouteShareStop {
  kind: 'cx' | 'base';
  id: string;
  supply?: Record<string, number>;
  materialFilter?: MaterialFilter;
  steps?: string[];
}

export type ImportedRoute = Omit<UserData.ShippingRoute, 'id'>;

export type RouteImportResult =
  | { ok: true; route: ImportedRoute; rtId?: string }
  | { ok: false; error: string };

export function unmatchedRtWarning(rtId: string) {
  return `${rtId} does not match a saved game route. IMPORT ANYWAY creates the route unlinked. SKIP leaves it out.`;
}

export function unreadRtWarning(rtId: string) {
  return `Could not tell whether ${rtId} is a saved game route. IMPORT ANYWAY creates the route unlinked. SKIP leaves it out.`;
}

const WAIT_UNITS: readonly WaitUnit[] = ['seconds', 'minutes', 'hours', 'days'];

export function exportRoute(route: UserData.ShippingRoute): RouteShareJson {
  const json: RouteShareJson = {
    format: ROUTE_SHARE_FORMAT,
    version: ROUTE_SHARE_VERSION,
    name: route.name,
    stops: route.stops.map(exportStop),
    loop: route.loop !== false,
  };
  if (route.ship !== undefined && route.ship.length > 0) {
    json.ship = route.ship;
  }
  if (route.days !== undefined) {
    json.supplyDays = route.days;
  }
  if (route.returnToOrigin !== undefined) {
    json.returnToOrigin = route.returnToOrigin;
  }
  if (route.wait !== undefined && route.wait.amount > 0) {
    json.wait = { amount: route.wait.amount, unit: route.wait.unit };
  }
  const linked = linkedRtId(route);
  if (linked !== undefined) {
    json.rtId = linked;
  }
  return json;
}

function exportStop(stop: UserData.ShippingRouteStop): RouteShareStop {
  const shared: RouteShareStop = { kind: stop.kind, id: stop.id };
  if (stop.supply !== undefined) {
    shared.supply = { ...stop.supply };
  }
  if (stop.materialFilter !== undefined && stop.materialFilter !== 'All') {
    shared.materialFilter = stop.materialFilter;
  }
  if (stop.steps !== undefined && stop.steps.length > 0) {
    shared.steps = [...stop.steps];
  }
  return shared;
}

export function importRoute(text: string): RouteImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Invalid JSON.' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, error: 'Expected a JSON object.' };
  }
  const json = data as Record<string, unknown>;

  if (json.format !== undefined && json.format !== ROUTE_SHARE_FORMAT) {
    return { ok: false, error: `Not a route (format must be "${ROUTE_SHARE_FORMAT}").` };
  }
  if (json.version !== undefined) {
    if (typeof json.version !== 'number' || !Number.isInteger(json.version)) {
      return { ok: false, error: 'Invalid version.' };
    }
    if (json.version > ROUTE_SHARE_VERSION) {
      return { ok: false, error: `Route version ${json.version} is newer than this extension.` };
    }
  }

  let name = 'Imported route';
  if (json.name !== undefined) {
    if (typeof json.name !== 'string') {
      return { ok: false, error: 'Invalid name.' };
    }
    if (json.name.trim().length > 0) {
      name = json.name.trim();
    }
  }

  const stops = importStops(json.stops);
  if (typeof stops === 'string') {
    return { ok: false, error: stops };
  }
  const route: ImportedRoute = { name, stops };

  if (json.ship !== undefined) {
    if (typeof json.ship !== 'string') {
      return { ok: false, error: 'Invalid ship.' };
    }
    if (json.ship.trim().length > 0) {
      route.ship = json.ship.trim();
    }
  }
  if (json.supplyDays !== undefined) {
    if (typeof json.supplyDays !== 'number' || !(json.supplyDays >= 0)) {
      return { ok: false, error: 'Invalid supplyDays (expected a number, 0 or more).' };
    }
    route.days = snapSupplyDays(json.supplyDays);
  }
  if (json.loop !== undefined) {
    if (typeof json.loop !== 'boolean') {
      return { ok: false, error: 'Invalid loop (expected true or false).' };
    }
    route.loop = json.loop;
  }
  if (json.returnToOrigin !== undefined) {
    if (typeof json.returnToOrigin !== 'boolean') {
      return { ok: false, error: 'Invalid returnToOrigin (expected true or false).' };
    }
    route.returnToOrigin = json.returnToOrigin;
  }
  if (json.wait !== undefined) {
    const wait = importWait(json.wait);
    if (typeof wait === 'string') {
      return { ok: false, error: wait };
    }
    route.wait = wait;
  }
  const rtId = importRtId(json.rtId);
  if (!rtId.ok) {
    return rtId;
  }
  return rtId.rtId === undefined ? { ok: true, route } : { ok: true, route, rtId: rtId.rtId };
}

// A non-string is an error. Blank is the same as leaving the field out.
function importRtId(value: unknown): { ok: true; rtId?: string } | { ok: false; error: string } {
  if (value === undefined) {
    return { ok: true };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'Invalid rtId.' };
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? { ok: true, rtId: trimmed } : { ok: true };
}

function importStops(value: unknown): UserData.ShippingRouteStop[] | string {
  if (!Array.isArray(value) || value.length === 0) {
    return 'Invalid stops (expected a list of {"kind": "cx" | "base", "id": ...}).';
  }
  const stops: UserData.ShippingRouteStop[] = [];
  for (let i = 0; i < value.length; i++) {
    const entry = value[i] as Record<string, unknown> | null;
    const kind = typeof entry === 'object' && entry !== null ? entry.kind : undefined;
    const rawId = typeof entry === 'object' && entry !== null ? entry.id : undefined;
    if ((kind !== 'cx' && kind !== 'base') || typeof rawId !== 'string') {
      return `Invalid stop ${i + 1} (expected {"kind": "cx" | "base", "id": ...}).`;
    }
    const trimmed = rawId.trim();
    if (trimmed.length === 0) {
      return `Invalid stop ${i + 1} (empty id).`;
    }
    // Exchange codes are upper case. Planet ids keep their case (ZV-759c).
    const id = kind === 'cx' ? trimmed.toUpperCase() : trimmed;
    const stop: UserData.ShippingRouteStop = { kind, id };
    const cargo = importStopCargo(entry as Record<string, unknown>, stop, i + 1);
    if (cargo !== undefined) {
      return cargo;
    }
    const origin = stops[0];
    if (stops.some(x => stopIdentity(x) === stopIdentity(stop))) {
      if (origin === undefined || stopIdentity(origin) !== stopIdentity(stop)) {
        return `Stop ${i + 1} (${id}) is already on the route. Only the first stop can repeat.`;
      }
      stop.key = repeatOriginKey(stop);
    }
    stops.push(stop);
  }
  return stops;
}

// Fills the stop's supply, materials filter, and steps. Returns an error, or undefined when they are fine.
function importStopCargo(
  entry: Record<string, unknown>,
  stop: UserData.ShippingRouteStop,
  place: number,
) {
  if (entry.supply !== undefined) {
    if (stop.kind !== 'base') {
      return `Stop ${place} (${stop.id}): supply is for bases only. Use steps on an exchange.`;
    }
    const supply = checkSupply(entry.supply);
    if (!supply.ok) {
      return `Stop ${place} (${stop.id}): ${supply.error}.`;
    }
    stop.supply = supply.supply;
  }
  if (entry.materialFilter !== undefined) {
    if (stop.kind !== 'base') {
      return `Stop ${place} (${stop.id}): materialFilter is for bases only.`;
    }
    if (
      typeof entry.materialFilter !== 'string' ||
      !MATERIAL_FILTERS.includes(entry.materialFilter as MaterialFilter)
    ) {
      return `Stop ${place} (${stop.id}): materialFilter must be All, Workforce, or Production.`;
    }
    if (entry.materialFilter !== 'All') {
      stop.materialFilter = entry.materialFilter as MaterialFilter;
    }
  }
  if (entry.steps !== undefined) {
    if (!Array.isArray(entry.steps) || entry.steps.some(x => typeof x !== 'string')) {
      return `Stop ${place} (${stop.id}): steps should be a list of strings.`;
    }
    const lines = (entry.steps as string[]).map(x => x.trim()).filter(x => x.length > 0);
    const parsed = parseStopSteps(lines);
    if (!parsed.ok) {
      return `Stop ${place} (${stop.id}): ${parsed.error}.`;
    }
    if (lines.length > 0) {
      stop.steps = lines;
    }
  }
  return undefined;
}

function importWait(value: unknown): UserData.ShippingRoute['wait'] | string {
  const error = 'Invalid wait (expected {"amount": 3, "unit": "days"}).';
  if (typeof value !== 'object' || value === null) {
    return error;
  }
  const { amount, unit } = value as Record<string, unknown>;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
    return error;
  }
  if (!WAIT_UNITS.includes(unit as WaitUnit)) {
    return error;
  }
  return amount > 0 ? { amount, unit: unit as WaitUnit } : undefined;
}
