// Per-planet CX buy exchange remembered by BURNACT.
// A planet with no stored selection starts on DEFAULT_CX_EXCHANGE.
// The stored map only holds a value that was in the package config.

export const DEFAULT_CX_EXCHANGE = 'AI1';

export function savedPlanetCxExchange(
  map: Record<string, string> | undefined,
  planetId: string | undefined,
): string | undefined {
  if (planetId === undefined) {
    return undefined;
  }
  return map?.[planetId];
}

export function initialPlanetCxExchange(
  map: Record<string, string> | undefined,
  planetId: string | undefined,
): string {
  return savedPlanetCxExchange(map, planetId) ?? DEFAULT_CX_EXCHANGE;
}

export function rememberPlanetCxExchange(
  map: Record<string, string>,
  planetId: string,
  exchange: string | undefined,
): void {
  if (exchange === undefined || exchange === '') {
    return;
  }
  map[planetId] = exchange;
}
