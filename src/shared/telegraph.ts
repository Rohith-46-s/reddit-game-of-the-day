export const DEFAULT_TELEGRAPH_LEAD_SECONDS = 2.5;

/**
 * Pure helper computing lead distance in metres before a hazard for a 2.5-second telegraph window.
 */
export function computeTelegraphLeadMeters(
  speedMps: number,
  leadSeconds: number = DEFAULT_TELEGRAPH_LEAD_SECONDS,
): number {
  const safeSpeed = Number.isFinite(speedMps) ? Math.max(0, speedMps) : 0;
  const safeLead = Number.isFinite(leadSeconds) ? Math.max(0, leadSeconds) : 0;
  return safeSpeed * safeLead;
}

/**
 * Pure function returning the track distance (in metres) where a telegraph ground marker
 * should appear ahead of a hazard at `hazardDistanceMeters`.
 */
export function computeTelegraphMarkerDistance(
  hazardDistanceMeters: number,
  speedMps: number,
  leadSeconds: number = DEFAULT_TELEGRAPH_LEAD_SECONDS,
): number {
  const safeHazardDist = Number.isFinite(hazardDistanceMeters) ? Math.max(0, hazardDistanceMeters) : 0;
  return Math.max(0, safeHazardDist - computeTelegraphLeadMeters(speedMps, leadSeconds));
}

/**
 * Returns true when the player is within the active telegraph window (`[0, speed * leadSeconds]` m ahead).
 */
export function isWithinTelegraphWindow(
  playerDistanceMeters: number,
  hazardDistanceMeters: number,
  speedMps: number,
  leadSeconds: number = DEFAULT_TELEGRAPH_LEAD_SECONDS,
): boolean {
  const delta = hazardDistanceMeters - playerDistanceMeters;
  if (delta <= -0.25) return false;
  return delta <= computeTelegraphLeadMeters(speedMps, leadSeconds);
}
