import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import * as Haptics from 'expo-haptics';
import { MessageSquareText, ScrollText, Vault as VaultIcon, ShieldHalf } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { boot } from './src/core/boot';
import { formatBytes } from './src/core/privacy';
import { useStore } from './src/core/store';
import { AssistantScreen } from './src/screens/AssistantScreen';
import { LedgerScreen } from './src/screens/LedgerScreen';
import { PolicyScreen } from './src/screens/PolicyScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { ApprovalSheet } from './src/ui/ApprovalSheet';
import { Dot, Row } from './src/ui/atoms';
import { C, F, T, hair } from './src/ui/theme';

type Tab = 'assistant' | 'ledger' | 'vault' | 'policy';

const TABS: { key: Tab; label: string; Icon: typeof MessageSquareText }[] = [
  { key: 'assistant', label: 'Assistant', Icon: MessageSquareText },
  { key: 'ledger', label: 'Ledger', Icon: ScrollText },
  { key: 'vault', label: 'Vault', Icon: VaultIcon },
  { key: 'policy', label: 'Policy', Icon: ShieldHalf },
];

SystemUI.setBackgroundColorAsync(C.ink).catch(() => {});

export default function App() {
  const [fonts] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, JetBrainsMono_400Regular, JetBrainsMono_500Medium });
  const ready = useStore((s) => s.ready);
  const [tab, setTab] = useState<Tab>('assistant');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    boot().catch((e) => setError(String(e?.message ?? e)));
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={styles.page}>
      <SafeAreaView style={[styles.root, Platform.OS === 'web' && styles.webFrame]} edges={['top', 'bottom']}>
        {!fonts || !ready ? (
          <View style={styles.center}>
            <Text style={{ color: C.textFaint, fontSize: 12, letterSpacing: 2 }}>{error ? error : 'UNSEALING VAULT'}</Text>
          </View>
        ) : (
          <>
            <Header />
            <View style={{ flex: 1 }}>
              {tab === 'assistant' && <AssistantScreen />}
              {tab === 'ledger' && <LedgerScreen />}
              {tab === 'vault' && <VaultScreen />}
              {tab === 'policy' && <PolicyScreen />}
            </View>
            <TabBar tab={tab} onChange={setTab} />
            <ApprovalSheet />
          </>
        )}
      </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

function Header() {
  const model = useStore((s) => s.model);
  const online = useStore((s) => s.online);
  const sent = useStore((s) => s.ledger.reduce((n, e) => n + e.bytes, 0));
  const ready = model.status === 'available';
  return (
    <View style={styles.header}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={10}>
          <Mark />
          <Text style={{ fontFamily: F.sansSemi, fontSize: 17, letterSpacing: -0.3, color: C.text }}>Enclave</Text>
        </Row>
        <Row gap={12}>
          <Row gap={0}>
            <Dot color={ready ? C.mint : model.status === 'downloading' ? C.apricot : C.textFaint} pulse={ready} size={5} />
            <Text style={styles.status}>{ready ? 'Nano' : model.status === 'downloading' ? 'Nano ↓' : 'Nano —'}</Text>
          </Row>
          <Row gap={0}>
            <Dot color={online ? C.lavender : C.textFaint} size={5} />
            <Text style={styles.status}>{online ? 'Cloud' : 'Offline'}</Text>
          </Row>
          <Text style={[styles.status, { color: C.textDim }]}>{formatBytes(sent)} out</Text>
        </Row>
      </Row>
    </View>
  );
}

/** Wordmark glyph: two hemispheres with a hairline seam — the split brain. */
function Mark() {
  return (
    <View style={{ width: 20, height: 20, borderRadius: 6, overflow: 'hidden', flexDirection: 'row', borderWidth: hair, borderColor: C.hairlineStrong }}>
      <View style={{ flex: 1, backgroundColor: C.mint, opacity: 0.9 }} />
      <View style={{ width: 1.5, backgroundColor: C.ink }} />
      <View style={{ flex: 1, backgroundColor: C.lavender, opacity: 0.9 }} />
    </View>
  );
}

function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const ledgerCount = useStore((s) => s.ledger.length);
  return (
    <View style={styles.tabbar}>
      {TABS.map(({ key, label, Icon }) => {
        const active = key === tab;
        return (
          <Pressable
            key={key}
            onPress={() => {
              if (!active) Haptics.selectionAsync().catch(() => {});
              onChange(key);
            }}
            style={styles.tab}
          >
            <View style={[styles.tabIndicator, { opacity: active ? 1 : 0 }]} />
            <View>
              <Icon size={18} color={active ? C.text : C.textFaint} strokeWidth={active ? 1.9 : 1.5} />
              {key === 'ledger' && ledgerCount > 0 && <View style={styles.badge} />}
            </View>
            <Text style={[T.eyebrow, { fontSize: 8.5, marginTop: 4, color: active ? C.text : C.textFaint }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#07080B', alignItems: 'center' },
  root: { flex: 1, width: '100%', backgroundColor: C.ink },
  webFrame: { maxWidth: 460, borderLeftWidth: hair, borderRightWidth: hair, borderColor: C.hairline },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, borderBottomWidth: hair, borderBottomColor: C.hairline },
  status: { fontFamily: F.monoMed, fontSize: 9.5, letterSpacing: 0.6, color: C.textFaint, textTransform: 'uppercase' },
  tabbar: { flexDirection: 'row', borderTopWidth: hair, borderTopColor: C.hairline, backgroundColor: C.ink, paddingBottom: 4 },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 6 },
  tabIndicator: { position: 'absolute', top: 0, width: 18, height: 1.5, borderRadius: 1, backgroundColor: C.text },
  badge: { position: 'absolute', top: -1, right: -3, width: 5, height: 5, borderRadius: 3, backgroundColor: C.lavender },
});
