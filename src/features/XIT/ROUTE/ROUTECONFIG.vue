<script setup lang="ts">
import GripCell from '@src/components/grip/GripCell.vue';
import GripHeaderCell from '@src/components/grip/GripHeaderCell.vue';
import { grip } from '@src/components/grip';
import PrunButton from '@src/components/PrunButton.vue';
import RadioItem from '@src/components/forms/RadioItem.vue';
import SelectInput from '@src/components/forms/SelectInput.vue';
import type { MaterialFilter } from '@src/features/XIT/ACT/material-groups/resupply/config';
import { billTotals } from '@src/features/XIT/DISPATCH/utils';
import {
  departureBill,
  planOriginSegments,
  ownUseByStop,
} from '@src/features/XIT/ROUTE/route-load';
import { fitLimitText } from '@src/features/XIT/ROUTE/route-fit-limit';
import { buildRouteSpec, type RouteBuildStop } from '@src/features/XIT/ROUTE/route-rt';
import { setRouteBlock } from '@src/features/XIT/ROUTE/set-route-gate';
import { buildRouteconfigPackage } from '@src/features/XIT/RTACT/route-package';
import { stagedRtRoute } from '@src/features/XIT/RTACT/staged';
import type { WaitUnit } from '@src/features/XIT/RTACT/route-spec';
import {
  formatFuelCell,
  fuelCargoLoads,
  maxDaysAtStep,
  paddedLegSeconds,
  planSegmentTanks,
  ROUTE_DAY_MAX,
  routeSupplyDays,
  snapDays,
  snapSupplyDays,
  SUPPLY_DAY_STEP,
  waitSeconds,
} from '@src/features/XIT/ROUTE/route-calc';
import {
  acceptDroppedStop,
  isLaterOriginVisit,
  originVisitIndexes,
  stopInstanceKey,
} from '@src/features/XIT/ROUTE/route-stops';
import {
  cargoForRouteShip,
  fuelCapacities,
  shipForRoute,
} from '@src/features/XIT/ROUTE/owned-ship';
import {
  addImportedRoute,
  createRoute,
  findRoute,
  ROUTE_STOP_MIME,
  shippingRoutes,
} from '@src/features/XIT/ROUTE/routes';
import {
  exportRoute,
  importRoute,
  unmatchedRtWarning,
  unreadRtWarning,
  type ImportedRoute,
} from '@src/features/XIT/ROUTE/route-share';
import { savedGameRoute, type SavedGameRoute } from '@src/features/XIT/ROUTE/route-share-link';
import { linkedRtId } from '@src/features/XIT/ROUTE/route-delete';
import { requestRouteDelete } from '@src/features/XIT/ROUTE/route-delete-run';
import {
  formatSupply,
  parseStopSteps,
  parseSupplyText,
  splitStepsText,
} from '@src/features/XIT/ROUTE/route-cargo';
import StopPool from '@src/features/XIT/ROUTE/StopPool.vue';
import { shipOptions } from '@src/features/XIT/TRANSITS/ship-options';
import { useTile } from '@src/hooks/use-tile';
import { useXitParameters } from '@src/hooks/use-xit-parameters';
import { UI_TILES_CHANGE_COMMAND } from '@src/infrastructure/prun-api/client-messages';
import { dispatchClientPrunMessage } from '@src/infrastructure/prun-api/prun-api-listener';
import { exchangesStore } from '@src/infrastructure/prun-api/data/exchanges';
import { sitesStore } from '@src/infrastructure/prun-api/data/sites';
import {
  getEntityNameFromAddress,
  getEntityNaturalIdFromAddress,
} from '@src/infrastructure/prun-api/data/addresses';
import { setBufferSize, showBuffer } from '@src/infrastructure/prun-ui/buffers';
import { RT_ACT_PANE_WIDTH } from '@src/features/XIT/RTACT/rt-stage-layout';
import { vDraggable } from 'vue-draggable-plus';
import { fixed0 } from '@src/utils/format';

interface PoolEntry {
  key: string;
  kind: 'cx' | 'base';
  id: string;
  label: string;
}

const tile = useTile();
const parameters = useXitParameters();
const rtError = ref('');
const selectedId = ref(parameters[0] ?? shippingRoutes()[0]?.id);
const draftName = ref('');
const route = computed(() => findRoute(selectedId.value));
const routes = computed(() => shippingRoutes());
const rtLink = computed(() => (route.value === undefined ? undefined : linkedRtId(route.value)));

// A delete can finish later in XIT ROUTEDEL, so follow the list rather than the click.
watch(route, current => {
  if (current === undefined && routes.value.length > 0) {
    selectedId.value = routes.value[0].id;
  }
});

watch(
  () => route.value?.id,
  () => {
    draftName.value = route.value?.name ?? '';
  },
  { immediate: true },
);
const ordered = ref<string[]>([]);
const originWarning = ref(false);
const waitAmount = ref('');
const waitUnit = ref<WaitUnit>('days');

watch(
  () => route.value?.id,
  () => {
    const wait = route.value?.wait;
    waitAmount.value = wait !== undefined && wait.amount > 0 ? String(wait.amount) : '';
    waitUnit.value = wait?.unit ?? 'days';
  },
  { immediate: true },
);

watch(
  () => route.value?.stops.map(stopInstanceKey).join('\n') ?? '',
  () => {
    ordered.value = route.value?.stops.map(stopInstanceKey) ?? [];
  },
  { immediate: true },
);

const dragOptions = {
  ...grip.draggable,
  draggable: 'tbody',
  onEnd: (evt: unknown) => {
    grip.draggable.onEnd?.(evt as never);
    const current = route.value;
    if (current === undefined) {
      return;
    }
    const byKey = new Map(current.stops.map(stop => [stopInstanceKey(stop), stop]));
    const next: UserData.ShippingRouteStop[] = [];
    for (const key of ordered.value) {
      const stop = byKey.get(key);
      if (stop !== undefined) {
        next.push(stop);
      }
    }
    if (current.stops.map(stopInstanceKey).join('\n') !== ordered.value.join('\n')) {
      current.legs = undefined;
    }
    current.stops = next;
  },
};
const dragBinding = [ordered, dragOptions];

const assigned = computed(() => new Set((route.value?.stops ?? []).map(stopKey)));
const cxOnRoute = computed(() => (route.value?.stops ?? []).some(x => x.kind === 'cx'));

const catalog = computed(() => {
  const bases: PoolEntry[] = [];
  for (const site of sitesStore.all.value ?? []) {
    const id = getEntityNaturalIdFromAddress(site.address) ?? '';
    if (id.length === 0) {
      continue;
    }
    bases.push({
      key: stopKey({ kind: 'base', id }),
      kind: 'base',
      id,
      label: getEntityNameFromAddress(site.address) ?? id,
    });
  }
  bases.sort((a, b) => a.label.localeCompare(b.label));
  const exchanges: PoolEntry[] = [];
  for (const exchange of exchangesStore.all.value ?? []) {
    exchanges.push({
      key: stopKey({ kind: 'cx', id: exchange.code }),
      kind: 'cx',
      id: exchange.code,
      label: exchange.code,
    });
  }
  exchanges.sort((a, b) => a.label.localeCompare(b.label));
  return { bases, exchanges };
});

const available = computed(() => {
  const items: PoolEntry[] = [];
  if (!cxOnRoute.value) {
    items.push(...catalog.value.exchanges.filter(x => !assigned.value.has(x.key)));
  }
  items.push(...catalog.value.bases.filter(x => !assigned.value.has(x.key)));
  return items;
});

const assignedBases = computed(() => catalog.value.bases.filter(x => assigned.value.has(x.key)));
const sunkExchanges = computed(() => (cxOnRoute.value ? catalog.value.exchanges : []));

// The nickname alone. A ship without one shows its registration.
const shipChoices = computed(() => {
  const list = shipOptions().map(x => ({
    value: x.value,
    label: x.label.endsWith(` (${x.value})`) ? x.label.slice(0, -(x.value.length + 3)) : x.label,
  }));
  const current = route.value?.ship;
  if (current !== undefined && current.length > 0 && !list.some(x => x.value === current)) {
    return [{ value: current, label: current }, ...list];
  }
  return list;
});

const selectedShip = computed(() => shipForRoute(route.value));
const cargo = computed(() => cargoForRouteShip(route.value));
const shipChosen = computed(() => (route.value?.ship?.trim().length ?? 0) > 0);
const canTransit = computed(() => shipChosen.value && (route.value?.stops.length ?? 0) >= 2);

const paddedSeconds = computed(() =>
  sumBy(paddedLegSeconds(route.value?.legs ?? []), seconds => seconds),
);
const durationSeconds = computed(() => paddedSeconds.value + waitSeconds(route.value?.wait));
const supplyDays = computed(() => routeSupplyDays(route.value?.days, durationSeconds.value));
const routeDaysLabel = computed(() => snapDays(durationSeconds.value / 86400).toFixed(1));
const originIndexes = computed(() => originVisitIndexes(route.value?.stops ?? []));

const tanks = computed(() => {
  const current = route.value;
  if (current === undefined) {
    return undefined;
  }
  const ship = selectedShip.value;
  if (ship === undefined) {
    return undefined;
  }
  const caps = fuelCapacities(ship);
  return planSegmentTanks(caps.stl, caps.ftl, current.legs ?? [], originIndexes.value);
});

const fuelLoads = computed(() => {
  const planned = tanks.value;
  if (planned === undefined) {
    return [];
  }
  const parked = originIndexes.value.length > 0 ? originIndexes.value : [0];
  return fuelCargoLoads(planned.stl, planned.ftl, parked);
});

const loadPlan = computed(() => {
  const current = route.value;
  if (current === undefined) {
    return undefined;
  }
  const hold = cargo.value;
  if (hold === undefined) {
    return undefined;
  }
  const segments = planOriginSegments(
    current.stops,
    supplyDays.value,
    fuelLoads.value,
    hold,
    current.loop,
  );
  if (segments === undefined) {
    return undefined;
  }
  return {
    segments,
    billed: segments.flatMap(segment => segment.bases),
  };
});

const overflowIds = computed(() => {
  const ids = new Set<string>();
  for (const segment of loadPlan.value?.segments ?? []) {
    for (const overflow of segment.plan.overflows) {
      if (overflow.stopId === undefined) {
        ids.add('cx-departure');
      } else {
        ids.add(overflow.stopId);
      }
    }
  }
  return ids;
});

function stopKey(stop: { kind: 'cx' | 'base'; id: string }) {
  return `${stop.kind}:${stop.id}`;
}

function parseStopKey(key: string): UserData.ShippingRouteStop | undefined {
  const split = key.indexOf(':');
  if (split <= 0) {
    return undefined;
  }
  const kind = key.slice(0, split);
  const id = key.slice(split + 1);
  if ((kind !== 'cx' && kind !== 'base') || id.length === 0) {
    return undefined;
  }
  return { kind, id };
}

function labelFor(stop: UserData.ShippingRouteStop) {
  if (stop.kind === 'cx') {
    return stop.id;
  }
  const site = sitesStore.getByPlanetNaturalId(stop.id);
  if (site === undefined) {
    return stop.id;
  }
  return getEntityNameFromAddress(site.address) ?? stop.id;
}

function rowStops() {
  const current = route.value;
  if (current === undefined) {
    return [];
  }
  const byKey = new Map(current.stops.map(stop => [stopInstanceKey(stop), stop]));
  return ordered.value
    .map(key => byKey.get(key))
    .filter((stop): stop is UserData.ShippingRouteStop => stop !== undefined);
}

function segmentAt(index: number) {
  let found = loadPlan.value?.segments[0];
  for (const segment of loadPlan.value?.segments ?? []) {
    if (segment.originIndex <= index) {
      found = segment;
    }
  }
  return found;
}

function inputRecord(stop: UserData.ShippingRouteStop, index: number) {
  const planned = loadPlan.value;
  const stops = route.value?.stops ?? [];
  if (planned === undefined) {
    return undefined;
  }
  if (isLaterOriginVisit(stops, index)) {
    const segment = segmentAt(index);
    if (segment === undefined) {
      return undefined;
    }
    return departureBill(segment.bases, segment.plan.sourced, segment.plan.departureExtra);
  }
  if (stop.kind === 'base') {
    return planned.billed.find(x => x.naturalId === stop.id)?.bill;
  }
  const firstCx = stops.findIndex(x => x.kind === 'cx');
  if (firstCx !== index) {
    return undefined;
  }
  const segment = segmentAt(index);
  if (segment === undefined) {
    return undefined;
  }
  return departureBill(segment.bases, segment.plan.sourced, segment.plan.departureExtra);
}

function outputRecord(stop: UserData.ShippingRouteStop) {
  if (stop.kind !== 'base') {
    return undefined;
  }
  for (const segment of loadPlan.value?.segments ?? []) {
    const record = segment.plan.loadedByStop.get(stop.id);
    if (record !== undefined) {
      return record;
    }
  }
  return undefined;
}

function loadText(record: Record<string, number> | undefined) {
  if (record === undefined || Object.keys(record).length === 0) {
    return '--';
  }
  const totals = billTotals(record);
  return `${fixed0(totals.weight)}t / ${fixed0(totals.volume)}m³`;
}

function inputOver(stop: UserData.ShippingRouteStop, index: number) {
  const hold = cargo.value;
  const record = inputRecord(stop, index);
  if (hold === undefined || record === undefined) {
    return false;
  }
  const totals = billTotals(record);
  return totals.weight > hold.weightCapacity || totals.volume > hold.volumeCapacity;
}

const rtTooltip = computed(() =>
  setRouteBlock({
    shipChosen: shipChosen.value,
    stopCount: route.value?.stops.length ?? 0,
    billReady: loadPlan.value !== undefined && tanks.value !== undefined,
    legs: route.value?.legs,
    supplyDays: supplyDays.value,
    hasOverflow: (loadPlan.value?.segments ?? []).some(
      segment => segment.plan.overflows.length > 0,
    ),
    inputOverloaded: rowStops().some((stop, index) => inputOver(stop, index)),
  }),
);

const canBuildRt = computed(() => rtTooltip.value === undefined);

function outputOver(stop: UserData.ShippingRouteStop) {
  return stop.kind === 'base' && overflowIds.value.has(stop.id);
}

function fuelText(index: number) {
  const planned = tanks.value;
  if (planned === undefined) {
    return '--';
  }
  return formatFuelCell(planned.stl[index], planned.ftl[index]);
}

function onCreate() {
  const created = createRoute();
  selectedId.value = created.id;
}

function onDelete(event: Event) {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  requestRouteDelete(event, current.id);
}

// Share box: EXPORT fills it with the route's JSON, IMPORT reads it into a new route.
const shareOpen = ref(false);
const shareText = ref('');
const shareStatus = ref('');
const shareError = ref(false);
const shareBusy = ref(false);
const pendingImport = ref<
  { route: ImportedRoute; rtId: string; notes: string[]; unknown: boolean } | undefined
>();

function setShareStatus(text: string, error = false) {
  shareStatus.value = text;
  shareError.value = error;
}

watch(shareText, () => {
  if (pendingImport.value === undefined) {
    return;
  }
  pendingImport.value = undefined;
  setShareStatus('');
});

async function onExport() {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  const json = JSON.stringify(exportRoute(current), null, 2);
  shareText.value = json;
  shareOpen.value = true;
  let clipboard: string;
  try {
    await navigator.clipboard.writeText(json);
    clipboard = 'copied to clipboard';
  } catch {
    clipboard = 'clipboard unavailable, copy from the box';
  }
  setShareStatus(`Exported ${current.name}, ${clipboard}.`);
}

function onShareToggle() {
  shareOpen.value = !shareOpen.value;
  pendingImport.value = undefined;
  setShareStatus('');
}

function importNotes(imported: ImportedRoute) {
  const notes: string[] = [];
  const ship = imported.ship;
  if (ship !== undefined && !shipOptions().some(x => x.value === ship)) {
    imported.ship = undefined;
    notes.push(`ship ${ship} is not yours, so no ship is set`);
  }
  const foreign = [
    ...new Set(
      imported.stops
        .filter(x => x.kind === 'base' && sitesStore.getByPlanetNaturalId(x.id) === undefined)
        .map(x => x.id),
    ),
  ];
  if (foreign.length > 0) {
    notes.push(`no base of yours at ${foreign.join(', ')}, so the plan delivers nothing there`);
  }
  return notes;
}

function finishImport(imported: ImportedRoute, notes: string[]) {
  const created = addImportedRoute(imported);
  selectedId.value = created.id;
  pendingImport.value = undefined;
  const count = created.stops.length;
  const note = notes.length > 0 ? `: ${notes.join('; ')}` : '';
  setShareStatus(
    `Imported ${created.name} (${count} stop${count === 1 ? '' : 's'})${note}. ` +
      'Run TRANSITS for flight times.',
  );
}

async function onImport() {
  if (shareBusy.value) {
    return;
  }
  const result = importRoute(shareText.value);
  if (!result.ok) {
    pendingImport.value = undefined;
    setShareStatus(result.error, true);
    return;
  }
  const notes = importNotes(result.route);
  const rtId = result.rtId;
  if (rtId === undefined) {
    finishImport(result.route, notes);
    return;
  }
  const text = shareText.value;
  shareBusy.value = true;
  pendingImport.value = undefined;
  setShareStatus(`Checking ${rtId}.`);
  let saved: SavedGameRoute;
  try {
    saved = await savedGameRoute(rtId);
  } catch {
    saved = { kind: 'unknown' };
  }
  shareBusy.value = false;
  if (!shareOpen.value || shareText.value !== text) {
    setShareStatus('');
    return;
  }
  if (saved.kind === 'found') {
    finishImport({ ...result.route, rtId: saved.rtId }, [...notes, `linked to ${saved.rtId}`]);
    return;
  }
  pendingImport.value = { route: result.route, rtId, notes, unknown: saved.kind === 'unknown' };
  setShareStatus(saved.kind === 'missing' ? unmatchedRtWarning(rtId) : unreadRtWarning(rtId), true);
}

function onImportAnyway() {
  const pending = pendingImport.value;
  if (pending === undefined) {
    return;
  }
  finishImport(pending.route, [...pending.notes, `${pending.rtId} was not linked`]);
}

function onSkipImport() {
  const pending = pendingImport.value;
  if (pending === undefined) {
    return;
  }
  pendingImport.value = undefined;
  setShareStatus(`Skipped ${pending.route.name}. Nothing was imported.`);
}

function onSelect(event: Event) {
  selectedId.value = (event.target as HTMLSelectElement).value;
}

function onRename() {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  const name = draftName.value.trim();
  if (name.length === 0) {
    draftName.value = current.name;
    return;
  }
  current.name = name;
}

function onLoop(on: boolean | undefined) {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  current.loop = on === true;
}

function setDays(days: number) {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  current.days = snapSupplyDays(days);
}

function onDaysChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const parsed = Number(input.value);
  const clamped = snapSupplyDays(Number.isFinite(parsed) ? parsed : 0);
  setDays(clamped);
  input.value = clamped.toFixed(2);
}

function onFit() {
  const current = route.value;
  const hold = cargo.value;
  if (current === undefined || hold === undefined) {
    return;
  }
  if (loadPlan.value === undefined) {
    return;
  }
  current.days = maxDaysAtStep(days => routeFits(current, hold, days));
}

function routeFits(current: UserData.ShippingRoute, hold: PrunApi.Store, days: number) {
  const segments = planOriginSegments(current.stops, days, fuelLoads.value, hold, current.loop);
  return segments?.every(segment => segment.plan.fits) ?? false;
}

// The load that stops FIT one step higher.
const fitTooltip = computed(() => {
  const current = route.value;
  const hold = cargo.value;
  if (current === undefined || hold === undefined || loadPlan.value === undefined) {
    return undefined;
  }
  const fit = maxDaysAtStep(days => routeFits(current, hold, days));
  if (fit >= ROUTE_DAY_MAX) {
    return undefined;
  }
  const over = snapSupplyDays(fit + SUPPLY_DAY_STEP);
  const segments = planOriginSegments(current.stops, over, fuelLoads.value, hold, current.loop);
  for (const segment of segments ?? []) {
    const overflow = segment.plan.firstOverflow;
    if (overflow === undefined) {
      continue;
    }
    const origin = current.stops[segment.originIndex];
    const stop =
      overflow.stopId === undefined ? undefined : { kind: 'base' as const, id: overflow.stopId };
    return fitLimitText(
      fit,
      overflow,
      origin === undefined ? 'the origin' : labelFor(origin),
      stop === undefined ? undefined : labelFor(stop),
      fixed0,
    );
  }
  return undefined;
});

function onDragOver(event: DragEvent) {
  if (!event.dataTransfer?.types.includes(ROUTE_STOP_MIME)) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer.dropEffect = 'copy';
}

function onDrop(event: DragEvent) {
  const key = event.dataTransfer?.getData(ROUTE_STOP_MIME) ?? '';
  if (key.length === 0) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const parsed = parseStopKey(key);
  const current = route.value;
  if (parsed === undefined || current === undefined) {
    return;
  }
  const accepted = acceptDroppedStop(current.stops, parsed);
  if (accepted === undefined) {
    return;
  }
  originWarning.value = current.stops.length === 0 && accepted.kind !== 'cx';
  setTimeout(() => {
    current.stops.push(accepted);
    current.legs = undefined;
  }, 0);
}

function removeStop(key: string) {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  current.stops = current.stops.filter(x => stopInstanceKey(x) !== key);
  current.legs = undefined;
}

// One stop's cargo editor is open at a time. Its fields save on change.
const cargoKey = ref<string | undefined>(undefined);
const cargoError = ref('');

function hasCargo(stop: UserData.ShippingRouteStop) {
  return stop.supply !== undefined || (stop.steps?.length ?? 0) > 0;
}

// Same labels and values as XIT DISPATCH's Materials dropdown.
const materialFilterOptions: MaterialFilter[] = ['All', 'Workforce', 'Production'];

function materialFilterOf(stop: UserData.ShippingRouteStop): MaterialFilter {
  return stop.materialFilter ?? 'All';
}

function setMaterialFilter(stop: UserData.ShippingRouteStop, value: string) {
  if (value !== 'All' && value !== 'Workforce' && value !== 'Production') {
    return;
  }
  // Absent means All, so drop the field when the player picks the default.
  stop.materialFilter = value === 'All' ? undefined : value;
}

function toggleCargo(stop: UserData.ShippingRouteStop) {
  const key = stopInstanceKey(stop);
  cargoKey.value = cargoKey.value === key ? undefined : key;
  cargoError.value = '';
}

function onSupplyChange(stop: UserData.ShippingRouteStop, event: Event) {
  const parsed = parseSupplyText((event.target as HTMLInputElement).value);
  if (!parsed.ok) {
    cargoError.value = parsed.error;
    return;
  }
  cargoError.value = '';
  stop.supply = parsed.supply;
}

function onStepsChange(stop: UserData.ShippingRouteStop, event: Event) {
  const lines = splitStepsText((event.target as HTMLInputElement).value);
  const parsed = parseStopSteps(lines);
  if (!parsed.ok) {
    cargoError.value = parsed.error;
    return;
  }
  cargoError.value = '';
  stop.steps = lines.length > 0 ? lines : undefined;
}

// The wait saves as soon as it is edited, so SET ROUTE never builds an old one.
function onWaitDraft(event: Event) {
  waitAmount.value = (event.target as HTMLInputElement).value;
  onWait();
}

function onWaitUnit(event: Event) {
  const unit = (event.target as HTMLSelectElement).value;
  if (unit === 'seconds' || unit === 'minutes' || unit === 'hours' || unit === 'days') {
    waitUnit.value = unit;
    onWait();
  }
}

function onWait() {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  const amount = Number(waitAmount.value);
  if (!Number.isFinite(amount) || amount <= 0) {
    current.wait = undefined;
    waitAmount.value = '';
    return;
  }
  current.wait = { amount, unit: waitUnit.value };
}

// Exchange codes (AI1) are not suggestion text. The station name is.
function waypointQuery(stop: { kind: 'cx' | 'base'; id: string }) {
  if (stop.kind !== 'cx') {
    return stop.id;
  }
  return getEntityNameFromAddress(exchangesStore.getByCode(stop.id)?.address) ?? stop.id;
}

function routeSpecForRt() {
  const current = route.value;
  const planned = loadPlan.value;
  const plannedTanks = tanks.value;
  if (current === undefined || planned === undefined || plannedTanks === undefined) {
    return undefined;
  }
  const first = planned.segments[0];
  if (first === undefined) {
    return undefined;
  }
  const multi = planned.segments.length > 1;
  const buildStops: RouteBuildStop[] = [];
  for (const stop of current.stops) {
    const steps = parseStopSteps(stop.steps);
    if (!steps.ok) {
      rtError.value = `${labelFor(stop)}: ${steps.error}`;
      return undefined;
    }
    buildStops.push({
      kind: stop.kind,
      id: stop.id,
      query: waypointQuery(stop),
      steps: steps.steps,
    });
  }
  const built = buildRouteSpec({
    stops: buildStops,
    loop: current.loop,
    legs: current.legs,
    bills: first.bases.map(base => ({ id: base.naturalId, bill: base.bill })),
    sourced: first.plan.sourced,
    loadedByStop: first.plan.loadedByStop,
    ownUseByStop: ownUseByStop(first.bases),
    departureExtra: first.plan.departureExtra,
    refuelStl: plannedTanks.stl.map(stop => stop.refuel),
    refuelFtl: plannedTanks.ftl.map(stop => stop.refuel),
    segments: multi
      ? planned.segments.map(segment => ({
          originIndex: segment.originIndex,
          bills: segment.bases.map(base => ({ id: base.naturalId, bill: base.bill })),
          sourced: segment.plan.sourced,
          loadedByStop: segment.plan.loadedByStop,
          ownUseByStop: ownUseByStop(segment.bases),
          departureExtra: segment.plan.departureExtra,
        }))
      : undefined,
    wait: current.wait,
  });
  if (!built.ok) {
    rtError.value = built.error;
    return undefined;
  }
  return built.spec;
}

function onBuildRt() {
  const current = route.value;
  if (current === undefined || !canBuildRt.value) {
    return;
  }
  const spec = routeSpecForRt();
  if (spec === undefined) {
    return;
  }
  const pkg = buildRouteconfigPackage(
    location.hostname,
    spec,
    current.ship ?? '',
    current.name,
    current.id,
  );
  if (!pkg.ok) {
    rtError.value = pkg.error;
    return;
  }
  rtError.value = '';
  stagedRtRoute.value = { pkg: pkg.pkg };
  if (!dispatchClientPrunMessage(UI_TILES_CHANGE_COMMAND(tile.id, null))) {
    showBuffer('XIT RTEXEC');
    return;
  }
  // RTEXEC takes over this window, and the runner's split adds a pane to its width.
  // Start from the log pane's width instead of the much wider ROUTECONFIG table, and keep
  // this window's height: the RT stage grows it only once the RT tile is in.
  if (tile.container.classList.contains(C.Window.body)) {
    const height = parseInt(tile.container.style.height, 10);
    setBufferSize(
      tile.id,
      RT_ACT_PANE_WIDTH,
      Number.isNaN(height) ? tile.container.offsetHeight : height,
    );
  }
  dispatchClientPrunMessage(UI_TILES_CHANGE_COMMAND(tile.id, 'XIT RTEXEC'));
}

function openTransits() {
  const current = route.value;
  if (current === undefined || !canTransit.value) {
    return;
  }
  showBuffer(`XIT TRANSITS ${current.id}`);
}

function selectShip(event: Event) {
  const current = route.value;
  if (current === undefined) {
    return;
  }
  const registration = (event.target as HTMLSelectElement).value.trim();
  current.ship = registration.length > 0 ? registration : undefined;
}
</script>

<template>
  <div :class="$style.layout">
    <div :class="[C.ComExOrdersPanel.filter, $style.bar]">
      <div :class="[C.FormComponent.input, C.forms.input, $style.selectWrap]">
        <div :class="[C.DynamicInput.dynamic, C.forms.dynamic, $style.selectWrap]">
          <select :class="$style.select" :value="selectedId ?? ''" @change="onSelect">
            <option value="" disabled>Route</option>
            <option v-for="item in routes" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </div>
      </div>
      <PrunButton dark @click="onCreate">NEW</PrunButton>
      <PrunButton dark @click="onShareToggle">IMPORT</PrunButton>
      <template v-if="route">
        <input v-model="draftName" :class="$style.name" />
        <PrunButton dark @click="onRename">RENAME</PrunButton>
        <PrunButton dark @click="onExport">EXPORT</PrunButton>
        <PrunButton dark @click="onDelete">DELETE</PrunButton>
        <span
          v-if="rtLink"
          :class="$style.rtLink"
          data-tooltip="The game route SET ROUTE built. DELETE removes both."
          data-tooltip-position="bottom"
          @click="showBuffer(`RT ${rtLink}`)">
          {{ rtLink }}
        </span>
        <span
          v-else
          :class="$style.unlinked"
          data-tooltip="No game route is linked. SET ROUTE builds one and links it. DELETE removes only this route."
          data-tooltip-position="bottom">
          unlinked
        </span>
        <div :class="$style.separator" />
        <span :class="$style.daysLabel">Ship</span>
        <div :class="[C.FormComponent.input, C.forms.input, $style.selectWrap]">
          <div :class="[C.DynamicInput.dynamic, C.forms.dynamic, $style.selectWrap]">
            <select :class="$style.select" :value="route.ship ?? ''" @change="selectShip">
              <option value="" disabled>Ship</option>
              <option v-for="option in shipChoices" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>
        </div>
        <span :class="$style.daysLabel">Supply Days</span>
        <input
          :class="$style.days"
          type="number"
          step="0.01"
          min="0"
          max="999"
          :value="supplyDays.toFixed(2)"
          @change="onDaysChange" />
        <span :data-tooltip="fitTooltip" data-tooltip-position="bottom">
          <PrunButton dark :disabled="selectedShip === undefined" @click="onFit">FIT</PrunButton>
        </span>
        <span :class="$style.daysLabel">Route {{ routeDaysLabel }}d</span>
        <RadioItem
          :class="$style.loop"
          :model-value="route.loop !== false"
          horizontal
          @update:model-value="onLoop">
          LOOP
        </RadioItem>
      </template>
    </div>
    <div v-if="shareOpen" :class="$style.share">
      <textarea
        v-model="shareText"
        :class="$style.shareText"
        spellcheck="false"
        placeholder='{"name":"Route","stops":[{"kind":"cx","id":"AI1"},{"kind":"base","id":"ZV-759c"}]}' />
      <div :class="$style.shareBar">
        <PrunButton v-if="pendingImport" primary @click="onImportAnyway">IMPORT ANYWAY</PrunButton>
        <PrunButton v-if="pendingImport" dark @click="onSkipImport">SKIP</PrunButton>
        <PrunButton v-else primary :disabled="shareBusy" @click="onImport">
          IMPORT AS NEW ROUTE
        </PrunButton>
        <PrunButton dark @click="onShareToggle">CLOSE</PrunButton>
        <span :class="shareError && $style.shareError">{{ shareStatus }}</span>
      </div>
    </div>
    <p v-if="route === undefined" :class="$style.note">Create a route to order its stops.</p>
    <div v-else :class="$style.panes">
      <StopPool :available="available" :assigned="assignedBases" :exchanges="sunkExchanges" />
      <div :class="$style.route" @dragenter="onDragOver" @dragover="onDragOver" @drop="onDrop">
        <div :class="$style.routeBody">
          <table v-draggable="dragBinding" :class="$style.table">
            <thead>
              <tr>
                <GripHeaderCell />
                <th :class="$style.remove" />
                <th>Stop</th>
                <th>Materials</th>
                <th>Input</th>
                <th>Output</th>
                <th>Fuel</th>
                <th :class="$style.fit">Advanced</th>
              </tr>
            </thead>
            <tbody v-for="(stop, index) in rowStops()" :key="stopInstanceKey(stop)">
              <tr>
                <GripCell />
                <td :class="$style.remove">
                  <PrunButton dark inline @click="removeStop(stopInstanceKey(stop))">×</PrunButton>
                </td>
                <td>{{ labelFor(stop) }}</td>
                <td :class="$style.materialsCell">
                  <div v-if="stop.kind === 'base'" :class="[C.forms.input, $style.materialsWrap]">
                    <SelectInput
                      :model-value="materialFilterOf(stop)"
                      :options="materialFilterOptions"
                      @update:model-value="setMaterialFilter(stop, $event)" />
                  </div>
                </td>
                <td>
                  <span :class="[inputOver(stop, index) && C.Workforces.daysMissing, $style.load]">
                    {{ loadText(inputRecord(stop, index)) }}
                  </span>
                </td>
                <td>
                  <span :class="[outputOver(stop) && C.Workforces.daysMissing, $style.load]">
                    {{ loadText(outputRecord(stop)) }}
                  </span>
                </td>
                <td>{{ fuelText(index) }}</td>
                <td :class="$style.fit">
                  <PrunButton
                    dark
                    inline
                    data-tooltip="In-development, use at own risk"
                    data-tooltip-position="bottom"
                    @click="toggleCargo(stop)">
                    {{ hasCargo(stop) ? 'ADVANCED*' : 'ADVANCED' }}
                  </PrunButton>
                </td>
              </tr>
              <tr v-if="cargoKey === stopInstanceKey(stop)">
                <td colspan="8" :class="$style.cargo">
                  <label v-if="stop.kind === 'base'" :class="$style.cargoRow">
                    <span>Deliver</span>
                    <input
                      :class="$style.cargoInput"
                      :value="formatSupply(stop.supply)"
                      placeholder="supply days, or RAT 120, DW 80, or none"
                      @change="onSupplyChange(stop, $event)" />
                  </label>
                  <label :class="$style.cargoRow">
                    <span>Steps</span>
                    <input
                      :class="$style.cargoInput"
                      :value="(stop.steps ?? []).join(' | ')"
                      placeholder="unload ALO all all | load DW 0 capacity retain 20"
                      @change="onStepsChange(stop, $event)" />
                  </label>
                  <span v-if="cargoError" :class="$style.shareError">{{ cargoError }}</span>
                </td>
              </tr>
            </tbody>
          </table>
          <div :class="$style.wait">
            <PrunButton dark @click="onWait">WAIT</PrunButton>
            <input
              :class="$style.days"
              type="number"
              min="0"
              step="any"
              :value="waitAmount"
              @change="onWaitDraft" />
            <div :class="[C.FormComponent.input, C.forms.input, $style.selectWrap]">
              <div :class="[C.DynamicInput.dynamic, C.forms.dynamic, $style.selectWrap]">
                <select :class="$style.select" :value="waitUnit" @change="onWaitUnit">
                  <option value="days">days</option>
                  <option value="hours">hours</option>
                  <option value="minutes">minutes</option>
                  <option value="seconds">seconds</option>
                </select>
              </div>
            </div>
          </div>
          <div v-if="originWarning" :class="$style.warning">
            <span>
              Routes work best when the origin is a commodity exchange. Restock and ROUTEBUY buy
              what the route loads on that exchange.
            </span>
            <PrunButton dark inline @click="originWarning = false">DISMISS</PrunButton>
          </div>
          <p v-if="rtError" :class="$style.note">{{ rtError }}</p>
          <p v-if="route.legsAfterRt" :class="$style.note">
            TRANSITS updated this route's flight times and fuel after SET ROUTE built
            {{ route.rtId }}. Run SET ROUTE again to put the new timing and fuel settings on the
            game route.
          </p>
          <div :class="$style.footer">
            <span>Press to Determine Flight Times.</span>
            <span
              :class="$style.transitsGate"
              :data-tooltip="shipChosen ? undefined : 'Set a ship above to determine flight times.'"
              data-tooltip-position="left">
              <PrunButton :primary="canTransit" :disabled="!canTransit" @click="openTransits">
                TRANSITS
              </PrunButton>
            </span>
            <span
              :class="$style.transitsGate"
              :data-tooltip="rtTooltip"
              data-tooltip-position="left">
              <PrunButton :primary="canBuildRt" :disabled="!canBuildRt" @click="onBuildRt">
                SET ROUTE
              </PrunButton>
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style module>
.layout {
  display: flex;
  flex-direction: column;
}

.bar {
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.name,
.days {
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  background: transparent;
  border: none;
  border-bottom: 1px solid #8d6411;
}

/* The game styles a select inside its form input classes, as on BURNACT's Exchange.
   The wrappers keep that look without the form row's layout. */
.selectWrap {
  display: inline-block;
  width: auto;
  flex: none;
  margin: 0;
  padding: 0;
}

.select {
  margin: 0;
}

.name {
  width: 12ch;
}

.days {
  /* nn.nn plus the number spinner. */
  width: 10ch;
}

.daysLabel {
  margin-left: 4px;
}

.rtLink {
  margin-left: 4px;
  color: #f7a600;
  cursor: pointer;
}

.unlinked {
  margin-left: 4px;
  color: #999;
}

.separator {
  width: 1px;
  align-self: stretch;
  background-color: #2b485a;
  margin: 0 0.25rem;
}

/* No inner scroller: the game's ScrollView scrolls the tile, as in DISPATCH. */
.panes {
  display: flex;
  flex-direction: row;
}

.route {
  flex: 1 1 auto;
  min-width: 0;
  padding: 4px;
}

.routeBody {
  display: block;
}

.table {
  width: 100%;
  border-collapse: collapse;
}

.table th,
.table td {
  padding: 2px 6px;
  white-space: nowrap;
  text-align: center;
  border-bottom: 1px solid #2b485a;
}

.load {
  padding: 2px 4px;
}

/* Shrink the remove column to its button so the wide columns keep the space. */
.table th.remove,
.table td.remove {
  width: 1%;
  padding: 0;
}

.table td.remove > * {
  margin: 0;
  padding: 0 3px;
  min-width: 0;
}

/* Shrink the Advanced column to its button; the table's other columns take the rest. */
.table th.fit,
.table td.fit {
  width: 1%;
}

.materialsCell {
  width: 0;
  white-space: nowrap;
  padding: 0 2px;
  vertical-align: middle;
}

/* Match DISPATCH's Materials column width so the same three labels fit. */
.materialsWrap {
  width: 90px;
  margin: 0;
  padding: 0;
}

.materialsWrap :global(div) {
  width: 90px;
  margin: 0;
}

.materialsWrap :global(select) {
  width: 100%;
}

.table td.cargo {
  text-align: left;
  white-space: normal;
}

.cargoRow {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
}

.cargoRow > span {
  width: 7ch;
  flex: none;
}

.cargoInput {
  flex: 1 1 auto;
  min-width: 0;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  background: transparent;
  border: none;
  border-bottom: 1px solid #8d6411;
}

/* A disabled button swallows hover, so let the tooltip wrapper receive it. */
.transitsGate button:disabled {
  pointer-events: none;
}

.wait {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px 0;
}

.footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 8px 6px;
}

.loop {
  margin-left: auto;
}

.note {
  margin: 8px;
}

.share {
  padding: 4px 6px;
  border-bottom: 1px solid #2b485a;
}

.shareText {
  width: 100%;
  min-height: 80px;
  box-sizing: border-box;
  resize: vertical;
  font-family: inherit;
  font-size: inherit;
  color: inherit;
  background: transparent;
  border: 1px solid #2b485a;
}

.shareText:focus {
  outline: none;
}

.shareBar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 4px;
  white-space: normal;
}

.shareError {
  color: rgb(217, 83, 79);
}

.warning {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px;
  color: #f7a600;
  white-space: normal;
}
</style>
