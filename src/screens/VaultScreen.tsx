import { Eye, Lock, RotateCcw, Trash2, KeyRound } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { biometric } from '../core/executor';
import { getState, setState, useStore } from '../core/store';
import { dayLabel, resetVault, saveVault, vaultCounts } from '../core/vault';
import { Enclave, type SealInfo } from '../native/Enclave';
import { Card, Divider, Eyebrow, GhostButton, Pill, Row } from '../ui/atoms';
import { C, F, T, hair, tint } from '../ui/theme';

export function VaultScreen() {
  const vault = useStore((s) => s.vault);
  const aliases = useStore((s) => s.aliases);
  const [info, setInfo] = useState<SealInfo | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    Enclave.sealInfo('vault').then(setInfo).catch(() => {});
  }, [vault]);

  if (!vault || !aliases) return null;
  const counts = vaultCounts(vault);

  const reveal = async (id: string) => {
    if (revealed[id]) return setRevealed((r) => ({ ...r, [id]: false }));
    if (await biometric('Reveal sensitive note')) setRevealed((r) => ({ ...r, [id]: true }));
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <Eyebrow>Encrypted vault</Eyebrow>
      <Text style={[T.h1, { marginTop: 8 }]}>Lives only here</Text>
      <Text style={[T.dim, { marginTop: 6 }]}>Contacts, schedule, messages and notes the assistant can reason over. Sealed at rest; decrypted only in memory.</Text>

      <Card style={{ marginTop: 18, gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}>
            <KeyRound size={14} color={C.mint} strokeWidth={1.7} />
            <Text style={[T.body, { fontFamily: F.sansMed }]}>{info?.algorithm ?? 'AES-256-GCM'}</Text>
          </Row>
          <Pill label={info?.hardware ? 'Hardware-backed' : 'Keystore'} color={C.mint} />
        </Row>
        <View style={styles.hex}>
          <Text style={[T.mono, { fontSize: 10.5, color: C.textFaint, letterSpacing: 0.5 }]} numberOfLines={2}>
            {info ? info.preview.match(/.{1,4}/g)?.join(' ') : '····'}
          </Text>
        </View>
        <Row gap={18}>
          <Meta label="On disk" value={info ? `${(info.bytes / 1024).toFixed(1)} KB` : '—'} />
          <Meta label="Key" value={info?.keystore ?? 'AndroidKeyStore'} />
          <Meta label="Sensitive" value={`${counts.sensitive} locked`} />
        </Row>
      </Card>

      <Section title="Contacts" count={counts.contacts}>
        {vault.contacts.map((c, i) => (
          <View key={c.id}>
            {i > 0 && <Divider />}
            <Row style={styles.item}>
              <View style={{ flex: 1 }}>
                <Text style={[T.body, { fontSize: 14 }]}>{c.name}</Text>
                <Text style={[T.small, { marginTop: 2 }]}>{c.relation} · {c.area}</Text>
              </View>
              <Text style={[styles.alias]}>{aliases.aliasFor(c.name)}</Text>
            </Row>
          </View>
        ))}
      </Section>

      <Section title="Calendar" count={counts.calendar}>
        {[...vault.calendar].sort((a, b) => a.dayOffset - b.dayOffset).map((e, i) => (
          <View key={e.id}>
            {i > 0 && <Divider />}
            <Row style={styles.item}>
              <Text style={[T.num, { width: 74, fontSize: 10.5, color: C.textFaint }]}>{dayLabel(e.dayOffset)}</Text>
              <Text style={[T.body, { flex: 1, fontSize: 13.5 }]}>{e.title}</Text>
              <Text style={[T.num, { fontSize: 10.5, color: C.textDim }]}>{e.start}</Text>
            </Row>
          </View>
        ))}
      </Section>

      <Section title="Messages" count={counts.messages}>
        {vault.messages.map((m, i) => (
          <View key={m.id}>
            {i > 0 && <Divider />}
            <View style={styles.item}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={[T.small, { color: C.textDim }]}>{m.from}</Text>
                <Text style={[T.num, { fontSize: 10, color: C.textFaint }]}>{m.daysAgo === 0 ? 'today' : `${m.daysAgo}d`}</Text>
              </Row>
              <Text style={[T.dim, { marginTop: 3, color: C.text }]} numberOfLines={2}>{m.text}</Text>
            </View>
          </View>
        ))}
      </Section>

      <Section title="Notes" count={counts.notes}>
        {vault.notes.map((n, i) => (
          <View key={n.id}>
            {i > 0 && <Divider />}
            <Row style={styles.item}>
              {n.sensitive && !revealed[n.id] ? (
                <Row gap={8} style={{ flex: 1 }}>
                  <Lock size={12} color={C.butter} strokeWidth={1.8} />
                  <Text style={[T.mono, { color: C.textFaint }]}>{'•'.repeat(18)}</Text>
                </Row>
              ) : (
                <Text style={[T.dim, { flex: 1, color: C.text }]}>{n.text}</Text>
              )}
              {n.sensitive && (
                <Pressable onPress={() => reveal(n.id)} hitSlop={10}>
                  <Eye size={14} color={revealed[n.id] ? C.butter : C.textFaint} strokeWidth={1.7} />
                </Pressable>
              )}
            </Row>
          </View>
        ))}
      </Section>

      <Section title="Learned memory" count={counts.memory}>
        {vault.memories.length === 0 && <Text style={[T.small, styles.item]}>The planner can save durable preferences here. They stay encrypted on device.</Text>}
        {vault.memories.map((m, i) => (
          <View key={m.learnedAt}>
            {i > 0 && <Divider />}
            <Row style={styles.item}>
              <Text style={[T.dim, { flex: 1, color: C.text }]}>{m.text}</Text>
              <Pressable
                hitSlop={10}
                onPress={async () => {
                  const v = getState().vault!;
                  const updated = { ...v, memories: v.memories.filter((x) => x !== m) };
                  setState({ vault: updated });
                  await saveVault(updated);
                }}
              >
                <Trash2 size={13} color={C.textFaint} strokeWidth={1.7} />
              </Pressable>
            </Row>
          </View>
        ))}
      </Section>

      <View style={{ marginTop: 24, alignItems: 'flex-start' }}>
        <GhostButton
          label="Reset demo vault"
          icon={<RotateCcw size={12} color={C.textDim} strokeWidth={1.8} />}
          onPress={async () => setState({ vault: await resetVault() })}
        />
      </View>
    </ScrollView>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 3 }}>
      <Eyebrow style={{ fontSize: 8.5 }}>{label}</Eyebrow>
      <Text style={[T.num, { fontSize: 11, color: C.textDim }]}>{value}</Text>
    </View>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 24 }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <Eyebrow>{title}</Eyebrow>
        <Text style={[T.num, { fontSize: 10, color: C.textFaint }]}>{`${count}`.padStart(2, '0')}</Text>
      </Row>
      <View style={styles.section}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  hex: { backgroundColor: C.ink, borderRadius: 8, padding: 10, borderWidth: hair, borderColor: C.hairline },
  section: { backgroundColor: C.surface, borderRadius: 14, borderWidth: hair, borderColor: C.hairline, paddingHorizontal: 12 },
  item: { paddingVertical: 11, gap: 10 },
  alias: { fontFamily: F.mono, fontSize: 10.5, color: C.lavender, backgroundColor: tint(C.lavender, 0.08), paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' },
});
