// Registered default when the body height has not been written yet.
export const DISPATCH_FALLBACK_HEIGHT = 500;
// Keeps the resized window's bottom edge inside the viewport.
export const DISPATCH_VIEWPORT_MARGIN = 8;

export function resolveDispatchAutoSize(
  userRule: readonly [number, number] | undefined,
  contentWidth: number,
  contentHeight: number,
  maxHeight?: number,
): [number, number] {
  // A XIT SET Buffers rule is the size, height included. Do not clamp it:
  // an explicit player size is left alone, even when it is taller than the window.
  if (userRule !== undefined) {
    return [userRule[0], userRule[1]];
  }
  const height = Number.isFinite(contentHeight) ? contentHeight : DISPATCH_FALLBACK_HEIGHT;
  return [contentWidth, capDispatchHeight(height, maxHeight)];
}

export function capDispatchHeight(height: number, maxHeight: number | undefined): number {
  if (maxHeight === undefined || !Number.isFinite(maxHeight) || maxHeight <= 0) {
    return height;
  }
  return Math.min(height, maxHeight);
}

// Body height that still leaves the window fully on screen, given where it
// already sits. Does not move the window: there is no position message, and a
// style.top write snaps back on the next drag.
export function onScreenBodyCap(
  windowTop: number,
  windowHeight: number,
  bodyHeight: number,
  viewportHeight: number,
  margin = DISPATCH_VIEWPORT_MARGIN,
): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return Number.NaN;
  }
  const outside = Math.max(0, finite(windowHeight) - finite(bodyHeight));
  const top = Math.max(0, finite(windowTop));
  return Math.floor(viewportHeight - top - outside - margin);
}

// Body height that fits the tile header, controls and every row. `slotHeight`
// is the ScrollView's visible height; `contentHeight` is the layout's natural
// height. When a height:100% ancestor has stretched the layout, `contentHeight`
// equals the slot and `descendantOverflow` is the real growth.
export function fittedDispatchBodyHeight(
  bodyHeight: number,
  slotHeight: number,
  contentHeight: number,
  descendantOverflow = 0,
): number {
  if (!Number.isFinite(bodyHeight)) {
    return Number.NaN;
  }
  const overflow = Math.max(0, finite(descendantOverflow));
  if (!Number.isFinite(contentHeight) || !Number.isFinite(slotHeight)) {
    return bodyHeight + overflow;
  }
  // Equal to the slot means a height:100% ancestor stretched the layout, so
  // the overflow is the real growth. A shorter layout is already the content.
  if (overflow > 0 && Math.abs(contentHeight - slotHeight) <= 1) {
    return Math.ceil(bodyHeight + overflow);
  }
  return Math.ceil(contentHeight + (bodyHeight - slotHeight));
}

function finite(n: number) {
  return Number.isFinite(n) ? n : 0;
}
