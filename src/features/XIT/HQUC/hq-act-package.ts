import { configurableValue } from '@src/features/XIT/ACT/shared-types';

const groupName = 'HQ Upgrade';

export interface HqUpgradeAmount {
  material?: { ticker?: string };
  amount: number;
}

// The calculator bill, as a Manual group map. Tickers the material store has
// not loaded yet are left out; the table cannot render those rows either.
export function hqUpgradeMaterialRecord(
  amounts: readonly HqUpgradeAmount[],
): Record<string, number> {
  const materials: Record<string, number> = {};
  for (const entry of amounts) {
    const ticker = entry.material?.ticker;
    if (ticker === undefined || ticker === '' || entry.amount <= 0) {
      continue;
    }
    materials[ticker] = (materials[ticker] ?? 0) + entry.amount;
  }
  return materials;
}

export function hqActPackage(args: {
  from: number;
  to: number;
  destination: string;
  materials: Record<string, number>;
}): UserData.ActionPackageData {
  return {
    global: { name: `HQ Upgrade ${args.from}-${args.to} to ${args.destination}` },
    groups: [
      {
        type: 'Manual',
        name: groupName,
        planet: args.destination,
        materials: { ...args.materials },
      },
    ],
    actions: [
      {
        type: 'CX Buy',
        name: 'CX Buy',
        group: groupName,
        exchange: configurableValue,
        useCXInv: true,
        skippable: true,
      },
      {
        // NoSfc stays unset. MTRA only moves cargo at the exchange; OPEN_SFC is
        // what sends the loaded ship to the designated base.
        type: 'MTRA',
        name: 'MTRA',
        group: groupName,
        origin: configurableValue,
        dest: configurableValue,
        sfcDestination: args.destination,
      },
    ],
  };
}
