# Feature Patterns

## Feature types

- **Basic** (`src/features/basic/`): enhances UI without removing information. Loaded for all users.
- **Advanced** (`src/features/advanced/`): removes, shortens, or hides information. Loaded for user that turned on FULL feature mode.

## Adding a Feature

Each feature is a self-contained `.ts` or `.tsx` file registered at the end:

```ts
function init() {
  tiles.observe('BBL', onTileReady);
}

features.add(import.meta.url, init, 'BBL: Short description of what this does.');
```

- `import.meta.url` → the filename (without extension) becomes the feature ID.
- The file is auto-imported via `import.meta.glob` in `src/features/index.ts` — no manual registration needed.

### Naming

If a feature targets a specific buffer command, prefix the feature ID and mention it in the description:

```ts
// Feature file: src/features/basic/sysi-blue-negative-value.ts
features.add(import.meta.url, init, 'SYSI: Makes lower negative planet values blue instead of red.');
```

If a feature touches more than one command, don't prefix with a single command name.

```ts
// Bad: feature affects PROD, PRODQ, and PRODCO
features.add(import.meta.url, init, 'PROD: Highlights orders with errors.');

// Good
features.add(import.meta.url, init, 'Highlights production orders with errors.');
```

### File Organization

If a feature has more than a `.ts` + `.module.css` pair, create a folder for it.

Vue component filenames must match the import name:

```ts
// If you write: import ContextRow from './ContextRow.vue';
// The file MUST be: ContextRow.vue (not my-feature.vue)
```

**Component basenames must be unique across the whole project.** `sanitizeModuleClassname` in
`vite.config.mts` scopes CSS-module classes as `rp-<basename>__<class>___<hash of basename+class>` —
the file's directory and contents are not part of it. Two components sharing a basename therefore
emit *identical* class names and silently override each other's styles in the built CSS, with no
build error (found live twice: `src/components/CargoBar.vue` and `src/features/XIT/FLT/CargoBar.vue`
both emitted `rp-CargoBar__container`, so STO's rules were styling XIT FLT's bars; and DISPATCH's
`BaseRow.vue` was overridden by BS's and leaked back into XIT BS). Same-named files also break
`[class*="rp-BaseRow__"]`-style test selectors, which match every feature sharing the basename.
Grep for the basename before adding a component, and prefix it when it collides — FLT's is now
`FleetCargoBar.vue`, DISPATCH's row is `PlanetRow.vue`.

Don't give a helper module the lowercase name of its command file (`LOWSTRIFE.ts` next to
`lowstrife.ts`). Windows and macOS filesystems are case-insensitive, so writing one overwrites
the other with no error. Name the helper after what it does (`ship-loading.ts`).

### Parameter Checks

If a tile command can't be opened without a parameter (like `PRODQ`), don't guard against missing parameters.

```ts
// Bad (PRODQ always has a parameter)
if (!tile.parameter) {
  return;
}

// Just use tile.parameter directly
```

## XIT Filter Bars

XIT panels with filter toggles use `C.ComExOrdersPanel.filter` as the container and `RadioItem` with `horizontal` prop for each toggle. Labels must be ALL CAPS:

```html
<div :class="C.ComExOrdersPanel.filter">
  <RadioItem v-model="showFoo" horizontal>FOO</RadioItem>
  <RadioItem v-model="showBar" horizontal>BAR</RadioItem>
</div>
```

`RadioItem` is a boolean toggle, not a true radio group — the above pattern gives independent (AND-able) toggles. For an **exclusive** single-select filter (choosing one option clears any other), bind each option against one shared ref instead of `v-model`:

```html
<div :class="C.ComExOrdersPanel.filter">
  <RadioItem
    v-for="option in filterOptions"
    :key="option.code"
    :model-value="selected === option.code"
    horizontal
    @update:model-value="v => (selected = v ? option.code : undefined)">
    {{ option.label }}
  </RadioItem>
</div>
```

Each option's `active` state is a computed read of the same `selected` ref, so setting one option re-evaluates the others to `false` automatically — no manual "clear the others" step needed. Clicking the active option again clears `selected` (shows everything).

### Reorderable column pickers

When a filter bar should both toggle columns and drag-reorder them (XIT FLT Columns):

- Persist order with `useTileState` (per buffer; docked tiles keep it, floating numeric ids stay ephemeral — see "Tile state is ephemeral for floating buffers").
- Drive the chip list with `vue-draggable-plus` (`v-draggable`), not hand-rolled HTML5 drag — the live harness cannot exercise the latter.
- Keep a local `ref` copy of the picker order for Sortable to mutate; write back to tile state in `onEnd` (same idea as DISPATCH `orderedIds` / `baseOrder`).
- Bind chips with `:model-value` + `@update:model-value`, not `v-model`, and gate the handler so a drag never toggles (`shouldApplyColumnToggle` / `columnDragActive`).
- Render the table header and body by iterating the ordered visible columns so legacy `table` layout and CSS grid stay in sync.

---

## Adding an XIT Command

XIT commands are custom in-game panels opened via the `XIT` buffer. Register in a `.ts` file:

```ts
xit.add({
  command: ['CMD', 'CMDALIAS'],  // one or more
  name: 'Panel Title',            // or (params) => string for dynamic title
  description: 'What it does.',
  mandatoryParameters: 'PARAM1',  // optional
  optionalParameters: 'PARAM2',   // optional
  component: params => MyVue,     // Vue component factory; params is string[]
  bufferSize: [600, 400],         // optional default window size [w, h]
  contextItems: params => [{ cmd: 'XIT OTHER', label: 'Link' }],  // optional
});
```

The file is auto-imported via `import.meta.glob` in `src/features/index.ts` — no manual registration needed.

The command should be short. Refer to `docs/game/commands.csv` for an example of game commands. Alias is usually added for backwards compatibility or if the community REALLY wants it.

`XIT` splits the tile parameter on spaces/underscores (`XIT FLT ANT` → command `FLT`, parameters `['ANT']`). Join remaining parts when a name can contain spaces (`Hortus a`). Location modifiers on `XIT FLT` resolve planet first (natural id, name, or `Hortus a`), then system (natural id or name), then a CX station ticker to that station's system — the same mapping `FLTS` correction uses after the planet-first step. Match is case-insensitive exact, not substring. In-flight ships use destination, matching the Status column. The name cell and the Repair cell open `SHP <registration>`, the same command as the base-game fleet name link. Class, status, and ETA stay on `SFC`; size and cargo stay on `SHPI`; fuel stays on `SHPF`. A gateway destination in Status opens `GTW <naturalId>`; its inventory icon opens `INV <naturalId>`, the warehouse at that gateway. The route indicator is a status dot in the ETA cell, immediately left of the countdown and above the arrival time (red for execution state `BLOCKED`, orange when a route step is blocked, green otherwise, the base game's colors) with no click target. The route's natural id and name sit in the dot's tooltip, as ROUTETRACK labels it. When the route is a problem (`BLOCKED` or `STEP_BLOCKED`), the same red or orange dot also appears in the PROBLEMS column (green active routes do not), its tooltip naming the problem (`Route blocked` or `Route step blocked`) before the route label; that column already opens for condition or fuel problems and now opens for route problems too. Older saved buffers may still carry an unused `showColRoute` tile-state key; it is ignored.

### One-Click Preconfigured Action Packages

To give users a single button that runs a specific ACT action package without opening the ACT editor (e.g. `BURNACT`, `REFUELACT`), pair two files next to the relevant action:

```ts
// <NAME>ACT.ts
import '@src/features/XIT/ACT/actions/refuel/refuel'; // ensure the action type is registered

xit.add({
  command: 'REFUELACT',
  name: 'REFUEL ALL EXCHANGES',
  description: 'Executes a refuel action package for all ships docked at exchanges.',
  component: () => RefuelActWindow,
});
```

```vue
<!-- <Name>ActWindow.vue -->
<script setup lang="ts">
import ExecuteActionPackage from '@src/features/XIT/ACT/ExecuteActionPackage.vue';

const pkg: UserData.ActionPackageData = {
  global: { name: 'Refuel All Exchanges' },
  groups: [],
  actions: [{ type: 'Refuel', name: 'Refuel', origin: allExchangesValue, buyMissingFuel: true }],
};
</script>

<template>
  <ExecuteActionPackage :pkg="pkg" />
</template>
```

The `pkg` is a plain hardcoded object, not persisted user data — `ExecuteActionPackage` runs it exactly like a saved package (CONFIGURE only appears if an action still needs runtime input; PREVIEW/EXECUTE always available). Trigger it from anywhere with `showBuffer('XIT REFUELACT')` (see `PlanetHeader.vue`'s `XIT BURNACT` button for a row-level example, or `src/features/XIT/FLT/refuel.ts` — opened by `FLT.vue`'s fuel-column header button — for another).

**Never embed `ExecuteActionPackage` inside a long-lived planner tile.** It splits its
host buffer at **mount** (`ActionRunner` → `TileAllocator`), so a `v-if` reveal remounts
the host and wipes non-persisted planner state before the run starts (this broke
DISPATCH's first embedded-run design and wiped GOVBURNACT's slot picks). Stage the built
package in a module-level ref and open a dedicated XIT command that renders
`ExecuteActionPackage` (`DISPATCH/staged.ts` + `DISPATCHACT.ts`; GOVBURN's `staged.ts` +
`GOVBURNEXEC.ts`). To reuse the planner window rather than strand it, change that tile's
command in place — `dispatchClientPrunMessage(UI_TILES_CHANGE_COMMAND(tile.id, null))`
then `(tile.id, 'XIT <CMD>')`; the null-then-command two-step is required, with
`showBuffer` as the fallback if the first dispatch fails (`GovBurnActWindow.vue`).
Hooks: `beforeExecute` (logs land at the top of the run log) and `afterExecute`.

**Package completion** is `StepMachine` exhausting its step list (`Action Package execution
completed`), not cancel or fail. `act-auto-close` (disabled by default in
`settings.disabled`) closes the host window on that success path only, and for every host
that mounts `ExecuteActionPackage` — ACT/ACTION, DISPATCHACT, BURNACT, REPAIRACT, REFUELACT,
GOVBURNEXEC, GOVBURNDATA, AGENT — so no command allowlist is involved. The planners (XIT
DISPATCH, XIT GOVBURNACT) stage a package and never reach completion, so they never close.
Auto-SFC is part of the package: `OPEN_SFC` holds until fleet status shows a flight, so
completion, and with it the close, is always post-departure. Two runs keep their buffer
instead (`StepMachine.keepBufferOpen`): one carrying a `LOG_JSON` step, and one where the
player SKIPped an `OPEN_SFC`, which leaves a staged unsubmitted flight in the companion pane.
A host with log output of its own declares it with `keepOpenOnComplete` (the return JSON in
`BurnActWindow.vue`). Close with `closePrunWindow(tile.window)`, not `closeTileWindow`.
`ExecuteActionPackage` splits its solo host at mount (`TileAllocator`), and split children
have `docked === true` (`companion-buffer.ts`), so `closeTileWindow` is a no-op on every
reachable ACT path. Dashboard-docked tiles still no-op because `tile.window` is `null`.

**A host `v-if`/`v-else` gating `ExecuteActionPackage` must not depend on data the run
itself mutates.** `XIT AGENT`'s `ExecuteStoredPackage.vue` used to resolve its `pkg` via
a `computed` over `agentReadyPackages`, gated by `v-if="!entry"`. The run's own
`AGENT_DONE` step posts a completion marker to the agent channel, which drops the
message from `agentReadyPackages` (by design, to hide it from AGENT next time) —
flipping the `v-if` and unmounting `ExecuteActionPackage`, and its runner, before later
chained steps (e.g. `OPEN_SFC`) could execute. Resolve such an `entry` once as a plain
non-reactive snapshot at setup instead of a live `computed`, so a step's own side effect
can't unmount the component that's running it.

**Automated posts to the agent channel must stay hidden.** `agent-channel.ts` exposes
both a hidden path (`postAgentMessage` — `showBuffer` with `autoClose`) and a visible one
(`openAgentChannel`/`openAgentChannelWithDraft`). Use the hidden path for anything an ACT
step posts on the user's behalf (`POST_AGENT`, `AGENT_DONE`'s completion marker) —
reserve the visible path for flows where the player is meant to review/send the message
themselves (e.g. the AGENT panel's manual "dismiss" button).

**Agent-channel ids are only unique against fetched history.** The channel store handles
only `CHANNEL_MESSAGE_LIST` (the server sends full history once per connection), so posts
made by another device mid-session never reach the store, and
`generateAgentMessageId`/`generateAgentChainIds` treat only posted-and-visible ids as
used. Two packages staged before either posts, or two devices in one day, can therefore
pick the same day-letter id — a known, accepted limitation (single-member channel, 5-day
window). Related preview cost: chain-id allocation runs inside MTRA's `generateSteps`, so
PREVIEWing a package with 2+ agent stops triggers the once-per-session COMG fetch.

**`waitActionFeedback` aborts the step on failure.** On an error overlay it logs, stops
the machine, and throws an `ExecutionStopped` sentinel that the step machine's catch
swallows — an `execute()` body never runs past a failed game action. Code after the
await (e.g. a `watchWhile` for a storage update that will now never come) can rely on
this; don't wrap `waitActionFeedback` in a step-local try/catch or the hang comes back.
The feedback overlay is inserted before its state class is guaranteed to be present, so
wait for the terminal `ActionFeedback.success` / `ActionFeedback.error` selectors; never
sample `progress` / `success` / `error` once and treat no match as a terminal result.
A step that wants to pause and retry instead of ending the run calls
`waitActionFeedback(tile, { recoverable: true })`, which resolves with the game's error
message and leaves the overlay for the step to clear. `RT_BUILD` uses it: each game action
is its own phase, and a failed phase pauses on ACT and re-runs only that phase, so a retry
never repeats a click that already landed (e.g. CREATE ROUTE, ADD WAYPOINT).

**`ctx.fail()` and `ctx.assert()` unwind `execute()`.** They throw a cancellation
sentinel. The step machine's catch stops the run and does not log it as a runtime
error, so code after `fail()` does not run. Don't call `fail()` from inside
`watchEffect`: Vue swallows that throw. `ctx.skip()` does not unwind — it advances
the machine and returns, so the caller must `return` right after it.
The reverse also holds: a step parked in `await waitAct()` when the machine moves on (user
SKIP, or a self-skip from a reactive watcher) never resumes, and everything after that await
— listener cleanup included — is dropped. Do teardown before the skip, not after the await.

### Reminder Pauses in ACT Steps

When a step needs the player to do something manually in a companion buffer before the
run continues (repair buildings in BRA, adjust a transfer amount in MTRA), call
`waitAct(status, { actDelayMs: 2000 })`. The step machine grays the ACT button for the
delay while SKIP/CANCEL stay live, then re-arms ACT — see `OPEN_BRA.ts` /
`MTRA_TRANSFER.ts`'s `playerReview` mode (which reads the player-adjusted input value
after the pause instead of rewriting it).
Don't add a bare `sleep()` for this; the delay belongs in `waitAct` so skipping/canceling
during the pause is handled.

**Put a pause that spaces two steps in front of the second one, not behind the first.**
A pause that exists only to separate a step from the previous step of its kind — the gap
between agent-channel posts (`POST_AGENT`, flood protection) — is a pre-ACT delay on the
step that follows. Trailing it off the earlier step instead makes the player wait after
the *last* one for nothing. Guard it with `ctx.isFirstOfType`, which the step machine sets
false once an earlier step of the same type has started in this run: the first post
has nothing to be spaced from, so it arms ACT immediately. `isFirstOfType` is per run and
per step type, so it survives extra steps appended after generation (`extraSteps`) and
in-step retry loops — `POST_AGENT` re-arms the gap on retries by `&&`-ing in `attempt === 1`.
`OPEN_SFC` does not use this pause. Its departure hold already keeps the next stage from
starting, so the following SFC arms ACT immediately.

**Every `OPEN_SFC` waits for the player to submit or skip after the buffer opens.**
After the destination is filled, status becomes `Submit flight on the right or skip`,
ACT stays gray, and SKIP / CANCEL stay live (`waitSkipOr`). The step completes —
logging `Open SFC for n...` — only when that ship's `flightId` appears in fleet status,
or the player skips. The next stage starts on that completion, with no extra spacing
delay. The last SFC of a run therefore withholds `Action Package execution completed`
until departure or skip. Emission is still gated by `shouldEmitAutoSfc` / `noSfc`; only
the hold is universal.

### ACT Step Behaviors Worth Knowing

- **Per-open click gate lives in `requestTile`.** A step that opens a buffer via
  `ctx.requestTile(cmd)` already makes the player click ACT for that open — don't add
  another `waitAct` around it. The one exception is a step that must gate itself (to carry
  a spacing delay, or to keep a post-open server lookup behind the click even when the tile
  is already open): call `waitAct` first, then `requestTile(cmd, { actGate: false })` so the
  open doesn't cost a second click. `OPEN_SFC` does exactly this.
- **A package with no actions runs only when it carries extra steps.** The step generator
  fails an empty package with `No actions were generated`, so a host that hands
  `ExecuteActionPackage` an empty package plus `extraSteps` (ROUTEBUY with nothing to buy,
  ROUTEDEL) needs `ActionRunner` to skip generation for it. Without that skip, PREVIEW and
  EXECUTE both stop before the extra steps.
- **Steps can self-skip without a click.** Calling `ctx.skip()` and returning before any
  `waitAct` consumes the step silently (logs a SKIP line). Used by `OPEN_POPID` to walk a
  fixed 14-building step list while only present buildings cost a click — a static step
  list plus self-skipping steps is simpler than generating steps dynamically from data
  that only arrives mid-run.
- **MTRA into a ship store auto-emits `OPEN_SFC`** (destination `sfcDestination ??` the
  material group's `planet`) unless `noSfc` is set — a buy→load→launch package needs no
  explicit launch step; the player still clicks the actual takeoff in SFC. Every emitted
  `OPEN_SFC` (MTRA hosts and the XIT AGENT chain SFC) then holds on fleet-status
  `flightId` or skip before completing.
  XIT AGENT owns that departure for a posted package. `ExecuteStoredPackage` appends
  non-input base→ship loads and then one chain `OPEN_SFC` after the package steps. A
  milk-run pickup whose destination is the ship would emit its own `OPEN_SFC` first and
  depart before those loads, which then skip (`not present in origin`). When the host
  can resolve the ship cargo store it sets `noSfc` on every MTRA in the run copy so the
  loads stay while the ship is docked. The stored channel message is left unchanged, so a
  printed package run in ACT still launches itself. The load base is the first MTRA's
  `dest`. A single-group post (BURNACT `agent`) leaves it `Configure on Execution`, so the
  host reads the picked base from the run config via `configChanged`. Without it the host
  would still depart, with no output or misc loads.
- **`CX Buy` with `useCXInv: true` nets out warehouse stock**, so a PREVIEW showing
  `Buy 900` against `Transfer 1,000` of the same ticker is correct (100 already in the
  warehouse), not a quantity bug.
- **CX buy price-threshold warnings gate Act/Skip from the ACT tile.** `CXPO_BUY` compares
  the live fill (or unfilled bid) price to `getPrice(ticker)` using the yellow/red percents
  from the Act tab of `XIT SET` (`settings.noBuyThresholds`, default 10/20; `XIT NOBUY`
  still opens that tab). Past either threshold it
  shows an overlay on `ctx.actTile` *before* `waitAct`. That overlay passes
  `{ dismissOnBackdrop: false }` to `showTileOverlay`: it covers the ACT button, and
  `Overlay.vue`'s backdrop closes on click by default, so a player spam-clicking ACT
  dismissed the warning without ever seeing it. Any overlay the player must *read*
  needs the same flag; editors opened by a deliberate click keep the default.
  The forced dismiss is the whole gate — `waitAct()` takes no `actDelayMs`, so the player
  acts or skips as soon as they have read it. The overlay names no colour; the overage
  percent itself is shaded with `C.Workforces.daysMissing` / `daysWarning`, matching how
  `BS` / `BURN` / `GOVBURN` render their red/yellow thresholds.
  The shaded span covers the whole overage phrase (`42.0% over`), not just the number.
  DISMISS cancels the browser's text-selection default on primary mousedown
  (`preventDefault` only — the click still closes the overlay and the run continues)
  and clears a range a rapid ACT click already started. The handler sits on that
  button, and an editable target is ignored, so inputs stay selectable.
  At or below threshold the existing `waitAct()` path is unchanged — no overlay, no delay.
  Missing or non-positive refined-PrUn values skip the warning (no denominator).
- **The no-buy list has an all-materials switch.** `settings.noBuyAll` (XIT SET Act tab) stands in
  for enumerating every ticker: when it is on, `cx-buy.ts` logs one warning and emits no
  `CXPO_BUY` steps at all. It is checked *after* the `useCXInv` pass so warehouse allocation
  in `state.WAR` is identical either way, and the individual `settings.noBuy` array is left
  untouched so it applies again once the switch is off. Like `settings.noBuy`, it scopes to
  `CX Buy` only — `refuel.ts` emits its own `CXPO_BUY` steps and neither one filters them.
- **A short CX order book only warns, never aborts the package.** Both the generation-time
  check (`cx-buy.ts`) and the live one in `CXPO_BUY` log a warning and buy what
  `fillAmount()` says is available; a ticker with nothing available is skipped. `buyPartial`
  no longer decides whether a shortage is fatal — it only decides whether the quantity is
  frozen at generation (on) or re-checked against the live book when the step runs (off).
  `allowUnfilled` is the separate "rest the remainder as a standing bid" flag.
  The live skip must `return` from `execute`. `ctx.skip()` starts the next step and does
  not unwind, so falling through into `waitAct()` arms ACT for the skipped ticker and
  blocks the next commodity. That is a first-run bug: generation has not seen the book
  yet and still emits the step. Once the book is cached, generation omits it. Stop the
  order-book watcher before that skip on any run after the first effect, or a later tick
  skips the commodity the machine just moved to. The first effect run cannot call the
  stop handle; `execute` stops the watcher after `watchEffect` returns.
- **Size follow-up steps by what the CX can fill.** An action that emits a purchase and then
  emits steps consuming it must plan against `fillAmount()`, not the requested amount —
  Refuel's `emitFuelPurchase` returns the fillable amount for exactly this reason. The
  consuming steps survive either way (`MTRA_TRANSFER` clamps to the MTRA slider max and
  warns), so what the sizing buys is *where the player finds out*: planned against the
  request, the first ships are promised full loads and the last ones quietly get nothing,
  one loading step at a time. Planned against the fill, the shortfall warns once, up front,
  next to the purchase that caused it.
- **`CXPO_BUY`'s quantity `watchEffect` reruns on every order-book tick** while the buffer
  sits open waiting for ACT. Anything with a side effect inside it (logging above all) must
  dedupe, or one slow CX fills the log with the same warning.
- **CX prices preview is a separate preflight step, not a per-buy overlay.** When
  `userData.settings.cxPricesPreview` is on, `CX Buy` emits `CX_PRICES_PREVIEW` ahead of
  its `CXPO_BUY` steps. That step opens `CX {exchange}` in the right companion buffer
  (unexpanded listing, `actGate: false`), then walks the category `<select>` for the
  categories still missing from `cxobStore` — **one player ACT click per category page**,
  never an automatic sweep. Each page is a bare `waitAct(status)` with no `actDelayMs`, so
  the clicks are as fast as the player wants; `changeSelectIndex` runs only after the
  click resolves. The ranked cost preview then renders **in that same companion pane**
  (`showTileOverlay(tile.anchor, PricesPreview, …)`), not in the ACT log, followed by
  `waitAct` with `actDelayMs: 2000`. Skip during that pause advances to the first buy. Toggle lives on
  DISPATCH (next to REFUEL) and in the CX Buy configure form — one persisted setting,
  default off. Shading uses `settings.noBuyThresholds` and `resolveCxBuyPrice` from
  `price-threshold.ts`, the same comparison `CXPO_BUY`'s overlay makes, so a red preview
  line is a red overlay on that buy. A negative excess is `n% under` with no minus and
  no yellow/red shade; zero and positive stay `n% over`. Ranking stays signed excess,
  worst overage first, so an under-priced line stays below every overage. Cost is order-book fills only (plus an
  `allowUnfilled` remainder at the player's own price limit); unfillable quantity is
  logged as unavailable depth, not priced at the refined-PrUn value. A ticker with no
  `cxobStore` book at all is a *failed price load*, not an empty market: it logs
  `no CX price data` and a load warning, never `unavailable`. Conflating the two states
  the market said something it never said.
- **`PricesPreview.vue` keeps the total outside the scrolling list.** The panel opens
  unscrolled, and the lines are ranked worst-overage first, so the total and the tickers
  the player has to decide about are on screen without paging. The list is the only thing
  that scrolls (`flex: 1 1 auto; min-height: 0; overflow-y: auto`, plus a `max-height`
  cap for the case where the overlay hands it an unbounded height) — let the whole panel
  scroll instead and the total pages off the top, which is the thing this layout exists
  to prevent.
- **`showTileOverlay` returns a close handle** (`undefined` when it could not mount, e.g.
  a tile frame with no `C.ScrollView.view`). Closing is idempotent, so a backdrop
  dismissal and the caller's own close are safe together. A step that keeps a panel up
  until ACT needs it — but remember `ctx.skip()` never resumes the step, so the close
  after `await waitAct()` is dropped on SKIP and the panel goes away only when the next
  step retargets the pane. Steps that must render something regardless need the
  `undefined` fallback path, as `CX_PRICES_PREVIEW` does by logging.
- **Step `Data` is per-run, not persisted.** `action-steps/*` interfaces are rebuilt by
  every generation pass, so fields can be added or dropped freely. `UserData.ActionData`
  fields are the opposite: they persist in saved packages and are mirrored in
  `agent-sync.ts`'s short-key map, so removing one needs a migration.

### Action-Specific Sentinel Values

`configurableValue` and `groupTargetPrefix` (`shared-types.ts`) are sentinels shared across every ACT action/material-group type. If an action needs an extra dropdown option unique to itself (e.g. Refuel's "All Exchanges" origin, alongside "Configure on Execution" and specific storages), define that sentinel in the action's own `utils.ts`/`config.ts` instead of adding it to `shared-types.ts`.

### Step Generation Runs Entirely Before Execution

`StepGenerator.generateSteps` loops over *every* action and emits *all* their steps before the
`StepMachine` runs the first one. So an action that allocates a scarce resource during generation
cannot see what a sibling action allocated by reading live game state — that state is byte-identical
for all of them.

Found live: DISPATCH emits one finish-MTRA action per ship, each allocating an agent-channel message
id by scanning the channel history for a free letter. Every ship got the same base, so two ships both
posted `a3-1`/`a3-2` and one dismissal marker hid both.

Carry cross-action allocations in `ctx.state` — the object `generateState()` builds once per pass and
hands to every action (`reservedAgentIds` is the reference case). Reach for live game state only for
things no sibling action can change.

---

## Tile UI Gotchas

### Let the game's ScrollView do the scrolling

Never create an inner scroll container inside a tile (`height: 100%` on the root plus
`overflow: auto` on a pane). The game wraps every tile in its own ScrollView; an inner
scroller reserves a second scrollbar's width next to the game's scroll gutter, making
the buffer visibly wider on the right than every other buffer (this was DISPATCH's
right-edge gap). Let content flow at natural height and the game scrolls it.

### Forms need `@submit.prevent`

A native form submission navigates the page — i.e. force-reloads the whole game tab.
`PrunButton` renders `type="button"`, so extension forms usually have no submit button,
but the HTML implicit-submission rule still fires a native submit on Enter in a form
with a **single** text input (GOVBURN's Add Planet form reloaded the game this way; an
Enter handler on the input does not stop it). Put `@submit.prevent` on every `<form>`
in extension UI.

### Auto-fitting a window to its content

The game applies the registered `bufferSize` asynchronously around tile creation, so a
direct `style.width` write gets clobbered — dispatch `setBufferSize(tile.id, ...)` after
the first data render instead (one-shot watch; see `DISPATCH.vue`). Measure width as
`content + (bodyEl.offsetWidth − contentEl.clientWidth)`; that chrome term is real
structural overhead on every floating window: a 6px `Tile__tile` margin per side plus
the ScrollView's 10px right gutter (which hosts its 6px scrollbar track).

For **height**, call `useMinBufferHeight()` (`src/hooks/use-min-buffer-height.ts`) in
the window component's setup — at mount it grows the floating window body by the
largest content overflow (`scrollHeight − clientHeight` over all descendants), so table
rows and the action bar are never hidden behind a scrollbar. Origin: BURNACT; also used
by GOVBURN's planner and runner windows.

A matching XIT SET Buffers rule is the size, height included. DISPATCH's one-shot
watch must hand that rule to `setBufferSize` instead of the measurement; otherwise
the measurement replaces the rule. With no matching rule, width is the measurement
above and height is the layout's natural height plus the body chrome outside the
ScrollView (`fittedDispatchBodyHeight`). That height is clamped to the space still
on screen below the window's current top (`onScreenBodyCap`). Do not write
`style.top`: there is no position message, and a style write snaps back on the next
drag. The game's ScrollView then reaches any row that did not fit. A height that
could not be measured falls back to 500.

### Matching the ACT runner window look

A planner/companion window meant to feel like `ExecuteActionPackage` (GOVBURNEXEC, ACT
runs) mirrors its layout: a `height: 100%` flex-column root; a main pane with
`flex-grow: 1; margin: 5px 0 0 4px; background: #23282b; border: 1px solid #2b485a`
(the LogWindow/ConfigureWindow look); status/summary lines below it with
`margin-left: 5px`; and a bottom-anchored `ActionBar` with `margin-left: 2px;
justify-content: flex-start`. The flex-grow pane is what pins the action bar to the
window's bottom edge (see `GovBurnActWindow.vue`).

### Invisible FontAwesome glyphs in templates

Icon buttons like the clear-✕ (`<PrunButton :class="[fa.solid, ...]">{{ '' }}</PrunButton>`
in `BS.vue`/`INV.vue`) hold the icon as a literal private-use glyph (U+F00D) inside the
seemingly empty `'…'` string — it renders as nothing in file reads and diffs. Copying or
moving such markup by retyping what you see silently drops the glyph and ships an empty
button. Move the original bytes (cut the exact lines) instead, and after any relocation
verify with `sed -n '<line>p' file | od -c` that the multi-byte glyph survived.

The `v-draggable` directive binds once at mount, and a template binding
(`v-draggable="[list, opts]"`) auto-unwraps a ref — the directive captures that array
instance and mutates it in place on drag. Two safe patterns:

- A reactive array that is only ever mutated in place (TODO/SORT/ACT lists) — the
  template binding is fine.
- If any code REPLACES the array (`ids.value = next` in a sync watcher), the directive
  is left mutating an orphaned snapshot and drags silently revert. Pass the ref itself
  by building the tuple in script (`const dragBinding = [idsRef, opts]`) — the library
  handles refs natively (see `DISPATCH.vue`).

### Clamping a numeric input needs a raw input + DOM write-back

`NumberInput` (a `defineModel` + computed v-model wrapper) cannot enforce min/max: its
attrs land on the wrapper div, and when the parent clamps the emitted value back to what
the store already holds, no prop change occurs, so Vue never rewrites the DOM and the
input keeps displaying the out-of-range typed value. For clamped fields use a raw
`<input type="number" :min :max :value @change>` and, in the handler, write the clamped
value back explicitly (`input.value = String(clamped)`) after updating the store — the
`min`/`max` attributes bound the spinner arrows, the write-back fixes typed values (see
`GovBurnConfig.vue`).

### Opening a companion buffer (split pane) next to a tile

`openCompanionBuffer(tile, command)` in `src/infrastructure/prun-ui/companion-buffer.ts`
splits the tile's window (widening a floating window by 450px first) and loads `command`
into the sibling pane. Get the tile inside a Vue component via `useTile()`. Used by the
POPI details shift-click feature, GOVBURN's planet view, and SHPI's shift-click SFC
context item (same gesture as the SHPI INV / WAR buttons). Only intercept when
`canOpenCompanion(tile)` is true so a docked screen tile still gets the game's plain
click. The SHPI companion keeps the measured SHPI pane width. Its SFC pane is at least
1.25× the fallback companion width, and wider when a flight-table cell would wrap.
Height grows only until
`C.MissionPlan.stats` (the ETA summary, above the route steps) is in view. Clicking
Start in that companion sets the pane's `C.ScrollView.view` `scrollTop` to 0 so the
confirmation overlay, which mounts inside that scroller, is on screen.

### Planet names and the right-click planet menu

To display a planet the way BURN does, derive the name with
`getEntityNameFromAddress(planet.address)` — named planets show their name, unnamed
ones get a "SystemName letter" nickname when their system is named (raw natural id
otherwise). Pair it with the shared right-click menu (PLI/COGC/POPR/POPI/ADM):

```html
<td @contextmenu.prevent="planetContextMenu.showMenu($event, naturalId)">{{ name }}</td>
```

where `planetContextMenu` is `import { store as planetContextMenu } from
'@src/features/XIT/planet-context-menu'` (see `PlanetHeader.vue`, `GovBurnOverview.vue`).

### Tile state is ephemeral for floating buffers

`useTileState` persists only for docked tiles (non-numeric tile ids). Floating buffers
get numeric ids and their state is deleted on close (`tileRemoved` in
`user-data-tiles.ts`). Don't promise cross-open persistence for a floating-buffer
feature; put durable state in `userData` instead.

`useTileState` also drops a write equal to its default, so an explicit return to
the default is stored as absence. A preference that must remember that return
(XIT DISPATCH's sort, whose default is DYNAMIC / `proximity`) belongs on
`userData`, and the write stores the value even when it matches the default.
Absence of the key stays "never chosen". DISPATCH clears `baseOrder` on open so
a saved drag does not hide that sort; the drag still holds until the buffer closes.

---

## Auto-Imports (no explicit import needed)

| Symbol | Source |
|--------|--------|
| Vue composables (`ref`, `computed`, `reactive`, `watch`, …) | `vue` |
| `$`, `$$`, `_$`, `_$$` | `@src/utils/select-dom` |
| `C` | `@src/infrastructure/prun-ui/prun-css` |
| `L`, `applyLocalizationPatch` | `@src/infrastructure/prun-ui/i18n` |
| `subscribe` | `@src/utils/observable` |
| `tiles` | `@src/infrastructure/prun-ui/tiles` |
| `features` | `@src/features/feature-registry` |
| `xit` | `@src/features/XIT/xit-registry` |
| `config` | `@src/infrastructure/shell/config` |
| `createFragmentApp` | `@src/utils/vue-fragment-app` |
| `applyCssRule` | `@src/infrastructure/prun-ui/refined-prun-css` |
| `sumBy` | `@src/utils/sum-by` |

ESLint bans `.reduce()` for summation (`no-restricted-syntax`) — use `sumBy(array, x => x.value)` instead.

**Never use an auto-imported name as a local identifier in a module you want to unit-test.**
unimport's injection is not scope-aware enough to see that a parameter or `const` already
binds the name, so it adds the import anyway. For `config` that pulls in
`@src/infrastructure/shell/config`, which touches `document` at module scope — the feature
still works in the browser, but the moment a vitest file imports that module the whole test
run dies with `document is not defined`, pointing at a module that never mentions the DOM.
GOVBURN's `planetDays(planet, config, now)` hit exactly this and had to become
`planetDays(planet, planetConfig, now)` before `utils.ts` could be tested. `config` is the
sharp edge, but the rule covers every name in the table above.

The same class of trap reaches unit tests through ordinary imports, not just auto-imports:
`@src/infrastructure/fio/cx` calls `dayjs.duration(...)` at module scope, and the `duration`
plugin is registered by the app entry point, so any test that transitively imports it dies
with `default.duration is not a function`. `@src/core/flow` imports `cx` only for
`getMarketPrices`, which the pure `calculateMaterialFlow` never calls — `vi.mock` the `cx`
module in the test rather than adding a vitest setup file that pulls the whole plugin
registration into every run.

---

## `C` Object

`C` maps all PrUn CSS class names with auto-complete. Always prefer `C` over hardcoded hashed class names — hashes change between game updates.

```typescript
// Bad: brittle
applyCssRule('.Frame__logo___qu6xPzo', $style.logo);

// Good: robust
applyCssRule(`.${C.Frame.logo}`, $style.logo);
```

---

## `L` Object

`L` maps PrUn's localization dictionary into a typed tree with autocomplete down to each key.

Access a key by its dotted name as nested properties, then call them as functions to get the localized string. Always prefer `L` over hardcoded English text — localized strings differ per user locale and change between game updates.

Keys with no ICU placeholders take no argument; keys with placeholders require an `options` object. The generated types enforce the exact argument shape per key.

```ts
// Localization key "CompanyPanel.data.bases"

// Bad: breaks for non-English users
if (label.textContent === 'Bases') { }

// Good
if (label.textContent === L.CompanyPanel.data.bases()) { }

// With placeholders (types enforce the argument shape)
L.MaterialInformation.volume({ volume: 3 });
```

Each localization leaf also provides `.getFormat()`, which returns `IntlMessageFormat` for AST work. The auto-imported `applyLocalizationPatch` rewrites a leaf's AST:

```ts
applyLocalizationPatch(L.SiteWorkforces.table.currentWorkforce, value =>
  value.replace('Current Workforce', 'Current'),
);
```

For a runtime key under a known parent, use `lookupLocalization` instead of `node[key as keyof typeof node]`. The proxy resolves a missing key to `undefined` at the terminal call, so the result stays safe to invoke:

```ts
lookupLocalization(L.StoreTypeLabel, type)() ?? type;
```

Accessing a leaf that is not present in the localization tree doesn't throw, and resolves in `undefined` at a terminal op — `()`, `getFormat()`, `toString()` or `valueOf()`. Account for possible `undefined` when working with `L`.

---

## DOM Helpers

Four auto-imported functions for finding elements by CSS class name (`C.X.y`) or HTML tag name.

| Function | Returns | Mechanism | Use When |
|----------|---------|-----------|----------|
| `$` | `Promise<Element>` | MutationObserver — resolves when first match appears | Waiting for element to render (gate pattern) |
| `$$` | `Observable<Element>` | MutationObserver — emits existing + future matches | Processing current and dynamically added elements |
| `_$` | `Element \| undefined` | Sync `getElementsByClassName` / `getElementsByTagName` | Element is guaranteed to exist already |
| `_$$` | `Element[]` | Sync snapshot of all matches | All target elements exist already |

### Selectors

Selectors are **not CSS selector strings**. Internally they resolve to `getElementsByClassName` or `getElementsByTagName`.

Valid selectors:
- `C.ComponentName.className` — a PrUn CSS class name (preferred)
- `ElementTag.*` — a semantic Refined PrUn tag registered in `tagger.ts`
- HTML tag names: `'div'`, `'tr'`, `'td'`, etc

### `$` — Async Single Element (Gate Pattern)

`Promise` that resolves when the first matching element appears. Blocks execution until the element exists — acts as a natural gate that filters out tiles without the expected DOM structure.

```ts
// Wait for container before proceeding
const container = await $(tile.anchor, C.StoreView.container);

// Chain awaits for nested elements
const text = await $(container, C.CommodityAd.text);
```

### `$$` — Observable (Subscribe Pattern)

`Observable` (`src/utils/observable.ts`) that emits existing matches immediately, then watches for new ones via MutationObserver. Always paired with `subscribe()` — it is not an async iterable, so `for await` does not work on it.

```ts
// Process each row as it appears (current + future)
subscribe($$(tile.anchor, 'tr'), row => {
  // Called once per row, including rows added later
});

// Nested subscribes for hierarchical DOM traversal
subscribe($$(tile.anchor, C.ScrollView.view), scroll => {
  subscribe($$(scroll, 'table'), async table => {
    // ...
  });
});

// Async operations inside subscribe callback
subscribe($$(tile.anchor, C.FormComponent.containerPassive), async container => {
  const label = await $(container, 'label');
  hideField(container, label, 'MaterialInformation.ticker');
});
```

### `_$` — Sync Single Element

Immediate lookup — returns first match or `undefined`. Use inside `subscribe` callbacks or other contexts where the parent is already available.

```ts
// Check for element existence
const isHeader = _$(row, 'th') !== undefined;

// Find a specific child
const label = _$(row, C.ColoredIcon.label);
if (label) {
  row.classList.toggle(css.hidden, !visibleMaterials.value?.includes(label.textContent!));
}
```

### `_$$` — Sync All Elements

Returns an array snapshot of all current matches. Use when all target elements are already rendered.

```ts
// Get all cells in a row
const cells = _$$(row, 'td');
if (isEmpty(cells)) {
  return;
}

// Combine: $$ for parent iteration, _$$ for child lookup
subscribe($$(tile.anchor, C.InventoriesListContainer.filter), async filter => {
  for (const label of _$$(filter, C.RadioItem.value)) {
    label.textContent = map.get(label.textContent!) ?? label.textContent;
  }
});
```

### Choosing the Right Function

```
Need to wait for element? → $ (async single) or $$ (async iterable)
Element already exists?   → _$ (sync single) or _$$ (sync all)
Processing one element?   → $ or _$
Processing many elements? → $$ or _$$
```

Prefer async (`$`/`$$`) over sync (`_$`/`_$$`) when possible — they're type-safe (no `undefined` return for `$`) and handle timing automatically.

---

## Observing Tiles

**Tiles** are the game's UI panels — each opened by a command (e.g., `INV`, `PROD`, `FLT`). See `docs/game/ui-concepts.md` for full APEX interface reference.

```ts
function onTileReady(tile: PrunTile) {
  // tile.command, tile.parameter, tile.frame, tile.anchor
}

tiles.observe('BBL', onTileReady);          // single command
tiles.observe(['FLT', 'FLTS'], onTileReady); // multiple commands
tiles.observeAll(onTileReady);              // every command

// subscribe() calls callback for each match, including future ones
subscribe($$(tile.anchor, C.SectionList.section), section => { ... });
```

---

## Mounting Vue Components

```ts
createFragmentApp(MyComponent, { prop: value })
  .appendTo(container)   // also: .prependTo(), .before(sibling), .after(sibling)

// Reactive props — wrap in reactive() so Vue sees live values
subscribe($$(tile.anchor, 'tr'), row => {
  createFragmentApp(MyComponent, reactive({ id: refPrunId(row) })).appendTo(row);
});
// Note: refPrunId() returns Ref<string | null>. Vue auto-unwraps Refs nested inside
// reactive(), so the component receives a live string | null, not a Ref object.
// The prop type should be declared as `string | null`, not `Ref<string | null>`.

// Inline TSX (no .vue file needed for simple UI)
createFragmentApp(() => (
  <div class={[C.MaterialIcon.indicator, hiddenClass.value]}>
    {count.value}
  </div>
)).appendTo(container);
```

Auto-unmounts when the parent node disconnects from the DOM.

Extract external DOM handling from Vue components into the feature `.ts` file. Vue components handle rendering; feature files handle DOM wiring and game data access. Use callback props to communicate values from Vue to the feature.

---

## Reactively Mutating DOM Attributes

Watcher stops automatically when the node disconnects from the DOM.

```ts
import { watchEffectWhileNodeAlive } from '@src/utils/watch';

watchEffectWhileNodeAlive(row, () => {
  const value = someComputed.value;
  if (value !== undefined) {
    element.dataset.tooltip = value;
    element.dataset.tooltipPosition = 'right';
  } else {
    delete element.dataset.tooltip;
    delete element.dataset.tooltipPosition;
  }
});
```

`watchEffectWhileNodeAlive` runs immediately — don't duplicate initialization code before it.

### MutationObserver Cleanup

MutationObservers on `tile.anchor` don't need explicit `disconnect()`. When the tile closes and anchor is removed from the DOM, the observer becomes inert and is garbage collected with the closure. This is the established pattern across the codebase (`inv-custom-item-sorting.ts`, `reactive-dom.ts`, `mutation-observer.ts`).

---

## Appending Reactive Text to Existing Elements

Lighter than a full Vue component. `undefined` hides the element, string shows it.

```ts
import { createReactiveSpan } from '@src/utils/reactive-element'; // also: createReactiveDiv

const text = computed(() => someCondition ? 'value' : undefined);
existingElement.appendChild(createReactiveSpan(owner, text));
```

When deriving values from `textContent` on a container that also contains injected extension nodes, exclude the extension nodes from the parsed text. Otherwise reactive updates can feed the injected value back into the source value and create self-amplifying loops.

---

## Wrapping DOM Values as Refs

```ts
import { refTextContent, refAttributeValue, refValue, refAnimationFrame } from '@src/utils/reactive-dom';

refTextContent(element)              // Ref<string | null> — MutationObserver on textContent
refAttributeValue(element, 'attr')   // Ref<string | null> — MutationObserver on attribute
refValue(inputElement)               // Ref<T> — polls .value via rAF
refAnimationFrame(element, x => x.someProperty)  // Ref<K> — polls via rAF, auto-cleans when disconnected

// Shorthand for data-prun-id attribute
import { getPrunId, refPrunId } from '@src/infrastructure/prun-ui/attributes';
getPrunId(element)   // string | null — sync read
refPrunId(element)   // Ref<string | null> — reactive
```

---

## Accessing Game Data

All stores in `@src/infrastructure/prun-api/data/`. File name matches entity: `sites.ts` → `sitesStore`, `planets.ts` → `planetsStore`, etc.

```ts
import { sitesStore } from '@src/infrastructure/prun-api/data/sites';

const site = computed(() => sitesStore.getById(siteId));  // reactive
sitesStore.all.value      // undefined until fetched, then array
sitesStore.fetched.value  // boolean
```

`sitesStore.all` keeps the server's `SITE_SITES` order, which is not the order the game shows.
The `BS` base list puts named systems first by name, unnamed ones by natural id, and named
planets ahead of lettered ones within a system. `comparePlanets` in `src/util.ts` reproduces it,
so sort a base list with it to match the game (checked live against `BS` on 32 bases).

### Store key shapes (verified the hard way)

Map getters are keyed by API values, which don't always match what the game UI shows:

- `materialsStore.getByName` is keyed by the API's camelCase internal name (`basicRations`). UI text holds the i18n **display** name ("Basic Rations") — resolve that with `getMaterialByName` from `@src/infrastructure/prun-ui/i18n` instead (reverse direction: `getMaterialName`).
- `stationsStore.getByNaturalId` is keyed by the station's **own** natural id (`MOR`), but game address fields canonicalize stations to their **system** id (`OT-580`). To resolve a system id to its station, search `stationsStore.all.value` by `getSystemLineFromAddress(x.address)?.entity.naturalId` (exported as `findStationBySystemId` from `@src/infrastructure/prun-ui/utils/select-address`).
- `ship.address` is `null` while the ship is in flight. Docked, `getEntityNaturalIdFromAddress(ship.address)` gives the station's **own** natural id (`ANT`) — not the system id — so it compares directly against `stationsStore.getByNaturalId` keys.
- Getters built with `createMapGetter`/`createGroupMapGetter` upper-case both the stored key and the lookup value, so they are already case-insensitive. Don't lower-case a parameter before passing it in, and don't add a case-normalizing wrapper of your own.

### Core helpers can be feature-gated (returns nothing for most users)

Not every helper in `src/core/` reads live game state unconditionally. `getInboundShipStores`
(`src/core/burn.ts`) returns `[]` unless the `oog-burn-inflight-inventory` feature is on, and
that feature ships **disabled by default** (`initialUserData.settings.disabled`) — so for most
users it answers `[]` regardless of what ships are actually flying. It exists to answer "does
in-flight cargo count toward this base's inventory", a deliberately opt-in accounting choice.

Anything asking the *factual* question "is a ship already on its way to this planet" must use
the ungated `getInboundShips` instead. The distinction is invisible at the call site and fails
silently: XIT BS's pickup badge was written against the gated helper, so its clear-once-a-ship-
is-dispatched rule would never have fired for a default install. Before reusing a `src/core/`
helper, check whether its body opens with a feature-flag guard.

---

## Filling an AddressSelector

`selectAddress(container, locationName)` from `@src/infrastructure/prun-ui/utils/select-address`
fills any game address field (`C.AddressSelector.container`): it translates a station/system
id to the station name, types it, waits for the suggestion list, and clicks the entry.

```ts
subscribe($$(tile.anchor, C.AddressSelector.container), container => {
  // "ANT", "OT-580b", "Moria Station" — all resolve.
  button.onclick = () => selectAddress(container, 'ANT');
});
```

Don't hand-roll this. Suggestions render in `#autosuggest-portal` **outside** the tile DOM,
the first list shown is a stale default (own bases, warehouses, CX stations) that arrives
before the typed query's server round-trip, and bare station ids never appear as suggestion
text — every one of those is a trap the helper already handles. Typing fires a read-only
`NOMENCLATURE_QUERY_ADDRESSES` lookup, so the call must stay behind a user click.

ACT's `OPEN_SFC.ts`, `CONT_SEND.ts`, and `CONT_TRADE.ts` all call this helper directly for
destination/origin/location fields — `cont-utils.ts`'s old `selectLocation` duplicate is gone.
The RT runner's waypoint field goes through it too, after clearing a field that still holds
its last pick (see `RT — Routes` in `docs/game/screens-fleet.md`).
`OPEN_SFC` in particular used to burn two extra `waitAct` clicks (`Set destination?` /
`Select destination?`) hand-rolling the type-then-click sequence `selectAddress` already does
in one call, scoped to a raw `document.documentElement` lookup that could grab the wrong
tile's input if more than one `AddressSelector` was open. Scope to the tile instead
(`await $(tile.anchor, C.AddressSelector.container)`) and call `selectAddress` directly — no
pause needed, since filling the field isn't a server-mutating action worth a reminder click.
It does still have to sit behind a click, though, because typing fires the address lookup:
`OPEN_SFC` gates the whole step up front and passes `{ actGate: false }` to `requestTile`,
so opening the buffer and filling the destination are one click even when the SFC tile for
that ship was already open.

`OPEN_SFC` may resize the host window on the **first** SFC of a run, but only through
game messages (`setBufferSize` + `UI_TILES_CHANGE_SIZE` on the split *owner* id — the
tile that was split, not either child). A direct `Window.body` style write (the old
975×750 hardcode) updates the DOM without the game's stored size, so the next user
drag-release snaps back to the stale size. Later SFC ships must not touch size.
`sfc-stage-layout.ts` holds the sizing: the ACT pane keeps its **measured** width and the
window grows by whatever SFC still needs, so swapping SFC in on the right never squeezes
the left pane. Grow-only, never shrink a larger player-sized window. Measure the pane with
`getBoundingClientRect()`, not its inline `style.width` — the split renders as a
percentage on both `Node__child` elements, so the inline value is not pixels. See
Companion Buffers above for the unequal-split idiom.

**A floating buffer's tile id is not a `tilesStore` key.** `tilesStore` is keyed by the
server's UUIDs for docked screen tiles; a floating buffer's `data-prun-id` is a small
integer (`3`). So `tilesStore.getById(tile.id)` for a buffer tile always misses, and any
parent/child walk through the store silently returns nothing — a resize built on one
looks correct, compiles, passes tests, and never dispatches a single message. Buffer and
split messages take the DOM id: the id of the tile that *was split*, which is what
`openCompanionBuffer` passes. That element is destroyed by the split, so `TileAllocator`
records the id against the window element (`rememberSplitOwner`) while it is still
readable, and later stages read it back with `splitOwnerId(windowEl)`.

---

## Data & Reactivity Rules

### Identifying Things in the UI

Never rely on strings in HTML to identify game entities. Use IDs from API stores — they're stable across localizations and UI changes.

```ts
// Bad: fragile, breaks with localization or UI changes
const planet = element.textContent?.includes('Promitor');

// Good: use store IDs
const store = getInvStore(tile.parameter);
const site = sitesStore.getById(store?.addressableId);
const naturalId = getEntityNaturalIdFromAddress(site?.address);
```

### Localized Text

Avoid matching on localized text (like "Weight", "Volume"). Use element index or the `L` localization API instead (see the `L` Object section).

**Exception — fixed structural UI labels:** Matching `textContent` against `L.…()` is acceptable for identifying fixed structural UI rows (e.g. project-type rows in `C.PlanetaryProjectsList.row`). Do not match raw English, and do not extend this to user-generated game entity names.

**Reading a number back out of localized text needs both separators, not just the decimal
one.** The client renders numbers in its own locale, so a hardcoded `[\d.,]` character class
truncates `12 345,6 AIC` (fr, ru, pl, sv, cs) and `12'345.6 AIC` (de-CH) to their last group
— no crash, just a silently undercounted value. Derive both separators from
`new Intl.NumberFormat(locale.value).formatToParts(12345.6)`, admit them into the character
class, and strip the group separator before `Number()`. Match a space group separator as
`\s` rather than as the codepoint Intl reports: Intl gives U+202F for fr-FR and U+00A0 for
ru-RU, and the markup does not always agree. `parseFee` in
`features/basic/sfc-flight-cost/parse-fee.ts` is the worked example.

### Reactivity

**Prefer `computed` over `watch`/`watchEffect`.** Thinking in computed produces more compact and readable code.

```ts
// Good: store.getById is reactive under the hood
const line = computed(() => productionStore.getById(tile.parameter));
```

**A `watchEffect` that writes its own dependency must gate on value inequality, not
just a condition.** DISPATCH's persisted-config migration rebuilt the patched object
whenever the migration *condition* held; with a repair lead of 0 the migrated value
equaled the old one — same values, new object identity, so the effect re-fired on its
own write in an unbounded loop. Before a self-write, prove the patch actually changes a
value (e.g. `newDefault !== oldDefault`), not merely that the migration applies.

**Never use `onApiMessage` in features.** It's a low-level API for entity stores in `infrastructure/prun-api`. All API data lands in entity stores — derive what you need with `computed` or `watchEffect`.

**Timestamps in ETAs must stay reactive.** Use `timestampEachMinute` (not `Date.now()`) when calculating ETAs, so it re-renders automatically.

**Don't rebuild editable UI state when its source store object is rewritten.** Data
capture rewrites whole `userData` objects on any change, so a `watch` that
reinitializes a local editable structure from that object re-fires mid-edit and wipes
the user's input. Merge instead: keep still-valid user picks, only fill new/missing
entries (see the slots watch in `GovBurnActWindow.vue`).

### Persisting a Small UI Preference

For a single feature-local preference (e.g. a collapsed/expanded toggle), a plain
`localStorage`-backed `ref` is enough — see `relayUrl` in `src/infrastructure/prun-api/relay.ts`
for the established pattern. Don't reach for the tile-state store (`useTileState`/
`user-data-tiles.ts`) for this; that's for state scoped to a specific saved tile instance
(used by XIT panels), not a general feature preference.

**Always `setItem` an explicit off-value; never `removeItem`.** `getItem` returns `null`
for both "removed" and "never set", so a `?? defaultValue` fallback silently overrides an
explicit off state on the next load. Keep absence of the key meaning only "never
configured":

```ts
const state = ref(localStorage.getItem(key) ?? 'default');
watch(state, value => localStorage.setItem(key, value));
```

### Adding a Field to `initialUserData`

A new **top-level** field whose default in `initialUserData` (`src/store/user-data.ts`)
already means "unset" (e.g. `lastSeenChangelogVersion: undefined`) needs no entry in
`user-data-migrations.ts`. `applyUserData`'s `Object.assign(userData, newData)` only
overwrites keys present in the loaded blob — a key absent from an existing user's stored
data (because it predates the field) is simply left at the `initialUserData` default.
Migrations are only for transforming a field that already has a *different* stored value.

**That exemption stops at the top level.** `Object.assign` is a shallow merge, so a loaded
blob's `settings` object replaces the default `settings` wholesale — every *nested* new
field (`settings.burn.planetPickup`, `settings.burn.planetCxExchange`) reads back
`undefined` for existing users no matter what its `initialUserData` default is. Nested
fields always need a migration, and reads on the path should stay defensive
(`settings.burn.planetPickup?.[id]`, as `getResupplyDays` already does for
`planetResupply`) to cover data written before the migration lands.

The XIT SET gameplay repair section edits the existing `settings.repair.threshold`
(default 60) — that key is the old XIT REP age threshold, so moving the control does
not copy or reset it. `settings.repair.red` / `yellow` (defaults 3 / 7) and
`settings.repair.countdown` (default false) are new nested fields and have their own
migration, which must not assign `threshold`, `planetOverrides`, or any
`settings.noBuy*` key. Per-planet repair targets stay
`settings.repair.planetOverrides[naturalId].threshold`, read by `getRepairThreshold`.
`presentRepairCell` is the only repair-cell formatter for XIT BS and XIT DISPATCH:
both modes colour from days left until the planet override or the global target,
compared against the red/yellow thresholds the same way burn compares days of supply;
only the shown number differs (age counting up, remainder counting down).

The repair **time offset** is gone. `yellow` is now the single lead time: XIT REP
lists a building once it is inside the yellow zone (`age >= target - yellow`) and
prices its materials at that planned repair date, and the XIT DISPATCH / ACT repair
day thresholds seed from `target - yellow`. `getRepairLeadDays` in `core/buildings.ts`
is the one accessor — do not reintroduce a separate offset setting. Migration
`27.09.2026 Remove repair time offset` deletes `settings.repair.offset` and each
`planetOverrides[*].offset`, dropping an override left with nothing else in it.
XIT REP shows the effective target read-only with a CONFIG button to
`XIT SET GAME REPAIR`; it has no repair inputs of its own. REPAIRACT's per-package
"Time Offset" (`advanceDays`, default 1) is a different thing and stays.

**A `C.Workforces.days*` class on a `<td>` shades nothing.** Those classes paint a
background, and a table cell's own rule wins: putting `repairCellClass(...)` straight
on XIT REP's Age cell left it unshaded in the live game. Follow `BURN/DaysCell.vue` —
`position: relative` on the cell, an absolutely positioned full-size `<div>` carrying
the classes behind the number. (Shading a `<span>` that wraps the text, as the ACT
price warning does, also works; a bare `<td>` does not.)

**Open XIT SET on a section, not just a tab.** `XIT SET <TAB> <SECTION>` — SET.vue
routes `parameters[0]` to the tab, and the tab component reads `parameters[1]` itself
through `useXitParameters`. `GAME.vue` handles `REPAIR` by setting `scrollTop` on the
section header's nearest `C.ScrollView.view` ancestor (`closest`, as
`EndlessScrollControl` does) to that header's `offsetTop`. No section parameter means
no scroll, so plain `XIT SET` still opens at the top.

XIT PLANETS answers to `PLANETS`, `PLNT`, and `PLS`. The XIT SET Base-specific
buttons are labelled `XIT PLS` so the button names a command the player can type.

`XIT BURNACT` has a REFUEL toggle on the configure pane. On (the default) prepends
the same action DISPATCH prepends: `Refuel` / `All Exchanges` / `buyMissingFuel`.
The choice is `settings.burn.refuel`, one value for every base, because the action
refuels ships at exchanges rather than the planet being resupplied. A floating
BURNACT buffer does not keep `useTileState` across opens, so this lives on
`userData`. Missing means on.

`XIT BURNACT` stores the last chosen CX buy exchange in
`settings.burn.planetCxExchange[planetNaturalId]`. A base with nothing stored opens on
`DEFAULT_CX_EXCHANGE` (`AI1`) until the player picks something else. MTRA "from" follows
whatever exchange is current, linking to that CX warehouse when the player has one
(`linkedMtraOrigin` in `actions/mtra/cx-buy-origin.ts`); otherwise the usual
first-storage autofill stands.

`XIT BURNACT`'s resupply "Fit to Ship" row lists only `src/core/ship-sizes.ts` catalog
entries the player currently owns. Ownership is a live join of `shipsStore` (`SHIP_SHIPS`
fleet) to each ship's cargo hold in `storagesStore` via `idShipStore`, matching
`weightCapacity`/`volumeCapacity` — the same path XIT STO's visitation table uses. Sizes
with zero matching holds are omitted, not disabled. Fit resolution (`maxFittingDays`) is
unchanged. The XIT PLANETS pickup-size dropdown still offers the full catalog.

`XIT BURNACT`, `XIT REPAIRACT`, `XIT GOVBURNEXEC`, and `XIT LOWSTRIFEACT` share one
per-base auto-SFC flag in `settings.planetAutoSfc[planetNaturalId]`. They did not already
share a per-base settings record (burn / repair / govburn each have their own maps), so
this is a new shared field, not a key on `settings.burn`. Missing means on —
current auto-SFC behavior. An explicit `false` is sticky for that base only and
stops `OPEN_SFC`. The toggle sits below MTRA's "To" row and does not appear in
`DISPATCHACT` or generic `XIT ACT`.

`XIT LOWSTRIFE` has a Repair toggle (off by default) and a Time Offset (default 1,
REPAIRACT's meaning) below DW Fill, both tile state like Consumable Days. On, the load
adds `computeRepairBill(site, 0, offset)`: a zero day threshold bills every repairable
building, with no threshold row. Repair materials ride in the ship, so they count in the
Fill, in the fit that sets Input Days, and in the DW fill room. They do not count
against Production Days: the repair uses them up on arrival, so the base store room is
measured after the consumables alone (`loadBurn(0)` in `ship-loading.ts`, never
`load(0)`). Unchecking a repair material uses the same per-base exclusion list as the
burn materials.

### Comparators in a Primary/Secondary Sort Chain

A comparator that a chain calls for the primary key must return `0` on a tie. Folding a
tiebreak into it makes every call return non-zero, and the secondary key becomes dead code —
the UI offers a secondary-sort control that silently does nothing. Keep the tiebreak at the
call site, after every user-chosen key has been tried.

```ts
// Bad: 'cargo' can never return 0, so the caller's secondary key is unreachable.
case 'cargo': {
  const primary = a.cargoRatio - b.cargoRatio;
  return primary !== 0 ? primary : nameCompare;
}

// Good: ties fall through to the caller.
case 'cargo':
  return a.cargoRatio - b.cargoRatio;
```

Decide deliberately whether the final fallback is multiplied by the primary direction. Leaving
it unmultiplied (XIT FLT) means full ties always read A→Z, even under a descending primary.

### Combining Heterogeneous Sort Factors

When two columns measure different units (XIT BS burn days remaining vs repair age), do not
rank by either raw value. Convert each to days-until-its-red-threshold, then rank by the
most urgent of the two (`Math.min`). Keep the raw-value sorts as separate keys so a click
on Burn or Rep still means that column.

---

## Opening Panels Programmatically

```ts
import { showBuffer } from '@src/infrastructure/prun-ui/buffers';

showBuffer('CXM AI1.RAT');  // opens a buffer with the given command
```

`showBuffer` applies only `correctXitArgs`, **not** the rest of the command-correction chain in
`src/features/basic/correct-commands/`. That chain runs from a `submit` listener on each tile's
own command-input `<form>`, so it covers what the player types and nothing else — neither
`showBuffer` calls nor clicks on the game's own links and context items reach it. Pass a command
that is already in its final form, and if a feature depends on a correction (planet name →
natural id, `INV <planet>` → base store, ...) apply it explicitly before calling `showBuffer`.

### Inventing New Typed Commands

A transformer in that chain is not limited to fixing the arguments of a command the game
knows — it can replace `parts` wholesale and synthesize a different command, which is how
shorthand the game has never heard of becomes a real buffer. A standalone feature
registers into the chain via `addCommandTransformer`; `src/features/basic/shortcut-placeorder.ts`
turns `<exchange key> <ticker>` into `CXPO <TICKER>.<MIC>` (`a dw` → `CXPO DW.AI1`).

This works because the game's command `<form>` fires `submit` for *any* typed text: an
unrecognized first token reaches the submit listener exactly like a valid one, and the
rewrite lands before the game ever parses it. (The react-autosuggest dropdown offers only
the literal typed text when nothing matches, so it has no suggestion to swallow the
Enter — see `docs/game/ui-concepts.md` → "Opening a Buffer (Two Paths)".)

Gate such a transformer on all of: an exact token count, a first token in an explicit
shortcut table, and a second token that resolves against a store (`materialsStore
.getByTicker`). Anything that fails a guard must leave `parts` untouched so it falls
through to the game's own parser. Keep real command names out of the shortcut table
(`arc` was dropped from the Arclight keys because `ARC` opens the representation center).

### Auto-Opening a Buffer Once at Startup

For a panel that should open itself once, based on a condition, without the player typing
the command — not a bespoke overlay — pair a `setTimeout(() => showBuffer('XIT CMD'), delayMs)`
in `initializeXitCommands()` (`src/features/XIT/xit-commands.ts`) with a `userData` flag that
flips once shown, so it never re-fires. `XIT START` (welcome, fires once on the load that
found no stored feature mode) and `XIT WHATSNEW` (release notes, fires when
`userData.lastSeenChangelogVersion` is behind the latest changelog version) are the two
reference implementations — stagger their delays if a startup sequence could trigger both.
A missing `userData.settings.mode` is set to `'FULL'` and saved in `main` before
`features.init()`, so advanced features load on that first start. The fresh-install
signal is captured before that default (`src/store/fresh-install.ts`); a stored `BASIC`
or `FULL` value is left alone. `XIT START` no longer asks the player to choose a mode.

### Repeatable Hidden-Buffer Fetches

`showBuffer(cmd, { autoClose: true, closeWhen })` (the `XIT BURN`-style invisible-fetch
pattern, see `docs/contributing.md` → "Server Communication & ToS") has two gotchas for
code that calls it more than once for the same command:

- **`autoClose` closes the window via a detached `closeWhenDone()` that `showBuffer()`
  doesn't await** — its returned promise resolves once the command is submitted, not
  once the window is actually removed from the DOM. A caller that needs to know the
  window is truly gone (e.g. before opening another one for the same command) must
  separately await `onNodeDisconnected(window, resolve)` on the returned element.
- **Without `{ force: true }`, `showBuffer()` silently reuses an existing non-docked
  tile for the same command instead of resubmitting it** — fine for the existing
  single-shot `request-hooks.ts` pattern (each command is only ever requested once per
  connection), but wrong for anything meant to be re-triggered repeatedly (e.g. a manual
  refresh button): a second call can reuse a tile that's still mid-close and never
  re-fetch.

Neither of these solves data staleness by itself — see `docs/game/screens-comms.md` for
a deeper case (channel data) where the server won't resend a full data set a second time
no matter how the buffer is managed client-side.

### Modifier Variants of a Native Server Action

A modifier-click feature that keeps a native action but changes its destination must be
an explicitly approved, one-purpose exception to the normal one-click-per-server-action
rule. It is not a reusable automation surface. `ship-unload-to-warehouse` is the reference:

- Listen in the capture phase to snapshot modifier state and source inventory before the
  game's handler, but never prevent, stop, replace, or synthesize the native click.
- Gate the follow-up synchronously on the complete source/destination context. A normal
  click, an unsupported location, or a missing destination must leave no watcher or
  hidden buffer behind.
- Wait with a deadline for the API store delta that proves the native action succeeded;
  calculate follow-up quantities from that delta so pre-existing inventory is untouched.
- Validate that the complete delta still exists at the intermediate store and fits at the
  destination before opening any follow-up UI.
- Drive forced hidden buffers sequentially through the game's existing form and button,
  wait for terminal action feedback plus the destination store update, and await window
  removal before opening the next buffer. Handle every failure silently so the native
  action remains the visible result.

### Submitting a Formless Input Programmatically

Some game inputs (e.g. the chat channel compose box) have no `<form>` to call
`requestSubmit()` on — submission only happens via a real Enter keypress. A plain
`new KeyboardEvent(...)` Enter is **silently ignored** by these handlers: a constructed
event leaves the legacy `keyCode`/`which` fields at 0, the game reads them, nothing
sends, and no error surfaces anywhere (this shipped as a "verified" pattern and was
only caught by checking server-side history). The working, server-verified recipe —
reference implementation `postAgentMessage()` in
`src/infrastructure/prun-api/data/agent-channel.ts`:

1. `focusElement(input)`, then set the value with `changeInputValue`/`changeTextAreaValue`.
2. Wait ~300ms (a keydown fired immediately after the value change is silently dropped).
3. Dispatch the full `keydown`+`keypress`+`keyup` sequence with `keyCode`/`which`
   patched to 13 via `Object.defineProperty` (the constructor ignores them).
4. Verify the send: poll until the input clears (the game empties the compose box only
   on an actual send) and throw on timeout — never assume the dispatch worked.

Input clearing only proves the client dispatched the message — not that the server
received it. If a caller treats "sent" as authoritative (e.g. folding the message into
a local store, like the agent channel does), that's not enough: poll for the message's
`C.Message.unconfirmed` class to clear on its `C.Message.text` span instead (see
`docs/game/screens-comms.md` → "API Notes for Building on Channel Data", and
`waitForServerConfirmation()` in `agent-channel.ts` for the reference implementation).

```ts
focusElement(input);
changeInputValue(input, text);
await sleep(300);
for (const type of ['keydown', 'keypress', 'keyup'] as const) {
  const event = new KeyboardEvent(type, {
    key: 'Enter',
    code: 'Enter',
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, 'keyCode', { get: () => 13 });
  Object.defineProperty(event, 'which', { get: () => 13 });
  input.dispatchEvent(event);
}
// Poll input.value === '' against a deadline; throw if it never clears.
```

### Companion Buffers (Splitting)

Use `openCompanionBuffer(tile, command)` (see above) — it owns the whole sequence.
Splitting by hand is a trap: `tile.frame` is destroyed by the split, so anything read
from the tile has to be captured first, and the companion has to be located and
commanded after a MutationObserver wait. The split control characters (found via
`C.TileControls.control`) are `'–'` for a vertical split and `'|'` for a horizontal one.

ACT allocates its runner panes the same way — see
`src/features/XIT/ACT/runner/tile-allocator.ts` for the multi-pane variant.

**The 50/50 split is a default, not a constraint.** `UI_TILES_SPLIT` creates the container
with `dividerPosition: 0.5`, and `UI_TILES_CHANGE_SIZE({ id, newDividerPosition })` — handled
in `src/infrastructure/prun-api/data/tiles.ts` — moves it. The id is the tile that *owns the
container*, i.e. the one that was split, not either child. The fraction renders as inline
`width: N%` on both `Node__child` elements plus `left: N%` on the `TileDivider`.

Sizing a companion window to the sum of both commands' widths is only half the job: without
setting the divider to match, each pane still gets 50%, so both are the wrong size. Dispatch
the message; never hand-write the inline percentages, because the game's own state would not
know about them and the next re-render or user drag overwrites them.

---

## Left Sidebar Replacement

The `custom-left-sidebar` feature hides the base-game sidebar buttons (`#TOUR_TARGET_SIDEBAR_LEFT_02`) and renders its own configurable set from `userData.settings.sidebar` (label → command pairs, drag-reorderable). Defaults remap several labels to XIT buffers (CONT → `XIT CONTS`, FIN → `XIT FIN`, MAP → `MU`) and append extension-only entries (ACT, BURN, REP, SET, HELP → `XIT *`). Consequence for testing: sidebar clicks in a browser with the extension loaded hit extension buttons, not base-game ones — the base mapping is documented in `docs/game/sidebar-screens.md`.

The native `C.Frame.title` that is a direct child of `C.Frame.sidebar` is the rotated "APEX alpha" watermark (live 2026-09-27: `position: absolute`, `transform: rotate(-90deg)`, `transform-origin: 0 52px`, anchored to the bottom of the sidebar). Because it is positioned, it paints over the in-flow shortcut buttons once the window is short enough for the list to reach it. `prun-bugs` isolates `C.Frame.sidebar` and sets that title to `z-index: -1`, so the label stays behind the buttons and remains visible in the gap below them. Keep the rule scoped to the sidebar's direct child: tile titles are `C.TileFrame.title`, a different class, but `C.Frame.title` belongs to the app shell and the scoping pins the rule to the one element it is meant for. The `isolation: isolate` is load-bearing — without a stacking context on the sidebar, `z-index: -1` would drop the label behind an ancestor background and hide it. Pushing it behind is not enough on its own: the game's toggle buttons are only `rgba(255, 255, 255, 0.05)` over a transparent box, so the label still reads through them. `SidebarButtons.vue` gives its list wrapper `background: inherit`, which copies the sidebar's own `linear-gradient(to right, #262626, #191919)` onto a direct child of identical width — an opaque base that lines up pixel for pixel while each button keeps its own 5% tint on top.

## Context Controls

All tiles have a `C.ContextControls.container` element. Add items to it via `$(tile.frame, C.ContextControls.container)`.

For items that simply open a buffer, use the existing `ContextControlsItem` component:

```ts
import ContextControlsItem from '@src/components/ContextControlsItem.vue';

const contextBar = await $(tile.frame, C.ContextControls.container);
createFragmentApp(ContextControlsItem, { cmd: 'XIT BURN OT-580b' }).prependTo(contextBar);
```

For items with custom `onClick` behavior, use inline TSX with the same CSS classes:

```tsx
const contextBar = await $(tile.frame, C.ContextControls.container);
createFragmentApp(() => (
  <div
    class={[C.ContextControls.item, C.fonts.fontRegular, C.type.typeSmall]}
    onClick={() => doSomething()}>
    <span>
      <span class={C.ContextControls.cmd}>Label</span>
      {' - subtitle'}
    </span>
  </div>
)).prependTo(contextBar);
```

For items that need a reactive **grayed-out** state (always visible, disabled when nothing to act on), add `C.colors.textDisabled` conditionally and guard inside `onClick`:

```tsx
import { refAnimationFrame } from '@src/utils/reactive-dom';

const canAct = refAnimationFrame(tile.anchor, () => /* boolean check */);

createFragmentApp(() => (
  <div
    class={[
      C.ContextControls.item,
      C.fonts.fontRegular,
      C.type.typeSmall,
      !canAct.value && C.colors.textDisabled,
    ]}
    onClick={() => {
      if (canAct.value) doSomething();
    }}>
    <span>
      <span class={C.ContextControls.cmd}>Label</span>
    </span>
  </div>
)).prependTo(contextBar);
```

### Overriding a native context item

Native context items carry no command attributes. Match them on
`_$(item, C.ContextControls.cmd)?.textContent` (the **verb only** — the parameter is a bare
text node sibling). The game's click listener is on the outer `C.ContextControls.item` div, so a
bubble-phase listener on that element with `e.preventDefault()` + `e.stopPropagation()` pre-empts
it; then call `showBuffer` with the command you actually want.

```ts
subscribe($$(tile.frame, C.ContextControls.item), item => {
  if (_$(item, C.ContextControls.cmd)?.textContent !== 'INV') {
    return;
  }
  item.addEventListener('click', e => {
    // Resolve desired target, then:
    e.preventDefault();
    e.stopPropagation();
    void showBuffer(`INV ${storeId}`);
  });
});
```

See `src/features/basic/bs-inv-base-store-link.ts`.

### Reordering a native context item

The context bar is a `display: flex` row, but `order` cannot place a native item inside the
right-aligned group: `header-hide-controls-button` prepends its eye item and a `flex-grow: 1`
spacer on every tile, and a negative `order` lands the item left of both. Move the DOM node
instead, before the first item that has a `C.ContextControls.cmd` (the eye item has none). Other
features prepend their items after the game renders, so a single move does not hold — re-anchor
on every `onNodeTreeMutation` of the bar, and only when out of place so the move does not loop.
`RT` (route list) is a native item on both `SHPI` and `FLT`. See
`src/features/basic/shpi-rt-button-left.ts`.

### NOTS: shift-click companion, ctrl-click mark read

`alertsStore` is receive-only (`ALERTS_ALERTS` / `ALERTS_ALERT` / `ALERTS_ALERTS_DELETED`). There is no mark-as-read client write in `prun-api`. The persist-like-a-normal-open behavior is a side effect of the game's own notification-row click, so a feature that wants that write must **not** `preventDefault` / `stopPropagation` on the gesture.

The capture listener only classifies the click. Shift+left opens the target visibly as a companion of the NOTS tile: after the game opens it, read `C.TileFrame.cmd` from the new `C.Window.window`, close that window, and `openCompanionBuffer(notsTile, command)`. Do not use `showBuffer` here: opening a guessed command is not what marks the alert read, and `docs/contributing.md` forbids extending the invisible-fetch pattern without discussion. Shift-click companions only from a floating NOTS (`tile.window !== null`, including a NOTS that is already one half of a floating split). A NOTS docked on a screen sits among buffers the player placed there, so the shift-click handler returns and the game handles the click as a plain click. If `canOpenCompanion` is still false, leave the game window visible instead of closing it. If the click creates no new window, the game re-focused an existing buffer — leave that focus alone. Do not retarget the companion with a command that is already open: buffer reuse re-focuses the existing window (`docs/game/ui-concepts.md`).

Ctrl+left is the hidden mark-read gesture (previously shift-click). Display is suppressed afterwards: an `onNodeTreeMutation` watcher hides and then closes only `C.Window.window` nodes that appeared after the click — never a window that already existed. Shift+ctrl is neither gesture, so the game's own click runs.

PrUn stacks floating windows with an inline `z-index` (live `C.Window.window` nodes, 2026-09-07: unfocused `1000`/`1001`, focused `1002`; document order did not change on header-focus). On ctrl-click, if the click creates no new window, restore the floating window that contained the click, falling back to the previously topmost window when the click is not inside a `C.Window.window` (docked NOTS). `focus-buffers-on-click` focuses the NOTS tile on mousedown, so a z-index sample on the later capture `click` can see either NOTS or a third window depending on whether that focus has landed; the containing window does not. General buffer reuse ("same command + params re-focuses") is documented in `docs/game/ui-concepts.md`; that is not itself a notification-click observation.

`nots-ship-arrival-inventory` must ignore shift-clicks and ctrl-clicks so it cannot `showBuffer('SHPI …')` on either gesture. `nots-cogc-repeat-vote` must ignore them the same way so it cannot `showBuffer('COGCPD p-… pn-…')` on the same gestures. A `COGC_PROGRAM_CHANGED` plain click opens that typed-parameter command for the alert's planet + program; if either is missing, the feature does not intercept and the game default runs.

Shift-click must open the same buffer a plain click opens, including those replacements. A feature that replaces the plain-click buffer also passes its resolver to `registerNotificationClickCommand` (`src/infrastructure/prun-ui/notification-click-commands.ts`) in `init`, so a disabled feature never resolves. On shift-click, a resolved command replaces the game's target: the game's click still runs (so the alert is marked read), the window it opened is closed, and the resolved command opens as the companion — even when the game only re-focused its default buffer. Without a resolved command, the game-target rules above apply.

The browser's own shift-click default is separate from the game's handler: shift-**mousedown** extends the document text selection from the last caret position to the row, so the gesture painted most of the page blue. A capture `mousedown` listener on the same containers calls `preventDefault()` for the shift+left companion classification and nothing else. That cancels only the selection default — `click` still fires, so the alert is still marked read, and `preventDefault` does not stop propagation, so `focus-buffers-on-click`'s window `mousedown` listener still runs. Do not `stopPropagation` here for the same reason the click handler must not. Ctrl-click does not extend the selection, so it does not use that `preventDefault`.

---

## Tile Overlays

```ts
import { showTileOverlay, showConfirmationOverlay, showErrorOverlay } from '@src/infrastructure/prun-ui/tile-overlay';

// Pass the event from the user action so that the show function can find the correct tile.
showTileOverlay(event, EditorComponent, props);
showConfirmationOverlay(event, onConfirm, { message: 'Are you sure?' });
showErrorOverlay(event, 'Illegal arguments.');
```

---

## CSS

Each feature needing CSS gets a `.module.css` alongside the `.ts`. `applyCssRule` and `C` are auto-imported.

```ts
import $style from './my-feature.module.css';

function init() {
  applyCssRule(`.${C.Frame.logo}`, $style.logo);                              // global
  applyCssRule('PROD', `.${C.OrderTile.overlay}`, $style.disablePointerEvents); // scoped to command
  applyCssRule(['PROD', 'PRODQ'], `.${C.OrderTile.overlay}`, $style.x);        // scoped to multiple
}
```

`applyCssRule` must be called during feature `init()`.

For hover/focus/etc., use CSS Nesting inside the module — one `applyCssRule` call handles both base and nested rules:

```css
.logo {
  cursor: pointer;

  &:hover {
    background-color: rgba(128, 128, 128, 0.5);
  }
}
```

### Class Names

Name classes after where they're applied, not what they do. Fall back to "what it does" only when "where" makes no sense.

```css
/* Bad */
.padLeftRight { }
.flexRow { }

/* Good */
.sortControls { }
.storeInfoColumn { }
```

### Scoping

If a feature targets specific commands, always use scoped CSS rules. Otherwise, styles leak to other commands that share the same DOM structure.

```ts
// Bad: leaks to SHPI and other store views
applyCssRule(`.${C.StoreView.row}`, $style.storeInfo);

// Good: only affects INV
applyCssRule('INV', `.${C.StoreView.row}`, $style.storeInfo);
```

For more specific selectors (descendant combinators, `:nth-child`, etc.), tighten them further to improve performance.

### Import Naming

When importing CSS modules into feature `.ts` files, use `$style` for consistency with Vue's `$style` object.

```ts
import $style from './my-feature.module.css';
```

### Reuse

Use `css.hidden` from `@src/utils/css-utils.module.css` instead of creating your own hidden class.

### Matching Native Input Styling

When adding a new `<input>`/`<textarea>` into the game UI, don't hand-code colors to match
the theme — apply the game's own input class from `C` directly, the same way you'd reuse
any other `C.Component.class`. For a textarea, `C.TextareaInput.textarea` gives the exact
dark background, monospace font, and amber focus-underline used by the game's own inputs
(e.g. the contract draft preamble box), and stays correct automatically if the game
re-themes:

```tsx
<textarea class={[C.TextareaInput.textarea, $style.textarea]} ... />
```

Layer your own module class alongside it for structural overrides only (width, resize,
min-height) — let the `C` class own the colors/border/font.

Two verified quirks when pairing such an input with sibling elements:

- `C.TextareaInput.textarea` sets colors and the focus underline but leaves the font at
  the browser default (13.3333px monospace). A sibling element meant to read like the
  textarea's placeholder (e.g. an empty-state hint on an alternate pane) must set
  `font: 13.3333px monospace` explicitly — panel text is otherwise Droid Sans.
- A bare `<textarea>` is inline-block: it sits on the text baseline and leaves a few px
  of descender gap below it. Give it `display: block` when its footprint must match a
  block-level sibling pane, or the panes' total heights differ even with identical rects.

For a `<select>` there is no class on the element itself — the game styles selects
through an ancestor: `.${C.forms.input} select` provides the standard look (17px
height, dark background, amber bottom border, amber focus underline). When using the
shared `SelectInput` outside a game form (e.g. in a table cell), wrap it in a div
carrying `C.forms.input`:

```html
<div :class="[C.forms.input, $style.selectWrap]">
  <SelectInput v-model="value" :options="options" />
</div>
```

### Matching the Game's Scrollbar

An overflowing element added to the game UI gets the wide native browser scrollbar
(arrow buttons included), which looks foreign in a buffer. The game's narrow gray
scrollbar (chat, command suggestions, production lines) is plain CSS — mirror its own
rules verbatim:

```css
.textarea {
  scrollbar-width: thin;
  scrollbar-color: rgb(51, 51, 51) transparent;

  &::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  &::-webkit-scrollbar-thumb {
    background-color: rgb(51, 51, 51);
    border-radius: 5px;
  }
}
```

There is no game class to reuse for this: the game's main `ScrollView` machinery never
restyles the scrollbar — it hides the native one by pushing it outside a clipped parent
(`margin-right: -15px`) — so copy the values.

### Beating the Game's `td:first-child` Border Reset

The game's base table CSS includes `table tbody td:first-child { border-left-style: none }`. A feature's own `.myFirstColumnCell { border-left: ... }` rule loses to it: both selectors have one class/pseudo-class-level selector, and CSS specificity compares that count before type-selector count, so the game rule's three type selectors (`table`, `tbody`, `td`) become the tiebreaker and it wins regardless of source order. This silently drops a border-left declared on a table's first column (found live: DISPATCH's Assign-column divider rendered nowhere despite a correct, present-in-build rule).

Beat it with a compound selector using two local classes instead of one — e.g. the cell's own class plus its row's class:

```css
/* Loses to the game's td:first-child reset */
.cell {
  border-left: 1px solid gold;
}

/* Wins: two class selectors outrank the game rule's one pseudo-class */
.row .cell {
  border-left: 1px solid gold;
}
```

Matching the exact header row **height** of another panel also needs more than matching font-size: the game's unstyled `<th>` carries native padding (roughly `5px 8px 2px`). A feature that sets `thead th { padding: 0 4px }` collapses its header to about half that height even with identical font-size — to match another panel's header, don't override `th` padding at all and let it inherit the native value.

Body cells: the game's `td` computed padding is `2px 8px` (verified live). To left-align
text outside a table with the table's first-column cell text (e.g. a summary line under
the table in the same container), give it `padding-left: 8px`.

### `data-tooltip` Changes the Box It Sits On

The game styles `[data-tooltip]` globally with `display: inline-block` and `padding: 0 4px 0`.
Adding the attribute to an existing element therefore silently changes its layout, not just its
hover behaviour. Two verified consequences:

- On a **percentage-width flex child** the padding is fatal. `min-width: auto` floors each item at
  its own padding, so a bar built from `width: <n>%` segments can no longer shrink to fit: an
  8-segment cargo bar in a 60px column overflowed by 4px and painted into the neighbouring cell.
- On a **bar container** the padding insets the fill, leaving the container's background visible at
  both ends (found in `InvBar.vue`, where an alarm supplies the tooltip).

Reset it explicitly on any element you give a tooltip whose box matters:

```css
.segment {
  display: block;
  height: 100%;
  padding: 0;
}
```

Reference implementations: `.segment` in `src/components/CargoBar.vue` and
`src/features/XIT/FLT/FleetCargoBar.vue`, `.container` in `src/features/XIT/BS/InvBar.vue`.

### Grid and Table Sizing Traps

Both verified by measurement in headless Chromium, not by inspection:

- **`display: table` on divs is not a `<table>`.** Chrome distributes surplus column width
  differently for a CSS table built from divs than for a real table element, even with byte-identical
  CSS and content — on one 520px row, `129 | 97 | 132 | 115 | 47` became `139 | 81 | 141 | 118 | 40`.
  No `box-sizing`, `border-collapse`, `table-layout` or explicit `table-row-group` tweak closes the
  gap. To reproduce a real table's sizing, render real `table`/`tr`/`th`/`td` elements — Vue's
  `<component :is="tag">` switches them per layout mode while the classes stay put (XIT FLT's legacy
  layout). Keep the `display: table-cell` overrides anyway if the base cell rules set `display: flex`.
- **`container-type: inline-size` on an `inline-grid` collapses it.** Size containment makes the
  element's inline size compute without regard to its contents, so the grid box measures zero width
  and stops responding to its container; the tracks lay out and overflow it.

When a layout question is contested, settle it with a static HTML repro driven by a headless
browser. It gives exact numbers in seconds and needs no game session — far cheaper than
reasoning about the cascade or booting the full harness.

### Truncating Text Inside a Button

Three traps, all hit while truncating ship names in XIT DISPATCH:

- **A `<button>` clips at its padding box.** Putting `overflow: hidden; text-overflow: ellipsis`
  on the button itself swallows its right padding and cuts a glyph in half flush against the cell
  border. Truncate on an inner block instead, and keep the button's padding.
- **The inner block then inflates the row.** A button is an `inline-block`, so it sits on its
  line's baseline and reserves descender space beneath itself; with a block child that gap grew a
  24px table row to 26.9px, taller than every other row in the same table. Fix with
  `vertical-align: middle` on the button. Making the inner span `inline-block` does *not* fix it —
  the gap belongs to the button, not the label — while `line-height: 0` on the wrapper or flexing
  either box also work.
- **Chromium has no custom truncation string.** `text-overflow: "<string>"` is Firefox-only;
  `CSS.supports('text-overflow', '"."')` is `false` in Chromium 149 and assigning it yields `""`.
  A single-period marker (narrower than `…`) therefore needs a JS measurement
  (`scrollWidth > clientWidth`) driving a `::after`, since CSS cannot detect overflow. That costs a
  directive, a ResizeObserver and a feedback-loop hazard — widening the column is usually the
  better trade.

### XIT DISPATCH: two ships on one base

A base stores assigned ships in `ships`, in drop order, at most two. Older tile state has `ship` and no `ships`; copy it once when `ships` is missing, and do not rewrite a row whose `ships` array is already present. Dropping a third ship or a duplicate does nothing. Each chip has its own clear control. The assign cell stays 84px (`.shipAssigned` / `.shipPlaceholder`); names truncate inside it so a couple of characters still show beside each x.

Resupply and repair for that base fill the first ship, then spill. Fit on a two-ship base uses the combined free capacity of both holds. Both ships get an SFC when the dispatch runs, including a second ship whose portion is empty. That empty ship gets one SFC-only action and no Manual load group: an empty group fails the whole package before any ship is sent. A ship shared across bases still uses the milk-run planner; a two-ship base contributes only its portion of the bill to each ship. Earlier rows claim capacity first, so one hold is not packed twice at CX departure.

### Alignment Belongs to the Column, Not the Layout Mode

When a cell component aligns its own content unconditionally, the matching header rule must be
unconditional too. XIT FLT gated its right-aligning `.colTimeExpanded` class on
`layoutMode === 'whitespace'` while `TimeCell` right-aligned in every mode, so the ETA header sat
24px off its own body cells in the other three layouts. The fix was deleting the conditional class
and folding its rules into the always-applied `.colTime`.

Layout-mode variants still need their own selector when the mode's base rules outrank the column
rule. Specificity, not source order, decides: `.legacyTable .headerCell { text-align: left }` is
(0,2,0) and beats a bare `.colTime` at (0,1,0), so legacy mode needs an explicit
`.legacyTable .colTime` to win it back. Also note that `justify-content` governs the flex-based grid
modes and `text-align` the real `th`/`td` of table mode — a column that appears in both needs both.

### `:has` Selector

Use `:has` to implement conditional styling in pure CSS, avoiding unnecessary JS.

```js
/* Highlights the parent when a descendant has the error class */
applyCssRule(`.${C.InputsOutputsView.input}:has(.${C.InputsOutputsView.amountMissing})`, $style.input);
```

---

## Formatting Dates and Numbers

All formatters are locale-aware (use `Intl.DateTimeFormat` / `Intl.NumberFormat` with the user's preferred locale). Import from `@src/utils/format`.

### Date Formatters

Signature: `(date?: number | Date | undefined) => string`

| Formatter | Output | Example |
|-----------|--------|---------|
| `ddmm` | Month + day | `"03/09"` |
| `ddmmyyyy` | Month + day + year | `"03/09/2026"` |
| `hhmm` | Hours + minutes (respects user's 12H/24H setting) | `"14:30"` |
| `hhmmss` | Hours + minutes + seconds | `"14:30:00"` |

### Number Formatters

Signature: `(value: number) => string`. Do **not** accept `undefined`.

| Formatter | Decimals | Example | Use For |
|-----------|----------|---------|---------|
| `fixed0` | 0 | `"1,235"` | Integer amounts, large values |
| `fixed01` | 0–1 | `"1,234"`, `"1,234.5"` | Mid-range values |
| `fixed02` | 0–2 | `"1,234"`, `"1,234.56"` | Values where trailing zeros are noise |
| `fixed1` | 1 | `"1,234.6"` | Always 1 decimal |
| `fixed2` | 2 | `"1,234.56"` | Prices, always exactly 2 decimals |
| `fixed4` | 4 | `"1,234.5678"` | Rates and per-unit factors |
| `percent0` | 0 | `"43%"` | Large percentages (>100%) |
| `percent1` | 1 | `"42.5%"` | Medium percentages (10–100%) |
| `percent2` | 2 | `"3.45%"` | Small percentages (<10%) |

Always use number formatters when showing numbers in the UI.

### `formatEta(from, to)`

Takes two timestamps, returns time string with day offset. Uses `hhmm` internally.

```ts
formatEta(timestampEachMinute.value, arrival.value)  // "14:30" or "14:30 +2d"
```

### `formatCurrency(value, format?)`

Formats a number with the user's currency symbol, position, and spacing. Returns `'--'` for `null`/`undefined`.

```ts
formatCurrency(price)              // "1,235 ₳" (defaults to fixed0)
formatCurrency(price, fixed2)      // "1,234.56 ₳"
```

Dynamic format selection based on value magnitude:

```ts
let format = fixed02;
if (price >= 100) format = fixed0;
else if (price >= 10) format = fixed01;
return formatCurrency(price, format);
```
