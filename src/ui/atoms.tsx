import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { C, F, T, hair, tint } from './theme';

/** Small status dot with an optional soft pulse halo. */
export function Dot({ color, pulse = false, size = 6 }: { color: string; pulse?: boolean; size?: number }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pulse) return;
    const loop = Animated.loop(
      Animated.timing(a, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, a]);
  return (
    <View style={{ width: size * 3, height: size * 3, alignItems: 'center', justifyContent: 'center' }}>
      {pulse && (
        <Animated.View
          style={{
            position: 'absolute',
            width: size * 3,
            height: size * 3,
            borderRadius: size * 1.5,
            backgroundColor: color,
            opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
          }}
        />
      )}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

export function Pill({ label, color, solid = false, style }: { label: string; color: string; solid?: boolean; style?: ViewStyle }) {
  return (
    <View
      style={[
        {
          paddingHorizontal: 7,
          paddingVertical: 2.5,
          borderRadius: 999,
          backgroundColor: solid ? color : tint(color, 0.1),
          borderWidth: hair,
          borderColor: tint(color, 0.35),
          alignSelf: 'flex-start',
        },
        style,
      ]}
    >
      <Text style={{ fontFamily: F.monoMed, fontSize: 9.5, letterSpacing: 0.8, color: solid ? C.ink : color, textTransform: 'uppercase' }}>{label}</Text>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) {
  return <View style={[styles.card, style as ViewStyle]}>{children}</View>;
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: hair, backgroundColor: C.hairline, marginLeft: inset }} />;
}

export function Eyebrow({ children, color, style }: { children: React.ReactNode; color?: string; style?: object }) {
  return <Text style={[T.eyebrow, color ? { color } : null, style]}>{children}</Text>;
}

export function Row({ children, gap = 8, style }: { children: React.ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Stat({ value, label, color = C.text }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[T.num, { fontSize: 20, color, letterSpacing: -0.5 }]}>{value}</Text>
      <Eyebrow>{label}</Eyebrow>
    </View>
  );
}

export function GhostButton({ label, onPress, color = C.textDim, icon }: { label: string; onPress: () => void; color?: string; icon?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.ghost, { opacity: pressed ? 0.6 : 1, borderColor: tint(color, 0.3) }]}>
      {icon}
      <Text style={{ fontFamily: F.sansMed, fontSize: 12.5, color }}>{label}</Text>
    </Pressable>
  );
}

/**
 * Renders text that crossed the device→cloud boundary: aliases are highlighted in lavender,
 * redaction placeholders become solid rose bars so it is obvious what was withheld.
 */
export function Payload({ text, maxLines }: { text: string; maxLines?: number }) {
  const parts = text.split(/(\bPerson_\d+\b|\[(?:PHONE|EMAIL|ACCOUNT|OTP|PAN|IFSC|SECRET|ADDRESS)\])/g);
  return (
    <Text style={[T.mono, { color: C.textDim }]} numberOfLines={maxLines}>
      {parts.map((p, i) => {
        if (/^Person_\d+$/.test(p)) {
          return (
            <Text key={i} style={{ color: C.lavender, backgroundColor: tint(C.lavender, 0.1) }}>
              {p}
            </Text>
          );
        }
        if (/^\[[A-Z]+\]$/.test(p)) {
          return (
            <Text key={i} style={{ color: C.rose, backgroundColor: tint(C.rose, 0.12) }}>
              {` ${p.slice(1, -1).toLowerCase()} `}
            </Text>
          );
        }
        return <Text key={i}>{p}</Text>;
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: hair,
    borderColor: C.hairline,
    padding: 14,
  },
  ghost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: hair,
  },
});
