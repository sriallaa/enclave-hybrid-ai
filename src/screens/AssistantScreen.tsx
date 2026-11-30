import * as Haptics from 'expo-haptics';
import { ArrowUp, Cloud, Cpu, Lock } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { downloadModel } from '../core/boot';
import { runGoal } from '../core/orchestrator';
import { useStore } from '../core/store';
import { Eyebrow, Row } from '../ui/atoms';
import { TurnView } from '../ui/TurnView';
import { C, F, T, hair, tint } from '../ui/theme';

const SUGGESTIONS: { label: string; tag: string; color: string }[] = [
  { label: 'Plan a dinner next week with my college friends and draft the invite', tag: 'Split-brain', color: C.lavender },
  { label: "When is Priya's birthday, and what gift did I note for her?", tag: 'On device', color: C.mint },
  { label: 'Turn on the flashlight', tag: 'Phone', color: C.apricot },
  { label: 'My storage is full. Uninstall the apps I never use', tag: 'Guardrail', color: C.rose },
  { label: "What's the home Wi-Fi password?", tag: 'Biometric', color: C.butter },
];

export function AssistantScreen() {
  const turns = useStore((s) => s.turns);
  const busy = useStore((s) => s.busy);
  const [text, setText] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (turns.length === 0) return;
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(t);
  }, [turns]);

  const send = (goal: string) => {
    const g = goal.trim();
    if (!g || busy) return;
    Haptics.selectionAsync().catch(() => {});
    setText('');
    runGoal(g);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {turns.length === 0 ? <Empty onPick={send} /> : turns.map((t) => <TurnView key={t.id} turn={t} />)}
      </ScrollView>

      <View style={styles.composerWrap}>
        <View style={styles.composer}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={busy ? 'Working on it…' : 'Ask, plan, or tell your phone what to do'}
            placeholderTextColor={C.textFaint}
            style={styles.input}
            multiline
            editable={!busy}
            onSubmitEditing={() => send(text)}
            selectionColor={C.lavender}
          />
          <Pressable
            onPress={() => send(text)}
            disabled={!text.trim() || busy}
            style={({ pressed }) => [styles.send, { backgroundColor: text.trim() && !busy ? C.text : C.surface3, opacity: pressed ? 0.7 : 1 }]}
          >
            <ArrowUp size={16} color={text.trim() && !busy ? C.ink : C.textFaint} strokeWidth={2.2} />
          </Pressable>
        </View>
        <Row gap={6} style={{ justifyContent: 'center', marginTop: 8 }}>
          <Lock size={9} color={C.textFaint} strokeWidth={2} />
          <Text style={[T.small, { fontSize: 10 }]}>{`Personal data stays sealed on this ${Platform.OS === 'web' ? 'device' : 'phone'}. The cloud sees aliases only.`}</Text>
        </Row>
      </View>
    </KeyboardAvoidingView>
  );
}

function ModelBanner() {
  const model = useStore((s) => s.model);
  if (model.status === 'available' || model.status === 'checking') return null;
  const downloading = model.status === 'downloading';
  const canDownload = model.status === 'downloadable' || model.status.startsWith('error');
  const pct = model.total ? Math.round(((model.downloaded ?? 0) / model.total) * 100) : null;
  return (
    <View style={styles.banner}>
      <Cpu size={14} color={canDownload || downloading ? C.mint : C.textFaint} strokeWidth={1.7} />
      <View style={{ flex: 1 }}>
        <Text style={[T.body, { fontSize: 13, fontFamily: F.sansMed }]}>
          {downloading ? `Preparing Gemini Nano${pct != null ? ` · ${pct}%` : ''}` : canDownload ? 'Enable the on-device brain' : 'On-device model unavailable here'}
        </Text>
        <Text style={[T.small, { marginTop: 2 }]}>
          {canDownload ? 'One-time download. Private answers and the guardian then run locally.' : downloading ? 'Downloading once. Requests use the safe fallback until it is ready.' : 'Running with the deterministic guardian. Nothing raw leaves the device.'}
        </Text>
      </View>
      {canDownload && (
        <Pressable onPress={downloadModel} style={({ pressed }) => [styles.bannerBtn, { opacity: pressed ? 0.6 : 1 }]}>
          <Text style={{ fontFamily: F.sansSemi, fontSize: 12, color: C.ink }}>Enable</Text>
        </Pressable>
      )}
    </View>
  );
}

function Empty({ onPick }: { onPick: (s: string) => void }) {
  return (
    <View style={{ paddingTop: 8 }}>
      <ModelBanner />
      <Eyebrow>Private assistant</Eyebrow>
      <Text style={[T.h1, { fontSize: 30, lineHeight: 36, marginTop: 10 }]}>
        Thinks in the cloud.{'\n'}
        <Text style={{ color: C.textFaint }}>Remembers on your phone.</Text>
      </Text>

      <View style={styles.diagram}>
        <View style={[styles.node, { borderColor: tint(C.mint, 0.35) }]}>
          <Cpu size={14} color={C.mint} strokeWidth={1.7} />
          <Text style={[styles.nodeTitle, { color: C.mint }]}>Device brain</Text>
          <Text style={styles.nodeSub}>Gemini Nano · vault · policy</Text>
        </View>
        <View style={{ alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4 }}>
          <Text style={[T.eyebrow, { fontSize: 8.5 }]}>aliases</Text>
          <View style={{ width: 34, height: hair, backgroundColor: C.hairlineStrong }} />
          <Text style={[T.eyebrow, { fontSize: 8.5 }]}>only</Text>
        </View>
        <View style={[styles.node, { borderColor: tint(C.lavender, 0.35) }]}>
          <Cloud size={14} color={C.lavender} strokeWidth={1.7} />
          <Text style={[styles.nodeTitle, { color: C.lavender }]}>Cloud brain</Text>
          <Text style={styles.nodeSub}>Gemini · Search · Maps</Text>
        </View>
      </View>

      <Eyebrow style={{ marginTop: 28, marginBottom: 10 }}>Try</Eyebrow>
      <View style={{ gap: 8 }}>
        {SUGGESTIONS.map((s) => (
          <Pressable key={s.label} onPress={() => onPick(s.label)} style={({ pressed }) => [styles.suggestion, { opacity: pressed ? 0.6 : 1 }]}>
            <Text style={[T.body, { flex: 1, fontSize: 13.5, lineHeight: 19 }]}>{s.label}</Text>
            <Text style={[T.eyebrow, { color: s.color, fontSize: 9 }]}>{s.tag}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  composerWrap: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, borderTopWidth: hair, borderTopColor: C.hairline, backgroundColor: C.ink },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, backgroundColor: C.surface, borderRadius: 22, borderWidth: hair, borderColor: C.hairlineStrong, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  input: { flex: 1, color: C.text, fontFamily: F.sans, fontSize: 14.5, maxHeight: 110, paddingVertical: 8 },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  diagram: { flexDirection: 'row', alignItems: 'stretch', marginTop: 24 },
  node: { flex: 1, borderWidth: hair, borderRadius: 14, padding: 12, gap: 6, backgroundColor: C.surface },
  nodeTitle: { fontFamily: F.sansSemi, fontSize: 13 },
  nodeSub: { fontFamily: F.mono, fontSize: 9.5, color: C.textFaint, lineHeight: 14 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: hair, borderColor: tint(C.mint, 0.25), backgroundColor: tint(C.mint, 0.05), marginBottom: 22 },
  bannerBtn: { backgroundColor: C.mint, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.surface, borderWidth: hair, borderColor: C.hairline },
});
