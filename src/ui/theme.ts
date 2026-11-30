import { StyleSheet } from 'react-native';
import type { Side, Verdict } from '../core/types';

export const C = {
  ink: '#0B0C10',
  surface: '#111318',
  surface2: '#171A21',
  surface3: '#1E222B',
  hairline: 'rgba(255,255,255,0.07)',
  hairlineStrong: 'rgba(255,255,255,0.12)',
  text: '#ECEEF3',
  textDim: '#A3A9B7',
  textFaint: '#5F6676',

  mint: '#9EE6C4', // on-device
  lavender: '#B9B4FF', // cloud
  apricot: '#FFCFA8', // policy
  rose: '#FF9DAA', // denied / blocked
  butter: '#F3E4A2', // memory
  sky: '#A8D8F0', // web
} as const;

export const tint = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const sideColor = (s: Side) => (s === 'device' ? C.mint : s === 'cloud' ? C.lavender : C.apricot);
export const verdictColor = (v?: Verdict) => (v === 'deny' ? C.rose : v === 'narrow' ? C.apricot : C.mint);

export const F = {
  sans: 'Inter_400Regular',
  sansMed: 'Inter_500Medium',
  sansSemi: 'Inter_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMed: 'JetBrainsMono_500Medium',
};

export const T = StyleSheet.create({
  eyebrow: { fontFamily: F.monoMed, fontSize: 10, letterSpacing: 1.4, color: C.textFaint, textTransform: 'uppercase' },
  h1: { fontFamily: F.sansSemi, fontSize: 26, letterSpacing: -0.6, color: C.text },
  h2: { fontFamily: F.sansSemi, fontSize: 17, letterSpacing: -0.2, color: C.text },
  body: { fontFamily: F.sans, fontSize: 14.5, lineHeight: 21, color: C.text },
  dim: { fontFamily: F.sans, fontSize: 13, lineHeight: 18.5, color: C.textDim },
  small: { fontFamily: F.sans, fontSize: 11.5, color: C.textFaint },
  mono: { fontFamily: F.mono, fontSize: 11.5, lineHeight: 17, color: C.textDim },
  num: { fontFamily: F.monoMed, fontVariant: ['tabular-nums'] },
});

export const hair = StyleSheet.hairlineWidth;
