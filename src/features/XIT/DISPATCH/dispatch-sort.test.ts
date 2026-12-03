import { describe, expect, it } from 'vitest';
import { type SortableBase } from '@src/features/XIT/BS/base-sort';
import {
  DEFAULT_DISPATCH_SORT,
  resolveDispatchSort,
  sortDispatchBases,
  type DispatchSortKey,
} from './dispatch-sort';

function base(partial: Partial<SortableBase> & Pick<SortableBase, 'naturalId'>): SortableBase {
  return {
    days: 10,
    repairDays: 20,
    repairTarget: 60,
    ...partial,
  };
}

function compareNames(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function order(entries: SortableBase[], key: DispatchSortKey) {
  return sortDispatchBases(entries, key, compareNames).map(x => x.naturalId);
}

// Comfortable burn, repair one day from the target.
const repairUrgent = base({ naturalId: 'AA-001a', days: 20, repairDays: 59 });
// Low burn days, buildings far from the repair target.
const burnUrgent = base({ naturalId: 'ZZ-999z', days: 5, repairDays: 10 });

describe('resolveDispatchSort', () => {
  it('opens on DYNAMIC when nothing is saved', () => {
    expect(DEFAULT_DISPATCH_SORT).toBe('proximity');
    expect(resolveDispatchSort(undefined)).toBe('proximity');
    expect(resolveDispatchSort(null)).toBe('proximity');
  });

  it('keeps an explicit switch back to DYNAMIC', () => {
    expect(resolveDispatchSort('proximity')).toBe('proximity');
  });

  it('keeps a chosen burn sort', () => {
    expect(resolveDispatchSort('burn')).toBe('burn');
  });

  it('ignores a sort DISPATCH does not offer', () => {
    expect(resolveDispatchSort('repair')).toBe('proximity');
    expect(resolveDispatchSort('')).toBe('proximity');
  });
});

describe('sortDispatchBases', () => {
  const pair = [repairUrgent, burnUrgent];

  it('uses the BS DYNAMIC rank, not raw burn days', () => {
    expect(order(pair, 'proximity')).toEqual(['AA-001a', 'ZZ-999z']);
    expect(order(pair, 'proximity')).not.toEqual(order(pair, 'burn'));
  });

  it('keeps the existing burn order, fewest days first', () => {
    expect(order(pair, 'burn')).toEqual(['ZZ-999z', 'AA-001a']);
  });

  it('keeps an en-route base with repairs due in DYNAMIC rank', () => {
    const enRouteDue = base({
      naturalId: 'EN-001a',
      days: 20,
      repairDays: 60,
      enRoute: true,
    });
    const comfortable = base({ naturalId: 'OF-001a', days: 20, repairDays: 10 });
    expect(order([comfortable, enRouteDue], 'proximity')).toEqual(['EN-001a', 'OF-001a']);
  });

  it('still sinks an en-route base on the burn sort', () => {
    const enRoute = base({ naturalId: 'EN-001a', days: 1, enRoute: true });
    const later = base({ naturalId: 'OF-001a', days: 5 });
    expect(order([enRoute, later], 'burn')).toEqual(['OF-001a', 'EN-001a']);
  });
});
