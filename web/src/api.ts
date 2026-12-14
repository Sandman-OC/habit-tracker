import type { Celebration, Checkin, HabitToday, TickResult as CheckInResult } from '../../server/src/service.ts';
import type { DataObject, DataPage } from '../../server/src/data.ts';
import type { NextMilestone, TierStatus } from '@habit/shared';

export type { Celebration, CheckInResult, Checkin, DataObject, DataPage, HabitToday };

export interface Today {
  now: string;
  night: string;
  habits: HabitToday[];
  streak: { current: number; best: number; doneTonight: boolean };
  tier: TierStatus | null;
  next: NextMilestone;
  celebrations: Celebration[];
}

export interface History {
  habitId: string;
  checkins: Checkin[];
  total: number;
  streak: { current: number; best: number; doneTonight: boolean };
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string }).error ?? `The server answered ${res.status}.`);
  return body as T;
}

export const api = {
  today: () => call<Today>('/api/today'),
  history: () => call<History>('/api/history'),
  checkIn: () => call<CheckInResult>('/api/checkins', { method: 'POST', body: JSON.stringify({ source: 'tap' }) }),
  markSeen: (id: number) => call<Checkin>(`/api/celebrations/${id}/seen`, { method: 'POST' }),
  dataTables: () => call<{ tables: DataObject[] }>('/api/data/tables'),
  dataTable: (name: string, page: number) => call<DataPage>(`/api/data/tables/${encodeURIComponent(name)}?page=${page}`),
};
