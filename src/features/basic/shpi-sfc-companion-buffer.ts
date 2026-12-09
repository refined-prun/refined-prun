import {
  canOpenCompanion,
  openCompanionBuffer,
  resizeSplitWindow,
  splitBaseHeight,
  splitOwnerId,
} from '@src/infrastructure/prun-ui/companion-buffer';
import { matchBufferSize } from '@src/infrastructure/prun-ui/buffer-sizes';
import { sfcCompanionCommand } from '@src/features/basic/shpi-sfc-companion-command';
import { sfcCompanionFit } from '@src/features/basic/shpi-sfc-companion-layout';

const SFC_HEIGHT_SCALE = 1.8;

function onTileReady(tile: PrunTile) {
  subscribe($$(tile.frame, C.ContextControls.item), item => {
    item.addEventListener(
      'click',
      (e: MouseEvent) => {
        const cmd = _$(item, C.ContextControls.cmd)?.textContent;
        const command = sfcCompanionCommand(e, cmd, tile.parameter);
        if (command === undefined || !canOpenCompanion(tile)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        // SFC lists many flights; give it 1.8x the SHPI window height (1.5x, then another 20%) and a
        // 25% wider pane. The SHPI pane keeps its width. The SFC tile then fits columns and the ETA row.
        void openCompanionBuffer(tile, command, {
          heightScale: SFC_HEIGHT_SCALE,
          companionWidthScale: 1.25,
        });
      },
      true,
    );
  });
}

function onSfcCompanionReady(tile: PrunTile) {
  if (!tile.container.classList.contains(C.Node.child) || !isShpiCompanion(tile)) {
    return;
  }

  void fitShpiSfcCompanion(tile);
  subscribe($$(tile.anchor, C.MissionPlan.table), () => {
    void fitShpiSfcCompanion(tile);
  });
  subscribe($$(tile.anchor, C.MissionPlan.stats), () => {
    void fitShpiSfcCompanion(tile);
  });
  subscribe($$(tile.anchor, C.ActionConfirmationOverlay.container), () => {
    scrollCompanionToTop(tile);
  });

  tile.frame.addEventListener(
    'click',
    (e: MouseEvent) => {
      if (!isStartButton(e.target)) {
        return;
      }
      scrollCompanionToTop(tile);
    },
    true,
  );
}

function isShpiCompanion(tile: PrunTile) {
  const node = tile.container.parentElement;
  if (node === null) {
    return false;
  }
  const sibling = _$$(node, C.Node.child).find(x => x !== tile.container);
  if (sibling === undefined) {
    return false;
  }
  const command = _$(sibling, C.TileFrame.cmd)?.textContent?.trim().toUpperCase();
  return command?.startsWith('SHPI') === true;
}

function isStartButton(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const label = L.ShipFlightControl.button.startFlight();
  if (label === undefined) {
    return false;
  }
  const button = target.closest(`.${C.Button.btn}`);
  return button?.textContent?.trim() === label.trim();
}

function scrollCompanionToTop(tile: PrunTile) {
  const scroll = _$(tile.anchor, C.ScrollView.view) as HTMLElement | undefined;
  if (scroll === undefined) {
    return;
  }
  scroll.scrollTop = 0;
}

async function fitShpiSfcCompanion(tile: PrunTile, pass = 0) {
  const windowEl = tile.frame.closest(`.${C.Window.window}`);
  const ownerId = splitOwnerId(windowEl);
  if (windowEl === null || ownerId === undefined) {
    return;
  }

  const body = _$(windowEl, C.Window.body) as HTMLElement | undefined;
  if (body === undefined) {
    return;
  }

  const sibling = siblingPane(tile);
  if (sibling === undefined) {
    return;
  }

  const layout = sfcCompanionFit({
    shpiWidth: sibling.getBoundingClientRect().width,
    currentWidth: parsePx(body.style.width),
    currentHeight: Math.max(parsePx(body.style.height), openHeight(tile, windowEl)),
    sfcPaneWidth: tile.container.getBoundingClientRect().width,
    columnShortfall: measureColumnShortfall(tile),
    etaHidden: etaHidden(tile),
  });
  if (
    Math.abs(layout.width - parsePx(body.style.width)) < 1 &&
    Math.abs(layout.height - parsePx(body.style.height)) < 1
  ) {
    return;
  }
  await resizeSplitWindow(ownerId, layout.shpiWidth, layout.sfcWidth, layout.height);
  // The first pass sizes from a narrow pane, whose scrollbar eats width the
  // measurement cannot see. One more pass clears that leftover.
  if (pass === 0) {
    await fitShpiSfcCompanion(tile, 1);
  }
}

// When SFC replaces another companion (INV, WAR), the window still has that
// companion's height. Give it what a fresh SHPI -> SFC open would.
function openHeight(tile: PrunTile, windowEl: Element) {
  const base = splitBaseHeight(windowEl);
  if (base === undefined) {
    return 0;
  }
  const sfcHeight = matchBufferSize(tile.fullCommand)?.[1] ?? 0;
  return Math.round(Math.max(base, sfcHeight) * SFC_HEIGHT_SCALE);
}

function siblingPane(tile: PrunTile) {
  const node = tile.container.parentElement;
  if (node === null) {
    return undefined;
  }
  return _$$(node, C.Node.child).find(x => x !== tile.container);
}

function etaHidden(tile: PrunTile) {
  const stats = _$(tile.anchor, C.MissionPlan.stats) as HTMLElement | undefined;
  const scroll = _$(tile.anchor, C.ScrollView.view) as HTMLElement | undefined;
  if (stats === undefined || scroll === undefined) {
    return undefined;
  }
  return stats.getBoundingClientRect().bottom - scroll.getBoundingClientRect().bottom;
}

function measureColumnShortfall(tile: PrunTile) {
  const table = _$(tile.anchor, C.MissionPlan.table) as HTMLElement | undefined;
  if (table === undefined) {
    return 0;
  }
  // `_$` takes one tag or class, not a descendant selector.
  const header = headerRow(table);
  const rows = _$$(table, 'tr');
  if (header === undefined || rows.length === 0) {
    return 0;
  }
  // Clear a previous pin first. Measuring through it makes each pass wider.
  // nowrap scrollWidth is the unwrapped content. A width:100% table will not
  // give a summed shortfall back to the wrapped column, so pin each column.
  const cells: { cell: HTMLElement; whiteSpace: string; minWidth: string; boxSizing: string }[] =
    [];
  for (const row of rows) {
    for (let i = 0; i < row.children.length; i++) {
      const cell = row.children[i] as HTMLElement;
      cells.push({
        cell,
        whiteSpace: cell.style.whiteSpace,
        minWidth: cell.style.minWidth,
        boxSizing: cell.style.boxSizing,
      });
      cell.style.whiteSpace = 'nowrap';
      cell.style.minWidth = '';
    }
  }
  const wanted: number[] = [];
  for (const row of rows) {
    for (let i = 0; i < row.children.length; i++) {
      const cell = row.children[i] as HTMLElement;
      wanted[i] = Math.max(wanted[i] ?? 0, cell.scrollWidth);
    }
  }
  for (const entry of cells) {
    entry.cell.style.whiteSpace = entry.whiteSpace;
    entry.cell.style.minWidth = entry.minWidth;
    entry.cell.style.boxSizing = entry.boxSizing;
  }
  for (let i = 0; i < wanted.length; i++) {
    const width = wanted[i];
    if (width === undefined) {
      continue;
    }
    for (const row of rows) {
      const cell = row.children[i] as HTMLElement | undefined;
      if (cell === undefined) {
        continue;
      }
      cell.style.boxSizing = 'border-box';
      cell.style.minWidth = `${width}px`;
    }
  }
  // The table grows to its own content, so its scrollWidth matches its
  // clientWidth even while the pane clips it. Measure past the scroller.
  return paneOverflow(tile, table);
}

function paneOverflow(tile: PrunTile, table: HTMLElement) {
  const host = scrollingHost(tile, table);
  const edge = table.getBoundingClientRect().right - host.getBoundingClientRect().right;
  const scrolled = host.scrollWidth - host.clientWidth;
  const overflow = Math.max(edge, scrolled, table.getBoundingClientRect().width - host.clientWidth);
  if (overflow < 1) {
    return 0;
  }
  return Math.ceil(overflow) + 16;
}

function scrollingHost(tile: PrunTile, table: HTMLElement) {
  const scroll = _$(tile.anchor, C.ScrollView.view) as HTMLElement | undefined;
  let node = table.parentElement;
  while (node !== null && node !== tile.container.parentElement) {
    if (node.scrollWidth - node.clientWidth >= 1) {
      return node;
    }
    node = node.parentElement;
  }
  return scroll ?? tile.container;
}

function headerRow(table: HTMLElement) {
  const thead = _$(table, 'thead');
  if (thead !== undefined) {
    return _$(thead, 'tr');
  }
  return _$$(table, 'tr').find(x => x.children[0]?.tagName === 'TH');
}

function parsePx(value: string) {
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function init() {
  tiles.observe('SHPI', onTileReady);
  tiles.observe('SFC', onSfcCompanionReady);
}

features.add(import.meta.url, init, 'SHPI: Shift-click SFC to open it in a companion buffer.');
