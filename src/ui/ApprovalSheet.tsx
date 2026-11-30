import { BlurView } from 'expo-blur';
import { ShieldCheck, Fingerprint, X } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveApproval } from '../core/orchestrator';
import { useStore } from '../core/store';
import { Divider, Eyebrow, Pill, Row } from './atoms';
import { HoldButton } from './HoldButton';
import { C, F, T, hair, tint } from './theme';

export function ApprovalSheet() {
  const req = useStore((s) => s.approval);
  const y = useRef(new Animated.Value(400)).current;

  useEffect(() => {
    if (req) {
      y.setValue(400);
      Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 160 }).start();
    }
  }, [req, y]);

  if (!req) return null;
  const bio = req.decision.tier === 'biometric';
  const accent = bio ? C.butter : C.apricot;

  return (
    <View style={StyleSheet.absoluteFill}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,6,9,0.55)' }]} onPress={() => resolveApproval(false)} />
      <Animated.View style={[styles.sheet, { transform: [{ translateY: y }] }]}>
        <View style={styles.grip} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}>
            {bio ? <Fingerprint size={16} color={accent} strokeWidth={1.6} /> : <ShieldCheck size={16} color={accent} strokeWidth={1.6} />}
            <Eyebrow color={accent}>Action needs your approval</Eyebrow>
          </Row>
          <Pill label={`Rule ${req.decision.rule}`} color={accent} />
        </Row>

        <Text style={[T.h1, { fontSize: 22, marginTop: 14 }]}>{req.title}</Text>
        {req.action.rationale ? <Text style={[T.dim, { marginTop: 6 }]}>{req.action.rationale}</Text> : null}

        {req.lines.length > 0 && (
          <View style={styles.details}>
            {req.lines.map((l, i) => (
              <View key={l.label}>
                {i > 0 && <Divider />}
                <View style={styles.line}>
                  <Text style={[T.eyebrow, { width: 54, marginTop: 2 }]}>{l.label}</Text>
                  <Text style={[T.body, { flex: 1, fontSize: 13.5, lineHeight: 19 }]}>{l.value}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        <Row gap={6} style={{ marginTop: 12 }}>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: req.decision.reversible ? C.mint : C.rose }} />
          <Text style={[T.small, { color: C.textDim }]}>
            {bio
              ? 'Shown on this screen only. Never written to the ledger, never sent to the cloud.'
              : `${req.decision.reversible ? 'Reversible.' : 'Not reversible once sent.'} Names and numbers were filled in on this ${Platform.OS === 'web' ? 'device' : 'phone'}; the planner saw aliases only.`}
          </Text>
        </Row>

        <Row style={{ justifyContent: 'space-between', marginTop: 22 }}>
          <HoldButton label={bio ? (Platform.OS === 'web' ? 'Hold to reveal' : 'Hold, then verify') : 'Hold to approve'} color={accent} onComplete={() => resolveApproval(true)} />
          <Pressable onPress={() => resolveApproval(false)} style={({ pressed }) => [styles.decline, { opacity: pressed ? 0.6 : 1 }]}>
            <X size={14} color={C.textDim} strokeWidth={1.8} />
            <Text style={{ fontFamily: F.sansMed, fontSize: 13, color: C.textDim }}>Decline</Text>
          </Pressable>
        </Row>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: hair,
    borderColor: C.hairlineStrong,
    padding: 20,
    paddingBottom: 34,
  },
  grip: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: C.hairlineStrong, marginBottom: 14 },
  details: { marginTop: 16, borderRadius: 14, borderWidth: hair, borderColor: C.hairline, backgroundColor: tint('#FFFFFF', 0.02), paddingHorizontal: 12 },
  line: { flexDirection: 'row', paddingVertical: 10, gap: 10 },
  decline: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: hair, borderColor: C.hairlineStrong },
});
