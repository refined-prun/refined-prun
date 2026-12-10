import {
  gameRouteMissing,
  matchingRtLeaf,
  routeRowIndices,
  rtPresence,
} from '@src/features/XIT/ROUTE/route-delete';
import { shipRoutesStore } from '@src/infrastructure/prun-api/data/ship-routes';
import { showBuffer } from '@src/infrastructure/prun-ui/buffers';
import { closePrunWindow } from '@src/infrastructure/prun-ui/utils/close-prun-window';
import { waitFor } from '@src/utils/wait-for';

export type SavedGameRoute =
  | { kind: 'found'; rtId: string }
  | { kind: 'missing' }
  | { kind: 'unknown' };

const VIEW_WAIT_MS = 8000;

// A ship already on the route is enough. Otherwise only RT <id> can say, and a
// missing reading counts only after the RT list has rendered.
export async function savedGameRoute(rtId: string): Promise<SavedGameRoute> {
  const running = executionId(rtId);
  if (running !== undefined) {
    return { kind: 'found', rtId: running };
  }
  const command = `RT ${rtId.trim()}`;
  const hadView = undocked(command);
  let viewWindow: HTMLElement | undefined;
  try {
    viewWindow = await showBuffer(command);
  } catch {
    return { kind: 'unknown' };
  }
  const view = await waitForTile(command);
  if (view === undefined) {
    closeOpened(hadView, viewWindow);
    return { kind: 'unknown' };
  }
  await waitFor(() => viewSettled(view, rtId), VIEW_WAIT_MS);
  const leaves = leafTexts(view.anchor);
  const frameText = view.frame.textContent ?? '';
  const shown = matchingRtLeaf(leaves, rtId);
  if (shown !== undefined && !gameRouteMissing(frameText)) {
    closeOpened(hadView, viewWindow);
    return { kind: 'found', rtId: shown };
  }
  if (!gameRouteMissing(frameText)) {
    closeOpened(hadView, viewWindow);
    return { kind: 'unknown' };
  }
  closeOpened(hadView, viewWindow);
  const hadList = undocked('RT');
  let listWindow: HTMLElement | undefined;
  try {
    listWindow = await showBuffer('RT');
  } catch {
    return { kind: 'unknown' };
  }
  const list = await waitForTile('RT');
  if (list === undefined) {
    closeOpened(hadList, listWindow);
    return { kind: 'unknown' };
  }
  const listed = await waitFor(() => listShown(list.anchor), VIEW_WAIT_MS);
  const showsId = listed && listShowsId(list.anchor, rtId);
  closeOpened(hadList, listWindow);
  const presence = rtPresence({
    frameText,
    leaves,
    rtId,
    listReady: listed,
    listShowsId: showsId,
  });
  return presence === 'missing' ? { kind: 'missing' } : { kind: 'unknown' };
}

function executionId(rtId: string) {
  const wanted = rtId.trim().toUpperCase();
  return shipRoutesStore.all.value.find(
    execution => execution.route.naturalId.trim().toUpperCase() === wanted,
  )?.route.naturalId;
}

function undocked(command: string) {
  return tiles.find(command, true).some(tile => !tile.docked);
}

async function waitForTile(command: string) {
  let found: PrunTile | undefined;
  await waitFor(() => {
    found = tiles.find(command, true).find(tile => !tile.docked);
    return found !== undefined;
  }, VIEW_WAIT_MS);
  return found;
}

function viewSettled(view: PrunTile, rtId: string) {
  return (
    gameRouteMissing(view.frame.textContent ?? '') ||
    matchingRtLeaf(leafTexts(view.anchor), rtId) !== undefined
  );
}

function leafTexts(anchor: Element) {
  return Array.from(anchor.querySelectorAll('*'))
    .filter(el => el.children.length === 0)
    .map(el => (el.textContent ?? '').trim())
    .filter(text => text.length > 0);
}

function listShown(anchor: Element) {
  const heads = Array.from(anchor.querySelectorAll('th'), th => (th.textContent ?? '').trim());
  return heads.includes('Waypoints') && heads.includes('Created');
}

function listShowsId(anchor: Element, rtId: string) {
  const rows = Array.from(anchor.querySelectorAll('tbody tr'), row =>
    Array.from(row.querySelectorAll('td'), td => (td.textContent ?? '').trim()),
  );
  return routeRowIndices(rows, rtId, rtId).length > 0;
}

function closeOpened(alreadyOpen: boolean, window: HTMLElement | undefined) {
  if (alreadyOpen || window === undefined) {
    return;
  }
  try {
    closePrunWindow(window);
  } catch {
    // The close button can be missing while the window is still opening.
  }
}
