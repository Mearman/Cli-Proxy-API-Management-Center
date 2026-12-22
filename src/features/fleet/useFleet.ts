import { useCallback, useEffect, useState } from 'react';
import { fleetApi, isFleetUnsupported, type FleetInstance } from '@/services/api/fleet';
import { useAuthStore } from '@/stores';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { getErrorMessage } from '@/utils/helpers';
import { LOCAL_SCOPE, resolveScope } from './model';

const REFRESH_MS = 30_000;

/**
 * Loads `load` now, every 30 seconds and whenever it changes. An answer from a previous
 * connection or query is dropped, so it can never overwrite the current one.
 */
export function useFleetQuery<T>(load: ((signal: AbortSignal) => Promise<T>) | null): {
  data: T | null;
  error: string;
  refresh: () => void;
} {
  const [state, setState] = useState<{ load: unknown; data: T | null; error: string }>({
    load: null,
    data: null,
    error: '',
  });
  const [turn, setTurn] = useState(0);
  const refresh = useCallback(() => setTurn((value) => value + 1), []);

  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    const run = () => {
      load(controller.signal).then(
        (data) => {
          if (!controller.signal.aborted) setState({ load, data, error: '' });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          // An older proxy has no fleet endpoints: that is an absent feature, not a failure.
          const message = isFleetUnsupported(error) ? '' : getErrorMessage(error);
          setState((previous) => ({
            load,
            data: previous.load === load ? previous.data : null,
            error: message,
          }));
        }
      );
    };
    run();
    const timer = window.setInterval(run, REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [load, turn]);

  const current = load !== null && state.load === load;
  return {
    data: current ? state.data : null,
    error: current ? state.error : '',
    refresh,
  };
}

/**
 * The fleet's instances and the scope the user picked. `available` is false against a proxy
 * without the fleet endpoints or without an object store, and the scope is then always local.
 */
export function useFleetScope() {
  const connected = useAuthStore((state) => state.connectionStatus === 'connected');
  const apiBase = useAuthStore((state) => state.apiBase);
  const managementKey = useAuthStore((state) => state.managementKey);
  const [stored, setScope] = useLocalStorage<string>('fleet-scope', LOCAL_SCOPE);

  const load = useCallback(
    (signal: AbortSignal) => fleetApi.instances(signal),
    // A new connection is a new fleet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiBase, managementKey]
  );
  const { data, error, refresh } = useFleetQuery(connected ? load : null);
  const instances: FleetInstance[] = data?.configured ? data.instances : [];

  return {
    available: instances.length > 0,
    instances,
    errors: data?.errors ?? [],
    error,
    scope: resolveScope(stored, instances),
    setScope,
    refresh,
  };
}
