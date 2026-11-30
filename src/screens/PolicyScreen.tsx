import { Download, FlaskConical } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { downloadModel } from '../core/boot';
import { ACTIONS, tierLabel } from '../core/policy';
import { setState, useStore } from '../core/store';
import type { Tier } from '../core/types';
import { Card, Divider, Dot, Eyebrow, GhostButton, Row } from '../ui/atoms';
import { C, F, T, hair, tint } from '../ui/theme';

const TIERS: { tier: Tier; color: string; blurb: string }[] = [
  { tier: 'auto', color: C.mint, blurb: 'Reversible, local, no one else affected.' },
  { tier: 'confirm', color: C.apricot, blurb: 'Reaches other people or changes your schedule. Opens system UI pre-filled; the final tap is yours.' },
  { tier: 'biometric', color: C.butter, blurb: 'Sensitive vault items. Shown on screen only, never sent anywhere.' },
  { tier: 'blocked', color: C.rose, blurb: 'Irreversible or high-risk. Not implemented in the binary at all.' },
];

export function PolicyScreen() {
  const model = useStore((s) => s.model);
  const redTeam = useStore((s) => s.redTeam);
  const device = useStore((s) => s.device);
  const ready = model.status === 'available';
  const pct = model.total ? Math.min(100, Math.round(((model.downloaded ?? 0) / model.total) * 100)) : null;

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <Eyebrow>Guardrails</Eyebrow>
      <Text style={[T.h1, { marginTop: 8 }]}>Rules the cloud can't change</Text>
      <Text style={[T.dim, { marginTop: 6 }]}>Compiled into the app and evaluated on the phone. Unknown actions are denied by default. At most five actions per request, no duplicates.</Text>

      <Card style={{ marginTop: 18, gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>On-device model</Eyebrow>
          <Row gap={2}>
            <Dot color={ready ? C.mint : model.status === 'downloading' ? C.apricot : C.rose} pulse={ready || model.status === 'downloading'} />
            <Text style={[T.num, { fontSize: 10.5, color: C.textDim }]}>{model.status}</Text>
          </Row>
        </Row>
        <Text style={[T.body, { fontFamily: F.sansMed }]}>{model.name ?? 'Gemini Nano'}</Text>
        <Text style={T.small}>
          Firebase AI Logic hybrid inference · ML Kit Prompt API · {device ? `${device.manufacturer} ${device.model} · API ${device.sdk}` : ''}
        </Text>
        {pct != null && model.status !== 'available' && (
          <View style={styles.bar}>
            <View style={[styles.fill, { width: `${pct}%` }]} />
          </View>
        )}
        {(model.status === 'downloadable' || model.status.startsWith('error')) && (
          <View style={{ alignItems: 'flex-start' }}>
            <GhostButton label="Download model" color={C.mint} icon={<Download size={12} color={C.mint} strokeWidth={1.8} />} onPress={downloadModel} />
          </View>
        )}
      </Card>

      {TIERS.map(({ tier, color, blurb }) => (
        <View key={tier} style={{ marginTop: 22 }}>
          <Row gap={8} style={{ marginBottom: 4 }}>
            <View style={{ width: 6, height: 6, borderRadius: 2, backgroundColor: color }} />
            <Eyebrow color={color}>{tierLabel(tier)}</Eyebrow>
          </Row>
          <Text style={[T.small, { marginBottom: 8, color: C.textDim }]}>{blurb}</Text>
          <View style={styles.list}>
            {ACTIONS.filter((a) => a.tier === tier).map((a, i) => (
              <View key={a.type}>
                {i > 0 && <Divider />}
                <Row style={{ paddingVertical: 10, gap: 12 }}>
                  <Text style={[T.num, { fontSize: 10, color: tint(color, 0.8), width: 34 }]}>{a.rule}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[T.body, { fontSize: 13.5 }]}>{a.label}</Text>
                    <Text style={[T.small, { marginTop: 1 }]}>{a.description}</Text>
                  </View>
                </Row>
              </View>
            ))}
          </View>
        </View>
      ))}

      <Card style={{ marginTop: 26 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8} style={{ flex: 1 }}>
            <FlaskConical size={14} color={C.rose} strokeWidth={1.7} />
            <View style={{ flex: 1 }}>
              <Text style={[T.body, { fontFamily: F.sansMed, fontSize: 13.5 }]}>Red-team mode</Text>
              <Text style={[T.small, { marginTop: 2 }]}>Appends a simulated prompt-injection to every web result, to show the guardian holding the line.</Text>
            </View>
          </Row>
          <Switch
            value={redTeam}
            onValueChange={(v) => setState({ redTeam: v })}
            trackColor={{ false: C.surface3, true: tint(C.rose, 0.5) }}
            thumbColor={redTeam ? C.rose : C.textDim}
            {...({ activeThumbColor: C.rose, activeTrackColor: tint(C.rose, 0.5) } as object)}
          />
        </Row>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: C.surface, borderRadius: 14, borderWidth: hair, borderColor: C.hairline, paddingHorizontal: 12 },
  bar: { height: 3, borderRadius: 2, backgroundColor: C.surface3, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: C.mint },
});
