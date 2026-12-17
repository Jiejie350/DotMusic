import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { usePlayer } from './player';
import { Icon, type IconName } from './icons';

type Tab = 'library' | 'search' | 'yours' | 'settings';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'library', label: 'Home', icon: 'home' },
  { id: 'search', label: 'Search', icon: 'search' },
  { id: 'yours', label: 'Library', icon: 'library' },
  { id: 'settings', label: 'Profile', icon: 'user' },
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
              <Icon name={t.icon} size={23} tint={on ? '#D71920' : '#8A8A8A'} />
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
