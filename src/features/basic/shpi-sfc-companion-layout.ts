// JAC-157: the SFC pane is 25% wider than the 450px fallback companion width.
// The SHPI pane keeps its own width. Height grows only through the ETA summary.
export const SFC_PANE_MIN_WIDTH = 563;
export const ETA_ROW_PADDING = 8;

export interface SfcCompanionFit {
  shpiWidth: number;
  currentWidth: number;
  currentHeight: number;
  sfcPaneWidth: number;
  columnShortfall: number;
  // Pixels of the ETA summary still below the visible pane. Undefined when
  // that row is not mounted yet.
  etaHidden?: number;
  // Route steps sit below the summary. Ignored: the window must not grow for them.
  routeStepsHidden?: number;
}

export function sfcCompanionFit(input: SfcCompanionFit) {
  const shpiWidth = finiteOrZero(input.shpiWidth);
  const sfcPaneWidth = finiteOrZero(input.sfcPaneWidth);
  const shortfall = Math.max(0, finiteOrZero(input.columnShortfall));
  const sfcWidthNeed = Math.max(sfcPaneWidth, sfcPaneWidth + shortfall, SFC_PANE_MIN_WIDTH);
  const width = Math.max(finiteOrZero(input.currentWidth), shpiWidth + sfcWidthNeed);
  const currentHeight = finiteOrZero(input.currentHeight);
  const height =
    input.etaHidden === undefined
      ? currentHeight
      : currentHeight +
        Math.max(0, finiteOrZero(input.etaHidden)) +
        (input.etaHidden > 0 ? ETA_ROW_PADDING : 0);
  return {
    shpiWidth: Math.round(shpiWidth),
    sfcWidth: Math.round(width - shpiWidth),
    width: Math.round(width),
    height: Math.round(height),
  };
}

function finiteOrZero(n: number) {
  return Number.isFinite(n) ? n : 0;
}
