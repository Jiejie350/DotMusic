import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, FlatList, Image, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { color, GUTTER, mono } from './theme';
import { Decrypt } from './motion';
import { canDownload, download, loadDownloads, removeDownload, useDownloads } from './downloads';
import { Btn, CircleBtn, CrossFade, DotBar, EasedFade, Field, Hang, Label, Row, Sheet, StatusLine, ToggleRow } from './ui';
import { chooseSource, cycleSleep, enqueue, jumpTo, seek, seekMs, skip, syncLock, toggle, usePlayer } from './player';
import { kv, secret, PROVIDERS, prefs, setLineBar, setLockLyrics, setProvider, setArtworkLookup } from './store';
import { browse, collectionTracks, search, type Collection } from './sources';
import { matchSong } from './importer';
import { addToList, deleteList, isFav, newList, removeFromList, toggleFav, useUserData } from './userdata';
import type { Album, Song, Status } from './types';

const fmt = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const Title = ({ children }: { children: string }) => (
  <Decrypt dot text={children} style={{ fontSize: 31, color: color.text, fontWeight: '900', letterSpacing: -1.1, marginTop: 18, marginBottom: 20 }} />
);
const Pad = { paddingHorizontal: GUTTER } as const;
const confirmDelete = (what: string, run: () => void) =>
  Alert.alert(`Delete ${what}?`, "This can't be undone.", [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: run }]);
const Divider = () => <View style={{ height: 1, backgroundColor: color.line, opacity: 0.6 }} />;

export function Header({ left, children }: { left: string; children?: React.ReactNode }) {
  return (
    <View style={{ ...Pad, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }}>
      <Btn label={left} onPress={() => {}} />
      {children}
    </View>
  );
}

function SongMenu({ song, onClose }: { song: Song | null; onClose: () => void }) {
  const ud = useUserData();
  const dl = useDownloads();
  const [view, setView] = useState<'menu' | 'list'>('menu');
  const [name, setName] = useState('');
  useEffect(() => { void loadDownloads(); setView('menu'); setName(''); }, [song?.id]);
  if (!song) return null;
  const fav = isFav(ud, song.id);
  const item = (title: string, sub: string, run: () => void, keepOpen = false) => (
    <Row key={title} onPress={() => { run(); if (!keepOpen) onClose(); }}>
      <Text style={{ color: color.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
      <Label style={{ marginTop: 3 }}>{sub.toUpperCase()}</Label>
    </Row>
  );
  return (
    <Sheet visible title={view === 'list' ? 'ADD TO PLAYLIST' : song.title.slice(0, 30).toUpperCase()} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        {view === 'menu' ? (
          <View>
            {item('Play next', 'After the current song', () => enqueue(song, true))}
            {item('Add to queue', 'At the end', () => enqueue(song, false))}
            {item(fav ? 'Remove from saved' : 'Save', fav ? 'Saved in your library' : 'Add to your library', () => toggleFav(song))}
            {item('Add to playlist', 'Pick or create one', () => setView('list'), true)}
            {canDownload(song) ? (
              song.id in dl.busy ? item(`Downloading ${dl.busy[song.id]}%`, 'Please wait', () => {}, true)
                : dl.saved[song.id] ? item('Downloaded', 'Tap to remove the offline copy', () => confirmDelete(`the download of ${song.title}`, () => void removeDownload(song.id)))
                : item('Download', 'Keep it for offline', () => void download(song))
            ) : null}
          </View>
        ) : (
          <View>
            {ud.lists.map(l => item(l.name, `${l.songs.length} songs`, () => addToList(l.id, song)))}
            <View style={{ marginTop: 12 }}>
              <Field value={name} hint="New playlist name" onChange={setName} />
              <View style={{ flexDirection: 'row', marginTop: 6 }}>
                <Btn label="CREATE AND ADD" accent onPress={() => { if (name.trim()) { addToList(newList(name.trim()), song); onClose(); } }} />
              </View>
            </View>
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const Dots = ({ onPress }: { onPress: () => void }) => (
  <Pressable onPress={e => { e.stopPropagation(); onPress(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="More options" style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
    <Text style={{ color: color.dim, fontSize: 22 }}>···</Text>
  </Pressable>
);

const SHELVES = [
  { title: 'Famous albums', kind: 'albums', q: 'greatest albums of all time' },
  { title: 'New albums', kind: 'albums', q: 'new albums 2026' },
  { title: 'Community playlists', kind: 'playlists', q: 'popular community playlists' },
  { title: 'Throwbacks', kind: 'playlists', q: 'throwback hits playlist' },
] as const;

function Shelf({ title, kind, q, onOpen }: { title: string; kind: 'albums' | 'playlists'; q: string; onOpen: (c: Collection) => void }) {
  const [items, setItems] = useState<Collection[]>([]);
  useEffect(() => { let live = true; browse(kind, q).then(r => { if (live && typeof r !== 'string') setItems(r); }); return () => { live = false; }; }, [kind, q]);
  if (!items.length) return null;
  return (
    <View style={{ marginTop: 25 }}>
      <Text style={{ color: color.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3, paddingHorizontal: GUTTER, marginBottom: 12 }}>{title}</Text>
      <FlatList horizontal data={items} keyExtractor={c => c.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER }}
        renderItem={({ item }) => (
          <Pressable onPress={() => onOpen(item)} style={{ width: 128, marginRight: 12 }}>
            <View style={{ width: 128, height: 128, borderRadius: 14, backgroundColor: color.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              {item.art ? <Image source={{ uri: item.art }} style={{ width: 128, height: 128 }} /> : <Text style={{ color: color.dim, fontSize: 28 }}>♫</Text>}
            </View>
            <Text numberOfLines={1} style={{ color: color.text, fontSize: 13, fontWeight: '700', marginTop: 8 }}>{item.title}</Text>
            <Text numberOfLines={1} style={{ color: color.dim, fontSize: 11, marginTop: 2 }}>{item.artist}</Text>
          </Pressable>
        )} />
    </View>
  );
}

export function CollectionScreen({ c, onPlay, onBack }: { c: Collection; onPlay: (list: Song[], i: number) => void; onBack: () => void }) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [menu, setMenu] = useState<Song | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'busy', text: 'Loading…' });
  useEffect(() => {
    let live = true;
    collectionTracks(c).then(r => {
      if (!live) return;
      if (typeof r === 'string') setStatus({ kind: 'error', text: `Couldn't load this: ${r}` });
      else { setSongs(r); setStatus(r.length ? { kind: '', text: '' } : { kind: 'error', text: 'Nothing in here.' }); }
    });
    return () => { live = false; };
  }, [c.url]);
  return (
    <View style={{ flex: 1 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 16 }}>
          {c.art ? <Image source={{ uri: c.art }} style={{ width: 96, height: 96, borderRadius: 14, marginRight: 14, backgroundColor: color.surface }} /> : null}
          <View style={{ flex: 1 }}>
            <Text numberOfLines={3} style={{ color: color.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.6 }}>{c.title}</Text>
            <Label style={{ marginTop: 5 }}>{`${c.artist || 'YT MUSIC'} · ${c.kind === 'albums' ? 'ALBUM' : 'PLAYLIST'}`.toUpperCase()}</Label>
          </View>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 14 }}>
          <Btn label="PLAY ALL" accent onPress={() => songs.length && onPlay(songs, 0)} />
        </View>
        <StatusLine s={status} />
      </View>
      <FlatList data={songs} keyExtractor={(s, i) => s.id + i} style={{ marginTop: 8 }} contentContainerStyle={{ paddingBottom: 24 }}
        renderItem={({ item, index }) => (
          <Row onPress={() => onPlay(songs, index)}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: color.text, fontSize: 15, fontWeight: '700' }}>{item.title}</Text>
                <Label style={{ marginTop: 3 }}>{`${item.artist} · ${fmt(item.durationMs)}`.toUpperCase()}</Label>
              </View>
              <Dots onPress={() => setMenu(item)} />
            </View>
          </Row>
        )} />
      <SongMenu song={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

export function LibraryScreen({ songs, denied, onPlay, onYours, onOpenPlayer, onOpenCollection }: {
  songs: Song[]; denied: boolean; onPlay: (i: number) => void;
  onYours: () => void; onOpenPlayer: () => void; onOpenCollection: (c: Collection) => void;
}) {
  const p = usePlayer();
  const [menu, setMenu] = useState<Song | null>(null);
  const featured = songs[0];
  const y = useRef(new Animated.Value(0)).current;
  const quick = [
    { title: 'Your library', sub: 'Saved music & playlists', glyph: '▤', action: onYours },
  ];
  return (
    <View style={{ flex: 1 }}>
      <Animated.FlatList data={songs}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })} scrollEventThrottle={16} keyExtractor={s => s.id} showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: p.song ? 12 : 28 }}
        ListHeaderComponent={
          <View>
            <Animated.View style={{ paddingHorizontal: GUTTER, paddingTop: 18, paddingBottom: 22,
              opacity: y.interpolate({ inputRange: [0, 140], outputRange: [1, 0], extrapolate: 'clamp' }),
              transform: [{ translateY: y.interpolate({ inputRange: [0, 140], outputRange: [0, 45], extrapolate: 'clamp' }) }] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ width: 27, height: 27, borderRadius: 9, backgroundColor: color.accent, alignItems: 'center', justifyContent: 'center', marginRight: 9 }}>
                    <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '900' }}>d</Text>
                  </View>
                  <Text style={{ fontFamily: mono, fontSize: 24, color: color.text, fontWeight: '900', letterSpacing: -1.5 }}>dot<Text style={{ color: color.accent }}>.</Text></Text>
                </View>
              </View>
              <Decrypt dot text="Your sound" style={{ color: color.text, fontSize: 31, fontWeight: '900', letterSpacing: -1.1, marginTop: 27 }} />
              <Text style={{ color: color.dim, fontSize: 14, marginTop: 5 }}>A home for everything you listen to.</Text>
            </Animated.View>

            <View style={{ paddingHorizontal: GUTTER }}>
              <LinearGradient colors={['#292929', '#171717', '#090909']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 19, minHeight: 174, overflow: 'hidden', borderWidth: 1, borderColor: '#3A3A3A' }}>
                <View style={{ position: 'absolute', right: -22, top: -34, width: 160, height: 160, borderRadius: 80, borderWidth: 24, borderColor: 'rgba(215,25,32,0.12)' }} />
                <View style={{ position: 'absolute', right: 28, top: 32, width: 12, height: 12, borderRadius: 6, backgroundColor: color.accent }} />
                <Label tint="#F5F5F5" size={10}>MADE FOR YOUR MOMENT</Label>
                <Text style={{ color: '#FFFFFF', fontSize: 24, lineHeight: 29, fontWeight: '900', letterSpacing: -0.6, marginTop: 13, maxWidth: 230 }}>
                  {featured ? 'Pick up where you left off.' : 'Your next favourite starts here.'}
                </Text>
                <Text style={{ color: '#BDBDBD', fontSize: 12, marginTop: 6 }}>{songs.length ? `${songs.length} tracks ready on this device` : 'Bring your music together in one place.'}</Text>
                <Pressable disabled={!featured} onPress={() => onPlay(0)} style={{ marginTop: 16, backgroundColor: '#F5F2F2', borderRadius: 30, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', opacity: featured ? 1 : 0.55 }}>
                  <Text style={{ color: '#080808', fontWeight: '800', fontSize: 12 }}>{featured ? '▶   PLAY MUSIC' : 'ADD YOUR MUSIC'}</Text>
                </Pressable>
              </LinearGradient>
            </View>

            {SHELVES.map(sh => <Shelf key={sh.title} title={sh.title} kind={sh.kind} q={sh.q} onOpen={onOpenCollection} />)}

            <View style={{ paddingHorizontal: GUTTER, marginTop: 25 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ color: color.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 }}>Jump back in</Text>
                <Label size={10}>{songs.length} TRACKS</Label>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {quick.map((q, i) => (
                  <Pressable key={q.title} onPress={q.action} style={{ flex: 1, minHeight: 88, borderRadius: 15, padding: 13, backgroundColor: i === 0 ? '#211A1C' : '#17191C', borderWidth: 1, borderColor: color.line }}>
                    <Text style={{ color: i === 0 ? '#FF4545' : '#D0D0D0', fontSize: 21 }}>{q.glyph}</Text>
                    <Text style={{ color: color.text, fontWeight: '800', fontSize: 12, marginTop: 8 }}>{q.title}</Text>
                    <Text style={{ color: color.dim, fontSize: 10, marginTop: 3 }}>{q.sub}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={{ paddingHorizontal: GUTTER, marginTop: 27, marginBottom: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: color.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 }}>On this device</Text>
            </View>
            {denied ? <View style={{ paddingHorizontal: GUTTER }}><StatusLine s={{ kind: 'error', text: 'Allow music access, or no songs can show.' }} /></View>
              : songs.length === 0 ? <View style={{ paddingHorizontal: GUTTER, paddingVertical: 20, borderRadius: 15, marginHorizontal: GUTTER, marginTop: 8, backgroundColor: color.surface }}><Text style={{ color: color.text, fontSize: 14, fontWeight: '700' }}>No local tracks yet</Text><Text style={{ color: color.dim, fontSize: 12, marginTop: 5 }}>Music stored on your device will appear here.</Text></View> : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <Pressable onPress={() => onPlay(index)} android_ripple={{ color: color.surface }} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: GUTTER }}>
            <View style={{ width: 49, height: 49, borderRadius: 11, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center', marginRight: 13, overflow: 'hidden' }}>
              {item.art ? <Image source={{ uri: item.art }} style={{ width: 49, height: 49 }} /> : <LinearGradient colors={['#333333', '#171717']} style={{ width: 49, height: 49, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#F5F5F5', fontSize: 21 }}>♫</Text></LinearGradient>}
            </View>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text numberOfLines={1} style={{ color: color.text, fontSize: 14, fontWeight: '700' }}>{item.title}</Text>
              <Text numberOfLines={1} style={{ color: color.dim, fontSize: 12, marginTop: 4 }}>{item.artist}</Text>
            </View>
            <Dots onPress={() => setMenu(item)} />
          </Pressable>
        )}
      />
      {p.song ? (
        <Pressable onPress={onOpenPlayer} style={{ marginHorizontal: 10, marginBottom: 8, padding: 10, borderRadius: 15, backgroundColor: '#171717', borderWidth: 1, borderColor: '#383838' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 42, height: 42, borderRadius: 9, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center', marginRight: 11, overflow: 'hidden' }}>
              {p.song.art ? <Image source={{ uri: p.song.art }} style={{ width: 42, height: 42 }} /> : <Text style={{ color: color.dim, fontSize: 17 }}>♫</Text>}
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text numberOfLines={1} style={{ color: color.text, fontSize: 13, fontWeight: '800' }}>{p.song.title}</Text>
              <Text numberOfLines={1} style={{ color: color.dim, fontSize: 11, marginTop: 3 }}>{p.cur || p.song.artist}</Text>
            </View>
            <Pressable onPress={e => { e.stopPropagation(); toggle(); }} hitSlop={12} accessibilityRole="button" accessibilityLabel={p.playing ? 'Pause' : 'Play'}>
              <Text style={{ color: color.text, fontSize: 21, paddingHorizontal: 8 }}>{p.playing ? 'Ⅱ' : '▶'}</Text>
            </Pressable>
          </View>
          <View style={{ height: 2, backgroundColor: '#555555', marginTop: 9, borderRadius: 2 }}><View style={{ width: `${p.dur ? Math.min(100, p.pos / p.dur * 100) : 0}%`, height: 2, backgroundColor: color.accent }} /></View>
        </Pressable>
      ) : null}
      <SongMenu song={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

const BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const blurStyle = (px: number) => (BLUR ? ({ filter: [{ blur: px }] } as any) : null);

export function PlayerScreen({ onBack, onQueue, onLyrics }: { onBack: () => void; onQueue: () => void; onLyrics: () => void }) {
  const p = usePlayer();
  const ud = useUserData();
  const dl = useDownloads();
  useEffect(() => { void loadDownloads(); }, []);
  const [panel, setPanel] = useState<'' | 'list'>('');
  const [newName, setNewName] = useState('');
  const [immersive, setImmersive] = useState(false);
  const [liveBackground, setLiveBackground] = useState(true);
  useEffect(() => { kv.get('pref_immersive').then(v => setImmersive(v === '1')); kv.get('pref_liveBg').then(v => setLiveBackground(v !== '0')); }, []);
  const song = p.song;
  const fav = !!song && isFav(ud, song.id);
  const sleep = p.sleepAt ? `SLEEP ${Math.max(1, Math.ceil((p.sleepAt - Date.now()) / 60000))}M` : 'SLEEP: OFF';
  const stage = useMemo(() => (
    <View>
      <View style={blurStyle(2)}><Hang text={p.prev} size={16} tint={color.dim} /></View>
      <View style={{ marginVertical: 8 }}><Hang text={p.cur} size={26} tint={color.text} bold /></View>
      <View style={blurStyle(2)}><Hang text={p.next} size={16} tint={color.dim} /></View>
    </View>
  ), [p.prev, p.cur, p.next]);

  return (
    <View style={{ flex: 1, ...Pad, backgroundColor: liveBackground ? '#0A0A0A' : color.bg }}>
      {liveBackground ? <LinearGradient pointerEvents="none" colors={['#292929', '#111111', '#0A090A']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.9 }} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }}>
        <Btn label="BACK" onPress={onBack} />
        <Btn label={sleep} onPress={cycleSleep} />
        <Btn label="QUEUE" onPress={onQueue} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        {song?.art && immersive ? <View style={{ alignItems: 'center', marginBottom: 22 }}><Image source={{ uri: song.art }} style={{ width: 230, height: 230, borderRadius: 22, opacity: 0.96 }} /></View> : null}
        <View>
          <CrossFade id={p.cur || '-'} height={190}>{stage}</CrossFade>
          <EasedFade at="top" h={24} />
          <EasedFade at="bottom" h={24} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {song?.art ? <Image source={{ uri: song.art }} style={{ width: 56, height: 56, borderRadius: 11, marginRight: 14, backgroundColor: color.surface }} /> : null}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ color: color.text, fontSize: 20, fontWeight: '700' }}>{song?.title ?? ''}</Text>
          <Label style={{ marginTop: 4 }}>{(song?.artist ?? '').toUpperCase()}</Label>
        </View>
      </View>
      {p.loading ? <StatusLine s={{ kind: 'busy', text: 'Loading song…' }} />
        : p.error ? <StatusLine s={{ kind: 'error', text: p.error }} /> : null}
      <View style={{ marginTop: 20 }}><DotBar line={prefs.lineBar} progress={p.dur ? p.pos / p.dur : 0} onSeek={seek} /></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
        <Label>{fmt(p.pos)}</Label><Label>{fmt(p.dur)}</Label>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        style={{ marginTop: 8, marginHorizontal: -GUTTER, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: GUTTER, alignItems: 'center' }}>
        <Btn label={fav ? '♥ SAVED' : '♡ SAVE'} accent={fav} onPress={() => song && toggleFav(song)} />
        <Btn label="+ LIST" onPress={() => setPanel('list')} />
        <Btn label="LYRICS" onPress={onLyrics} />
        {song && canDownload(song) ? (
          song.id in dl.busy
            ? <Btn label={`DOWNLOADING ${dl.busy[song.id]}%`} accent onPress={() => {}} />
            : dl.saved[song.id]
              ? <Btn label="✓ DOWNLOADED" accent onPress={() => confirmDelete(`the download of ${song.title}`, () => void removeDownload(song.id))} />
              : <Btn label="↓ DOWNLOAD" onPress={() => void download(song)} />
        ) : null}
      </ScrollView>
      {song && dl.errors[song.id] ? <StatusLine s={{ kind: 'error', text: dl.errors[song.id] }} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: 18 }}>
        <CircleBtn size={60} kind="prev" onPress={() => skip(-1)} label="Previous" />
        <CircleBtn size={84} filled kind={p.playing ? 'pause' : 'play'} onPress={toggle} label={p.playing ? 'Pause' : 'Play'} />
        <CircleBtn size={60} kind="next" onPress={() => skip(1)} label="Next" />
      </View>

      <Sheet visible={panel === 'list'} title="ADD TO PLAYLIST" onClose={() => setPanel('')}>
        <ScrollView>
          {ud.lists.map(l => (
            <Row key={l.id} onPress={() => { if (song) addToList(l.id, song); setPanel(''); }}>
              <Text style={{ color: color.text, fontSize: 15 }}>{l.name}</Text>
              <Label style={{ marginTop: 3 }}>{`${l.songs.length} songs`.toUpperCase()}</Label>
            </Row>
          ))}
          <View style={{ marginTop: 12 }}>
            <Field value={newName} hint="New playlist name" onChange={setNewName} />
            <View style={{ flexDirection: 'row', marginTop: 6 }}>
              <Btn label="CREATE AND ADD" accent onPress={() => {
                if (newName.trim() && song) { addToList(newList(newName.trim()), song); setNewName(''); setPanel(''); }
              }} />
            </View>
          </View>
        </ScrollView>
      </Sheet>
    </View>
  );
}

export function LyricsScreen({ onBack }: { onBack: () => void }) {
  const p = usePlayer();
  const [canvas, setCanvas] = useState(false);
  useEffect(() => { kv.get('pref_canvasLyrics').then(v => setCanvas(v === '1')); }, []);
  const [panel, setPanel] = useState(false);
  const sources = [{ id: 'auto', name: 'AUTO' }, ...PROVIDERS];
  const sub = (id: string) => {
    if (id === 'auto') return 'Tries every enabled source in order';
    const st = p.lyr[id];
    return st === 'found' ? 'Saved on this phone · tap to view' : st === 'none' ? 'Not found · tap to retry'
      : st === 'busy' ? 'Searching…' : 'Tap to search';
  };
  const mark = (id: string) => {
    if (id === 'auto') return p.active ? '✓' : Object.values(p.lyr).includes('busy') ? '…' : '○';
    const st = p.lyr[id];
    return st === 'found' ? '✓' : st === 'none' ? '✕' : st === 'busy' ? '…' : '○';
  };
  const ys = useRef<number[]>([]);
  const sv = useRef<ScrollView>(null);
  useEffect(() => {
    const y = ys.current[p.idx];
    if (y != null) sv.current?.scrollTo({ y: Math.max(0, y - 140), animated: true });
  }, [p.idx]);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ ...Pad, flexDirection: 'row', alignItems: 'center', paddingTop: 12 }}>
        <Btn label="BACK" onPress={onBack} />
        <View style={{ flex: 1 }} />
        <Btn label={p.active ? `SOURCE · ${(PROVIDERS.find(x => x.id === p.active)?.name ?? '').split(' ')[0]}` : 'SOURCE'} onPress={() => setPanel(true)} />
      </View>
      <View style={{ flex: 1 }}>
        {canvas && p.song?.art ? <Image source={{ uri: p.song.art }} blurRadius={18} style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.22 }} /> : null}
        <ScrollView ref={sv} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingVertical: 80 }}>
          {p.lines.length === 0
            ? <Label lines={3}>No lyrics found yet. Tap SOURCE to try another provider.</Label>
            : p.plainLyrics
              ? <View>{p.lines.map((l, i) => <View key={i} style={{ paddingVertical: 3 }}><Hang text={l.text} size={18} tint={color.text} /></View>)}</View>
              : p.lines.map((l, i) => (
                <Pressable key={i} onLayout={e => { ys.current[i] = e.nativeEvent.layout.y; }} onPress={() => seekMs(l.t)}
                  style={[{ paddingVertical: 8 }, prefs.blurLyrics && Math.abs(i - p.idx) > 1 ? blurStyle(3) : null]}>
                  <Hang text={l.text || '♪'} size={i === p.idx ? 26 : 20} tint={i === p.idx ? color.text : color.dim} bold={i === p.idx} />
                </Pressable>
              ))}
        </ScrollView>
        <EasedFade at="top" h={48} />
        <EasedFade at="bottom" h={48} />
      </View>
      <Sheet visible={panel} title="LYRICS SOURCE" onClose={() => setPanel(false)}>
        <Text style={{ color: color.dim, fontSize: 14, marginBottom: 10 }}>Tap a source to search it and switch to it.</Text>
        <ScrollView>
          {sources.map(s => {
            const live = s.id === 'auto' ? p.source === 'auto' : p.active === s.id;
            return (
              <Pressable key={s.id} onPress={() => chooseSource(s.id, p.lyr[s.id] !== 'found')} focusable accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', padding: 14, marginBottom: 8, borderRadius: 15, backgroundColor: live ? '#211A1C' : color.bg, borderWidth: 1, borderColor: live ? color.accentText : color.line }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Label tint={color.text} size={13}>{`${s.name}${s.id === 'auto' || s.name.includes('PLAIN') ? '' : '  SYNC'}${live ? '  ACTIVE' : ''}`}</Label>
                  <Text style={{ color: color.dim, fontSize: 14, marginTop: 4 }}>{sub(s.id)}</Text>
                </View>
                <Label tint={color.text} size={16}>{mark(s.id)}</Label>
              </Pressable>
            );
          })}
        </ScrollView>
      </Sheet>
    </View>
  );
}

export function QueueScreen({ onBack }: { onBack: () => void }) {
  const p = usePlayer();
  return (
    <View style={{ flex: 1 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>Queue</Title>
        <Label style={{ marginBottom: 12 }}>{`${p.queue.length} tracks`.toUpperCase()}</Label>
      </View>
      <FlatList data={p.queue} keyExtractor={(s, i) => s.id + i}
        renderItem={({ item, index }) => (
          <Pressable onPress={() => jumpTo(index)} style={{ flexDirection: 'row', alignItems: 'center', padding: 10, marginHorizontal: GUTTER, marginTop: 8, borderRadius: 15, backgroundColor: index === p.qi ? '#211A1C' : color.surface, borderWidth: 1, borderColor: color.line }}>
            {item.art ? <Image source={{ uri: item.art }} style={{ width: 48, height: 48, borderRadius: 8, marginRight: 12 }} /> : <View style={{ width: 48, height: 48, borderRadius: 8, marginRight: 12, backgroundColor: color.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: color.dim, fontSize: 20 }}>♫</Text></View>}
            <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: index === p.qi ? color.accentText : color.text, fontSize: 15, fontWeight: index === p.qi ? '800' : '500' }}>{item.title}</Text><Label style={{ marginTop: 4 }}>{`${item.artist}${index === p.qi ? ' · NOW PLAYING' : ''}`.toUpperCase()}</Label></View>
            <Label>{index === p.qi ? '▶' : String(index + 1).padStart(2, '0')}</Label>
          </Pressable>
        )} />
    </View>
  );
}

export function YoursScreen({ onPlay, onAlbums, onBack }: {
  onPlay: (list: Song[], i: number) => void; onAlbums: () => void; onBack: () => void;
}) {
  const ud = useUserData();
  const [tab, setTab] = useState<'saved' | 'downloads' | 'lists' | 'recent'>('saved');
  const dl = useDownloads();
  useEffect(() => { void loadDownloads(); }, []);
  const downloaded = Object.values(dl.saved).map(d => d.song);
  const [open, setOpen] = useState('');
  const [name, setName] = useState('');
  const list = ud.lists.find(l => l.id === open);
  const rows = (songs: Song[], onHold?: (s: Song) => void) => songs.map((s, i) => (
    <Row key={s.id + i} onPress={() => onPlay(songs, i)} onLongPress={onHold ? () => onHold(s) : undefined}>
      <Text numberOfLines={1} style={{ color: color.text, fontSize: 16 }}>{s.title}</Text>
      <Label style={{ marginTop: 3 }}>{`${s.artist} · ${s.source ?? 'on phone'}`.toUpperCase()}</Label>
    </Row>
  ));
  const empty = (t: string) => <View style={{ ...Pad, paddingTop: 16 }}><Label lines={3}>{t}</Label></View>;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }}>
          <Btn label="BACK" onPress={onBack} />
          <Btn label="ALBUMS" onPress={onAlbums} />
        </View>
        <Title>Your library</Title>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
          {([['saved', 'SAVED'], ['downloads', 'DOWNLOADS'], ['lists', 'LISTS'], ['recent', 'RECENT']] as const).map(([id, label]) => (
            <Btn key={id} label={label} accent={tab === id} onPress={() => { setTab(id); setOpen(''); }} />
          ))}
        </ScrollView>
      </View>
      <Divider />
      {tab === 'saved' && (ud.favs.length ? rows(ud.favs) : empty('Tap ♡ SAVE on the player to keep songs here.'))}
      {tab === 'downloads' && (downloaded.length
        ? <>{empty('Hold a song to remove the download.')}{rows(downloaded, s => confirmDelete(`the download of ${s.title}`, () => void removeDownload(s.id)))}</>
        : empty('Tap ↓ DOWNLOAD on the player to keep songs for offline.'))}
      {tab === 'recent' && (ud.history.length ? rows(ud.history) : empty('Songs you play show up here.'))}
      {tab === 'lists' && !list && (
        <>
          <View style={{ ...Pad, paddingTop: 16, paddingBottom: 8 }}>
            <Field value={name} hint="New playlist name" onChange={setName} />
            <View style={{ flexDirection: 'row', marginTop: 6 }}>
              <Btn label="CREATE" accent onPress={() => { if (name.trim()) { setOpen(newList(name.trim())); setName(''); } }} />
            </View>
          </View>
          {ud.lists.length === 0 && empty('No playlists yet.')}
          {ud.lists.map(l => (
            <Row key={l.id} onPress={() => setOpen(l.id)}>
              <Text numberOfLines={1} style={{ color: color.text, fontSize: 16 }}>{l.name}</Text>
              <Label style={{ marginTop: 3 }}>{`${l.songs.length} songs`.toUpperCase()}</Label>
            </Row>
          ))}
        </>
      )}
      {tab === 'lists' && list && (
        <>
          <View style={{ ...Pad, paddingTop: 12 }}>
            <Label tint={color.text} size={14}>{list.name.toUpperCase()}</Label>
            <View style={{ flexDirection: 'row', marginTop: 4 }}>
              <Btn label="PLAY ALL" accent onPress={() => list.songs.length && onPlay(list.songs, 0)} />
              <Btn label="ALL LISTS" onPress={() => setOpen('')} />
              <Btn label="DELETE" onPress={() => confirmDelete(list.name, () => { deleteList(list.id); setOpen(''); })} />
            </View>
            <Label lines={2} style={{ marginBottom: 6 }}>Hold a song to remove it.</Label>
          </View>
          <Divider />
          {list.songs.length ? rows(list.songs, s => removeFromList(list.id, s.id)) : empty('Empty. Use + LIST on the player to add songs.')}
        </>
      )}
    </ScrollView>
  );
}

export function AlbumsScreen({ albums, status, onImport, onOpen, onBack }: {
  albums: Album[]; status: Status;
  onImport: (text: string) => void; onOpen: (id: string) => void; onBack: () => void;
}) {
  const [text, setText] = useState('');
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>Albums</Title>
        <Field value={text} hint="Paste a YT Music link" onChange={setText} />
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          <Btn label="PASTE" onPress={async () => setText(await Clipboard.getStringAsync())} />
          <Btn label="IMPORT" accent onPress={() => { onImport(text.trim()); setText(''); }} />
        </View>
        <StatusLine s={status} />
        <View style={{ height: 24 }} />
      </View>
      <View style={{ ...Pad, paddingBottom: 6 }}><Label>SAVED</Label></View>
      {albums.length === 0 && <View style={Pad}><Label>Nothing yet. Paste a link above.</Label></View>}
      {albums.map(a => (
        <Row key={a.id} onPress={() => onOpen(a.id)}>
          <Text numberOfLines={1} style={{ color: color.text, fontSize: 16 }}>{a.name}</Text>
          <Label style={{ marginTop: 3 }}>{`${a.artist} · ${a.source} · ${a.tracks.length} tracks`.toUpperCase()}</Label>
        </Row>
      ))}
    </ScrollView>
  );
}

export function DetailScreen({ album, songs, onPlayLocal, onDelete, onBack, onError }: {
  album: Album; songs: Song[]; onPlayLocal: (list: Song[], i: number) => void;
  onDelete: () => void; onBack: () => void; onError: (t: string) => void;
}) {
  const matched = useMemo(() => album.tracks.map(t => matchSong(t, songs)), [album, songs]);
  const local = matched.filter(Boolean) as Song[];
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>{album.name}</Title>
        <Label>{`${album.artist} · ${album.source}`.toUpperCase()}</Label>
        <Label style={{ marginTop: 4 }}>{`${local.length} of ${album.tracks.length} on this device`.toUpperCase()}</Label>
        <View style={{ flexDirection: 'row', marginTop: 10, marginBottom: 12 }}>
          {local.length > 0 ? <Btn label="PLAY ON DEVICE" accent onPress={() => onPlayLocal(local, 0)} /> : null}
          <Btn label="DELETE" onPress={() => confirmDelete(album.name, onDelete)} />
        </View>
      </View>
      <Divider />
      {album.tracks.map((t, i) => {
        const s = matched[i];
        return (
          <Row key={i} onPress={() => (s ? onPlayLocal(local, local.indexOf(s)) : Linking.openURL(t.openUrl).catch(() => onError('Could not open that link')))}>
            <Text numberOfLines={1} style={{ color: color.text, fontSize: 15 }}>{t.title}</Text>
            <Label style={{ marginTop: 3 }}>{`${t.artist} · ${s ? 'on device' : 'open in app'}`.toUpperCase()}</Label>
          </Row>
        );
      })}
    </ScrollView>
  );
}

export function SearchScreen({ onPlay, onBack }: { onPlay: (list: Song[], i: number) => void; onBack: () => void }) {
  const [q, setQ] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [status, setStatus] = useState<Status>({ kind: '', text: '' });
  const [menu, setMenu] = useState<Song | null>(null);
  const req = useRef(0);
  const run = async (query: string) => {
    const mine = ++req.current;
    if (!query.trim()) { setSongs([]); setStatus({ kind: '', text: '' }); return; }
    setStatus({ kind: 'busy', text: 'Searching…' });
    const r = await search(query.trim(), 'all');
    if (mine !== req.current) return;
    setSongs(r.songs);
    setStatus(r.notes.length || !r.songs.length
      ? { kind: 'error', text: r.notes.join(' ') || 'Nothing found.' }
      : { kind: '', text: '' });
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>Search</Title>
        <Field value={q} hint="Song, artist or album" onChange={setQ} onSubmit={() => run(q)} />
        <StatusLine s={status} />
      </View>
      <FlatList data={songs} keyExtractor={s => s.id} style={{ marginTop: 12 }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 24 }}
        renderItem={({ item, index }) => (
          <Row onPress={() => onPlay(songs, index)}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {item.art ? <Image source={{ uri: item.art }} style={{ width: 48, height: 48, borderRadius: 11, marginRight: 12 }} />
                : <View style={{ width: 48, height: 48, borderRadius: 11, marginRight: 12, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: color.dim, fontSize: 20 }}>♫</Text></View>}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: color.text, fontSize: 15, fontWeight: '700' }}>{item.title}</Text>
                <Label style={{ marginTop: 3 }}>{`${item.artist}${item.album ? ` · ${item.album}` : ''} · ${item.source ?? ''}`.toUpperCase()}</Label>
              </View>
              <Dots onPress={() => setMenu(item)} />
            </View>
          </Row>
        )} />
      <SongMenu song={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

export function SettingsScreen({ status, onExport, onRestore }: {
  status: Status;
  onExport: () => void; onRestore: () => void;
}) {
  const [lock, setLock] = useState(prefs.lockLyrics);
  const [prov, setProv] = useState({ ...prefs.providers });
  const [ytKey, setYtKey] = useState('');
  const [lineOn, setLineOn] = useState(prefs.lineBar);
  const [artworkOn, setArtworkOn] = useState(prefs.artworkLookup);
  const [jmId, setJmId] = useState('');
  const [fwUrl, setFwUrl] = useState('');
  const [mxmKey, setMxmKey] = useState('');
  const [synced, setSynced] = useState(true);
  const [blurLyrics, setBlurLyrics] = useState(true);
  const [liveBg, setLiveBg] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [canvasLyrics, setCanvasLyrics] = useState(false);
  const savePref = (key: string, value: boolean) => { void kv.set('pref_' + key, value ? '1' : '0'); };
  const loadBool = async (key: string, fallback: boolean) => (await kv.get('pref_' + key)) === '' ? fallback : (await kv.get('pref_' + key)) === '1';
  useEffect(() => {
    kv.get('yt_key').then(setYtKey); kv.get('jm_client').then(setJmId);
    kv.get('fw_url').then(setFwUrl); secret.get('mxm_key').then(setMxmKey);
    loadBool('synced', true).then(setSynced); loadBool('blurLyrics', true).then(setBlurLyrics);
    loadBool('liveBg', true).then(setLiveBg); loadBool('immersive', false).then(setImmersive);
    loadBool('canvasLyrics', false).then(setCanvasLyrics);
  }, []);
  const help = { color: color.dim, fontSize: 14, marginTop: 10, lineHeight: 20 } as const;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={Pad}>
        <View style={{ paddingTop: 12 }} />
        <Title>Settings</Title>
        <Divider />
        <ToggleRow title="LOCK SCREEN LYRICS" desc="Shows the current line on the lock screen media card while a song plays." value={lock}
          onChange={v => { setLock(v); void setLockLyrics(v).then(() => syncLock()); }} />
        <Divider />

        <ToggleRow title="LINE PROGRESS BAR" desc="Use a solid line instead of dots on the player." value={lineOn}
          onChange={v => { setLineOn(v); void setLineBar(v); }} />
        <Divider />

        <View style={{ marginTop: 28, marginBottom: 4 }}><Label>ARTWORK & METADATA</Label></View>
        <ToggleRow title="AUTOMATIC ARTWORK LOOKUP" desc="Fill missing album artwork using the public iTunes catalog, with MusicBrainz and Cover Art Archive as a fallback. This does not change audio sources." value={artworkOn}
          onChange={v => { setArtworkOn(v); void setArtworkLookup(v); }} />
        <Divider />

        <View style={{ marginTop: 28, marginBottom: 4 }}><Label>LYRICS PROVIDERS</Label></View>
        <Text style={{ color: color.dim, fontSize: 14 }}>Tried top to bottom until one has synced lyrics. Tap LYRICS on the player to pick one for a single song.</Text>
        {PROVIDERS.map(p => (
          <View key={p.id}>
            <Divider />
            <ToggleRow title={p.name} value={prov[p.id]} onChange={v => { setProv({ ...prov, [p.id]: v }); void setProvider(p.id, v); }} />
          </View>
        ))}
        <Divider />

        <View style={{ marginTop: 28, marginBottom: 6 }}><Label>LYRICS EXPERIENCE</Label></View>
        <ToggleRow title="SYNCED LYRICS" desc="Highlight the current line as the song plays. Plain lyrics remain available when timestamps are missing." value={synced} onChange={v => { setSynced(v); savePref('synced', v); prefs.syncedLyrics = v; }} />
        <Divider />
        <ToggleRow title="BLUR UNFOCUSED LYRICS" desc="Soften lines outside the active lyric." value={blurLyrics} onChange={v => { setBlurLyrics(v); savePref('blurLyrics', v); prefs.blurLyrics = v; }} />
        <Divider />
        <ToggleRow title="CANVAS IN LYRICS" desc="Use album artwork as a soft background behind lyrics (where artwork is available)." value={canvasLyrics} onChange={v => { setCanvasLyrics(v); savePref('canvasLyrics', v); }} />
        <Divider />
        <View style={{ marginTop: 28, marginBottom: 6 }}><Label>PLAYER APPEARANCE</Label></View>
        <ToggleRow title="LIVE BACKGROUND" desc="Enable the dark frosted player gradient background." value={liveBg} onChange={v => { setLiveBg(v); savePref('liveBg', v); }} />
        <Divider />
        <ToggleRow title="IMMERSIVE PLAYER MODE" desc="Expanded artwork and full player canvas." value={immersive} onChange={v => { setImmersive(v); savePref('immersive', v); }} />
        <View style={{ marginTop: 28, marginBottom: 6 }}><Label>BACKUP</Label></View>
        <Text style={{ color: color.dim, fontSize: 14, lineHeight: 20 }}>Saved songs, playlists, history and imported albums. Copy the backup, keep it somewhere safe, paste it back to restore.</Text>
        <View style={{ flexDirection: 'row', marginTop: 6 }}>
          <Btn label="COPY BACKUP" onPress={onExport} />
          <Btn label="PASTE BACKUP" onPress={onRestore} />
        </View>

        <View style={{ marginTop: 28 }}><Label>MUSIC SOURCES</Label></View>
        <Text style={{ color: color.dim, fontSize: 14, marginTop: 6 }}>YouTube Music and SoundCloud work without setup. The sources below are optional.</Text>
        <Divider />
        <View style={{ marginTop: 20, marginBottom: 10 }}><Label>JAMENDO</Label></View>
        <Field value={jmId} hint="Client ID" onChange={v => { setJmId(v); void kv.set('jm_client', v); }} />
        <Text style={help}>Free licensed music. Get a Client ID at developer.jamendo.com.</Text>

        <View style={{ marginTop: 20, marginBottom: 10 }}><Label>FUNKWHALE</Label></View>
        <Field value={fwUrl} hint="Public instance, e.g. https://music.example.org" onChange={v => { setFwUrl(v); void kv.set('fw_url', v); }} />
        <Text style={help}>Searches playable tracks hosted by this Funkwhale server. Use an instance you trust; public catalog availability depends on that server.</Text>

        <View style={{ marginTop: 20, marginBottom: 10 }}><Label>MUSIXMATCH LYRICS</Label></View>
        <Field value={mxmKey} hint="Musixmatch API key" onChange={v => { setMxmKey(v); void (v ? secret.set('mxm_key', v) : secret.del('mxm_key')); }} />
        <Text style={help}>Optional plain-text lyrics provider. Requires a Musixmatch developer API key; synced timestamps are not provided by this integration.</Text>

        <View style={{ marginTop: 28, marginBottom: 10 }}><Label>YOUTUBE MUSIC</Label></View>
        <Field value={ytKey} hint="YouTube Data API key" onChange={v => { setYtKey(v); void kv.set('yt_key', v); }} />
        <Text style={help}>Needed to read album links. YT Music has no official account login, so there is no sign-in: paste links in Albums (Share, then Copy link).</Text>
        <StatusLine s={status} />
      </View>
    </ScrollView>
  );
}
