import type { FleetInstance } from '@/services/api/fleet';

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
