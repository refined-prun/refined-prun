// Parse storage payload into inventory name (not MTRA inventory name)
import { sitesStore } from '@src/infrastructure/prun-api/data/sites';
import {
  getEntityNameFromAddress,
  getLocationLineFromAddress,
  isSameAddress,
} from '@src/infrastructure/prun-api/data/addresses';
import { warehousesStore } from '@src/infrastructure/prun-api/data/warehouses';
import { storagesStore } from '@src/infrastructure/prun-api/data/storage';
import { shipsStore } from '@src/infrastructure/prun-api/data/ships';
import { getBaseStore } from '@src/core/store-id';
import { getPlanetName } from '@src/core/planet-name';

export function serializeStorage(storage: PrunApi.Store) {
  const getShipName = () => shipsStore.getByStoreId(storage.id)?.name;
  switch (storage.type) {
    case 'STL_FUEL_STORE':
      return getShipName() + ' STL Store';
    case 'FTL_FUEL_STORE':
      return getShipName() + ' FTL Store';
    case 'SHIP_STORE':
      return getShipName() + ' Cargo';
    case 'STORE': {
      const site = sitesStore.getById(storage.addressableId);
      return getEntityNameFromAddress(site?.address) + ' Base';
    }
    case 'WAREHOUSE_STORE': {
      const warehouse = warehousesStore.getById(storage.addressableId);
      return getEntityNameFromAddress(warehouse?.address) + ' Warehouse';
    }
  }

  return 'Error, unable to serialize';
}

// A stop is the base on a planet, or the warehouse at a station where the player has no base.
export function serializeStop(stop: string) {
  if (sitesStore.getByPlanetNaturalIdOrName(stop)) {
    return getPlanetName(stop) + ' Base';
  }
  const warehouse = warehousesStore.getByEntityNaturalIdOrName(stop);
  const store = storagesStore
    .getByAddressableId(warehouse?.warehouseId)
    ?.find(x => x.type === 'WAREHOUSE_STORE');
  return store ? serializeStorage(store) : getPlanetName(stop) + ' Base';
}

export function deserializeStorage(serializedName: string | undefined) {
  if (!serializedName) {
    return undefined;
  }
  let name: string | undefined;
  name = extractName(serializedName, 'Base');
  if (name) {
    return getBaseStore(name);
  }
  name = extractName(serializedName, 'Warehouse');
  if (name) {
    const warehouse = warehousesStore.getByEntityNaturalIdOrName(name);
    return storagesStore
      .getByAddressableId(warehouse?.warehouseId)
      ?.find(x => x.type === 'WAREHOUSE_STORE');
  }
  name = extractName(serializedName, 'Cargo');
  if (name) {
    return storagesStore.getById(shipsStore.getByName(name)?.idShipStore);
  }
  name = extractName(serializedName, 'FTL Store');
  if (name) {
    return storagesStore.getById(shipsStore.getByName(name)?.idFtlFuelStore);
  }
  name = extractName(serializedName, 'STL Store');
  if (name) {
    return storagesStore.getById(shipsStore.getByName(name)?.idStlFuelStore);
  }

  return undefined;
}

function extractName(name: string, suffix: string) {
  return name.endsWith(suffix) ? name.replace(' ' + suffix, '') : undefined;
}

// Sort storages into an order based on type
export function storageSort(a: PrunApi.Store, b: PrunApi.Store) {
  const storagePriorityMap = {
    FTL_FUEL_STORE: 5,
    STL_FUEL_STORE: 4,
    SHIP_STORE: 3,
    STORE: 1,
    WAREHOUSE_STORE: 2,
  };
  const priorityA = isCXWarehouse(a) ? 0 : (storagePriorityMap[a.type] ?? 6);
  const priorityB = isCXWarehouse(b) ? 0 : (storagePriorityMap[b.type] ?? 6);
  if (priorityA !== priorityB) {
    return priorityA - priorityB;
  }

  return serializeStorage(a).localeCompare(serializeStorage(b));
}

export function isCXWarehouse(storage: PrunApi.Store) {
  if (storage.type !== 'WAREHOUSE_STORE') {
    return false;
  }

  const warehouse = warehousesStore.getById(storage.addressableId);
  const location = getLocationLineFromAddress(warehouse?.address);
  return location?.type === 'STATION';
}

export function atSameLocation(storageA: PrunApi.Store, storageB: PrunApi.Store) {
  if (storageA === storageB) {
    return false;
  }

  const addressA = getStoreAddress(storageA);
  const addressB = getStoreAddress(storageB);

  return isSameAddress(addressA, addressB);
}

function getStoreAddress(store: PrunApi.Store) {
  switch (store.type) {
    case 'STORE': {
      const site = sitesStore.getById(store.addressableId);
      return site?.address;
    }
    case 'WAREHOUSE_STORE': {
      const warehouse = warehousesStore.getById(store.addressableId);
      return warehouse?.address;
    }
    case 'SHIP_STORE':
    case 'STL_FUEL_STORE':
    case 'FTL_FUEL_STORE': {
      const ship = shipsStore.getById(store.addressableId);
      return ship?.address;
    }
    default:
      return undefined;
  }
}
