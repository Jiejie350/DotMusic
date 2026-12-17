import React, { ReactNode, useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Rect } from 'react-native-svg';
import { color, ease, easedFade, glow, GUTTER, hsl, MIN_TEXT, mono } from './theme';
import type { Status } from './types';

export function Label({ children, tint = color.dim, size = MIN_TEXT, style, lines = 1 }: {
  children: ReactNode; tint?: string; size?: number; style?: any; lines?: number;
}) {
  return (
    <Text numberOfLines={lines} ellipsizeMode="tail"
      style={[{ fontFamily: mono, fontSize: Math.max(size, MIN_TEXT), letterSpacing: 1.2, color: tint, fontWeight: '400' }, style]}>
      {children}
    </Text>
  );
}

/** Every pressable keeps a visible focus ring for keyboards, switch access and TV remotes. */
function useFocus() {
  const [focused, set] = useState(false);
  return { focused, props: { focusable: true, onFocus: () => set(true), onBlur: () => set(false) } };
}
const ring = (on: boolean, r = 6): ViewStyle => ({ borderWidth: 2, borderColor: on ? color.accentText : 'transparent', borderRadius: r });

export function Btn({ label, onPress, accent }: { label: string; onPress: () => void; accent?: boolean }) {
  const f = useFocus();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} {...f.props}
      style={{ paddingVertical: 9, paddingHorizontal: 14, marginRight: 8, marginVertical: 3, borderRadius: 30,
        backgroundColor: accent ? '#211A1C' : color.surface,
        borderWidth: f.focused ? 2 : 1, borderColor: f.focused || accent ? color.accentText : color.line }}>
      <Label tint={accent ? color.accentText : color.text} style={{ fontFamily: undefined, fontWeight: '800', letterSpacing: 0.5 }}>{label}</Label>
    </Pressable>
  );
}

export function Row({ onPress, onLongPress, children }: { onPress: () => void; onLongPress?: () => void; children: ReactNode }) {
  const f = useFocus();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} {...f.props}
      android_ripple={{ color: color.line }}
      style={{ paddingVertical: 12, paddingHorizontal: 14, marginHorizontal: GUTTER, marginTop: 8, borderRadius: 15, backgroundColor: color.surface,
        borderWidth: f.focused ? 2 : 1, borderColor: f.focused ? color.accentText : color.line }}>
      {children}
    </Pressable>
  );
}

export type GlyphKind = 'play' | 'pause' | 'next' | 'prev';
export function Glyph({ kind, tint, size }: { kind: GlyphKind; tint: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={tint}>
      {kind === 'play' && <Path d="M6 3 L21 12 L6 21 Z" />}
      {kind === 'pause' && (<><Rect x="5" y="3" width="5" height="18" /><Rect x="14" y="3" width="5" height="18" /></>)}
      {kind === 'next' && (<><Path d="M3 3 L17 12 L3 21 Z" /><Rect x="18" y="3" width="3" height="18" /></>)}
      {kind === 'prev' && (<><Path d="M21 3 L7 12 L21 21 Z" /><Rect x="3" y="3" width="3" height="18" /></>)}
    </Svg>
  );
}

export function CircleBtn({ size, filled, kind, onPress, label }: {
  size: number; filled?: boolean; kind: GlyphKind; onPress: () => void; label: string;
}) {
  const f = useFocus();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} {...f.props}
      style={[
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' },
        filled ? { backgroundColor: color.text, ...glow } : { borderWidth: 1, borderColor: color.dotOff },
        f.focused && { borderWidth: 2, borderColor: color.accentText },
      ]}>
      <Glyph kind={kind} size={size * 0.36} tint={filled ? color.bg : color.text} />
    </Pressable>
  );
}

/** Progress bar (dots, or a solid line when `line` is set). Tap or drag to seek. */
export function DotBar({ progress, onSeek, line }: { progress: number; onSeek: (f: number) => void; line?: boolean }) {
  const [w, setW] = useState(1);
  const N = 36;
  const on = Math.floor(progress * N);
  const seek = (x: number) => onSeek(Math.max(0, Math.min(1, x / w)));
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onResponderGrant={e => seek(e.nativeEvent.locationX)}
      onResponderMove={e => seek(e.nativeEvent.locationX)}
      style={{ height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {line ? (
        <View pointerEvents="none" style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: color.dotOff }}>
          <View style={{ height: 4, borderRadius: 2, width: `${Math.min(100, progress * 100)}%`, backgroundColor: color.text }} />
        </View>
      ) : Array.from({ length: N }, (_, i) => (
        <View key={i} pointerEvents="none"
          style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i < on ? color.text : color.dotOff }} />
      ))}
    </View>
  );
}

/** Slim seek bar with a round white knob. Tap or drag to seek. */
export function SeekBar({ progress, onSeek }: { progress: number; onSeek: (f: number) => void }) {
  const [w, setW] = useState(1);
  const p = Math.max(0, Math.min(1, progress));
  const seek = (x: number) => onSeek(Math.max(0, Math.min(1, x / w)));
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onResponderGrant={e => seek(e.nativeEvent.locationX)}
      onResponderMove={e => seek(e.nativeEvent.locationX)}
      style={{ height: 40, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.22)' }}>
        <View style={{ height: 5, borderRadius: 3, width: `${p * 100}%`, backgroundColor: 'rgba(255,255,255,0.6)' }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, Math.min(w - 22, p * w - 11)), width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' }} />
    </View>
  );
}

export function EasedFade({ at, h = 32 }: { at: 'top' | 'bottom'; h?: number }) {
  const { colors, locations } = easedFade();
  return (
    <LinearGradient pointerEvents="none" colors={colors} locations={locations}
      start={{ x: 0, y: at === 'top' ? 0 : 1 }} end={{ x: 0, y: at === 'top' ? 1 : 0 }}
      style={{ position: 'absolute', left: 0, right: 0, [at]: 0, height: h }} />
  );
}

/**
 * Cross-fades between two blocks. Each block is flattened into one layer
 * (needsOffscreenAlphaCompositing), so overlapping text fades as a group instead of
 * showing through itself. Runs on the native driver.
 */
export function CrossFade({ id, children, height }: { id: string; children: ReactNode; height: number }) {
  type L = { id: string; node: ReactNode; v: Animated.Value };
  const [layers, setLayers] = useState<L[]>([{ id, node: children, v: new Animated.Value(1) }]);
  useEffect(() => {
    setLayers(prev => {
      const last = prev[prev.length - 1];
      if (last?.id === id) return [...prev.slice(0, -1), { ...last, node: children }];
      const v = new Animated.Value(0);
      const run = (val: Animated.Value, to: number) =>
        Animated.timing(val, { toValue: to, duration: 320, easing: ease, useNativeDriver: true }).start();
      run(v, 1);
      prev.forEach(l => run(l.v, 0));
      return [...prev.filter(l => l.id !== id), { id, node: children, v }];
    });
  }, [id, children]);
  // Cancelled when id changes again, so a stale timer can never remove the newest layer.
  useEffect(() => {
    const t = setTimeout(() => setLayers(cur => {
      const keep = cur.filter(l => l.id === id);
      return keep.length ? keep : cur;
    }), 360);
    return () => clearTimeout(t);
  }, [id]);
  return (
    <View style={{ height }}>
      {layers.map(l => (
        <Animated.View key={l.id} needsOffscreenAlphaCompositing
          style={[StyleSheet.absoluteFill, { opacity: l.v, justifyContent: 'center' }]}>
          {l.node}
        </Animated.View>
      ))}
    </View>
  );
}

const OPEN_QUOTES = ['"', '“', '‘', "'", '«', '„'];
/** A line of text whose opening quote mark hangs in the gutter so the words stay on the left edge. */
export function Hang({ text, size, tint, bold }: { text: string; size: number; tint: string; bold?: boolean }) {
  if (!text) return <View style={{ height: size * 1.4 }} />;
  const q = OPEN_QUOTES.includes(text[0]) ? text[0] : '';
  const st = { letterSpacing: -0.3, fontSize: size, lineHeight: size * 1.4, color: tint, fontWeight: bold ? ('700' as const) : ('400' as const) };
  return (
    <View>
      {q ? <Text style={[st, { position: 'absolute', left: -size * 0.55 }]}>{q}</Text> : null}
      <Text style={st}>{q ? text.slice(1) : text}</Text>
    </View>
  );
}

export function Field({ value, hint, onChange, onSubmit, secure }: {
  value: string; hint: string; onChange: (v: string) => void; onSubmit?: () => void; secure?: boolean;
}) {
  const f = useFocus();
  const single = !!onSubmit || !!secure;
  return (
    <TextInput value={value} onChangeText={onChange} placeholder={hint} placeholderTextColor={color.dim}
      multiline={!single} secureTextEntry={secure} returnKeyType={onSubmit ? 'search' : undefined}
      onSubmitEditing={onSubmit} autoCapitalize="none" autoCorrect={false} {...f.props}
      style={{
        fontSize: 14, color: color.text, maxHeight: 96, paddingVertical: 12, paddingHorizontal: 15,
        borderRadius: 15, backgroundColor: color.surface,
        borderWidth: f.focused ? 2 : 1, borderColor: f.focused ? color.accentText : color.line,
      }} />
  );
}

export function ToggleRow({ title, desc, value, onChange }: { title: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 16 }}>
      <View style={{ flex: 1, paddingRight: 16 }}>
        <Label tint={color.text} size={13} lines={2} style={{ fontFamily: undefined, fontWeight: '800', letterSpacing: 0.3 }}>{title}</Label>
        {desc ? <Text style={{ color: color.dim, fontSize: 14, marginTop: 6 }}>{desc}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={title}
        trackColor={{ false: color.line, true: color.accent }} thumbColor={value ? color.text : color.dim} />
    </View>
  );
}

/** Status text leads with a word (ACTION NEEDED, FAILED, DONE, WORKING), so urgency never relies on color alone. */
export function StatusLine({ s }: { s: Status }) {
  if (!s.text) return null;
  const lead = { error: 'ACTION NEEDED', ok: 'DONE', busy: 'WORKING', '': '' }[s.kind];
  return (
    <Label tint={s.kind === 'error' ? color.accentText : color.text} lines={3} style={{ marginTop: 10, lineHeight: 18 }}>
      {lead ? `${lead} · ` : ''}{s.text}
    </Label>
  );
}

/** Bottom sheet used for the lyrics source list and the playlist picker. */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: hsl(4, 2, 0.6) }} onPress={onClose} />
      <View style={{ backgroundColor: color.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: GUTTER, paddingBottom: 32, maxHeight: '75%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Label tint={color.text} size={14}>{title}</Label>
          <Btn label="CLOSE" onPress={onClose} />
        </View>
        {children}
      </View>
    </Modal>
  );
}
