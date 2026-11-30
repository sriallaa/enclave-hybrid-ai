export type InferenceMode = 'PREFER_ON_DEVICE' | 'ONLY_ON_DEVICE' | 'PREFER_IN_CLOUD' | 'ONLY_IN_CLOUD';
export type ModelStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported' | 'unknown' | string;

export interface GenerateResult {
  text: string;
  source: 'on_device' | 'in_cloud';
  ms: number;
}
export interface AgentReply {
  text: string;
  calls: { name: string; args: string; id?: string | null }[];
  ms: number;
}
export interface GroundedResult {
  text: string;
  sources: { title: string; uri: string; kind: 'web' | 'maps' }[];
  entryPoint?: string | null;
  ms: number;
}
export interface SealInfo {
  bytes: number;
  preview: string;
  hardware: boolean;
  algorithm: string;
  keystore: string;
}
export interface DownloadEvent {
  state: 'started' | 'progress' | 'completed' | 'failed';
  total?: number;
  downloaded?: number;
  error?: string;
}
