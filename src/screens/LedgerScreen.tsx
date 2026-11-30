import { ArrowUpRight, Trash2 } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatBytes } from '../core/privacy';
import { setState, useStore } from '../core/store';
import { Enclave } from '../native/Enclave';
import { Card, Eyebrow, Payload, Pill, Row, Stat } from '../ui/atoms';
import { C, T, hair, verdictColor } from '../ui/theme';

function time(ms: number) {
  const d = new Date(ms);
  return `${`${d.getHours()}`.padStart(2, '0')}:${`${d.getMinutes()}`.padStart(2, '0')}:${`${d.getSeconds()}`.padStart(2, '0')}`;
}

export function LedgerScreen() {
  const ledger = useStore((s) => s.ledger);
  const turns = useStore((s) => s.turns);
  const total = ledger.reduce((n, e) => n + e.bytes, 0);
  const redactions = ledger.reduce((n, e) => n + e.redactions, 0);
  const denied = ledger.filter((e) => e.verdict === 'deny').length;
  const local = turns.filter((t) => t.route === 'local').length;

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <Eyebrow>Outbound ledger</Eyebrow>
      <Text style={[T.h1, { marginTop: 8 }]}>What the cloud knows</Text>
      <Text style={[T.dim, { marginTop: 6 }]}>Every byte that left this device, exactly as it was sent. Recorded locally and sealed at rest.</Text>

      <Card style={{ marginTop: 18 }}>
        <Row gap={12}>
          <Stat value={formatBytes(total)} label="Sent" color={C.lavender} />
          <Stat value={`${redactions}`} label="Redactions" color={C.apricot} />
          <Stat value={`${denied}`} label="Denied" color={C.rose} />
          <Stat value={`${local}`} label="Local only" color={C.mint} />
        </Row>
      </Card>

      <Row style={{ justifyContent: 'space-between', marginTop: 26, marginBottom: 10 }}>
        <Eyebrow>{ledger.length ? `${ledger.length} transmissions` : 'Nothing sent yet'}</Eyebrow>
        {(ledger.length > 0 || turns.length > 0) && (
          <Pressable
            hitSlop={10}
            onPress={() => {
              setState({ ledger: [], turns: [] });
              Enclave.seal('ledger', '[]').catch(() => {});
            }}
          >
            <Row gap={5}>
              <Trash2 size={11} color={C.textFaint} strokeWidth={1.8} />
              <Text style={[T.eyebrow, { fontSize: 9 }]}>Clear history</Text>
            </Row>
          </Pressable>
        )}
      </Row>
      {ledger.length === 0 && <Text style={T.dim}>Requests answered on device never appear here, because nothing leaves the phone.</Text>}

      <View style={{ gap: 10 }}>
        {ledger.map((e) => (
          <View key={e.id} style={styles.entry}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6}>
                <ArrowUpRight size={11} color={verdictColor(e.verdict)} strokeWidth={2} />
                <Text style={[T.num, { fontSize: 10.5, color: C.textFaint }]}>{time(e.at)}</Text>
                <Text style={[T.num, { fontSize: 10.5, color: C.textDim }]}>{formatBytes(e.bytes)}</Text>
              </Row>
              <Row gap={6}>
                {e.redactions > 0 && <Pill label={`${e.redactions} redacted`} color={C.apricot} />}
                <Pill label={e.verdict} color={verdictColor(e.verdict)} />
              </Row>
            </Row>
            <Text style={[T.body, { fontSize: 13, marginTop: 8 }]} numberOfLines={2}>
              {e.purpose}
            </Text>
            <View style={styles.payload}>
              <Payload text={e.payload} />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  entry: { backgroundColor: C.surface, borderRadius: 14, borderWidth: hair, borderColor: C.hairline, padding: 12 },
  payload: { marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: C.ink, borderWidth: hair, borderColor: C.hairline },
});
