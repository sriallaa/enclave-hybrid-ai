import { ArrowUpRight, Check, Cpu, Cloud, ShieldAlert, ShieldCheck, Shield, Globe, MapPin, Bookmark, Smartphone } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { TraceEvent, Turn } from '../core/types';
import { byteLength, formatBytes } from '../core/privacy';
import { Dot, Eyebrow, Payload, Pill, Row } from './atoms';
import { C, F, T, hair, sideColor, tint, verdictColor } from './theme';

function clock(ms: number) {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => `${n}`.padStart(2, '0')).join(':');
}

function fmtMs(ms?: number) {
  if (ms == null) return '';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

function iconFor(e: TraceEvent, color: string) {
  const p = { size: 12, color, strokeWidth: 1.8 };
  switch (e.kind) {
    case 'route':
      return <Cpu {...p} />;
    case 'plan':
      return <Cloud {...p} />;
    case 'vault':
      return <ArrowUpRight {...p} />;
    case 'guard':
      return e.verdict === 'deny' || e.rule === 'G-05' ? <ShieldAlert {...p} /> : <ShieldCheck {...p} />;
    case 'web':
      return e.title.startsWith('Maps') ? <MapPin {...p} /> : <Globe {...p} />;
    case 'action':
      return e.verdict === 'deny' ? <Shield {...p} /> : <Smartphone {...p} />;
    case 'memory':
      return <Bookmark {...p} />;
    default:
      return <Check {...p} />;
  }
}

function sideLabel(e: TraceEvent) {
  if (e.kind === 'vault') return 'Cloud asks device';
  return e.side === 'device' ? 'On device' : e.side === 'cloud' ? 'Cloud' : 'Device policy';
}

function EventRow({ e, last, live }: { e: TraceEvent; last: boolean; live: boolean }) {
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [fade]);
  const color = e.verdict === 'deny' ? C.rose : e.rule === 'G-05' ? C.apricot : e.kind === 'memory' ? C.butter : e.kind === 'web' ? C.sky : sideColor(e.side);
  const meta = [sideLabel(e), e.model, fmtMs(e.ms)].filter(Boolean).join('  ·  ');

  return (
    <Animated.View style={[styles.row, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}>
      <View style={styles.rail}>
        <View style={[styles.node, { borderColor: tint(color, 0.5), backgroundColor: tint(color, 0.1) }]}>{iconFor(e, color)}</View>
        {!last && <View style={styles.line} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 4 : 16 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={[T.eyebrow, { color: tint(color, 0.85), fontSize: 9.5 }]} numberOfLines={1}>
            {meta}
          </Text>
          {e.rule ? <Text style={[T.eyebrow, { fontSize: 9 }]}>{e.rule}</Text> : null}
        </Row>
        <Text style={[T.body, { fontFamily: F.sansMed, fontSize: 14, marginTop: 3 }]}>{e.title}</Text>
        {e.detail && e.kind !== 'web' ? <Text style={[T.dim, { marginTop: 2, fontSize: 12.5 }]}>{e.detail}</Text> : null}

        {e.plan && <PlanList steps={e.plan.steps} current={e.plan.current} finished={!live} />}

        {e.outbound ? (
          <View style={[styles.payload, { borderColor: tint(verdictColor(e.verdict), 0.25) }]}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <Row gap={5}>
                <ArrowUpRight size={10} color={C.textFaint} strokeWidth={2} />
                <Eyebrow style={{ fontSize: 9 }}>Sent to cloud</Eyebrow>
              </Row>
              <Text style={[T.num, { fontSize: 9.5, color: C.textFaint }]}>{formatBytes(byteLength(e.outbound))}</Text>
            </Row>
            <Payload text={e.outbound} maxLines={6} />
          </View>
        ) : null}

        {e.sources && e.sources.length > 0 ? (
          <View style={{ marginTop: 8, gap: 5 }}>
            {e.sources.map((s, i) => (
              <Pressable key={i} onPress={() => s.uri && Linking.openURL(s.uri)} style={styles.source}>
                <Text style={[T.num, { fontSize: 9.5, color: C.textFaint, width: 14 }]}>{i + 1}</Text>
                <Text style={[T.dim, { fontSize: 12, flex: 1 }]} numberOfLines={1}>
                  {s.title}
                </Text>
                {e.title.startsWith('Maps') ? <Text style={styles.gmaps}>Google Maps</Text> : <ArrowUpRight size={11} color={C.textFaint} strokeWidth={1.8} />}
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

function PlanList({ steps, current, finished }: { steps: string[]; current: number; finished: boolean }) {
  return (
    <View style={{ marginTop: 8, gap: 6 }}>
      {steps.map((s, i) => {
        const done = finished || i < current;
        const active = !finished && i === current;
        return (
          <Row key={i} gap={9} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 14, alignItems: 'center', paddingTop: 3 }}>
              {done ? (
                <Check size={11} color={C.lavender} strokeWidth={2.2} />
              ) : active ? (
                <Dot color={C.lavender} pulse size={5} />
              ) : (
                <View style={{ width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: C.textFaint }} />
              )}
            </View>
            <Text style={[T.dim, { flex: 1, fontSize: 12.5, color: done ? C.textFaint : active ? C.text : C.textDim, textDecorationLine: done && !finished ? 'line-through' : 'none' }]}>{s}</Text>
          </Row>
        );
      })}
    </View>
  );
}

function Thinking() {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <Row gap={10} style={{ paddingLeft: 4, paddingVertical: 6 }}>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: 4,
            height: 4,
            borderRadius: 2,
            backgroundColor: C.textDim,
            opacity: a.interpolate({ inputRange: [0, 0.33 * i, 0.33 * i + 0.2, 1], outputRange: [0.2, 0.2, 1, 0.2], extrapolate: 'clamp' }),
          }}
        />
      ))}
      <Text style={[T.eyebrow, { fontSize: 9.5 }]}>working</Text>
    </Row>
  );
}

export function TurnView({ turn }: { turn: Turn }) {
  const guards = turn.events.filter((e) => e.kind === 'guard').length;
  const denied = turn.events.filter((e) => e.verdict === 'deny').length;
  return (
    <View style={{ marginBottom: 28 }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={[T.num, { fontSize: 10, color: C.textFaint }]}>{clock(turn.startedAt)}</Text>
        {turn.route ? <Pill label={turn.route === 'local' ? 'On device' : 'Split-brain'} color={turn.route === 'local' ? C.mint : C.lavender} /> : null}
      </Row>
      <Text style={[T.h2, { fontSize: 19, lineHeight: 25, letterSpacing: -0.3, marginBottom: 16 }]}>{turn.goal}</Text>

      <View>
        {turn.events.map((e, i) => (
          <EventRow key={e.id} e={e} last={i === turn.events.length - 1 && turn.done} live={!turn.done} />
        ))}
        {!turn.done && <Thinking />}
      </View>

      {turn.answer ? (
        <View style={styles.answer}>
          <Text style={[T.body, { fontSize: 15, lineHeight: 22.5 }]}>{turn.answer}</Text>
          <View style={styles.answerFoot}>
            <Row gap={14}>
              <Row gap={5}>
                <ArrowUpRight size={11} color={turn.bytesOut ? C.lavender : C.mint} strokeWidth={2} />
                <Text style={[T.num, { fontSize: 10.5, color: C.textDim }]}>{formatBytes(turn.bytesOut)} sent</Text>
              </Row>
              <Row gap={5}>
                <ShieldCheck size={11} color={C.mint} strokeWidth={2} />
                <Text style={[T.num, { fontSize: 10.5, color: C.textDim }]}>{guards} checks</Text>
              </Row>
              {denied > 0 && (
                <Row gap={5}>
                  <ShieldAlert size={11} color={C.rose} strokeWidth={2} />
                  <Text style={[T.num, { fontSize: 10.5, color: C.textDim }]}>{denied} blocked</Text>
                </Row>
              )}
            </Row>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  rail: { width: 24, alignItems: 'center' },
  node: { width: 24, height: 24, borderRadius: 8, borderWidth: hair, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: hair, backgroundColor: C.hairlineStrong, marginTop: 4 },
  payload: { marginTop: 8, borderRadius: 10, borderWidth: hair, backgroundColor: C.surface, padding: 10 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: C.surface, borderWidth: hair, borderColor: C.hairline },
  gmaps: { fontFamily: 'sans-serif', fontWeight: '400', fontSize: 12, color: '#FFFFFF' },
  answer: { marginTop: 14, backgroundColor: C.surface2, borderRadius: 18, borderWidth: hair, borderColor: C.hairlineStrong, padding: 16 },
  answerFoot: { marginTop: 14, paddingTop: 10, borderTopWidth: hair, borderTopColor: C.hairline },
});
