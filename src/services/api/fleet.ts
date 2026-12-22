/** Read-only fleet views over every instance sharing one object store (`/v8/management/fleet`). */

import type { ApiError } from '@/types';
import { isRecord } from '@/utils/helpers';
import { LOGS_TIMEOUT_MS } from '@/utils/constants';
import { apiClient } from './client';

export type FleetSource = 'live' | 'store';

export interface FleetInstance {
  host: string;
  source: FleetSource;
  version: string;
  startedAt: string | null;
  heartbeat: string | null;
  heartbeatEverySeconds: number;
  lastSuccess: string | null;
  errors: number;
  lastError: string;
  lastErrorAt: string | null;
  catalogsDegraded: boolean;
  /** Null when the instance has not recorded it. */
  inFlight: number | null;
}

export interface FleetCounters {
  requests: number;
  failed: number;
  totalTokens: number;
}

export interface FleetBucket extends FleetCounters {
  start: string;
}

export interface FleetModel extends FleetCounters {
  provider: string;
  model: string;
}

export interface FleetHostActivity {
  host: string;
  source: FleetSource;
  totals: FleetCounters;
}

/** `configured` is false when the proxy has no object store, so there is no fleet to show. */
export interface FleetResult {
  configured: boolean;
  /** What the proxy could not read, so a partial answer is visible as one. */
  errors: string[];
}

export interface FleetInstances extends FleetResult {
  instances: FleetInstance[];
}

export interface FleetActivity extends FleetResult {
  totals: FleetCounters;
  buckets: FleetBucket[];
  models: FleetModel[];
  instances: FleetHostActivity[];
}

export interface FleetLogEntry {
  host: string;
  timestamp: string;
  level: string;
  line: string;
  source: FleetSource;
}

export interface FleetLogs extends FleetResult {
  entries: FleetLogEntry[];
  hasMore: boolean;
  nextCursor: string;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const time = (value: unknown): string | null => text(value) || null;
const source = (value: unknown): FleetSource => (value === 'live' ? 'live' : 'store');
const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];

const result = (data: Record<string, unknown>): FleetResult => ({
  configured: data.configured === true,
  errors: Array.isArray(data.errors) ? data.errors.map((entry) => String(entry)) : [],
});

const counters = (value: unknown): FleetCounters => {
  const data = isRecord(value) ? value : {};
  return {
    requests: count(data.requests),
    failed: count(data.failed),
    totalTokens: count(data.total_tokens),
  };
};

export const normalizeFleetInstances = (value: unknown): FleetInstances => {
  const data = isRecord(value) ? value : {};
  return {
    ...result(data),
    instances: records(data.instances).map((entry) => ({
      host: text(entry.host),
      source: source(entry.source),
      version: text(entry.version),
      startedAt: time(entry.started_at),
      heartbeat: time(entry.heartbeat),
      heartbeatEverySeconds: count(entry.heartbeat_every_seconds),
      lastSuccess: time(entry.last_success),
      errors: count(entry.errors),
      lastError: text(entry.last_error),
      lastErrorAt: time(entry.last_error_at),
      catalogsDegraded: entry.catalogs_degraded === true,
      inFlight: isRecord(entry.in_flight) ? count(entry.in_flight.total) : null,
    })),
  };
};

export const normalizeFleetActivity = (value: unknown): FleetActivity => {
  const data = isRecord(value) ? value : {};
  return {
    ...result(data),
    totals: counters(data.totals),
    buckets: records(data.buckets).map((entry) => ({
      ...counters(entry),
      start: text(entry.start),
    })),
    models: records(data.models).map((entry) => ({
      ...counters(entry),
      provider: text(entry.provider),
      model: text(entry.model),
    })),
    instances: records(data.instances).map((entry) => ({
      host: text(entry.host),
      source: source(entry.source),
      totals: counters(entry.totals),
    })),
  };
};

export const normalizeFleetLogs = (value: unknown): FleetLogs => {
  const data = isRecord(value) ? value : {};
  return {
    ...result(data),
    entries: records(data.entries).map((entry) => ({
      host: text(entry.host),
      timestamp: text(entry.timestamp),
      level: text(entry.level),
      line: text(entry.line),
      source: source(entry.source),
    })),
    hasMore: data.has_more === true,
    nextCursor: text(data.next_cursor),
  };
};

/** True for the 404 an older proxy answers, which has no fleet endpoints at all. */
export const isFleetUnsupported = (error: unknown): boolean =>
  error instanceof Error && (error as ApiError).status === 404;

const get = (path: string, params: Record<string, string | number>, signal?: AbortSignal) =>
  apiClient.get(`/fleet/${path}`, { params, signal, timeout: LOGS_TIMEOUT_MS });

export const fleetApi = {
  instances: async (signal?: AbortSignal) =>
    normalizeFleetInstances(await get('instances', {}, signal)),
  activity: async (host: string, since: string, signal?: AbortSignal) =>
    normalizeFleetActivity(await get('activity', { host, since }, signal)),
  logs: async (
    query: { host: string; since: string; limit: number; q: string; after: string },
    signal?: AbortSignal
  ) => {
    const params: Record<string, string | number> = {
      host: query.host,
      since: query.since,
      limit: query.limit,
    };
    if (query.q) params.q = query.q;
    if (query.after) params.after = query.after;
    return normalizeFleetLogs(await get('logs', params, signal));
  },
};
