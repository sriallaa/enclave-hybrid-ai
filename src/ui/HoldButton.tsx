import * as Haptics from 'expo-haptics';
import React, { useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { C, F, tint } from './theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Press-and-hold confirmation. A single accidental tap can never approve an action: the user has
 * to hold for the full duration while the ring fills. Releasing early cancels with a soft haptic.
 */
export function HoldButton({ label, color = C.mint, duration = 1100, onComplete }: { label: string; color?: string; duration?: number; onComplete: () => void }) {
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const done = useRef(false);
  const size = 54;
  const stroke = 2.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  const start = () => {
    done.current = false;
    setHolding(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(progress, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: false }).start(({ finished }) => {
      if (finished && !done.current) {
        done.current = true;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onComplete();
      }
    });
  };
  const cancel = () => {
    setHolding(false);
    if (done.current) return;
    progress.stopAnimation();
    Animated.timing(progress, { toValue: 0, duration: 220, useNativeDriver: false }).start();
  };

  return (
    <Pressable onPressIn={start} onPressOut={cancel} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={tint(color, 0.18)} strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [circ, 0] })}
          />
        </Svg>
        <View style={{ width: size - 16, height: size - 16, borderRadius: 999, backgroundColor: holding ? tint(color, 0.22) : tint(color, 0.1) }} />
      </View>
      <View>
        <Text style={{ fontFamily: F.sansSemi, fontSize: 15, color }}>{label}</Text>
        <Text style={{ fontFamily: F.mono, fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>{holding ? 'keep holding' : `hold ${(duration / 1000).toFixed(1)}s to confirm`}</Text>
      </View>
    </Pressable>
  );
}
