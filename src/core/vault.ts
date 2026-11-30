import seed from './vault.seed.json';
import { Enclave } from '../native/Enclave';

export interface Contact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email: string;
  city: string;
  area: string;
  diet?: string;
  birthday?: string;
  notes?: string;
}
export interface CalendarEvent {
  id: string;
  dayOffset: number;
  start: string;
  end: string;
  title: string;
  location?: string;
  attendees?: string[];
}
export interface Message {
  id: string;
  from: string;
  daysAgo: number;
  text: string;
}
export interface Note {
  id: string;
  text: string;
  sensitive?: boolean;
}
export interface Memory {
  text: string;
  learnedAt: number;
}
export interface VaultData {
  owner: string;
  homeArea: string;
  contacts: Contact[];
  calendar: CalendarEvent[];
  messages: Message[];
  notes: Note[];
  memories: Memory[];
}

export type Category = 'contacts' | 'calendar' | 'messages' | 'notes' | 'memory';
export const ALL_CATEGORIES: Category[] = ['contacts', 'calendar', 'messages', 'notes', 'memory'];

const FILE = 'vault';

/** Loads the vault from its sealed (Keystore AES-GCM) file, seeding it on first launch. */
export async function loadVault(): Promise<VaultData> {
  const sealed = await Enclave.unseal(FILE);
  if (sealed) {
    try {
      const parsed = { memories: [], ...JSON.parse(sealed) } as VaultData & { seedVersion?: number };
      // Demo data changed: reseed but keep anything the assistant learned.
      if ((parsed.seedVersion ?? 1) === ((seed as { seedVersion?: number }).seedVersion ?? 1)) return parsed;
      const fresh: VaultData = { ...(seed as Omit<VaultData, 'memories'>), memories: parsed.memories ?? [] };
      await Enclave.seal(FILE, JSON.stringify(fresh));
      return fresh;
    } catch {
      // fall through to reseed
    }
  }
  const fresh: VaultData = { ...(seed as Omit<VaultData, 'memories'>), memories: [] };
  await Enclave.seal(FILE, JSON.stringify(fresh));
  return fresh;
}

export async function saveVault(v: VaultData): Promise<void> {
  await Enclave.seal(FILE, JSON.stringify(v));
}

export async function resetVault(): Promise<VaultData> {
  const fresh: VaultData = { ...(seed as Omit<VaultData, 'memories'>), memories: [] };
  await Enclave.seal(FILE, JSON.stringify(fresh));
  return fresh;
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayLabel(offset: number, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + offset);
  return `${DAY[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`;
}

export function isoDate(offset: number, from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + offset);
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Next 14 days, so models can resolve "next Thursday" without guessing. */
export function dateTable(): string {
  const lines: string[] = [];
  for (let i = 0; i <= 14; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    lines.push(`${isoDate(i)} ${DAY[d.getDay()]}${i === 0 ? ' (today)' : ''}`);
  }
  return lines.join('\n');
}

/**
 * Plain-text rendering of selected categories with real identities. This text is only ever given
 * to the on-device model or shown on screen; anything bound for the cloud goes through AliasTable.
 */
export function renderVault(v: VaultData, cats: Category[], includeSensitive = false, cloudSafe = false): string {
  const out: string[] = [`Owner: ${v.owner}. Home area: ${v.homeArea}. Today: ${dayLabel(0)}.`];
  if (cats.includes('contacts')) {
    out.push('CONTACTS:');
    for (const c of v.contacts) {
      const bits = [c.name, c.relation, `lives in ${c.area}, ${c.city}`];
      if (c.diet) bits.push(`diet: ${c.diet}`);
      if (c.birthday) bits.push(`birthday: ${c.birthday}`);
      if (c.notes) bits.push(c.notes);
      if (!cloudSafe) bits.push(`phone ${c.phone}`, `email ${c.email}`);
      out.push(`- ${bits.join(' | ')}`);
    }
  }
  if (cats.includes('calendar')) {
    out.push("CALENDAR (owner's schedule):");
    for (const e of [...v.calendar].sort((a, b) => a.dayOffset - b.dayOffset)) {
      let line = `- ${dayLabel(e.dayOffset)} (${isoDate(e.dayOffset)}) ${e.start}-${e.end}: ${e.title}`;
      if (e.location) line += ` @ ${e.location}`;
      if (e.attendees?.length) line += ` with ${e.attendees.join(', ')}`;
      out.push(line);
    }
  }
  if (cats.includes('messages')) {
    out.push('RECENT MESSAGES:');
    for (const m of v.messages) {
      out.push(`- from ${m.from} (${m.daysAgo === 0 ? 'today' : `${m.daysAgo}d ago`}): "${m.text}"`);
    }
  }
  if (cats.includes('notes')) {
    out.push('NOTES:');
    for (const n of v.notes.filter((n) => includeSensitive || !n.sensitive)) out.push(`- ${n.text}`);
  }
  if (cats.includes('memory') && v.memories.length) {
    out.push('LEARNED PREFERENCES:');
    for (const m of v.memories) out.push(`- ${m.text}`);
  }
  return out.join('\n');
}

export function vaultCounts(v: VaultData) {
  return {
    contacts: v.contacts.length,
    calendar: v.calendar.length,
    messages: v.messages.length,
    notes: v.notes.length,
    memory: v.memories.length,
    sensitive: v.notes.filter((n) => n.sensitive).length,
  };
}
