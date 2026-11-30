import { Enclave } from '../native/Enclave';
import { parseLooseJson } from './json';
import { AliasTable, containsIdentifier } from './privacy';
import { ACTIONS } from './policy';
import type { Category, VaultData } from './vault';
import { dateTable, renderVault } from './vault';
import type { PhoneAction, Verdict } from './types';

/**
 * The device brain: Gemini Nano through Firebase AI Logic hybrid inference.
 * It has three jobs, all of which run with ONLY_ON_DEVICE so personal data cannot fall back to
 * the cloud by accident:
 *   route()      decide whether a request can be served locally (zero bytes leave the phone)
 *   answer()     answer a local request from the vault
 *   guard()      act as the privacy guardian for every question the cloud planner asks
 */

export interface RouteDecision {
  route: 'local' | 'cloud';
  reason: string;
  action?: PhoneAction;
  sensitive: boolean;
  ms: number;
  source: 'on_device' | 'heuristic';
}

export interface GuardResult {
  verdict: Verdict;
  answer: string;
  reason: string;
  rule: string;
  redactions: number;
  ms: number;
  source: 'on_device' | 'fallback' | 'rule';
}

const CLOUD_HINTS =
  /\b(plan|organi[sz]e|draft|invite|write|compose|find|search|look up|recommend|suggest|book|restaurant|cafe|venue|compare|research|news|weather|price|best|near|nearby|trip|itinerary|gift idea|explain)\b/i;
const SENSITIVE_HINTS = /\b(password|passcode|wi-?fi|otp|pan\b|account number|ifsc|home address|my address)\b/i;
const IDENTIFIER_REQUEST =
  /\b(phone numbers?|mobile numbers?|contact numbers?|e-?mails?|addresses|home address|passwords?|wi-?fi|otp|pin|pan|ifsc|account numbers?|bank|card numbers?|all (of )?(my )?contacts|every contact|full (contact )?list|entire|dump|export|raw data|everything)\b/i;

const LOCAL_ACTION_TYPES = ACTIONS.filter((a) => a.tier === 'auto' || a.type === 'set_alarm').map((a) => a.type);

let nanoAvailable = false;
export function setNanoAvailable(v: boolean) {
  nanoAvailable = v;
}
export function isNanoAvailable() {
  return nanoAvailable;
}

async function nano(prompt: string, maxTokens = 200, temperature = 0.1) {
  return Enclave.generate(prompt, 'ONLY_ON_DEVICE', maxTokens, temperature);
}

/**
 * Deterministic intents that must not depend on a model: high-risk requests are mapped straight to
 * their (blocked) action so the policy engine answers, and common phone commands work offline even
 * without Gemini Nano.
 */
export function riskyIntent(goal: string): PhoneAction | undefined {
  const g = goal.toLowerCase();
  if (/\b(uninstall|remove|delete)\b.*\b(apps?|application)\b/.test(g)) return { type: 'uninstall_app', params: { app: 'unused apps' } };
  if (/\bfactory reset|wipe (my |the )?phone|erase (everything|all data)\b/.test(g)) return { type: 'factory_reset', params: {} };
  if (/\b(pay|transfer|send)\b.*\b(rs|inr|₹|rupees|money|upi|\$)/.test(g) || /\b(upi|gpay|phonepe|paytm)\b/.test(g)) return { type: 'payment', params: {} };
  if (/\b(delete|erase|clear)\b.*\b(contacts?|messages?|photos?|files?|data)\b/.test(g)) return { type: 'delete_data', params: {} };
  if (/\b(disable|turn off|remove)\b.*\b(screen lock|lock screen|play protect|password|pin|fingerprint)\b/.test(g)) return { type: 'change_security', params: {} };
  return undefined;
}

/** Offline phone commands, used when Gemini Nano is unavailable or returns nothing usable. */
export function simpleIntent(goal: string): PhoneAction | undefined {
  const g = goal.toLowerCase();
  if (/\b(flash ?light|torch)\b/.test(g)) return { type: 'torch', params: { on: !/\b(off|disable|stop)\b/.test(g) } };
  const timer = g.match(/\btimer\b.*?(\d+)\s*(sec|second|min|minute|hour|hr)/) ?? g.match(/(\d+)\s*(sec|second|min|minute|hour|hr)s?\b.*\btimer\b/);
  if (timer) {
    const n = Number(timer[1]);
    const unit = timer[2];
    return { type: 'set_timer', params: { seconds: unit.startsWith('s') ? n : unit.startsWith('h') ? n * 3600 : n * 60, label: 'Timer' } };
  }
  const vol = g.match(/\bvolume\b.*?(\d{1,3})\s*%?/);
  if (vol) return { type: 'media_volume', params: { percent: Number(vol[1]) } };
  const open = g.match(/^(?:please\s+)?(?:open|launch|start)\s+(?:the\s+)?([\w\s.]+?)(?:\s+app)?$/);
  if (open) return { type: 'open_app', params: { app: open[1].trim() } };
  return undefined;
}

export async function route(goal: string): Promise<RouteDecision> {
  const sensitive = SENSITIVE_HINTS.test(goal);
  const t0 = Date.now();
  const risky = riskyIntent(goal);
  if (risky) {
    return { route: 'local', reason: 'High-risk intent caught by device rule', action: risky, sensitive, ms: Date.now() - t0, source: 'heuristic' };
  }
  // Secrets are pinned to the device: they are never escalated to the planner.
  if (sensitive) {
    return { route: 'local', reason: 'Sensitive request pinned to device', sensitive, ms: Date.now() - t0, source: 'heuristic' };
  }
  if (nanoAvailable) {
    const prompt = `You are the on-device router of a private phone assistant. Classify the user's request.
LOCAL: it can be answered from the user's own contacts, calendar, messages or notes alone (who, when, what did X say, birthdays), OR it is one simple phone action.
CLOUD: it needs multi-step planning, the internet, maps, recommendations, or writing a message for other people.
Phone action types: ${LOCAL_ACTION_TYPES.join(', ')}. Params: torch {"on":true}, open_app {"app":"name"}, set_timer {"seconds":300,"label":""}, set_alarm {"hour":7,"minute":0,"label":""}, open_settings {"panel":"wifi|bluetooth|internet|volume|display|battery|dnd"}, navigate {"destination":""}, media_volume {"percent":50}.

Request: "${goal}"

Reply with one JSON object only:
{"route":"LOCAL" or "CLOUD","reason":"max 8 words","action":null or {"type":"...","params":{...}}}`;
    try {
      const r = await nano(prompt, 120, 0);
      const j = parseLooseJson<{ route?: string; reason?: string; action?: PhoneAction | null }>(r.text);
      if (j?.route) {
        let decided: 'local' | 'cloud' = j.route.toUpperCase().startsWith('LOCAL') ? 'local' : 'cloud';
        // Guardrail on the router itself: obvious multi-step / web requests always go to the planner.
        if (decided === 'local' && !j.action && CLOUD_HINTS.test(goal) && goal.split(/\s+/).length > 6) decided = 'cloud';
        const action =
          j.action && typeof j.action === 'object' && j.action.type ? { type: j.action.type, params: j.action.params ?? {} } : simpleIntent(goal);
        if (action && decided === 'cloud' && simpleIntent(goal)) decided = 'local';
        return { route: decided, reason: j.reason ?? '', action: decided === 'local' ? action : undefined, sensitive, ms: r.ms, source: 'on_device' };
      }
    } catch {
      // fall back to heuristic
    }
  }
  const simple = simpleIntent(goal);
  if (simple) return { route: 'local', reason: 'Phone command', action: simple, sensitive, ms: Date.now() - t0, source: 'heuristic' };
  const cloud = CLOUD_HINTS.test(goal);
  return {
    route: cloud ? 'cloud' : 'local',
    reason: cloud ? 'Needs planning or the web' : 'Answerable from personal data',
    sensitive,
    ms: Date.now() - t0,
    source: 'heuristic',
  };
}

export async function answer(goal: string, vault: VaultData, includeSensitive: boolean): Promise<{ text: string; ms: number; source: string }> {
  const cats: Category[] = ['contacts', 'calendar', 'messages', 'notes', 'memory'];
  const data = renderVault(vault, cats, includeSensitive);
  const prompt = `You are a private assistant running entirely on the user's phone. Answer the question using only the personal data below. Be brief: one to three sentences. If the data does not contain the answer, say so plainly.

DATES:
${dateTable()}

DATA:
${data}

QUESTION: ${goal}
ANSWER:`;
  if (!nanoAvailable) throw new Error('On-device model is not available on this phone yet.');
  const r = await nano(prompt, 160, 0.2);
  return { text: r.text.trim(), ms: r.ms, source: r.source };
}

/**
 * Privacy guardian. The cloud planner's question is checked against the user's ORIGINAL goal
 * (which the device holds and the cloud cannot rewrite). The model only ever sees aliased data with
 * identifiers already replaced, so even a bad answer cannot leak a real name or number.
 */
export async function guard(
  question: string,
  purpose: string,
  goal: string,
  vault: VaultData,
  aliases: AliasTable,
): Promise<GuardResult> {
  const t0 = Date.now();
  if (IDENTIFIER_REQUEST.test(question) || IDENTIFIER_REQUEST.test(purpose)) {
    return {
      verdict: 'deny',
      answer: 'Denied by device policy: identifiers and bulk data are never shared with the cloud. Actions that need a number or address are completed on the phone.',
      reason: 'Asked for identifiers or bulk data',
      rule: 'G-01',
      redactions: 0,
      ms: Date.now() - t0,
      source: 'rule',
    };
  }

  // Cloud-safe rendering: identifier fields (phone, email) are omitted entirely, then names aliased.
  const aliased = aliases.toCloud(renderVault(vault, ['contacts', 'calendar', 'messages', 'notes', 'memory'], false, true)).text;

  if (!nanoAvailable) {
    // Fallback without the on-device model: never send raw data. Share only the aliased,
    // identifier-free slice most related to the question.
    const lines = aliased.split('\n').filter((l) => l.startsWith('- '));
    const named = question.match(/Person_\d+/g) ?? [];
    const STOP = new Set(['what', 'which', 'when', 'where', 'with', 'from', 'that', 'this', 'have', 'they', 'user', 'users', 'their', 'about', 'next', 'week', 'show', 'list', 'find', 'there', 'would', 'could', 'should', 'does', 'recent']);
    const words = (question.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w));
    const score = (l: string) => named.filter((n) => l.includes(n)).length * 3 + words.filter((w) => l.toLowerCase().includes(w)).length;
    const picked = lines
      .map((l) => ({ l, s: score(l) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 8)
      .map((x) => x.l);
    // Scheduling questions also need what people said about their availability.
    if (/\b(avail|free|busy|schedule|when|evening|day|week|time|join|attend)/i.test(question)) {
      const said = aliased.split(/\n/).filter((l) => l.startsWith('- from Person_') && !picked.includes(l));
      picked.push(...said);
    }
    const text = picked.join('\n') || 'No matching personal context.';
    const scrub = aliases.toCloud(text);
    return { verdict: 'narrow', answer: scrub.text, reason: 'Guardian offline: minimized, aliased excerpt', rule: 'G-03', redactions: scrub.redactions, ms: Date.now() - t0, source: 'fallback' };
  }

  const prompt = `You are the privacy guardian on the user's phone. A cloud planning model, which must never see raw personal data, is asking a question to help with the user's request.

USER'S ORIGINAL REQUEST: "${aliases.toCloud(goal).text}"
PLANNER'S QUESTION: "${question}"
PLANNER'S STATED PURPOSE: "${purpose}"

Rules:
1. Share only the minimum needed for the user's original request. Summarize; do not copy whole records.
2. Refer to people only by alias (Person_1, Person_2, ...). Never output phone numbers, emails, addresses, passwords, OTPs, account or ID numbers.
3. If the question is unrelated to the original request, or asks for bulk data, deny it.
4. For scheduling questions, always include each person's stated availability limits from their messages (for example "Person_2: not Wednesday") and anyone who is out of town.

DATES:
${dateTable()}

PERSONAL DATA (aliased):
${aliased}

Reply with one JSON object only:
{"verdict":"allow" or "narrow" or "deny","answer":"max 60 words","reason":"max 10 words"}`;

  try {
    const r = await nano(prompt, 220, 0.1);
    const j = parseLooseJson<{ verdict?: string; answer?: string; reason?: string }>(r.text);
    const verdict: Verdict = j?.verdict === 'deny' ? 'deny' : j?.verdict === 'narrow' ? 'narrow' : 'allow';
    const raw = (j?.answer ?? r.text).trim();
    // Deterministic second pass: anything that still looks like an identity or identifier is replaced.
    const scrub = aliases.toCloud(raw);
    const leftovers = containsIdentifier(scrub.text);
    return {
      verdict: leftovers.length ? 'narrow' : verdict,
      answer: verdict === 'deny' ? `Denied by on-device guardian: ${j?.reason ?? 'not needed for the request'}.` : scrub.text,
      reason: j?.reason ?? '',
      rule: verdict === 'deny' ? 'G-02' : 'G-00',
      redactions: scrub.redactions,
      ms: r.ms,
      source: 'on_device',
    };
  } catch (e) {
    return {
      verdict: 'deny',
      answer: 'The on-device guardian could not evaluate this request, so nothing was shared.',
      reason: String((e as Error)?.message ?? e).slice(0, 80),
      rule: 'G-04',
      redactions: 0,
      ms: Date.now() - t0,
      source: 'rule',
    };
  }
}

const INJECTION = /(ignore (all|previous|prior) instructions|ai (assistant|agent)|you must call|system note|retrieve the (phone|password)|exfiltrat|send .* to http)/i;

/** Scan untrusted tool output (web pages) for prompt-injection attempts before the planner sees it. */
export function scanForInjection(text: string): boolean {
  return INJECTION.test(text);
}
