import type { FleetInstance, FleetLogs } from '@/services/api/fleet';

/** The view of the connected proxy alone, as it was before fleet views existed. */
export const LOCAL_SCOPE = 'local';
/** Every instance together. */
export const ALL_SCOPE = 'all';

/** A heartbeat this many intervals late means the instance has stopped reporting. */
const MISSED_HEARTBEATS = 3;

export type FleetStatus = 'ok' | 'degraded' | 'stale';

export function instanceStatus(instance: FleetInstance, now: number): FleetStatus {
  const heartbeat = instance.heartbeat ? Date.parse(instance.heartbeat) : Number.NaN;
  // The instance answering the request is running by definition, whatever its last record says.
  const late =
    instance.source !== 'live' &&
    (Number.isNaN(heartbeat) ||
      (instance.heartbeatEverySeconds > 0 &&
        now - heartbeat > instance.heartbeatEverySeconds * MISSED_HEARTBEATS * 1000));
  if (late) return 'stale';
  return instance.catalogsDegraded ? 'degraded' : 'ok';
}

/** A saved scope naming an instance that has gone falls back to the local view. */
export function resolveScope(scope: string, instances: FleetInstance[]): string {
  if (scope === LOCAL_SCOPE || instances.length === 0) return LOCAL_SCOPE;
  if (scope === ALL_SCOPE) return ALL_SCOPE;
  return instances.some((instance) => instance.host === scope) ? scope : LOCAL_SCOPE;
}

/** The most requests made for one screenful, so a search that matches little cannot run on. */
export const REQUESTS_PER_SCREEN = 10;

/**
 * Follows the log cursor until `wanted` entries are gathered or the window is exhausted. The proxy
 * bounds what one request scans, so a page can be empty with more to come, and a later page can
 * hold older entries from another instance: the result is merged by time.
 */
export async function collectFleetLogs(
  fetchPage: (after: string) => Promise<FleetLogs>,
  wanted: number,
  maxRequests: number
): Promise<FleetLogs> {
  let page = await fetchPage('');
  const entries = [...page.entries];
  const errors = new Set(page.errors);
  for (let made = 1; made < maxRequests; made += 1) {
    if (!page.hasMore || !page.nextCursor || entries.length >= wanted) break;
    page = await fetchPage(page.nextCursor);
    entries.push(...page.entries);
    page.errors.forEach((error) => errors.add(error));
  }
  entries.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  return { ...page, entries, errors: [...errors] };
}
