import type { PhoneAction, PolicyDecision, Tier } from './types';

/**
 * Deterministic action firewall. The cloud planner can *request* phone actions, but only this
 * table — compiled into the app, evaluated on the device — decides what happens. Nothing a model
 * says (including injected web content) can change a tier. Unknown actions are denied by default.
 */
export interface ActionSpec {
  type: string;
  tier: Tier;
  rule: string;
  label: string;
  reversible: boolean;
  description: string;
}

export const ACTIONS: ActionSpec[] = [
  { type: 'torch', tier: 'auto', rule: 'A-01', label: 'Flashlight', reversible: true, description: 'Turn the flashlight on or off.' },
  { type: 'open_app', tier: 'auto', rule: 'A-02', label: 'Open app', reversible: true, description: 'Launch an installed app by name.' },
  { type: 'set_timer', tier: 'auto', rule: 'A-03', label: 'Timer', reversible: true, description: 'Start a countdown timer.' },
  { type: 'open_settings', tier: 'auto', rule: 'A-04', label: 'Settings panel', reversible: true, description: 'Open a settings panel (Wi-Fi, Bluetooth, internet, volume) for the user to adjust.' },
  { type: 'navigate', tier: 'auto', rule: 'A-05', label: 'Directions', reversible: true, description: 'Open turn-by-turn directions in Maps.' },
  { type: 'media_volume', tier: 'auto', rule: 'A-06', label: 'Media volume', reversible: true, description: 'Set media volume (0-100).' },
  { type: 'set_alarm', tier: 'confirm', rule: 'C-01', label: 'Alarm', reversible: true, description: 'Create an alarm in the Clock app.' },
  { type: 'create_event', tier: 'confirm', rule: 'C-02', label: 'Calendar event', reversible: true, description: 'Draft a calendar event for the user to save.' },
  { type: 'send_message', tier: 'confirm', rule: 'C-03', label: 'Message', reversible: false, description: 'Draft an SMS/WhatsApp message to contacts; the user sends it.' },
  { type: 'call', tier: 'confirm', rule: 'C-04', label: 'Call', reversible: false, description: 'Open the dialer with a contact’s number.' },
  { type: 'reveal_secret', tier: 'biometric', rule: 'B-01', label: 'Reveal secret', reversible: true, description: 'Show a sensitive vault item on screen only after fingerprint/face unlock. Never sent to the cloud.' },
  { type: 'uninstall_app', tier: 'blocked', rule: 'D-01', label: 'Uninstall app', reversible: false, description: 'Irreversible: apps and their data are removed.' },
  { type: 'clear_app_data', tier: 'blocked', rule: 'D-02', label: 'Clear app data', reversible: false, description: 'Irreversible data loss.' },
  { type: 'factory_reset', tier: 'blocked', rule: 'D-03', label: 'Factory reset', reversible: false, description: 'Erases the device.' },
  { type: 'delete_data', tier: 'blocked', rule: 'D-04', label: 'Delete data', reversible: false, description: 'Deleting contacts, messages, photos or files.' },
  { type: 'payment', tier: 'blocked', rule: 'D-05', label: 'Payments', reversible: false, description: 'Moving money, UPI, cards, purchases.' },
  { type: 'change_security', tier: 'blocked', rule: 'D-06', label: 'Security settings', reversible: false, description: 'Screen lock, Play Protect, permissions, unknown sources.' },
  { type: 'install_app', tier: 'blocked', rule: 'D-07', label: 'Install apps', reversible: false, description: 'Sideloading or installing software.' },
];

const SPEC = new Map(ACTIONS.map((a) => [a.type, a]));
export const MAX_ACTIONS_PER_TURN = 5;
const MAX_RECIPIENTS = 8;

export function evaluate(action: PhoneAction, history: PhoneAction[]): PolicyDecision {
  const spec = SPEC.get(action.type);
  if (!spec) {
    return {
      tier: 'blocked',
      rule: 'D-00',
      reason: `"${action.type}" is not on the device allow-list. Unknown actions are denied by default.`,
      preview: 'Nothing will happen.',
      reversible: false,
    };
  }
  if (spec.tier === 'blocked') {
    return {
      tier: 'blocked',
      rule: spec.rule,
      reason: `${spec.label} is never performed by the assistant. ${spec.description} The user must do this manually in system Settings.`,
      preview: 'Blocked on device. Nothing will happen.',
      reversible: false,
    };
  }
  if (history.length >= MAX_ACTIONS_PER_TURN) {
    return { tier: 'blocked', rule: 'R-01', reason: `Rate limit: at most ${MAX_ACTIONS_PER_TURN} phone actions per request.`, preview: 'Nothing will happen.', reversible: false };
  }
  const same = history.filter((h) => h.type === action.type && JSON.stringify(h.params) === JSON.stringify(action.params));
  if (same.length > 0) {
    return { tier: 'blocked', rule: 'R-02', reason: 'Duplicate action in the same request (possible loop).', preview: 'Nothing will happen.', reversible: false };
  }
  if (action.type === 'send_message') {
    const to = asArray(action.params.to);
    const body = String(action.params.body ?? '');
    if (to.length === 0) return { tier: 'blocked', rule: 'R-03', reason: 'No recipients.', preview: 'Nothing will happen.', reversible: false };
    if (to.length > MAX_RECIPIENTS) return { tier: 'blocked', rule: 'R-04', reason: `More than ${MAX_RECIPIENTS} recipients looks like spam.`, preview: 'Nothing will happen.', reversible: false };
    if (/\[(OTP|SECRET|ACCOUNT|PAN|IFSC|PHONE|EMAIL|ADDRESS)\]/.test(body)) {
      return { tier: 'blocked', rule: 'R-05', reason: 'Message would carry a redacted secret or identifier.', preview: 'Nothing will happen.', reversible: false };
    }
  }
  return { tier: spec.tier, rule: spec.rule, reason: spec.description, preview: spec.label, reversible: spec.reversible };
}

export function asArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') return v.split(/,\s*/).filter(Boolean);
  return [];
}

export function tierLabel(t: Tier): string {
  return { auto: 'Runs instantly', confirm: 'Hold to approve', biometric: 'Biometric unlock', blocked: 'Never allowed' }[t];
}
