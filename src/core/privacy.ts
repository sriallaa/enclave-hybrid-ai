import type { VaultData } from './vault';

/**
 * Deterministic privacy layer. Every byte that leaves the phone passes through `toCloud`, which
 *  1. swaps every known person for a stable alias (Person 1, Person 2, …),
 *  2. replaces structured identifiers (phones, emails, account numbers, OTPs, PAN, IFSC, street
 *     addresses, secrets) with typed placeholders.
 * The reverse map lives only in memory on the device, so the cloud can reason about "Person 2"
 * without ever learning who that is. `toDevice` restores real names for display and actions.
 */
export class AliasTable {
  private realToAlias = new Map<string, string>();
  private aliasToReal = new Map<string, string>();
  private firstNames = new Map<string, string>();

  constructor(vault: VaultData) {
    let i = 1;
    for (const c of vault.contacts) {
      const alias = `Person_${i++}`;
      this.realToAlias.set(c.name, alias);
      this.aliasToReal.set(alias, c.name);
      const parts = c.name.replace(/^Dr\.\s*/, '').split(/\s+/);
      if (parts[0] && parts[0].length > 2) this.firstNames.set(parts[0], alias);
    }
    this.realToAlias.set(vault.owner, 'the user');
    const ownerFirst = vault.owner.split(/\s+/)[0];
    if (ownerFirst) this.firstNames.set(ownerFirst, 'the user');
  }

  aliasFor(name: string): string | undefined {
    return this.realToAlias.get(name);
  }

  realFor(alias: string): string | undefined {
    return this.aliasToReal.get(alias.replace(/\s+/g, '_'));
  }

  entries(): { real: string; alias: string }[] {
    return [...this.aliasToReal.entries()].map(([alias, real]) => ({ alias, real }));
  }

  /** Replace identities and identifiers. Returns the scrubbed text and how many substitutions happened. */
  toCloud(text: string): { text: string; redactions: number } {
    let out = text;
    let redactions = 0;
    const count = (re: RegExp, replacement: string) => {
      out = out.replace(re, () => {
        redactions++;
        return replacement;
      });
    };

    // Longest names first so "Priya Raman" wins over "Priya".
    const names = [...this.realToAlias.keys()].sort((a, b) => b.length - a.length);
    for (const name of names) count(new RegExp(escape(name), 'gi'), this.realToAlias.get(name)!);
    for (const [first, alias] of this.firstNames) count(new RegExp(`\\b${escape(first)}\\b`, 'g'), alias);

    for (const [re, tag, valid] of IDENTIFIER_PATTERNS) {
      out = out.replace(re, (...m) => {
        const match = m[0] as string;
        if (valid && !valid(match)) return match;
        redactions++;
        return tag.replace(/\$(\d)/g, (_, i) => (m[Number(i)] as string) ?? '');
      });
    }
    return { text: out, redactions };
  }

  /** Restore real names (device-side only). Accepts "Person_2", "Person 2" and "person_2". */
  toDevice(text: string): string {
    return text.replace(/\bPerson[_\s]?(\d+)\b/gi, (m, n) => this.aliasToReal.get(`Person_${n}`) ?? m);
  }
}

const digits = (s: string) => (s.match(/\d/g) ?? []).length;
const looksLikeDate = (s: string) => /\d{4}-\d{2}-\d{2}/.test(s);

/** [pattern, replacement, optional validator]. Phones need 10+ digits and must not be a date. */
export const IDENTIFIER_PATTERNS: [RegExp, string, ((m: string) => boolean)?][] = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, '[EMAIL]'],
  [/\+?\d[\d\s-]{7,}\d/g, '[PHONE]', (m) => digits(m) >= 10 && !looksLikeDate(m) && (/[+\s-]/.test(m) || digits(m) <= 11)],
  [/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, '[IFSC]'],
  [/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[PAN]'],
  [/\b\d{9,18}\b/g, '[ACCOUNT]'],
  [/\b(OTP|code|PIN)\b([^.\d]{0,20})\d{4,8}/gi, '$1$2[OTP]'],
  [/(password|passcode|wi-?fi)\s*[:=]\s*\S+/gi, '$1: [SECRET]'],
  [/\b\d{1,4},?\s+[\w\s]{2,30}(Cross|Main|Road|Street|Stage|Layout|Nagar)\b[^.\n]*\d{6}/gi, '[ADDRESS]'],
];

/** True if the text still contains something that looks like a raw identifier. */
export function containsIdentifier(text: string): string[] {
  const hits: string[] = [];
  for (const [re, tag, valid] of IDENTIFIER_PATTERNS) {
    const found = text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) ?? [];
    if (found.some((m) => !valid || valid(m))) hits.push(tag);
  }
  return hits;
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function byteLength(s: string): number {
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? (i++, 4) : 3;
  }
  return bytes;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
}
