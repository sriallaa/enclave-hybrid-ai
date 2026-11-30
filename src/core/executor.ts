import * as LocalAuthentication from 'expo-local-authentication';
import { Enclave } from '../native/Enclave';
import { asArray } from './policy';
import type { AliasTable } from './privacy';
import type { PhoneAction } from './types';
import type { Contact, VaultData } from './vault';
import { isoDate } from './vault';

/** Resolve an alias ("Person_2"), a real name or a first name to a vault contact — on device only. */
export function resolveContact(ref: string, vault: VaultData, aliases: AliasTable): Contact | undefined {
  const real = aliases.realFor(ref.trim()) ?? ref.trim();
  const lower = real.toLowerCase();
  return (
    vault.contacts.find((c) => c.name.toLowerCase() === lower) ??
    vault.contacts.find((c) => c.name.toLowerCase().split(/\s+/).includes(lower.replace(/^dr\.?\s*/, ''))) ??
    vault.contacts.find((c) => c.relation.toLowerCase().includes(lower))
  );
}

/** Message bodies read better with first names than full names. */
export function rehydrateFirstNames(text: string, aliases: AliasTable): string {
  return text.replace(/\bPerson[_\s]?(\d+)\b/gi, (m, n) => {
    const real = aliases.realFor(`Person_${n}`);
    if (!real) return m;
    return real.startsWith('Dr.') ? real : real.split(/\s+/)[0];
  });
}

export interface Prepared {
  title: string;
  lines: { label: string; value: string }[];
  run: () => Promise<string>;
}

function parseTimeOnDate(date: string, time: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = (time || '19:00').split(':').map(Number);
  return new Date(y, (mo || 1) - 1, d || 1, h || 0, mi || 0).getTime();
}

async function pickApp(name: string) {
  const apps = await Enclave.listApps();
  const q = name.toLowerCase().trim();
  return (
    apps.find((a) => a.label.toLowerCase() === q) ??
    apps.find((a) => a.label.toLowerCase().startsWith(q)) ??
    apps.find((a) => a.label.toLowerCase().includes(q))
  );
}

/**
 * Turns an approved action into concrete native calls. Real names and phone numbers are filled in
 * here, on the device, at the last possible moment. The cloud only ever saw aliases.
 */
export async function prepare(action: PhoneAction, vault: VaultData, aliases: AliasTable): Promise<Prepared> {
  const p = action.params ?? {};
  switch (action.type) {
    case 'torch': {
      const on = p.on !== false && p.on !== 'false';
      return { title: on ? 'Turn flashlight on' : 'Turn flashlight off', lines: [], run: async () => ((await Enclave.torch(on)) ? `Flashlight ${on ? 'on' : 'off'}` : 'No flashlight found') };
    }
    case 'open_app': {
      const app = await pickApp(String(p.app ?? ''));
      return {
        title: app ? `Open ${app.label}` : `Open “${p.app}”`,
        lines: app ? [{ label: 'Package', value: app.pkg }] : [],
        run: async () => (app && (await Enclave.openApp(app.pkg)) ? `Opened ${app.label}` : `No installed app matches “${p.app}”`),
      };
    }
    case 'set_timer': {
      const seconds = Number(p.seconds ?? 60);
      const label = String(p.label ?? 'Timer');
      return { title: `Timer · ${Math.round(seconds / 60)} min`, lines: [{ label: 'Label', value: label }], run: async () => (await Enclave.setTimer(seconds, label), `Timer started for ${seconds}s`) };
    }
    case 'set_alarm': {
      const hour = Number(p.hour ?? 7);
      const minute = Number(p.minute ?? 0);
      const label = String(p.label ?? 'Alarm');
      const hh = `${hour}`.padStart(2, '0');
      const mm = `${minute}`.padStart(2, '0');
      return { title: `Alarm · ${hh}:${mm}`, lines: [{ label: 'Label', value: label }], run: async () => (await Enclave.setAlarm(hour, minute, label), `Alarm set for ${hh}:${mm}`) };
    }
    case 'open_settings': {
      const panel = String(p.panel ?? 'settings');
      return { title: `Open ${panel} settings`, lines: [], run: async () => (await Enclave.openSettings(panel), `Opened ${panel} panel`) };
    }
    case 'navigate': {
      const dest = rehydrateFirstNames(String(p.destination ?? ''), aliases);
      return { title: 'Directions', lines: [{ label: 'To', value: dest }], run: async () => (await Enclave.navigate(dest), `Navigation to ${dest}`) };
    }
    case 'media_volume': {
      const percent = Number(p.percent ?? 50);
      return { title: `Media volume · ${percent}%`, lines: [], run: async () => (await Enclave.mediaVolume(percent), `Volume ${percent}%`) };
    }
    case 'send_message': {
      const refs = asArray(p.to);
      const people = refs.map((r) => resolveContact(r, vault, aliases)).filter(Boolean) as Contact[];
      const body = rehydrateFirstNames(String(p.body ?? ''), aliases);
      return {
        title: `Message ${people.length} ${people.length === 1 ? 'person' : 'people'}`,
        lines: [
          { label: 'To', value: people.map((c) => c.name).join(', ') || refs.join(', ') },
          { label: 'Via', value: 'SMS composer · you press send' },
          { label: 'Body', value: body },
        ],
        run: async () => {
          await Enclave.composeSms(people.map((c) => c.phone), body);
          return `Composer opened for ${people.length} recipient(s)`;
        },
      };
    }
    case 'call': {
      const c = resolveContact(String(p.to ?? ''), vault, aliases);
      return {
        title: c ? `Call ${c.name}` : 'Call',
        lines: c ? [{ label: 'Number', value: c.phone }] : [],
        run: async () => (c ? (await Enclave.dial(c.phone), `Dialer opened for ${c.name}`) : 'Contact not found'),
      };
    }
    case 'create_event': {
      const date = String(p.date ?? isoDate(1));
      const start = String(p.start ?? '19:00');
      const end = String(p.end ?? '');
      const begin = parseTimeOnDate(date, start);
      const finish = end ? parseTimeOnDate(date, end) : begin + 2 * 3600_000;
      const title = rehydrateFirstNames(String(p.title ?? 'Event'), aliases);
      const location = String(p.location ?? '');
      const invitees = asArray(p.invitees).map((r) => resolveContact(r, vault, aliases)?.name ?? r);
      return {
        title: 'Calendar event',
        lines: [
          { label: 'Title', value: title },
          { label: 'When', value: `${date} · ${start}${end ? `–${end}` : ''}` },
          ...(location ? [{ label: 'Where', value: location }] : []),
          ...(invitees.length ? [{ label: 'With', value: invitees.join(', ') }] : []),
        ],
        run: async () => {
          await Enclave.insertEvent(title, begin, finish, location, invitees.length ? `With ${invitees.join(', ')}` : '');
          return 'Calendar draft opened';
        },
      };
    }
    case 'reveal_secret': {
      return {
        title: 'Reveal sensitive note',
        lines: [{ label: 'Shown', value: 'On this screen only' }],
        run: async () => {
          const ok = await biometric('Reveal a sensitive vault item');
          return ok ? 'Unlocked' : 'Biometric check failed';
        },
      };
    }
    default:
      return { title: action.type, lines: [], run: async () => 'Not supported' };
  }
}

export async function biometric(reason: string): Promise<boolean> {
  try {
    const has = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!has || !enrolled) return true; // no biometrics on device: fall back to the hold gesture alone
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel', disableDeviceFallback: false });
    return r.success;
  } catch {
    return false;
  }
}
