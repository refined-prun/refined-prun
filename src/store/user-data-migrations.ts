/* eslint-disable @typescript-eslint/no-explicit-any */
import { migrateVersionedUserData } from '@src/store/user-data-versioned-migrations';
import removeArrayElement from '@src/utils/remove-array-element';

type Migration = [id: string, migration: (userData: any) => void];
// A checkpoint marks that all migrations before it are applied.
// If a user's data contains a checkpoint ID, preceding individual IDs can be pruned.
// New checkpoints subsume older ones.
type Checkpoint = [id: string];
type MigrationEntry = Migration | Checkpoint;

function isCheckpoint(entry: MigrationEntry): entry is Checkpoint {
  return entry.length === 1;
}

// New migrations should be added to the top of the list.
// The date is for reference only, and it does not affect migration order.
const migrations: MigrationEntry[] = [
  [
    '30.11.2026 Add XIT DISPATCH sort',
    userData => {
      userData.settings.dispatch ??= {};
      // Only fill a missing choice. proximity and burn are both remembered.
      userData.settings.dispatch.sort ??= 'proximity';
    },
  ],
  [
    '28.11.2026 Disable oog-no-loan-fulfill by default',
    userData => {
      if (!userData.settings.disabled.includes('oog-no-loan-fulfill')) {
        userData.settings.disabled.push('oog-no-loan-fulfill');
      }
    },
  ],
  [
    '12.11.2026 Remove contd-upward-search-results',
    userData => {
      removeFeature(userData, 'contd-upward-search-results');
    },
  ],
  [
    '12.11.2026 Remove flt-hide-transponder',
    userData => {
      removeFeature(userData, 'flt-hide-transponder');
    },
  ],
  [
    '25.10.2026 Add cxosExchange setting',
    userData => {
      userData.settings.cxosExchange ??= 'ALL';
    },
  ],
  [
    '06.10.2026 Add route restock times',
    userData => {
      userData.settings.routeSupply.restockedAt = {};
    },
  ],
  [
    '05.10.2026 Add route supply settings',
    userData => {
      userData.settings.routeSupply = { days: 7, red: 2, yellow: 4 };
    },
  ],
  [
    '30.09.2026 Add BURNACT refuel option',
    userData => {
      userData.settings.burn.refuel = true;
    },
  ],
  [
    '29.09.2026 Add XIT BS decimal burn days',
    userData => {
      userData.settings.burn.decimalDays = false;
    },
  ],
  [
    // Supersedes the unreleased global '27.09.2026 Add govburn force CX buy'.
    '28.09.2026 Make govburn force CX buy per planet',
    userData => {
      delete userData.govburn.config.forceCXBuy;
      userData.govburn.config.planetForceCXBuy = {};
    },
  ],
  [
    '26.09.2026 Add SFC shortcut locations with labels',
    userData => {
      userData.settings.sfcShortcuts = [
        { label: 'ANT', destination: 'ANT' },
        { label: 'BEN', destination: 'BEN' },
        { label: 'HRT', destination: 'HRT' },
        { label: 'MOR', destination: 'MOR' },
      ];
    },
  ],
  [
    '27.09.2026 Restore historic FLT unload colors',
    userData => {
      const colors = userData.settings.fltButtonColors;
      if (!colors) {
        userData.settings.fltButtonColors = {
          baseEmpty: '#43a4df',
          baseCargo: '#f7a600',
          cxEmpty: '#43a4df',
          cxCargo: '#f7a600',
        };
        return;
      }
      // The unreleased 26.09.2026 migration wrote light purple/red for bases.
      // That pair was not a player choice, so put blue/orange back slot by slot.
      // A slot holding anything else was chosen by the player and is left alone.
      if (colors.baseEmpty === '#b48ad8') {
        colors.baseEmpty = '#43a4df';
      }
      if (colors.baseCargo === '#e8676b') {
        colors.baseCargo = '#f7a600';
      }
    },
  ],
  [
    '27.09.2026 Remove repair time offset',
    userData => {
      // The repair target plus the red/yellow thresholds replace the time offset,
      // so its control is gone from XIT REP and XIT PLANETS. Nothing reads the
      // stored values any more; drop them, and drop an override left with nothing
      // but an offset in it.
      const repair = userData.settings.repair;
      delete repair.offset;
      const overrides = repair.planetOverrides ?? {};
      for (const naturalId of Object.keys(overrides)) {
        delete overrides[naturalId].offset;
        if (overrides[naturalId].threshold === undefined) {
          delete overrides[naturalId];
        }
      }
    },
  ],
  [
    '26.09.2026 Add FLT button colors',
    userData => {
      userData.settings.fltButtonColors = {
        baseEmpty: '#43a4df',
        baseCargo: '#f7a600',
        cxEmpty: '#43a4df',
        cxCargo: '#f7a600',
      };
    },
  ],
  [
    '26.09.2026 Add repair section thresholds',
    userData => {
      // The stored age threshold is the repair target. Leave it and the per-planet
      // overrides alone so an existing XIT REP value carries over.
      const repair = userData.settings.repair;
      repair.red = 3;
      repair.yellow = 7;
      repair.countdown = false;
    },
  ],
  [
    '20.09.2026 Rename act-dispatch-auto-close',
    userData => {
      renameFeature(userData, 'act-dispatch-auto-close', 'act-auto-close');
    },
  ],
  [
    '19.09.2026 Add per-planet auto SFC',
    userData => {
      userData.settings.planetAutoSfc = {};
    },
  ],
  [
    '18.09.2026 Add per-planet BURNACT CX exchange',
    userData => {
      userData.settings.burn.planetCxExchange = {};
    },
  ],
  [
    '18.09.2026 Disable act-dispatch-auto-close by default',
    userData => {
      if (!userData.settings.disabled.includes('act-dispatch-auto-close')) {
        userData.settings.disabled.push('act-dispatch-auto-close');
      }
    },
  ],
  [
    '15.09.2026 Add CX prices preview setting',
    userData => {
      userData.settings.cxPricesPreview = false;
    },
  ],
  [
    '14.09.2026 Add noBuy all-materials switch',
    userData => {
      userData.settings.noBuyAll = false;
    },
  ],
  [
    '13.09.2026 Add noBuy price-excess thresholds',
    userData => {
      userData.settings.noBuyThresholds = { yellow: 10, red: 20 };
    },
  ],
  [
    '25.08.2026 Add flow price overrides',
    userData => {
      userData.settings.flow = { overrides: {} };
    },
  ],
  [
    '09.08.2026 Add govburn slot picks',
    userData => {
      userData.govburn.config.slots = {};
    },
  ],
  [
    '08.08.2026 Add per-planet pickup ship sizes',
    userData => {
      userData.settings.burn.planetPickup = {};
    },
  ],
  [
    '13.07.2026 Add govburn thresholds',
    userData => {
      userData.govburn.config.red = 3;
      userData.govburn.config.yellow = 7;
    },
  ],
  [
    '13.07.2026 Add govburn resupplyDays',
    userData => {
      userData.govburn.config.resupplyDays = 30;
    },
  ],
  [
    '13.07.2026 Add govburn data',
    userData => {
      userData.govburn = { planets: {}, config: { planets: {} } };
    },
  ],
  [
    '19.06.2026 Remove adm-hide-inactive-buttons',
    userData => {
      removeFeature(userData, 'adm-hide-inactive-buttons');
    },
  ],
  [
    '14.05.2026 Add noBuy setting',
    userData => {
      userData.settings.noBuy = [];
    },
  ],
  [
    '11.05.2026 Rename contribution-maxed',
    userData => {
      renameFeature(userData, 'contribution-maxed', 'cogcu-contribution-maxed');
    },
  ],
  [
    '10.05.2026 Add tab folders',
    userData => {
      userData.tabs.folders = [];
    },
  ],
  [
    '25.04.2026 Add per-planet repair overrides',
    userData => {
      userData.settings.repair.planetOverrides = {};
    },
  ],
  [
    '25.04.2026 Add per-planet resupply overrides',
    userData => {
      userData.settings.burn.planetResupply = {};
    },
  ],
  [
    '23.04.2026 Add cxmOrder setting',
    userData => {
      userData.settings.cxmOrder = ['AI1', 'CI1', 'CI2', 'IC1', 'NC1', 'NC2'];
    },
  ],
  [
    '21.04.2026 Disable oog-burn-inflight-inventory by default',
    userData => {
      if (!userData.settings.disabled.includes('oog-burn-inflight-inventory')) {
        userData.settings.disabled.push('oog-burn-inflight-inventory');
      }
    },
  ],
  ['10.03.2026 Checkpoint'],
  [
    '10.03.2026 Remove funny-rations',
    userData => {
      removeFeature(userData, 'funny-rations');
    },
  ],
  [
    '11.03.2026 Add linkedBuffersPresets',
    userData => {
      userData.linkedBuffersPresets = [];
    },
  ],
  [
    '09.03.2026 Add contextMenuExchange setting',
    userData => {
      userData.settings.contextMenuExchange = 'AI1' as UserData.Exchange;
    },
  ],
  [
    '24.01.2026 Remove cxpc-default-1y',
    userData => {
      removeFeature(userData, 'cxpc-default-1y');
    },
  ],
  [
    '02.02.2026 Add full equity mode',
    userData => {
      userData.fullEquityMode = true;
    },
  ],
  [
    '25.12.2025 Rename features',
    userData => {
      renameFeature(userData, 'custom-item-sorting', 'inv-custom-item-sorting');
      renameFeature(userData, 'item-markers', 'inv-item-markers');
      renameFeature(userData, 'show-space-remaining', 'inv-show-space-remaining');
    },
  ],
  [
    '25.12.2025 Add audio volume',
    userData => {
      userData.settings.audioVolume = 0.4;
    },
  ],
];

function removeFeature(userData: any, feature: string) {
  removeArrayElement(userData.settings.disabled, feature);
}

function renameFeature(userData: any, oldName: string, newName: string) {
  const disabled = userData.settings.disabled;
  const index = disabled.indexOf(oldName);
  if (index !== -1) {
    disabled[index] = newName;
  }
}

export function migrateUserData(userData: any) {
  // The migrations are ordered from newest to oldest, but we want to run them in order.
  const orderedMigrations = migrations.slice().reverse();
  if (userData.version !== undefined) {
    migrateVersionedUserData(userData);
    delete userData.version;
    // After the versioned migration, we should run all the named migrations.
    // Setting the migration list to an empty array will trigger that.
    userData.migrations = [];
  }
  if (userData.migrations === undefined) {
    // The initial user data is already migrated, so just add all migrations to the list.
    userData.migrations = compactIds(
      orderedMigrations,
      orderedMigrations.map(x => x[0]),
    );
    return userData;
  }

  const performed = new Set<string>(userData.migrations);
  for (let i = orderedMigrations.length - 1; i >= 0; i--) {
    const entry = orderedMigrations[i];
    if (isCheckpoint(entry) && performed.has(entry[0])) {
      for (let j = 0; j < i; j++) {
        performed.add(orderedMigrations[j][0]);
      }
      break;
    }
  }

  for (const entry of orderedMigrations) {
    const id = entry[0];
    if (performed.has(id)) {
      continue;
    }
    if (!isCheckpoint(entry)) {
      entry[1](userData);
    }
    performed.add(id);
    userData.migrations.push(id);
  }

  userData.migrations = compactIds(orderedMigrations, userData.migrations);
  return userData;
}

function compactIds(orderedEntries: MigrationEntry[], appliedIds: string[]): string[] {
  const applied = new Set(appliedIds);

  // Find the latest checkpoint where all preceding entries are applied.
  // An applied older checkpoint means everything before it is implicitly applied.
  let latestCheckpointIndex = -1;
  for (let i = orderedEntries.length - 1; i >= 0; i--) {
    const entry = orderedEntries[i];
    if (!isCheckpoint(entry) || !applied.has(entry[0])) {
      continue;
    }
    let complete = true;
    for (let j = i - 1; j >= 0; j--) {
      if (isCheckpoint(orderedEntries[j]) && applied.has(orderedEntries[j][0])) {
        break;
      }
      if (!applied.has(orderedEntries[j][0])) {
        complete = false;
        break;
      }
    }
    if (complete) {
      latestCheckpointIndex = i;
      break;
    }
  }

  if (latestCheckpointIndex === -1) {
    return appliedIds;
  }

  const removable = new Set<string>();
  for (let i = 0; i < latestCheckpointIndex; i++) {
    removable.add(orderedEntries[i][0]);
  }

  const checkpointId = orderedEntries[latestCheckpointIndex][0];
  const result: string[] = [checkpointId];
  for (const id of appliedIds) {
    if (!removable.has(id) && id !== checkpointId) {
      result.push(id);
    }
  }
  return result;
}
