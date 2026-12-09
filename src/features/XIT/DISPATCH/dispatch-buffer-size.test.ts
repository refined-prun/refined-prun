import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { firstBufferRuleSize } from '@src/infrastructure/prun-ui/buffer-rule';
import {
  capDispatchHeight,
  fittedDispatchBodyHeight,
  onScreenBodyCap,
  resolveDispatchAutoSize,
} from './dispatch-buffer-size';

const here = dirname(fileURLToPath(import.meta.url));
const dispatch = readFileSync(join(here, 'DISPATCH.vue'), 'utf8');
const bufferSizes = readFileSync(
  join(here, '../../../infrastructure/prun-ui/buffer-sizes.ts'),
  'utf8',
);

describe('resolveDispatchAutoSize', () => {
  it('keeps a XIT SET Buffers rule, height included, over the content size', () => {
    expect(resolveDispatchAutoSize([640, 420], 1200, 900, 700)).toEqual([640, 420]);
  });

  it('uses the content width and fitted height when no rule matches', () => {
    expect(resolveDispatchAutoSize(undefined, 1200, 840, 1000)).toEqual([1200, 840]);
  });

  it('clamps the auto height to the on-screen cap', () => {
    expect(resolveDispatchAutoSize(undefined, 1200, 900, 640)).toEqual([1200, 640]);
  });

  it('does not clamp a user rule that is taller than the window', () => {
    expect(resolveDispatchAutoSize([640, 2000], 1200, 900, 640)).toEqual([640, 2000]);
  });

  it('falls back to 500 height when the content height could not be measured', () => {
    expect(resolveDispatchAutoSize(undefined, 1200, Number.NaN, 1000)).toEqual([1200, 500]);
  });

  it('clamps the 500 fallback when the window is shorter than that', () => {
    expect(resolveDispatchAutoSize(undefined, 1200, Number.NaN, 400)).toEqual([1200, 400]);
  });

  it('wires the rule and the fitted height into the one-shot size step', () => {
    const watch = dispatch.slice(dispatch.indexOf('const stopWidthWatch'));
    expect(watch.indexOf('matchUserBufferSize(tile.fullCommand)')).toBeGreaterThan(-1);
    expect(watch.indexOf('matchUserBufferSize(tile.fullCommand)')).toBeLessThan(
      watch.indexOf('setBufferSize(tile.id, width, height)'),
    );
    expect(watch).toContain('resolveDispatchAutoSize(');
    expect(watch).toContain('measureDispatchBodyHeight(bodyEl, panes)');
    expect(watch).toContain('onScreenBodyCap(');
    expect(watch).toContain('for (const child of panes.children)');
    const ruleReturn = bufferSizes.indexOf(
      'return firstBufferRuleSize(command, userData.settings.buffers)',
    );
    expect(ruleReturn).toBeGreaterThan(-1);
    expect(ruleReturn).toBeLessThan(bufferSizes.indexOf("commandUpper === 'PLI'"));
  });
});

describe('fittedDispatchBodyHeight', () => {
  it('adds the body chrome outside the scroll slot to the layout height', () => {
    expect(fittedDispatchBodyHeight(500, 460, 800)).toBe(840);
  });

  it('shrinks to the content when the default body is taller than the rows', () => {
    expect(fittedDispatchBodyHeight(500, 460, 200)).toBe(240);
  });

  it('uses descendant overflow when a stretched layout hides the real height', () => {
    expect(fittedDispatchBodyHeight(500, 460, 460, 340)).toBe(840);
  });

  it('still shrinks a short layout when a child reports a stray overflow', () => {
    expect(fittedDispatchBodyHeight(500, 460, 200, 5)).toBe(240);
  });

  it('returns NaN when the body height is missing', () => {
    expect(fittedDispatchBodyHeight(Number.NaN, 460, 800)).toBeNaN();
  });
});

describe('onScreenBodyCap', () => {
  it('leaves room for the title bar below the window top', () => {
    expect(onScreenBodyCap(40, 530, 500, 800)).toBe(722);
  });

  it('treats a window that starts above the viewport as starting at the top', () => {
    expect(onScreenBodyCap(-20, 530, 500, 800)).toBe(762);
  });

  it('returns NaN when the viewport height is missing', () => {
    expect(onScreenBodyCap(0, 530, 500, Number.NaN)).toBeNaN();
  });
});

describe('capDispatchHeight', () => {
  it('keeps the height when the cap is missing or not usable', () => {
    expect(capDispatchHeight(800, undefined)).toBe(800);
    expect(capDispatchHeight(800, Number.NaN)).toBe(800);
    expect(capDispatchHeight(800, 0)).toBe(800);
  });
});

describe('firstBufferRuleSize', () => {
  it('returns the first matching rule, including height', () => {
    expect(
      firstBufferRuleSize('XIT DISPATCH', [
        ['XIT DISPATCH', 640, 420],
        ['DISPATCH', 100, 100],
      ]),
    ).toEqual([640, 420]);
  });

  it('returns undefined when nothing matches', () => {
    expect(firstBufferRuleSize('XIT DISPATCH', [])).toBeUndefined();
  });
});
