export type Side = 'device' | 'cloud' | 'policy';

export type InferenceSource = 'on_device' | 'in_cloud';

export type TraceKind =
  | 'route' // on-device router decided where a request goes
  | 'plan' // cloud planner published / revised its plan
  | 'vault' // cloud asked the device for personal context
  | 'guard' // device guardian allowed / narrowed / denied an outbound payload
  | 'web' // cloud-side grounded research (Search / Maps)
  | 'action' // phone action requested and decided by policy
  | 'memory' // device stored a long-term memory
  | 'answer' // final answer shown to the user
  | 'error';

export type Verdict = 'allow' | 'narrow' | 'deny';

export interface TraceEvent {
  id: string;
  at: number;
  kind: TraceKind;
  side: Side;
  title: string;
  detail?: string;
  /** Exact text that crossed the device → cloud boundary for this step, if any. */
  outbound?: string;
  verdict?: Verdict;
  rule?: string;
  model?: string;
  ms?: number;
  sources?: { title: string; uri: string }[];
  plan?: { steps: string[]; current: number };
}

export interface LedgerEntry {
  id: string;
  at: number;
  purpose: string;
  payload: string;
  bytes: number;
  verdict: Verdict;
  redactions: number;
  goal: string;
}

export type Tier = 'auto' | 'confirm' | 'biometric' | 'blocked';

export interface PhoneAction {
  type: string;
  params: Record<string, unknown>;
  rationale?: string;
}

export interface PolicyDecision {
  tier: Tier;
  rule: string;
  reason: string;
  /** Human-readable consequence, rendered with real names on device only. */
  preview: string;
  reversible: boolean;
}

export interface ApprovalRequest {
  id: string;
  action: PhoneAction;
  decision: PolicyDecision;
  title: string;
  lines: { label: string; value: string }[];
}

export interface Turn {
  id: string;
  goal: string;
  startedAt: number;
  events: TraceEvent[];
  answer?: string;
  route?: 'local' | 'cloud';
  done: boolean;
  bytesOut: number;
}
