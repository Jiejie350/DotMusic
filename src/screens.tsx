import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Animated, Dimensions, FlatList, Image, Linking, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { color, GUTTER, mono } from './theme';
import { Decrypt } from './motion';
import { canDownload, download, loadDownloads, removeDownload, useDownloads } from './downloads';
import { Btn, CircleBtn, CrossFade, DotBar, EasedFade, Field, Hang, Label, Row, SeekBar, Sheet, StatusLine, ToggleRow } from './ui';
import { chooseSource, cycleRepeat, cycleSleep, enqueue, jumpTo, seek, seekMs, skip, syncLock, toggle, toggleShuffle, usePlayer } from './player';
import { kv, secret, PROVIDERS, prefs, setLineBar, setLockLyrics, setNotifLyric, setProvider, setArtworkLookup } from './store';
import { WebView } from 'react-native-webview';
import { browse, collectionTracks, search, type Collection } from './sources';
import { accountShelves, homeFeed, homeMore, LOGIN_UA, LOGIN_URL, signIn, signOut, useAccount, type AccountShelf, type FeedChip, type FeedSection } from './account';
import DotYoutube from '../modules/dot-youtube';
import DotMedia from '../modules/dot-media';
import { usePalette } from './palette';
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

function SongMenu({ song, onClose, extra }: { song: Song | null; onClose: () => void; extra?: { title: string; sub: string; run: () => void }[] }) {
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
            {(extra ?? []).map(x => item(x.title, x.sub, x.run))}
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
  { title: 'Pop albums', kind: 'albums', q: 'best pop albums' },
  { title: 'Hip-hop & rap albums', kind: 'albums', q: 'best hip hop albums' },
  { title: 'Throwbacks', kind: 'playlists', q: 'throwback hits playlist' },
  { title: 'Chill vibes', kind: 'playlists', q: 'chill vibes playlist' },
  { title: 'Rock classics', kind: 'albums', q: 'best rock albums of all time' },
  { title: 'Love songs', kind: 'playlists', q: 'love songs playlist' },
  { title: 'R&B and soul albums', kind: 'albums', q: 'best r&b albums' },
  { title: 'Workout', kind: 'playlists', q: 'workout playlist' },
  { title: 'K-pop albums', kind: 'albums', q: 'k-pop albums' },
  { title: 'Focus & study', kind: 'playlists', q: 'focus study playlist' },
] as const;

function Shelf({ title, kind, q, delay, onOpen }: { title: string; kind: 'albums' | 'playlists'; q: string; delay: number; onOpen: (c: Collection) => void }) {
  const [items, setItems] = useState<Collection[]>([]);
  // Shelves load one after another so opening the app does not fire a dozen lookups at once.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => { browse(kind, q).then(r => { if (live && typeof r !== 'string') setItems(r); }); }, delay);
    return () => { live = false; clearTimeout(t); };
  }, [kind, q, delay]);
  return <ShelfRow title={title} items={items} onOpen={onOpen} />;
}

/** Shelves from the signed-in Google account: likes, own playlists and YouTube Music's picks. */
function AccountShelves({ onOpen }: { onOpen: (c: Collection) => void }) {
  const acct = useAccount();
  const [shelves, setShelves] = useState<AccountShelf[]>([]);
  useEffect(() => {
    let live = true;
    if (!acct.signedIn) { setShelves([]); return; }
    accountShelves().then(r => { if (live) setShelves(r); }).catch(() => {});
    return () => { live = false; };
  }, [acct.signedIn]);
  return <View>{shelves.map(sh => <ShelfRow key={sh.title} title={sh.title} items={sh.items} onOpen={onOpen} />)}</View>;
}

export function SignInScreen({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const done = useRef(false);
  const check = async (url: string) => {
    if (done.current || !/^https:\/\/music\.youtube\.com/.test(url)) return;
    const jar = DotYoutube?.cookies?.('https://music.youtube.com') ?? '';
    if (/(?:^|[;\s])SAPISID=/.test(jar)) { done.current = true; await signIn(jar); onDone(); }
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ ...Pad, flexDirection: 'row', alignItems: 'center', paddingTop: 12 }}>
        <Btn label="BACK" onPress={onBack} />
        <Label style={{ flex: 1 }} lines={2}>SIGN IN WITH THE GOOGLE ACCOUNT YOU USE FOR YOUTUBE MUSIC</Label>
      </View>
      {DotYoutube?.cookies
        ? <WebView style={{ flex: 1, marginTop: 10, backgroundColor: color.bg }} source={{ uri: LOGIN_URL }} userAgent={LOGIN_UA}
            javaScriptEnabled domStorageEnabled thirdPartyCookiesEnabled sharedCookiesEnabled
            onNavigationStateChange={n => void check(n.url)} onLoadEnd={e => void check(e.nativeEvent.url)} />
        : <View style={Pad}><StatusLine s={{ kind: 'error', text: 'This build cannot sign in. Update the app.' }} /></View>}
    </View>
  );
}

function ShelfRow({ title, items, onOpen }: { title: string; items: Collection[]; onOpen: (c: Collection) => void }) {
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

/** One shelf of the YouTube Music style feed: song lists in pages of four, and cover cards. */
function FeedBlock({ sec, onOpen, onPlayList, onMenu }: {
  sec: FeedSection; onOpen: (c: Collection) => void; onPlayList: (list: Song[], i: number) => void; onMenu: (s: Song) => void;
}) {
  const pageW = Dimensions.get('window').width - 44;
  const pages = useMemo(() => {
    const out: { song: Song; index: number }[][] = [];
    sec.rows.forEach((song, index) => { const p = Math.floor(index / 4); (out[p] = out[p] ?? []).push({ song, index }); });
    return out;
  }, [sec.rows]);
  const w = sec.big ? 200 : 128;
  return (
    <View style={{ marginTop: 25 }}>
      <View style={{ paddingHorizontal: GUTTER, marginBottom: 12 }}>
        {sec.strap ? <Label size={10}>{sec.strap.toUpperCase()}</Label> : null}
        <Text numberOfLines={1} style={{ color: color.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 }}>{sec.title}</Text>
      </View>
      {pages.length ? (
        <FlatList horizontal data={pages} keyExtractor={(_, i) => String(i)} showsHorizontalScrollIndicator={false}
          snapToInterval={pageW} decelerationRate="fast" contentContainerStyle={{ paddingLeft: GUTTER - 6 }}
          renderItem={({ item: page }) => (
            <View style={{ width: pageW }}>
              {page.map(({ song, index }) => (
                <Pressable key={song.id + index} onPress={() => onPlayList(sec.rows, index)} android_ripple={{ color: color.surface }}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingRight: 4 }}>
                  <View style={{ width: 48, height: 48, borderRadius: 9, backgroundColor: color.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    {song.art ? <Image source={{ uri: song.art }} style={{ width: 48, height: 48 }} /> : <Text style={{ color: color.dim, fontSize: 18 }}>♫</Text>}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: color.text, fontSize: 14, fontWeight: '700' }}>{song.title}</Text>
                    <Text numberOfLines={1} style={{ color: color.dim, fontSize: 12, marginTop: 3 }}>{song.artist}</Text>
                  </View>
                  <Dots onPress={() => onMenu(song)} />
                </Pressable>
              ))}
            </View>
          )} />
      ) : null}
      {sec.cards.length ? (
        <FlatList horizontal data={sec.cards} keyExtractor={(c, i) => (c.coll?.id ?? c.song?.id ?? '') + i} showsHorizontalScrollIndicator={false}
          style={{ marginTop: pages.length ? 14 : 0 }} contentContainerStyle={{ paddingHorizontal: GUTTER }}
          renderItem={({ item: c }) => {
            const title = c.coll?.title ?? c.song?.title ?? '';
            const sub = c.coll?.artist ?? c.song?.artist ?? '';
            const art = c.coll?.art ?? c.song?.art;
            return (
              <Pressable onPress={() => (c.coll ? onOpen(c.coll) : c.song && onPlayList([c.song], 0))}
                onLongPress={() => c.song && onMenu(c.song)} style={{ width: w, marginRight: 12 }}>
                <View style={{ width: w, height: w, borderRadius: 14, backgroundColor: color.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {art ? <Image source={{ uri: art }} style={{ width: w, height: w }} /> : <Text style={{ color: color.dim, fontSize: 28 }}>♫</Text>}
                </View>
                <Text numberOfLines={1} style={{ color: color.text, fontSize: 13, fontWeight: '700', marginTop: 8 }}>{title}</Text>
                <Text numberOfLines={1} style={{ color: color.dim, fontSize: 11, marginTop: 2 }}>{sub}</Text>
              </Pressable>
            );
          }} />
      ) : null}
    </View>
  );
}

/** Mood chips and shelves straight from YouTube Music. Personal when signed in. Falls back to fixed shelves. */
function HomeFeed({ onOpen, onPlayList, onMenu }: {
  onOpen: (c: Collection) => void; onPlayList: (list: Song[], i: number) => void; onMenu: (s: Song) => void;
}) {
  const acct = useAccount();
  const [chips, setChips] = useState<FeedChip[]>([]);
  const [sel, setSel] = useState(-1);
  const [sections, setSections] = useState<FeedSection[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const token = useRef(0);

  const load = async (chip?: FeedChip, index = -1) => {
    const mine = ++token.current;
    setSel(index); setState('loading'); setSections([]);
    try {
      const f = await homeFeed(chip);
      if (mine !== token.current) return;
      if (!chip) setChips(f.chips);
      setSections(f.sections);
      setState(f.sections.length ? 'ready' : 'failed');
      let next = f.next;
      for (let i = 0; i < 3 && next; i++) {       // a few more pages of shelves
        const more = await homeMore(next);
        if (mine !== token.current) return;
        setSections(prev => [...prev, ...more.sections]);
        next = more.next;
      }
    } catch { if (mine === token.current) setState(prev => (prev === 'ready' ? prev : 'failed')); }
  };
  useEffect(() => { void load(); }, [acct.signedIn]);

  const pill = (label: string, on: boolean, press: () => void) => (
    <Pressable key={label} onPress={press} style={{ paddingVertical: 9, paddingHorizontal: 18, borderRadius: 22, marginRight: 8, backgroundColor: on ? '#F5F2F2' : color.surface, borderWidth: 1, borderColor: on ? '#F5F2F2' : color.line }}>
      <Text style={{ color: on ? '#080808' : color.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View>
      {chips.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginTop: 22 }} contentContainerStyle={{ paddingHorizontal: GUTTER }}>
          {pill('All', sel === -1, () => void load())}
          {chips.map((c, i) => pill(c.title, sel === i, () => void load(c, i)))}
        </ScrollView>
      ) : null}
      {state === 'loading' && !sections.length ? <View style={{ paddingHorizontal: GUTTER, marginTop: 24 }}><Label>LOADING YOUR HOME…</Label></View> : null}
      {state === 'failed'
        ? SHELVES.map((sh, i) => <Shelf key={sh.title} title={sh.title} kind={sh.kind} q={sh.q} delay={300 + i * 500} onOpen={onOpen} />)
        : sections.map((sec, i) => <FeedBlock key={sec.title + i} sec={sec} onOpen={onOpen} onPlayList={onPlayList} onMenu={onMenu} />)}
    </View>
  );
}

export function LibraryScreen({ songs, denied, onPlay, onPlayList, onYours, onOpenPlayer, onOpenCollection, onAccount }: {
  songs: Song[]; denied: boolean; onPlay: (i: number) => void; onPlayList: (list: Song[], i: number) => void;
  onYours: () => void; onOpenPlayer: () => void; onOpenCollection: (c: Collection) => void; onAccount: () => void;
}) {
  const p = usePlayer();
  const acct = useAccount();
  const [menu, setMenu] = useState<Song | null>(null);
  const featured = songs[0];
  const y = useRef(new Animated.Value(0)).current;
  const quick = [
    { title: 'Your library', sub: 'Saved music & playlists', glyph: '▤', action: onYours },
    { title: 'YT Music likes', sub: 'Liked songs from your account', glyph: '♥', action: () => onOpenCollection({ id: 'VLLM', browseId: 'VLLM', title: 'Liked music', artist: 'Songs you liked', url: '', kind: 'playlists' }) },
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
                <Pressable onPress={onAccount} hitSlop={8} accessibilityRole="button" accessibilityLabel={acct.signedIn ? 'Account' : 'Sign in'}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 30, backgroundColor: acct.signedIn ? '#211A1C' : color.surface, borderWidth: 1, borderColor: acct.signedIn ? color.accentText : color.line }}>
                  {acct.signedIn && acct.avatar ? <Image source={{ uri: acct.avatar }} style={{ width: 20, height: 20, borderRadius: 10, marginRight: 7 }} /> : null}
                  <Label tint={acct.signedIn ? color.accentText : color.text} style={{ fontWeight: '800' }}>{acct.signedIn ? (acct.name || 'ACCOUNT').slice(0, 14).toUpperCase() : 'GUEST · SIGN IN'}</Label>
                </Pressable>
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

            <AccountShelves onOpen={onOpenCollection} />
            <HomeFeed onOpen={onOpenCollection} onPlayList={onPlayList} onMenu={setMenu} />

            {acct.signedIn ? (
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
            ) : null}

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

function RoundBtn({ size = 52, on, onPress, label, children }: { size?: number; on?: boolean; onPress: () => void; label: string; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.16)' }}>
      {children}
    </Pressable>
  );
}

export function PlayerScreen({ onBack, onQueue, onLyrics }: { onBack: () => void; onQueue: () => void; onLyrics: () => void }) {
  const p = usePlayer();
  const ud = useUserData();
  const dl = useDownloads();
  useEffect(() => { void loadDownloads(); }, []);
  const [panel, setPanel] = useState<'' | 'list'>('');
  const [menu, setMenu] = useState(false);
  const [newName, setNewName] = useState('');
  const { width, height } = useWindowDimensions();
  const song = p.song;
  const fav = !!song && isFav(ud, song.id);
  const grad = usePalette(song?.art) ?? ['#2A2A32', '#17171B', '#0B0B0D'];
  const artSize = Math.min(width - GUTTER * 2, height * 0.4);
  const quality = song && dl.saved[song.id] ? 'Downloaded' : song && /^(ytm|sc):/.test(song.id) ? 'Standard' : 'On device';
  const sleepMin = p.sleepAt ? Math.max(1, Math.ceil((p.sleepAt - Date.now()) / 60000)) : 0;
  const white = '#FFFFFF';

  return (
    <View style={{ flex: 1, backgroundColor: grad[2] }}>
      <LinearGradient pointerEvents="none" colors={grad} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: GUTTER, paddingTop: 12 }}>
        <RoundBtn size={46} onPress={onBack} label="Close player"><Text style={{ color: white, fontSize: 22 }}>↓</Text></RoundBtn>
        <Text style={{ color: white, fontSize: 17, letterSpacing: 1.5 }}>Now Playing</Text>
        <RoundBtn size={46} onPress={() => song && toggleFav(song)} label={fav ? 'Remove from saved' : 'Save'}>
          <Text style={{ color: white, fontSize: 22 }}>{fav ? '♥' : '♡'}</Text>
        </RoundBtn>
      </View>

      <View style={{ alignItems: 'center', marginTop: 16 }}>
        <View style={{ width: artSize, height: artSize, borderRadius: 30, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}>
          {song?.art ? <Image source={{ uri: song.art }} style={{ width: artSize, height: artSize }} /> : <Text style={{ color: 'rgba(255,255,255,0.5)', fontSize: 64 }}>♫</Text>}
          <LinearGradient pointerEvents="none" colors={['transparent', grad[1]]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: artSize * 0.3 }} />
        </View>
      </View>

      <View style={{ flex: 1, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER + 4 }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text numberOfLines={2} style={{ color: white, fontSize: 27, fontWeight: '500', letterSpacing: -0.4 }}>{song?.title ?? ''}</Text>
            <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.72)', fontSize: 20, marginTop: 4 }}>{song?.artist ?? ''}</Text>
          </View>
          <RoundBtn size={52} onPress={() => setMenu(true)} label="More options"><Text style={{ color: white, fontSize: 26, marginTop: -2 }}>⋮</Text></RoundBtn>
        </View>
        {p.loading ? <View style={{ paddingHorizontal: GUTTER }}><StatusLine s={{ kind: 'busy', text: 'Loading song…' }} /></View>
          : p.error ? <View style={{ paddingHorizontal: GUTTER }}><StatusLine s={{ kind: 'error', text: p.error }} /></View> : null}
        <View style={{ paddingHorizontal: GUTTER - 4, marginTop: 14 }}><SeekBar progress={p.dur ? p.pos / p.dur : 0} onSeek={seek} /></View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: GUTTER + 4, marginTop: 2 }}>
          <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>{fmt(p.pos)}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 16 }}>{quality}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>{p.dur ? fmt(p.dur) : '--:--'}</Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingHorizontal: GUTTER }}>
        <CircleBtn size={64} kind="prev" onPress={() => skip(-1)} label="Previous" />
        <CircleBtn size={86} filled kind={p.playing ? 'pause' : 'play'} onPress={toggle} label={p.playing ? 'Pause' : 'Play'} />
        <CircleBtn size={64} kind="next" onPress={() => skip(1)} label="Next" />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingHorizontal: GUTTER - 6, paddingTop: 22, paddingBottom: 26 }}>
        <RoundBtn onPress={onLyrics} label="Lyrics"><Text style={{ color: white, fontSize: 22 }}>❝</Text></RoundBtn>
        <RoundBtn onPress={() => setPanel('list')} label="Add to playlist"><Text style={{ color: white, fontSize: 28, marginTop: -2 }}>+</Text></RoundBtn>
        <RoundBtn onPress={onQueue} label="Queue"><Text style={{ color: white, fontSize: 22 }}>☰</Text></RoundBtn>
        <RoundBtn on={p.shuffle} onPress={toggleShuffle} label={p.shuffle ? 'Shuffle on' : 'Shuffle off'}>
          <Text style={{ color: p.shuffle ? '#111111' : white, fontSize: 22 }}>⇄</Text>
        </RoundBtn>
        <RoundBtn on={p.repeat !== 'off'} onPress={cycleRepeat} label={`Repeat ${p.repeat}`}>
          <Text style={{ color: p.repeat !== 'off' ? '#111111' : white, fontSize: 22 }}>{p.repeat === 'one' ? '↻¹' : '↻'}</Text>
        </RoundBtn>
      </View>

      <SongMenu song={menu ? song : null} onClose={() => setMenu(false)}
        extra={[{ title: sleepMin ? `Sleep in ${sleepMin} min` : 'Sleep timer', sub: 'Tap to change: off, 15, 30, 60 min', run: cycleSleep }]} />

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

const BigTitle = ({ title, sub }: { title: string; sub: string }) => (
  <View style={{ paddingHorizontal: GUTTER, marginTop: 34, marginBottom: 12 }}>
    <Text style={{ color: color.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.8 }}>{title}</Text>
    <Text style={{ color: color.dim, fontSize: 15, marginTop: 4 }}>{sub}</Text>
  </View>
);

function Tile({ art, glyph, tint }: { art?: string; glyph: string; tint: [string, string] }) {
  return (
    <View style={{ width: 56, height: 56, borderRadius: 12, overflow: 'hidden', backgroundColor: color.surface }}>
      {art ? <Image source={{ uri: art }} style={{ width: 56, height: 56 }} />
        : <LinearGradient colors={tint} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#FFFFFF', fontSize: 24 }}>{glyph}</Text></LinearGradient>}
    </View>
  );
}

function CRow({ tile, title, sub, onPress, onMore, chevron }: { tile: React.ReactNode; title: string; sub: string; onPress: () => void; onMore?: () => void; chevron?: boolean }) {
  return (
    <Pressable onPress={onPress} android_ripple={{ color: color.surface }} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: GUTTER }}>
      {tile}
      <View style={{ flex: 1, marginLeft: 14, paddingRight: 8 }}>
        <Text numberOfLines={1} style={{ color: color.text, fontSize: 17, fontWeight: '600' }}>{title}</Text>
        <Text numberOfLines={1} style={{ color: color.dim, fontSize: 14, marginTop: 3 }}>{sub}</Text>
      </View>
      {onMore ? <Dots onPress={onMore} /> : chevron ? <Text style={{ color: color.dim, fontSize: 26, paddingHorizontal: 8 }}>›</Text> : null}
    </Pressable>
  );
}

export function YoursScreen({ songs, onPlay, onAlbums, onOpenCollection, onSettings }: {
  songs: Song[]; onPlay: (list: Song[], i: number) => void; onAlbums: () => void;
  onOpenCollection: (c: Collection) => void; onSettings: () => void;
}) {
  const ud = useUserData();
  const dl = useDownloads();
  const acct = useAccount();
  const [view, setView] = useState<'library' | 'downloads' | 'history'>('library');
  const [open, setOpen] = useState('');            // '__likes', a playlist id, or 'folder:<name>'
  const [online, setOnline] = useState<Collection[]>([]);
  const [make, setMake] = useState(false);
  const [name, setName] = useState('');
  useEffect(() => { void loadDownloads(); }, []);
  useEffect(() => {
    let live = true;
    if (!acct.signedIn) { setOnline([]); return; }
    accountShelves().then(r => { if (live) setOnline(r.flatMap(sh => sh.items)); }).catch(() => {});
    return () => { live = false; };
  }, [acct.signedIn]);

  const downloaded = Object.values(dl.saved).map(d => d.song);
  const folders = useMemo(() => {
    const by = new Map<string, Song[]>();
    for (const s of songs) { const f = s.folder || 'Music'; by.set(f, [...(by.get(f) ?? []), s]); }
    return [...by.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [songs]);

  const rows = (list: Song[], onHold?: (s: Song) => void) => list.map((s, i) => (
    <CRow key={s.id + i} tile={<Tile art={s.art} glyph="♫" tint={['#333333', '#171717']} />} title={s.title} sub={`${s.artist} · ${s.source ?? 'On device'}`}
      onPress={() => onPlay(list, i)} onMore={onHold ? () => onHold(s) : undefined} />
  ));
  const empty = (t: string) => <View style={{ ...Pad, paddingTop: 16 }}><Label lines={3}>{t}</Label></View>;

  const list = ud.lists.find(l => l.id === open);
  const folder = open.startsWith('folder:') ? folders.find(([n]) => n === open.slice(7)) : undefined;
  const detail = open === '__likes' ? { name: 'Liked Songs', songs: ud.favs, hold: undefined as undefined | ((s: Song) => void), del: undefined as undefined | (() => void) }
    : list ? { name: list.name, songs: list.songs, hold: (s: Song) => confirmDelete(`${s.title} from this playlist`, () => removeFromList(list.id, s.id)), del: () => confirmDelete(list.name, () => { deleteList(list.id); setOpen(''); }) }
    : folder ? { name: folder[0], songs: folder[1], hold: undefined, del: undefined } : null;

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, paddingTop: 14 }}>
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: color.surface, borderRadius: 30, padding: 5, borderWidth: 1, borderColor: color.line }}>
        {([['library', 'Library', '▤'], ['downloads', 'Downloads', '↓']] as const).map(([id, label, glyph]) => {
          const on = view === id && !open;
          return (
            <Pressable key={id} onPress={() => { setView(id); setOpen(''); }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 25, backgroundColor: on ? '#B9B1A5' : 'transparent' }}>
              <Text style={{ color: on ? '#16140F' : color.dim, fontSize: 15, marginRight: 8 }}>{glyph}</Text>
              <Text style={{ color: on ? '#16140F' : color.dim, fontSize: 16, fontWeight: '700' }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={() => { setView(view === 'history' ? 'library' : 'history'); setOpen(''); }} accessibilityRole="button" accessibilityLabel="History"
        style={{ width: 52, height: 52, borderRadius: 26, marginLeft: 12, backgroundColor: view === 'history' ? '#B9B1A5' : color.surface, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: view === 'history' ? '#16140F' : color.text, fontSize: 22 }}>↺</Text>
      </Pressable>
    </View>
  );

  const count = 1 + ud.lists.length + online.length;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} keyboardShouldPersistTaps="handled">
        {header}

        {detail ? (
          <View>
            <View style={{ ...Pad, paddingTop: 18 }}>
              <Text numberOfLines={2} style={{ color: color.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.7 }}>{detail.name}</Text>
              <Label style={{ marginTop: 4 }}>{`${detail.songs.length} songs`.toUpperCase()}</Label>
              <View style={{ flexDirection: 'row', marginTop: 10 }}>
                <Btn label="PLAY ALL" accent onPress={() => detail.songs.length && onPlay(detail.songs, 0)} />
                <Btn label="BACK" onPress={() => setOpen('')} />
                {detail.del ? <Btn label="DELETE" onPress={detail.del} /> : null}
              </View>
              {detail.hold ? <Label lines={2}>TAP ··· ON A SONG TO REMOVE IT</Label> : null}
            </View>
            {detail.songs.length ? rows(detail.songs, detail.hold) : empty('Empty. Use ··· on any song, then Add to playlist.')}
          </View>
        ) : view === 'downloads' ? (
          <View>
            <Text style={{ color: color.dim, fontSize: 16, paddingHorizontal: GUTTER, marginTop: 20, marginBottom: 8 }}>{downloaded.length} downloads</Text>
            {downloaded.length ? rows(downloaded, s => confirmDelete(`the download of ${s.title}`, () => void removeDownload(s.id))) : empty('Use ··· on a song and tap Download to keep it offline.')}
          </View>
        ) : view === 'history' ? (
          <View>
            <Text style={{ color: color.dim, fontSize: 16, paddingHorizontal: GUTTER, marginTop: 20, marginBottom: 8 }}>Recently played</Text>
            {ud.history.length ? rows(ud.history) : empty('Songs you play show up here.')}
          </View>
        ) : (
          <View>
            <Text style={{ color: color.dim, fontSize: 16, paddingHorizontal: GUTTER, marginTop: 20, marginBottom: 8 }}>{count} {acct.signedIn ? 'online collections' : 'collections'}</Text>
            <CRow tile={<Tile glyph="♥" tint={['#6D5CF6', '#A855F7']} />} title="Liked Songs" sub={`${ud.favs.length} favorite tracks`} onPress={() => setOpen('__likes')} />
            {ud.lists.map(l => (
              <CRow key={l.id} tile={<Tile art={l.songs.find(s => s.art)?.art} glyph="♫" tint={['#3A3F4B', '#1B1E25']} />} title={l.name} sub={`${l.songs.length} songs`}
                onPress={() => setOpen(l.id)} onMore={() => confirmDelete(l.name, () => deleteList(l.id))} />
            ))}
            {online.map(c => (
              <CRow key={c.id} tile={<Tile art={c.art} glyph={c.id === 'VLLM' ? '👍' : '♫'} tint={['#F472B6', '#A855F7']} />} title={c.title} sub={c.artist || 'YouTube Music'} onPress={() => onOpenCollection(c)} />
            ))}

            <BigTitle title="Local" sub={`${folders.length} ${folders.length === 1 ? 'folder' : 'folders'} on device`} />
            {folders.length ? folders.map(([n, list]) => (
              <CRow key={n} tile={<Tile art={list.find(s => s.art)?.art} glyph="♪" tint={['#2A2C33', '#1B1D22']} />} title={n} sub={`${list.length} songs · On device`} onPress={() => setOpen('folder:' + n)} chevron />
            )) : empty('Music stored on your device will appear here.')}

            <BigTitle title="Import" sub="Import collections from other sources" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: GUTTER }}>
              {[
                { title: 'YouTube Music link', sub: 'Paste an album or playlist link', glyph: '🔗', tint: '#211A1C', press: onAlbums },
                { title: acct.signedIn ? 'Google account' : 'Connect YouTube Music', sub: acct.signedIn ? acct.name || 'Connected' : 'Sign in with Google', glyph: 'G', tint: '#17191C', press: onSettings },
              ].map(c => (
                <Pressable key={c.title} onPress={c.press} style={{ width: 250, height: 150, borderRadius: 22, padding: 18, marginRight: 12, backgroundColor: c.tint, borderWidth: 1, borderColor: color.line, justifyContent: 'space-between' }}>
                  <Text style={{ color: color.text, fontSize: 30 }}>{c.glyph}</Text>
                  <View>
                    <Text numberOfLines={1} style={{ color: color.text, fontSize: 17, fontWeight: '800' }}>{c.title}</Text>
                    <Text numberOfLines={1} style={{ color: color.dim, fontSize: 13, marginTop: 3 }}>{c.sub}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </ScrollView>

      <Pressable onPress={() => setMake(true)} accessibilityRole="button" accessibilityLabel="New playlist"
        style={{ position: 'absolute', right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: color.text, fontSize: 30, marginTop: -2 }}>+</Text>
      </Pressable>
      <Sheet visible={make} title="NEW PLAYLIST" onClose={() => setMake(false)}>
        <Field value={name} hint="Playlist name" onChange={setName} onSubmit={() => { if (name.trim()) { setOpen(newList(name.trim())); setName(''); setMake(false); } }} />
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          <Btn label="CREATE" accent onPress={() => { if (name.trim()) { setOpen(newList(name.trim())); setName(''); setMake(false); } }} />
        </View>
      </Sheet>
    </View>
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

const CATEGORIES = [
  { name: 'Pop', q: 'pop hits', glyph: '✦' }, { name: 'Hip-hop', q: 'hip hop hits', glyph: '◆' },
  { name: 'Rock', q: 'rock hits', glyph: '▲' }, { name: 'R&B', q: 'r&b hits', glyph: '●' },
  { name: 'K-pop', q: 'k-pop hits', glyph: '★' }, { name: 'Chill', q: 'chill songs', glyph: '≈' },
  { name: 'Workout', q: 'workout songs', glyph: '↯' }, { name: 'Love songs', q: 'love songs', glyph: '♥' },
  { name: 'Focus', q: 'focus lofi music', glyph: '◎' }, { name: 'Throwbacks', q: 'throwback hits', glyph: '↺' },
  { name: 'Latin', q: 'latin hits', glyph: '☀' }, { name: 'Jazz', q: 'jazz classics', glyph: '♪' },
];
const TINTS = ['#211A1C', '#17191C', '#1A1D1A', '#1C1A21'];

export function SearchScreen({ onPlay, onBack }: { onPlay: (list: Song[], i: number) => void; onBack: () => void }) {
  const ud = useUserData();
  const [q, setQ] = useState('');
  const [songs, setSongs] = useState<Song[]>([]);
  const [searched, setSearched] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>({ kind: '', text: '' });
  const [menu, setMenu] = useState<Song | null>(null);
  const req = useRef(0);

  useEffect(() => { kv.get('recent_searches').then(v => { try { const a = JSON.parse(v || '[]'); if (Array.isArray(a)) setRecent(a.filter(x => typeof x === 'string').slice(0, 5)); } catch {} }); }, []);
  const remember = (query: string) => {
    const next = [query, ...recent.filter(x => x.toLowerCase() !== query.toLowerCase())].slice(0, 5);
    setRecent(next); void kv.set('recent_searches', JSON.stringify(next));
  };
  const clearRecent = () => { setRecent([]); void kv.set('recent_searches', '[]'); };

  const run = async (raw: string) => {
    const query = raw.trim();
    const mine = ++req.current;
    if (!query) { setSongs([]); setSearched(false); setStatus({ kind: '', text: '' }); return; }
    setQ(query); setSearched(true); remember(query);
    setStatus({ kind: 'busy', text: 'Searching…' });
    const r = await search(query, 'all');
    if (mine !== req.current) return;
    setSongs(r.songs);
    setStatus(r.notes.length || !r.songs.length
      ? { kind: 'error', text: r.notes.join(' ') || 'Nothing found.' }
      : { kind: '', text: '' });
  };
  const edit = (v: string) => { setQ(v); if (searched) { req.current++; setSearched(false); setSongs([]); setStatus({ kind: '', text: '' }); } };

  // Artists you play most, each with the latest song of theirs you played.
  const suggestions = useMemo(() => {
    const by = new Map<string, { n: number; title: string }>();
    for (const s of ud.history) {
      const a = (s.artist ?? '').split(/,| & | feat\.?/i)[0].trim();
      if (!a || /^unknown/i.test(a)) continue;
      const e = by.get(a);
      if (e) e.n++; else by.set(a, { n: 1, title: s.title });
    }
    return [...by.entries()].sort((x, y) => y[1].n - x[1].n).slice(0, 5).map(([artist, v]) => ({ artist, title: v.title }));
  }, [ud.history]);

  // While typing: matches from past searches and songs you played.
  const typed = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const pool = [...recent, ...ud.history.flatMap(s => [s.title, s.artist]).filter(x => x && !/^unknown/i.test(x))];
    const seen = new Set<string>();
    return pool.filter(x => { const k = x.toLowerCase(); if (!k.includes(needle) || k === needle || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
  }, [q, recent, ud.history]);

  const sectionLabel = (text: string, action?: { label: string; run: () => void }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 6, paddingHorizontal: GUTTER }}>
      <Label>{text}</Label>
      {action ? <Pressable onPress={action.run} hitSlop={10}><Label tint={color.accentText} size={10}>{action.label}</Label></Pressable> : null}
    </View>
  );
  const line = (title: string, sub: string, onPress: () => void) => (
    <Row key={sub + title} onPress={onPress}>
      <Text numberOfLines={1} style={{ color: color.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
      <Label style={{ marginTop: 3 }}>{sub.toUpperCase()}</Label>
    </Row>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>Search</Title>
        <Field value={q} hint="Song, artist or album" onChange={edit} onSubmit={() => run(q)} />
        <StatusLine s={status} />
      </View>
      {searched ? (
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
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 30 }}>
          {q.trim() ? (
            <View>{typed.map(t => line(t, 'Search', () => void run(t)))}</View>
          ) : (
            <View>
              {recent.length ? (
                <View>
                  {sectionLabel('RECENT SEARCHES', { label: 'CLEAR', run: clearRecent })}
                  {recent.map(t => line(t, 'Recent', () => void run(t)))}
                </View>
              ) : null}
              {suggestions.length ? (
                <View>
                  {sectionLabel('SUGGESTED FOR YOU')}
                  {suggestions.map(x => line(x.artist, `Because you played ${x.title}`, () => void run(x.artist)))}
                </View>
              ) : null}
              <View>
                {sectionLabel('CATEGORIES')}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6, paddingHorizontal: GUTTER }}>
                  {CATEGORIES.map((c, i) => (
                    <Pressable key={c.name} onPress={() => void run(c.q)} android_ripple={{ color: color.surface }}
                      style={{ width: '48%', minHeight: 74, borderRadius: 15, padding: 13, backgroundColor: TINTS[(i + Math.floor(i / 2)) % TINTS.length], borderWidth: 1, borderColor: color.line, justifyContent: 'space-between' }}>
                      <Text style={{ color: color.accentText, fontSize: 18 }}>{c.glyph}</Text>
                      <Text style={{ color: color.text, fontWeight: '800', fontSize: 14 }}>{c.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
          )}
        </ScrollView>
      )}
      <SongMenu song={menu} onClose={() => setMenu(null)} />
    </View>
  );
}

export function SettingsScreen({ status, onExport, onRestore, onSignIn }: {
  status: Status;
  onExport: () => void; onRestore: () => void; onSignIn: () => void;
}) {
  const acct = useAccount();
  const [lock, setLock] = useState(prefs.lockLyrics);
  const [notifOn, setNotifOn] = useState(prefs.notifLyric);
  const [access, setAccess] = useState(true);
  useEffect(() => {
    const check = () => { try { setAccess(DotMedia ? DotMedia.lockAccess() : true); } catch { setAccess(true); } };
    check();
    const sub = AppState.addEventListener('change', st => { if (st === 'active') check(); });
    return () => sub.remove();
  }, []);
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
        <View style={{ marginTop: 20, marginBottom: 10 }}><Label>ACCOUNT</Label></View>
        {acct.signedIn ? (
          <View>
            <Text style={{ color: color.text, fontSize: 16, fontWeight: '700' }}>{acct.name || 'Google account'}</Text>
            <Text style={help}>Connected to YouTube Music. Your likes, playlists and picks show on the home page.</Text>
            <View style={{ flexDirection: 'row', marginTop: 8 }}><Btn label="SIGN OUT" onPress={() => confirmDelete('this sign-in from the app', () => void signOut())} /></View>
          </View>
        ) : (
          <View>
            <Text style={{ color: color.text, fontSize: 16, fontWeight: '700' }}>Guest</Text>
            <Text style={help}>{acct.notice || 'Sign in with Google to connect YouTube Music: your liked music, playlists and recommendations.'}</Text>
            <View style={{ flexDirection: 'row', marginTop: 8 }}><Btn label="SIGN IN WITH GOOGLE" accent onPress={onSignIn} /></View>
          </View>
        )}
        <View style={{ height: 18 }} />
        <Divider />
        <ToggleRow title="LOCK SCREEN LYRICS" desc="Shows the current line over the lock screen when you turn the screen on while music plays. Tap it to close. Needs Display over other apps."
          value={lock}
          onChange={v => {
            setLock(v);
            void setLockLyrics(v).then(() => syncLock(undefined, true));
            if (v && DotMedia && !DotMedia.lockAccess()) DotMedia.openLockSettings();
          }} />
        {lock && !access ? (
          <View style={{ marginBottom: 10 }}>
            <Text style={help}>Android has not allowed the overlay yet. Turn on "Display over other apps" for dot, then come back.</Text>
            <View style={{ flexDirection: 'row', marginTop: 8 }}><Btn label="ALLOW OVERLAY" accent onPress={() => DotMedia?.openLockSettings()} /></View>
          </View>
        ) : null}
        <Divider />
        <ToggleRow title="LYRIC IN NOTIFICATION" desc="Also put the current line in the media notification and always-on display. Off by default."
          value={notifOn} onChange={v => { setNotifOn(v); void setNotifLyric(v).then(() => syncLock(undefined, true)); }} />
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
