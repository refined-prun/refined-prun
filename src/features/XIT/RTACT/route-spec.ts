export type WaitUnit = 'seconds' | 'minutes' | 'hours' | 'days';

export interface UnitsLimit {
  mode: 'units';
  amount: number;
}

export interface CapacityLimit {
  mode: 'capacity';
}

export interface AllCarriedLimit {
  mode: 'all';
}

export type LoadLimit = UnitsLimit | CapacityLimit;
export type UnloadLimit = UnitsLimit | AllCarriedLimit;
export type RefuelLimit = UnitsLimit | CapacityLimit;

// The game's Load from / Unload into choice. Absent means leave the editor's default.
export type StepInventory = 'base' | 'warehouse' | 'both';

export function inventoryOptionLabel(inventory: StepInventory): string {
  return inventory === 'both' ? 'base and warehouse' : inventory;
}

export interface LoadStep {
  kind: 'load';
  ticker: string;
  min: LoadLimit;
  max: LoadLimit;
  // The game's Retain units: left at the location, everything above it is loaded.
  retain?: number;
  // Which inventories the step uses. Absent leaves the game default (base and warehouse).
  inventory?: StepInventory;
}

export interface UnloadStep {
  kind: 'unload';
  ticker: string;
  min: UnloadLimit;
  max: UnloadLimit;
  inventory?: StepInventory;
}

export interface WaitStep {
  kind: 'wait';
  amount: number;
  unit: WaitUnit;
}

export interface RefuelStep {
  kind: 'refuel';
  tank: 'STL' | 'FTL';
  source: 'ship' | 'local';
  min: RefuelLimit;
  max: RefuelLimit;
}

// The game's Load shipment and Unload shipment steps. They have no editor: the game adds
// them filled in, for every contract shipment bound for a later waypoint / for this one.
export interface ShipmentStep {
  kind: 'load-shipment' | 'unload-shipment';
}

// The game's Unload all command on a waypoint. It has no ticker. One click adds the row.
// The row now has an Edit step control (Edit unload all step) for its inventory choice.
// The runner does not open that editor; the row text is still the signal the step landed.
export interface UnloadAllStep {
  kind: 'unload-all';
}

// Steps the game opens an editor for after they are added.
export type EditableStep = LoadStep | UnloadStep | WaitStep | RefuelStep;

export type RouteStep = EditableStep | ShipmentStep | UnloadAllStep;

export function isShipmentStep(step: RouteStep): step is ShipmentStep {
  return step.kind === 'load-shipment' || step.kind === 'unload-shipment';
}

// Added with one click and no editor, like a shipment step.
export function isUnloadAllStep(step: RouteStep): step is UnloadAllStep {
  return step.kind === 'unload-all';
}

export interface RouteStop {
  query: string;
  steps: RouteStep[];
  // Leg that flies to this waypoint. Absent when the text runner has no flight data.
  fuelUsage?: number;
  reactorUsage?: number;
  gateway?: boolean;
}

export interface RouteSpec {
  stops: RouteStop[];
  // Absent on a text spec, so the text runner leaves the game toggle alone.
  loop?: boolean;
}

export type ParseResult = { ok: true; spec: RouteSpec } | { ok: false; error: string };

const WAIT_UNITS: readonly WaitUnit[] = ['seconds', 'minutes', 'hours', 'days'];
const ROUTE_ID = /^RT-[A-Z0-9]+-\d+$/i;

export function parseRouteId(
  value: string,
): { ok: true; id?: string } | { ok: false; error: string } {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: true };
  }
  if (!ROUTE_ID.test(trimmed)) {
    return { ok: false, error: 'Route id must look like RT-SUUL-0521' };
  }
  return { ok: true, id: trimmed.toUpperCase() };
}

export function parseRouteSpec(text: string): ParseResult {
  const lines = text.split(/\r?\n/);
  const stops: RouteStop[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (raw.length === 0 || raw.startsWith('#')) {
      continue;
    }
    const parsed = parseStopLine(raw, i + 1);
    if (!parsed.ok) {
      return parsed;
    }
    stops.push(parsed.stop);
  }
  if (stops.length < 2) {
    return { ok: false, error: 'Need at least 2 stops' };
  }
  return { ok: true, spec: { stops } };
}

export function stepCommandLabel(step: RouteStep): string {
  switch (step.kind) {
    case 'load':
      return 'Load';
    case 'unload':
      return 'Unload';
    case 'refuel':
      return 'Refuel';
    case 'wait':
      return 'Wait';
    case 'load-shipment':
      return 'Load shipment';
    case 'unload-shipment':
      return 'Unload shipment';
    case 'unload-all':
      return 'Unload all';
  }
}

// The text the game shows on a shipment step's row once it is added.
export function shipmentRowText(step: ShipmentStep): string {
  return step.kind === 'load-shipment'
    ? 'All shipments bound for a later waypoint'
    : 'All shipments bound for this waypoint';
}

// The description the game shows on an Unload all step's row once it is added. The runner
// counts this text. The row also has an Edit step pencil as of 2026-12-09; the add path
// does not open it.
export const UNLOAD_ALL_ROW_TEXT = 'All materials in the cargo hold';

// Plain-text step for the RTEXEC preview and log: "Load 120 RAT", "Unload all DW carried".
export function stepSummary(step: RouteStep): string {
  switch (step.kind) {
    case 'load':
      return withInventory(loadText(step), step.inventory, 'from');
    case 'unload':
      return withInventory(
        `Unload ${amountText(step.ticker, step.min, step.max)}`,
        step.inventory,
        'into',
      );
    case 'refuel':
      return `Refuel ${step.tank} from ${step.source === 'ship' ? 'ship' : 'local'}, ${rangeText(step.min, step.max, 'SF')}`;
    case 'wait':
      return `Wait ${step.amount} ${step.unit}`;
    case 'load-shipment':
      return 'Load shipments';
    case 'unload-shipment':
      return 'Unload shipments';
    case 'unload-all':
      return 'Unload all carried';
  }
}

function limitText(limit: LoadLimit | UnloadLimit): string {
  switch (limit.mode) {
    case 'units':
      return String(limit.amount);
    case 'capacity':
      return 'capacity';
    case 'all':
      return 'all carried';
  }
}

function rangeText(min: LoadLimit | UnloadLimit, max: LoadLimit | UnloadLimit, unit: string) {
  const low = limitText(min);
  const high = limitText(max);
  if (low === high) {
    return min.mode === 'units' ? `${low} ${unit}` : low;
  }
  return `min ${low}, max ${high}`;
}

function amountText(ticker: string, min: LoadLimit | UnloadLimit, max: LoadLimit | UnloadLimit) {
  if (min.mode === 'units' && max.mode === 'units' && min.amount === max.amount) {
    return `${min.amount} ${ticker}`;
  }
  if (min.mode === 'all' && max.mode === 'all') {
    return `all ${ticker} carried`;
  }
  return `${ticker} (min ${limitText(min)}, max ${limitText(max)})`;
}

// "Load excess RAT, retain 120": take everything above what the location keeps.
function withInventory(
  text: string,
  inventory: StepInventory | undefined,
  direction: 'from' | 'into',
): string {
  if (inventory === undefined) {
    return text;
  }
  return `${text}, ${direction} ${inventoryOptionLabel(inventory)}`;
}

function loadText(step: LoadStep): string {
  const retain = step.retain ?? 0;
  if (retain <= 0) {
    return `Load ${amountText(step.ticker, step.min, step.max)}`;
  }
  if (step.min.mode === 'units' && step.min.amount === 0 && step.max.mode === 'capacity') {
    return `Load excess ${step.ticker}, retain ${retain}`;
  }
  return `Load ${amountText(step.ticker, step.min, step.max)}, retain ${retain}`;
}

// One line per waypoint setting and step, in run order.
export function routeSummaryLines(spec: RouteSpec, shipId?: string): string[] {
  const lines: string[] = [];
  for (const [index, stop] of spec.stops.entries()) {
    const flight: string[] = [];
    if (stop.fuelUsage !== undefined) {
      flight.push(`fuel ${stop.fuelUsage}%`);
    }
    if (stop.reactorUsage !== undefined) {
      flight.push(`reactor ${stop.reactorUsage}%`);
    }
    if (stop.gateway !== undefined) {
      flight.push(stop.gateway ? 'gateway on' : 'gateway off');
    }
    const head = `Stop ${index + 1}: ${stop.query}`;
    lines.push(flight.length > 0 ? `${head} (${flight.join(', ')})` : head);
    if (stop.steps.length === 0) {
      lines.push(`${stop.query}: no steps`);
    }
    for (const step of stop.steps) {
      lines.push(`${stop.query}: ${stepSummary(step)}`);
    }
  }
  if (spec.loop !== undefined) {
    lines.push(spec.loop ? 'Loop on' : 'Loop off');
  }
  if (shipId !== undefined && shipId.length > 0) {
    lines.push(`Assign ${shipId}`);
  }
  return lines;
}

export function editorTitle(step: EditableStep): string {
  switch (step.kind) {
    case 'load':
      return 'Edit load step';
    case 'unload':
      return 'Edit unload step';
    case 'refuel':
      return 'Edit refuel step';
    case 'wait':
      return 'Edit wait step';
  }
}

export function tankLabel(tank: RefuelStep['tank']): string {
  return tank === 'STL' ? 'STL tank' : 'FTL tank';
}

export function sourceLabel(source: RefuelStep['source']): string {
  return source === 'ship' ? 'ship store' : 'local store';
}

function parseStopLine(
  raw: string,
  line: number,
): { ok: true; stop: RouteStop } | { ok: false; error: string } {
  const parts = raw.split('|').map(part => part.trim());
  const query = parts[0] ?? '';
  if (query.length === 0) {
    return { ok: false, error: `Line ${line}: missing stop` };
  }
  const steps: RouteStep[] = [];
  for (let i = 1; i < parts.length; i++) {
    const segment = parts[i];
    if (segment.length === 0) {
      return { ok: false, error: `Line ${line}: empty step` };
    }
    const parsed = parseStep(segment, line);
    if (!parsed.ok) {
      return parsed;
    }
    steps.push(parsed.step);
  }
  return { ok: true, stop: { query, steps } };
}

// One step in the text syntax ("load RAT 0 capacity retain 120"), outside a stop line.
export function parseRouteStep(
  text: string,
): { ok: true; step: RouteStep } | { ok: false; error: string } {
  const segment = text.trim();
  if (segment.length === 0) {
    return { ok: false, error: 'empty step' };
  }
  const parsed = parseStep(segment, 0);
  if (parsed.ok) {
    return parsed;
  }
  return { ok: false, error: parsed.error.replace(/^Line 0: /, '') };
}

function parseStep(
  segment: string,
  line: number,
): { ok: true; step: RouteStep } | { ok: false; error: string } {
  const tokens = segment.split(/\s+/);
  const kind = tokens[0]?.toLowerCase();
  if ((kind === 'load' || kind === 'unload') && tokens[1]?.toLowerCase() === 'shipment') {
    if (tokens.length !== 2) {
      return { ok: false, error: `Line ${line}: ${kind} shipment takes no amounts` };
    }
    return { ok: true, step: { kind: kind === 'load' ? 'load-shipment' : 'unload-shipment' } };
  }
  if (kind === 'load' || kind === 'unload' || kind === 'refuel') {
    return parseCargoStep(kind, tokens, line);
  }
  if (kind === 'wait') {
    return parseWait(tokens, line);
  }
  return { ok: false, error: `Line ${line}: unknown step "${tokens[0] ?? ''}"` };
}

function parseCargoStep(
  kind: 'load' | 'unload' | 'refuel',
  tokens: string[],
  line: number,
): { ok: true; step: RouteStep } | { ok: false; error: string } {
  if (kind === 'refuel') {
    if (tokens.length !== 5) {
      return { ok: false, error: `Line ${line}: refuel TANK ship|local MIN MAX` };
    }
    const tank = tokens[1].toUpperCase();
    const source = tokens[2].toLowerCase();
    if (tank !== 'STL' && tank !== 'FTL') {
      return { ok: false, error: `Line ${line}: tank must be STL or FTL` };
    }
    if (source !== 'ship' && source !== 'local') {
      return { ok: false, error: `Line ${line}: fuel source must be ship or local` };
    }
    const min = parseLimit(tokens[3], 'refuel', line, 'min');
    const max = parseLimit(tokens[4], 'refuel', line, 'max');
    if (!min.ok) {
      return min;
    }
    if (!max.ok) {
      return max;
    }
    return {
      ok: true,
      step: { kind: 'refuel', tank, source, min: min.limit, max: max.limit },
    };
  }
  const retainTokens = kind === 'load' && tokens[4]?.toLowerCase() === 'retain';
  if (tokens.length !== (retainTokens ? 6 : 4)) {
    return {
      ok: false,
      error:
        kind === 'load'
          ? `Line ${line}: load TICKER MIN MAX [retain N]`
          : `Line ${line}: unload TICKER MIN MAX`,
    };
  }
  const ticker = tokens[1].toUpperCase();
  if (!/^[A-Z0-9]{1,4}$/.test(ticker)) {
    return { ok: false, error: `Line ${line}: bad ticker "${tokens[1]}"` };
  }
  if (kind === 'load') {
    const min = parseLimit(tokens[2], 'load', line, 'min');
    const max = parseLimit(tokens[3], 'load', line, 'max');
    if (!min.ok) {
      return min;
    }
    if (!max.ok) {
      return max;
    }
    const step: LoadStep = { kind: 'load', ticker, min: min.limit, max: max.limit };
    if (retainTokens) {
      const retain = Number(tokens[5]);
      if (!Number.isInteger(retain) || retain < 0) {
        return { ok: false, error: `Line ${line}: retain must be a whole number` };
      }
      step.retain = retain;
    }
    return { ok: true, step };
  }
  const min = parseLimit(tokens[2], 'unload', line, 'min');
  const max = parseLimit(tokens[3], 'unload', line, 'max');
  if (!min.ok) {
    return min;
  }
  if (!max.ok) {
    return max;
  }
  return { ok: true, step: { kind: 'unload', ticker, min: min.limit, max: max.limit } };
}

function parseWait(
  tokens: string[],
  line: number,
): { ok: true; step: WaitStep } | { ok: false; error: string } {
  if (tokens.length !== 3) {
    return { ok: false, error: `Line ${line}: wait AMOUNT seconds|minutes|hours|days` };
  }
  const amount = Number(tokens[1]);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: `Line ${line}: wait amount must be a positive number` };
  }
  const unit = tokens[2].toLowerCase();
  if (!WAIT_UNITS.includes(unit as WaitUnit)) {
    return { ok: false, error: `Line ${line}: wait unit must be seconds, minutes, hours, or days` };
  }
  return { ok: true, step: { kind: 'wait', amount, unit: unit as WaitUnit } };
}

function parseLimit(
  token: string,
  kind: 'load' | 'refuel',
  line: number,
  side: 'min' | 'max',
): { ok: true; limit: LoadLimit } | { ok: false; error: string };
function parseLimit(
  token: string,
  kind: 'unload',
  line: number,
  side: 'min' | 'max',
): { ok: true; limit: UnloadLimit } | { ok: false; error: string };
function parseLimit(
  token: string,
  kind: 'load' | 'unload' | 'refuel',
  line: number,
  side: 'min' | 'max',
): { ok: true; limit: LoadLimit | UnloadLimit } | { ok: false; error: string } {
  const word = token.toLowerCase();
  if (word === 'capacity') {
    if (kind === 'unload') {
      return { ok: false, error: `Line ${line}: unload uses units or all, not capacity` };
    }
    return { ok: true, limit: { mode: 'capacity' } };
  }
  if (word === 'all') {
    if (kind !== 'unload') {
      return { ok: false, error: `Line ${line}: ${kind} does not use all` };
    }
    return { ok: true, limit: { mode: 'all' } };
  }
  const amount = Number(token);
  if (!Number.isFinite(amount) || amount < 0) {
    return { ok: false, error: `Line ${line}: ${side} must be a number, capacity, or all` };
  }
  return { ok: true, limit: { mode: 'units', amount } };
}

// JSON RouteSpec from the ROUTECONFIG bridge. The text parser does not carry flight fields.
export function parseRoutePayload(text: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Route payload is not JSON' };
  }
  if (typeof value !== 'object' || value === null) {
    return { ok: false, error: 'Route payload is not a route' };
  }
  const record = value as { stops?: unknown; loop?: unknown };
  if (!Array.isArray(record.stops)) {
    return { ok: false, error: 'Route payload is not a route' };
  }
  const stops: RouteStop[] = [];
  for (const entry of record.stops) {
    const parsed = parsePayloadStop(entry);
    if (!parsed.ok) {
      return parsed;
    }
    stops.push(parsed.stop);
  }
  if (stops.length < 2) {
    return { ok: false, error: 'Need at least 2 stops' };
  }
  if (record.loop !== undefined && typeof record.loop !== 'boolean') {
    return { ok: false, error: 'Route payload loop must be a boolean' };
  }
  return {
    ok: true,
    spec: record.loop === undefined ? { stops } : { stops, loop: record.loop },
  };
}

function parsePayloadStop(
  entry: unknown,
): { ok: true; stop: RouteStop } | { ok: false; error: string } {
  if (typeof entry !== 'object' || entry === null) {
    return { ok: false, error: 'Route payload stop is not an object' };
  }
  const record = entry as {
    query?: unknown;
    steps?: unknown;
    fuelUsage?: unknown;
    reactorUsage?: unknown;
    gateway?: unknown;
  };
  if (typeof record.query !== 'string' || record.query.trim().length === 0) {
    return { ok: false, error: 'Route payload stop is missing a query' };
  }
  if (!Array.isArray(record.steps)) {
    return { ok: false, error: 'Route payload stop is missing steps' };
  }
  const steps: RouteStep[] = [];
  for (const step of record.steps) {
    const parsed = parsePayloadStep(step);
    if (!parsed.ok) {
      return parsed;
    }
    steps.push(parsed.step);
  }
  const stop: RouteStop = { query: record.query, steps };
  if (record.fuelUsage !== undefined) {
    if (typeof record.fuelUsage !== 'number' || !Number.isFinite(record.fuelUsage)) {
      return { ok: false, error: 'Route payload fuel usage must be a number' };
    }
    stop.fuelUsage = record.fuelUsage;
  }
  if (record.reactorUsage !== undefined) {
    if (typeof record.reactorUsage !== 'number' || !Number.isFinite(record.reactorUsage)) {
      return { ok: false, error: 'Route payload reactor usage must be a number' };
    }
    stop.reactorUsage = record.reactorUsage;
  }
  if (record.gateway !== undefined) {
    if (typeof record.gateway !== 'boolean') {
      return { ok: false, error: 'Route payload gateway must be a boolean' };
    }
    stop.gateway = record.gateway;
  }
  return { ok: true, stop };
}

function parsePayloadStep(
  step: unknown,
): { ok: true; step: RouteStep } | { ok: false; error: string } {
  if (typeof step !== 'object' || step === null) {
    return { ok: false, error: 'Route payload step is not an object' };
  }
  const kind = (step as { kind?: unknown }).kind;
  if (kind === 'load-shipment' || kind === 'unload-shipment') {
    return { ok: true, step: { kind } };
  }
  if (kind === 'unload-all') {
    return { ok: true, step: { kind } };
  }
  if (kind === 'wait') {
    const wait = step as { amount?: unknown; unit?: unknown };
    if (typeof wait.amount !== 'number' || !Number.isFinite(wait.amount) || wait.amount <= 0) {
      return { ok: false, error: 'Route payload wait amount is invalid' };
    }
    if (
      wait.unit !== 'seconds' &&
      wait.unit !== 'minutes' &&
      wait.unit !== 'hours' &&
      wait.unit !== 'days'
    ) {
      return { ok: false, error: 'Route payload wait unit is invalid' };
    }
    return { ok: true, step: { kind: 'wait', amount: wait.amount, unit: wait.unit } };
  }
  if (kind === 'refuel') {
    const refuel = step as { tank?: unknown; source?: unknown; min?: unknown; max?: unknown };
    if (refuel.tank !== 'STL' && refuel.tank !== 'FTL') {
      return { ok: false, error: 'Route payload tank must be STL or FTL' };
    }
    if (refuel.source !== 'ship' && refuel.source !== 'local') {
      return { ok: false, error: 'Route payload fuel source must be ship or local' };
    }
    const min = payloadLimit(refuel.min, 'refuel');
    const max = payloadLimit(refuel.max, 'refuel');
    if (!min.ok) {
      return min;
    }
    if (!max.ok) {
      return max;
    }
    return {
      ok: true,
      step: {
        kind: 'refuel',
        tank: refuel.tank,
        source: refuel.source,
        min: min.limit,
        max: max.limit,
      },
    };
  }
  if (kind !== 'load' && kind !== 'unload') {
    return { ok: false, error: 'Route payload step kind is invalid' };
  }
  const cargo = step as {
    ticker?: unknown;
    min?: unknown;
    max?: unknown;
    retain?: unknown;
    inventory?: unknown;
  };
  if (typeof cargo.ticker !== 'string' || !/^[A-Z0-9]{1,4}$/.test(cargo.ticker)) {
    return { ok: false, error: 'Route payload ticker is invalid' };
  }
  if (kind === 'load') {
    const min = payloadLimit(cargo.min, 'load');
    const max = payloadLimit(cargo.max, 'load');
    if (!min.ok) {
      return min;
    }
    if (!max.ok) {
      return max;
    }
    const load: LoadStep = { kind: 'load', ticker: cargo.ticker, min: min.limit, max: max.limit };
    if (cargo.retain !== undefined) {
      if (typeof cargo.retain !== 'number' || !Number.isInteger(cargo.retain) || cargo.retain < 0) {
        return { ok: false, error: 'Route payload retain is invalid' };
      }
      load.retain = cargo.retain;
    }
    const loadInventory = readInventory(cargo.inventory);
    if (!loadInventory.ok) {
      return loadInventory;
    }
    if (loadInventory.inventory !== undefined) {
      load.inventory = loadInventory.inventory;
    }
    return { ok: true, step: load };
  }
  const min = payloadLimit(cargo.min, 'unload');
  const max = payloadLimit(cargo.max, 'unload');
  if (!min.ok) {
    return min;
  }
  if (!max.ok) {
    return max;
  }
  const unloadInventory = readInventory(cargo.inventory);
  if (!unloadInventory.ok) {
    return unloadInventory;
  }
  const unload: UnloadStep = {
    kind: 'unload',
    ticker: cargo.ticker,
    min: min.limit,
    max: max.limit,
  };
  if (unloadInventory.inventory !== undefined) {
    unload.inventory = unloadInventory.inventory;
  }
  return { ok: true, step: unload };
}

function readInventory(
  value: unknown,
): { ok: true; inventory?: StepInventory } | { ok: false; error: string } {
  if (value === undefined) {
    return { ok: true };
  }
  if (value === 'base' || value === 'warehouse' || value === 'both') {
    return { ok: true, inventory: value };
  }
  return { ok: false, error: 'Route payload inventory is invalid' };
}

function payloadLimit(
  value: unknown,
  kind: 'load' | 'refuel',
): { ok: true; limit: LoadLimit } | { ok: false; error: string };
function payloadLimit(
  value: unknown,
  kind: 'unload',
): { ok: true; limit: UnloadLimit } | { ok: false; error: string };
function payloadLimit(
  value: unknown,
  kind: 'load' | 'unload' | 'refuel',
): { ok: true; limit: LoadLimit | UnloadLimit } | { ok: false; error: string } {
  if (typeof value !== 'object' || value === null) {
    return { ok: false, error: 'Route payload limit is invalid' };
  }
  const mode = (value as { mode?: unknown }).mode;
  if (mode === 'capacity') {
    if (kind === 'unload') {
      return { ok: false, error: 'Route payload unload uses units or all, not capacity' };
    }
    return { ok: true, limit: { mode: 'capacity' } };
  }
  if (mode === 'all') {
    if (kind !== 'unload') {
      return { ok: false, error: 'Route payload load does not use all' };
    }
    return { ok: true, limit: { mode: 'all' } };
  }
  if (mode !== 'units') {
    return { ok: false, error: 'Route payload limit is invalid' };
  }
  const amount = (value as { amount?: unknown }).amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) {
    return { ok: false, error: 'Route payload limit amount is invalid' };
  }
  return { ok: true, limit: { mode: 'units', amount } };
}
