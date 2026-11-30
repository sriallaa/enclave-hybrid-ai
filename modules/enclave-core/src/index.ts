import { requireNativeModule, type EventSubscription } from 'expo-modules-core';
import type { AgentReply, DownloadEvent, GenerateResult, GroundedResult, InferenceMode, ModelStatus, SealInfo } from './types';

export * from './types';


interface EnclaveCoreNative {
  modelStatus(): Promise<ModelStatus>;
  onDeviceModelName(): Promise<string | null>;
  downloadModel(): Promise<boolean>;
  warmUp(): Promise<boolean>;
  generate(prompt: string, mode: InferenceMode, maxTokens: number | null, temperature: number | null): Promise<GenerateResult>;
  agentStart(id: string, system: string, toolsJson: string, model: string): Promise<void>;
  agentSend(id: string, kind: 'text' | 'tool', payload: string): Promise<AgentReply>;
  agentEnd(id: string): Promise<void>;
  grounded(kind: 'search' | 'maps', query: string, model: string): Promise<GroundedResult>;
  seal(name: string, text: string): Promise<void>;
  unseal(name: string): Promise<string | null>;
  sealInfo(name: string): Promise<SealInfo>;
  deviceInfo(): { manufacturer: string; model: string; sdk: number };
  listApps(): Promise<{ label: string; pkg: string }[]>;
  openApp(pkg: string): Promise<boolean>;
  torch(on: boolean): Promise<boolean>;
  setAlarm(hour: number, minute: number, label: string): Promise<void>;
  setTimer(seconds: number, label: string): Promise<void>;
  composeSms(numbers: string[], body: string): Promise<void>;
  dial(number: string): Promise<void>;
  insertEvent(title: string, beginMs: number, endMs: number, location: string, description: string): Promise<void>;
  navigate(destination: string): Promise<void>;
  openSettings(panel: string): Promise<void>;
  mediaVolume(percent: number): Promise<number>;
  addListener(event: 'onModelDownload', listener: (e: DownloadEvent) => void): EventSubscription;
}

export default requireNativeModule<EnclaveCoreNative>('EnclaveCore');
