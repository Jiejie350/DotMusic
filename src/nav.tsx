import React from 'react';
import { Image, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { usePlayer } from './player';
import { Icon } from './icons';

type Tab = 'library' | 'search' | 'yours' | 'settings';
const TABS: { id: Tab; label: string; d: string }[] = [
  { id: 'library', label: 'Home', d: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z' },
  { id: 'search', label: 'Search', d: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z' },
  { id: 'yours', label: 'Library', d: 'M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9H9V9h10v2zm-4 4H9v-2h6v2zm4-8H9V5h10v2z' },
  { id: 'settings', label: 'Profile', d: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z' },
];
const glass = { backgroundColor: 'rgba(30,31,34,0.93)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' } as const;

export function NavBar({ active, onGo, onPlayer }: { active: Tab; onGo: (t: Tab) => void; onPlayer: () => void }) {
  const { song } = usePlayer();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, bottom: 12, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ ...glass, flex: 1, height: 58, borderRadius: 29, padding: 4, flexDirection: 'row' }}>
        {TABS.map(t => {
          const on = t.id === active;
          return (
            <Pressable key={t.id} onPress={() => onGo(t.id)} accessibilityRole="button" accessibilityLabel={t.label} accessibilityState={{ selected: on }}
              style={{ flex: 1, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,0.09)' : 'transparent' }}>
              <Svg width={24} height={24} viewBox="0 0 24 24"><Path d={t.d} fill={on ? '#B9B1A5' : '#6E7684'} /></Svg>
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={() => song && onPlayer()} accessibilityRole="button" accessibilityLabel="Now playing"
        style={{ ...glass, width: 58, height: 58, borderRadius: 29, marginLeft: 12, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, overflow: 'hidden', backgroundColor: '#D71920', alignItems: 'center', justifyContent: 'center' }}>
          {song?.art
            ? <Image source={{ uri: song.art }} style={{ width: 46, height: 46 }} />
            : <Icon name="music" size={22} />}
        </View>
      </Pressable>
    </View>
  );
}
