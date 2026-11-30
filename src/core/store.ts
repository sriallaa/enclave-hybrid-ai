import { useSyncExternalStore } from 'react';
import type { ApprovalRequest, LedgerEntry, TraceEvent, Turn } from './types';
import type { VaultData } from './vault';
import { AliasTable } from './privacy';

export interface ModelState {
  status: string;
  name?: string | null;
  downloaded?: number;
  total?: number;
}

export interface AppState {
  ready: boolean;
  vault: VaultData | null;
  aliases: AliasTable | null;
  turns: Turn[];
  ledger: LedgerEntry[];
  approval: ApprovalRequest | null;
  model: ModelState;
  online: boolean;
  busy: boolean;
  redTeam: boolean;
  device: { manufacturer: string; model: string; sdk: number } | null;
}

let state: AppState = {
  ready: false,
  vault: null,
  aliases: null,
  turns: [],
  ledger: [],
  approval: null,
  model: { status: 'checking' },
  online: true,
  busy: false,
  redTeam: false,
  device: null,
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  if (next.vault) state.aliases = new AliasTable(next.vault);
  listeners.forEach((l) => l());
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => selector(state),
  );
}

export function updateTurn(id: string, fn: (t: Turn) => Turn) {
  setState((s) => ({ turns: s.turns.map((t) => (t.id === id ? fn(t) : t)) }));
}

export function pushEvent(turnId: string, ev: TraceEvent) {
  updateTurn(turnId, (t) => ({ ...t, events: [...t.events, ev] }));
}

export function patchEvent(turnId: string, evId: string, patch: Partial<TraceEvent>) {
  updateTurn(turnId, (t) => ({ ...t, events: t.events.map((e) => (e.id === evId ? { ...e, ...patch } : e)) }));
}
