import { describe, expect, it } from 'vitest';
import { ETA_ROW_PADDING, SFC_PANE_MIN_WIDTH, sfcCompanionFit } from './shpi-sfc-companion-layout';

describe('sfcCompanionFit', () => {
  it('keeps the SHPI width and grows a narrow window to the SFC minimum', () => {
    const layout = sfcCompanionFit({
      shpiWidth: 438,
      currentWidth: 900,
      currentHeight: 540,
      sfcPaneWidth: 400,
      columnShortfall: 0,
    });
    expect(layout.shpiWidth).toBe(438);
    expect(layout.sfcWidth).toBe(SFC_PANE_MIN_WIDTH);
    expect(layout.width).toBe(438 + SFC_PANE_MIN_WIDTH);
    expect(layout.width).toBeGreaterThan(900);
  });

  it('grows a tight window by the column shortfall', () => {
    const layout = sfcCompanionFit({
      shpiWidth: 438,
      currentWidth: 1013,
      currentHeight: 540,
      sfcPaneWidth: 551,
      columnShortfall: 80,
    });
    expect(layout.shpiWidth).toBe(438);
    expect(layout.sfcWidth).toBe(551 + 80);
    expect(layout.width).toBe(438 + 551 + 80);
  });

  it('adds column shortfall and does not shrink a wider window', () => {
    const layout = sfcCompanionFit({
      shpiWidth: 438,
      currentWidth: 1600,
      currentHeight: 540,
      sfcPaneWidth: 551,
      columnShortfall: 80,
    });
    expect(layout.shpiWidth).toBe(438);
    expect(layout.width).toBe(1600);
    expect(layout.sfcWidth).toBe(1600 - 438);
  });

  it('grows height only through the ETA row, not the route steps below it', () => {
    const layout = sfcCompanionFit({
      shpiWidth: 438,
      currentWidth: 1200,
      currentHeight: 540,
      sfcPaneWidth: 563,
      columnShortfall: 0,
      etaHidden: 40,
      routeStepsHidden: 300,
    });
    expect(layout.height).toBe(540 + 40 + ETA_ROW_PADDING);
    expect(layout.height).toBeLessThan(540 + 300);
  });

  it('does not pad or grow when the ETA row is already in view', () => {
    const layout = sfcCompanionFit({
      shpiWidth: 438,
      currentWidth: 1200,
      currentHeight: 540,
      sfcPaneWidth: 563,
      columnShortfall: 0,
      etaHidden: 0,
      routeStepsHidden: 400,
    });
    expect(layout.height).toBe(540);
  });

  it('leaves height unchanged until the ETA row exists', () => {
    const layout = sfcCompanionFit({
      shpiWidth: 438,
      currentWidth: 1200,
      currentHeight: 540,
      sfcPaneWidth: 563,
      columnShortfall: 0,
      routeStepsHidden: 200,
    });
    expect(layout.height).toBe(540);
  });

  it('treats NaN measurements as zero and still applies the SFC minimum', () => {
    const layout = sfcCompanionFit({
      shpiWidth: Number.NaN,
      currentWidth: Number.NaN,
      currentHeight: Number.NaN,
      sfcPaneWidth: Number.NaN,
      columnShortfall: Number.NaN,
    });
    expect(layout.shpiWidth).toBe(0);
    expect(layout.sfcWidth).toBe(SFC_PANE_MIN_WIDTH);
    expect(layout.width).toBe(SFC_PANE_MIN_WIDTH);
    expect(layout.height).toBe(0);
  });
});
