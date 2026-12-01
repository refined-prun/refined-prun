import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { configurableValue } from '@src/features/XIT/ACT/shared-types';
import { hqActPackage, hqUpgradeMaterialRecord } from './hq-act-package';

const here = dirname(fileURLToPath(import.meta.url));
const hquc = readFileSync(join(here, 'HQUC.vue'), 'utf8');

const bill = { MCG: 12, TRU: 4 };

describe('hqUpgradeMaterialRecord', () => {
  it('sums the calculator bill and skips rows with no ticker', () => {
    expect(
      hqUpgradeMaterialRecord([
        { material: { ticker: 'MCG' }, amount: 12 },
        { material: { ticker: 'MCG' }, amount: 4 },
        { material: undefined, amount: 9 },
        { material: { ticker: '' }, amount: 3 },
        { material: { ticker: 'TRU' }, amount: 0 },
      ]),
    ).toEqual({ MCG: 16 });
  });
});

describe('hqActPackage', () => {
  it('buys the bill at a chosen exchange, then sends it to the designated base', () => {
    const pkg = hqActPackage({
      from: 4,
      to: 5,
      destination: 'OT-580b',
      materials: bill,
    });

    expect(pkg.global.name).toBe('HQ Upgrade 4-5 to OT-580b');
    expect(pkg.groups).toEqual([
      {
        type: 'Manual',
        name: 'HQ Upgrade',
        planet: 'OT-580b',
        materials: bill,
      },
    ]);
    expect(pkg.actions.map(x => x.type)).toEqual(['CX Buy', 'MTRA']);
    expect(pkg.actions[0]).toEqual({
      type: 'CX Buy',
      name: 'CX Buy',
      group: 'HQ Upgrade',
      exchange: configurableValue,
      useCXInv: true,
      skippable: true,
    });
    expect(pkg.actions[1]).toMatchObject({
      type: 'MTRA',
      origin: configurableValue,
      dest: configurableValue,
      sfcDestination: 'OT-580b',
    });
  });

  it('copies the bill so a later edit of the input does not change the package', () => {
    const materials = { MCG: 12 };
    const pkg = hqActPackage({ from: 1, to: 2, destination: 'OT-580b', materials });
    materials.MCG = 0;
    expect(pkg.groups[0]?.materials).toEqual({ MCG: 12 });
  });

  it('does not suppress the flight that sends the cargo', () => {
    const pkg = hqActPackage({ from: 1, to: 2, destination: 'OT-580b', materials: bill });
    const mtra = pkg.actions.find(x => x.type === 'MTRA');
    expect(mtra?.noSfc).not.toBe(true);
  });

  it('does not subtract base inventory from the calculator bill', () => {
    const pkg = hqActPackage({ from: 1, to: 2, destination: 'OT-580b', materials: bill });
    expect(pkg.groups[0]?.useBaseInv).not.toBe(true);
    expect(pkg.groups[0]?.materials).toEqual(bill);
  });
});

describe('HQUC', () => {
  it('starts HQACT from a button after the player picks a base', () => {
    expect(hquc).toContain('PlanetSelector');
    expect(hquc).toContain('@click="startHqAct"');
    expect(hquc).toMatch(/\n\s*HQACT\n/);
    expect(hquc).toContain("showBuffer('XIT HQACT')");
  });

  it('does not embed the action runner in the calculator tile', () => {
    expect(hquc).not.toContain('ExecuteActionPackage');
  });
});
