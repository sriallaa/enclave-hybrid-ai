import * as Network from 'expo-network';
import { Platform } from 'react-native';
import { Enclave } from '../native/Enclave';
import { setNanoAvailable } from './deviceBrain';
import { getState, setState } from './store';
import type { LedgerEntry } from './types';
import { loadVault } from './vault';

let listening = false;

export async function boot() {
  try {
    setState({ device: Enclave.deviceInfo() });
  } catch {
    // not fatal
  }
  const vault = await loadVault();
  let ledger: LedgerEntry[] = [];
  try {
    const raw = await Enclave.unseal('ledger');
    if (raw) ledger = JSON.parse(raw);
  } catch {
    ledger = [];
  }
  setState({ vault, ledger, ready: true });

  if (!listening) {
    listening = true;
    Enclave.addListener('onModelDownload', (e) => {
      if (e.state === 'started') setState({ model: { ...getState().model, status: 'downloading', total: e.total, downloaded: 0 } });
      else if (e.state === 'progress') setState({ model: { ...getState().model, status: 'downloading', downloaded: e.downloaded } });
      else if (e.state === 'completed') refreshModel();
      else if (e.state === 'failed') setState({ model: { ...getState().model, status: `error: ${e.error ?? 'download failed'}` } });
    });
    Network.addNetworkStateListener((s) => setState({ online: !!s.isInternetReachable || !!s.isConnected }));
  }
  Network.getNetworkStateAsync()
    .then((s) => setState({ online: !!s.isConnected }))
    .catch(() => {});

  await refreshModel();
}

export async function refreshModel() {
  const status = await Enclave.modelStatus().catch((e) => `error: ${String(e?.message ?? e)}`);
  setNanoAvailable(status === 'available');
  let name: string | null = null;
  if (status === 'available') {
    name = await Enclave.onDeviceModelName().catch(() => null);
    Enclave.warmUp().catch(() => {});
  }
  setState({ model: { ...getState().model, status, name } });
  if (status === 'downloadable' && Platform.OS !== 'web') downloadModel();
}

export async function downloadModel() {
  setState({ model: { ...getState().model, status: 'downloading' } });
  try {
    await Enclave.downloadModel();
  } catch (e) {
    setState({ model: { ...getState().model, status: `error: ${String((e as Error)?.message ?? e)}` } });
    return;
  }
  await refreshModel();
}
