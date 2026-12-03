import { compareBases, type SortableBase } from '@src/features/XIT/BS/base-sort';

// Proximity is the XIT BS DYNAMIC sort. Burn is the order DISPATCH already used.
export type DispatchSortKey = 'proximity' | 'burn';

export const DEFAULT_DISPATCH_SORT: DispatchSortKey = 'proximity';

// Absence is "never chosen" and opens on DYNAMIC. An explicit proximity is a
// remembered switch back to DYNAMIC, so callers must store that value too.
export function resolveDispatchSort(stored: unknown): DispatchSortKey {
  if (stored === 'burn' || stored === 'proximity') {
    return stored;
  }
  return DEFAULT_DISPATCH_SORT;
}

// Ascending only. DISPATCH has no direction control; fewer days ranks first,
// matching the burn order this sort replaces.
export function sortDispatchBases(
  entries: readonly SortableBase[],
  key: DispatchSortKey,
  compareNames: (left: string, right: string) => number,
) {
  return [...entries].sort((a, b) => compareBases(a, b, key, 'asc', compareNames));
}
