import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { color, GUTTER, mono } from './theme';
import { Btn, CircleBtn, CrossFade, DotBar, EasedFade, Field, Hang, Label, Row, Sheet, StatusLine, ToggleRow } from './ui';
import { chooseSource, cycleSleep, jumpTo, seek, seekMs, skip, syncLock, toggle, usePlayer } from './player';
import { kv, secret, PROVIDERS, prefs, setAudius, setLineBar, setLockLyrics, setProvider } from './store';
import { resetJf, search, type SourceId } from './sources';
import { matchSong } from './importer';
import { addToList, deleteList, isFav, newList, removeFromList, toggleFav, useUserData } from './userdata';
import type { Album, Song, Status } from './types';

const fmt = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const Title = ({ children }: { children: string }) => (
  <Text style={{ fontFamily: mono, fontSize: 32, color: color.text, fontWeight: '700', marginTop: 8, marginBottom: 20 }}>{children}</Text>
);
const Pad = { paddingHorizontal: GUTTER } as const;
const Divider = () => <View style={{ height: 1, backgroundColor: color.line }} />;

export function Header({ left, children }: { left: string; children?: React.ReactNode }) {
  return (
    <View style={{ ...Pad, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }}>
      <Btn label={left} onPress={() => {}} />
      {children}
    </View>
  );
}

export function LibraryScreen({ songs, denied, onPlay, onSearch, onYours, onSettings, onOpenPlayer }: {
  songs: Song[]; denied: boolean; onPlay: (i: number) => void; onSearch: () => void;
  onYours: () => void; onSettings: () => void; onOpenPlayer: () => void;
}) {
  const p = usePlayer();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ ...Pad, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 8 }}>
        <Text style={{ fontFamily: mono, fontSize: 32, color: color.text, fontWeight: '700' }}>
          dot<Text style={{ color: color.accent }}>.</Text>
        </Text>
        <View style={{ flexDirection: 'row' }}>
          <Btn label="SEARCH" onPress={onSearch} />
          <Btn label="YOURS" onPress={onYours} />
          <Btn label="SETTINGS" onPress={onSettings} />
        </View>
      </View>
      {denied ? <View style={Pad}><StatusLine s={{ kind: 'error', text: 'Allow music access, or no songs can show.' }} /></View>
        : songs.length === 0 ? <View style={Pad}><Label>No songs found</Label></View> : null}
      <View style={{ flex: 1 }}>
        <FlatList data={songs} keyExtractor={s => s.id}
          renderItem={({ item, index }) => (
            <Row onPress={() => onPlay(index)}>
              <Text numberOfLines={1} style={{ color: color.text, fontSize: 16 }}>{item.title}</Text>
              <Label style={{ marginTop: 3 }}>{item.artist.toUpperCase()}</Label>
            </Row>
          )} />
        <EasedFade at="top" h={12} />
      </View>
      {p.song ? (
        <Row onPress={onOpenPlayer}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text numberOfLines={1} style={{ color: color.text, fontSize: 15 }}>{p.song.title}</Text>
              <Label style={{ marginTop: 3 }}>{(p.cur || p.song.artist).toUpperCase()}</Label>
            </View>
            <CircleBtn size={44} filled kind={p.playing ? 'pause' : 'play'} onPress={toggle} label={p.playing ? 'Pause' : 'Play'} />
          </View>
        </Row>
      ) : null}
    </View>
  );
}

const BLUR = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const blurStyle = (px: number) => (BLUR ? ({ filter: [{ blur: px }] } as any) : null);

export function PlayerScreen({ onBack, onQueue, onLyrics }: { onBack: () => void; onQueue: () => void; onLyrics: () => void }) {
  const p = usePlayer();
  const ud = useUserData();
  const [panel, setPanel] = useState<'' | 'source' | 'list'>('');
  const [newName, setNewName] = useState('');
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

  return (
    <View style={{ flex: 1, ...Pad }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }}>
        <Btn label="BACK" onPress={onBack} />
        <Btn label={sleep} onPress={cycleSleep} />
        <Btn label="QUEUE" onPress={onQueue} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <View>
          <CrossFade id={p.cur || '-'} height={190}>{stage}</CrossFade>
          <EasedFade at="top" h={24} />
          <EasedFade at="bottom" h={24} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {song?.art ? <Image source={{ uri: song.art }} style={{ width: 56, height: 56, marginRight: 14, backgroundColor: color.surface }} /> : null}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ color: color.text, fontSize: 20, fontWeight: '700' }}>{song?.title ?? ''}</Text>
          <Label style={{ marginTop: 4 }}>{(song?.artist ?? '').toUpperCase()}</Label>
        </View>
      </View>
      <View style={{ marginTop: 20 }}><DotBar line={prefs.lineBar} progress={p.dur ? p.pos / p.dur : 0} onSeek={seek} /></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
        <Label>{fmt(p.pos)}</Label><Label>{fmt(p.dur)}</Label>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <Btn label={fav ? '♥ SAVED' : '♡ SAVE'} accent={fav} onPress={() => song && toggleFav(song)} />
        <Btn label="+ LIST" onPress={() => setPanel('list')} />
        <Btn label="LYRICS" onPress={onLyrics} />
        <Btn label="SOURCE" onPress={() => setPanel('source')} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: 18 }}>
        <CircleBtn size={60} kind="prev" onPress={() => skip(-1)} label="Previous" />
        <CircleBtn size={84} filled kind={p.playing ? 'pause' : 'play'} onPress={toggle} label={p.playing ? 'Pause' : 'Play'} />
        <CircleBtn size={60} kind="next" onPress={() => skip(1)} label="Next" />
      </View>

      <Sheet visible={panel === 'source'} title="LYRICS SOURCE" onClose={() => setPanel('')}>
        <Text style={{ color: color.dim, fontSize: 14, marginBottom: 10 }}>Tap a source to search it and switch to it.</Text>
        <ScrollView>
          {sources.map(s => {
            const live = s.id === 'auto' ? p.source === 'auto' : p.active === s.id;
            return (
              <Pressable key={s.id} onPress={() => chooseSource(s.id, p.lyr[s.id] !== 'found')} focusable accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', padding: 14, marginBottom: 8, borderRadius: 12, backgroundColor: color.bg, borderWidth: 1, borderColor: live ? color.text : color.line }}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Label tint={color.text} size={13}>{`${s.name}${s.id === 'auto' ? '' : '  SYNC'}${live ? '  ACTIVE' : ''}`}</Label>
                  <Text style={{ color: color.dim, fontSize: 14, marginTop: 4 }}>{sub(s.id)}</Text>
                </View>
                <Label tint={color.text} size={16}>{mark(s.id)}</Label>
              </Pressable>
            );
          })}
        </ScrollView>
      </Sheet>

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
      </View>
      <View style={{ flex: 1 }}>
        <ScrollView ref={sv} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingVertical: 80 }}>
          {p.lines.length === 0
            ? <Label lines={3}>No synced lyrics yet. Open SOURCE on the player to try another provider.</Label>
            : p.lines.map((l, i) => (
              <Pressable key={i} onLayout={e => { ys.current[i] = e.nativeEvent.layout.y; }} onPress={() => seekMs(l.t)}
                style={[{ paddingVertical: 8 }, Math.abs(i - p.idx) > 1 ? blurStyle(3) : null]}>
                <Hang text={l.text || '♪'} size={i === p.idx ? 26 : 20} tint={i === p.idx ? color.text : color.dim} bold={i === p.idx} />
              </Pressable>
            ))}
        </ScrollView>
        <EasedFade at="top" h={48} />
        <EasedFade at="bottom" h={48} />
      </View>
    </View>
  );
}

export function QueueScreen({ onBack }: { onBack: () => void }) {
  const p = usePlayer();
  return (
    <View style={{ flex: 1 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>queue</Title>
        <Label style={{ marginBottom: 12 }}>{`${p.queue.length} tracks`.toUpperCase()}</Label>
      </View>
      <FlatList data={p.queue} keyExtractor={(s, i) => s.id + i}
        renderItem={({ item, index }) => (
          <Row onPress={() => jumpTo(index)}>
            <Text numberOfLines={1} style={{ color: index === p.qi ? color.accentText : color.text, fontSize: 16 }}>{item.title}</Text>
            <Label style={{ marginTop: 3 }}>{`${item.artist}${index === p.qi ? ' · now playing' : ''}`.toUpperCase()}</Label>
          </Row>
        )} />
    </View>
  );
}

export function YoursScreen({ onPlay, onAlbums, onBack }: {
  onPlay: (list: Song[], i: number) => void; onAlbums: () => void; onBack: () => void;
}) {
  const ud = useUserData();
  const [tab, setTab] = useState<'saved' | 'lists' | 'recent'>('saved');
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
        <Title>yours</Title>
        <View style={{ flexDirection: 'row', marginBottom: 8 }}>
          {([['saved', 'SAVED'], ['lists', 'LISTS'], ['recent', 'RECENT']] as const).map(([id, label]) => (
            <Btn key={id} label={label} accent={tab === id} onPress={() => { setTab(id); setOpen(''); }} />
          ))}
        </View>
      </View>
      <Divider />
      {tab === 'saved' && (ud.favs.length ? rows(ud.favs) : empty('Tap ♡ SAVE on the player to keep songs here.'))}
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
              <Btn label="DELETE" onPress={() => { deleteList(list.id); setOpen(''); }} />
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

export function AlbumsScreen({ albums, status, mine, spConnected, onImport, onLoadMine, onOpen, onBack }: {
  albums: Album[]; status: Status; mine: { id: string; name: string; artist: string }[]; spConnected: boolean;
  onImport: (text: string) => void; onLoadMine: () => void; onOpen: (id: string) => void; onBack: () => void;
}) {
  const [text, setText] = useState('');
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>albums</Title>
        <Field value={text} hint="Paste a Spotify or YT Music link" onChange={setText} />
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          <Btn label="PASTE" onPress={async () => setText(await Clipboard.getStringAsync())} />
          <Btn label="IMPORT" accent onPress={() => { onImport(text.trim()); setText(''); }} />
          {spConnected ? <Btn label="MY SPOTIFY" onPress={onLoadMine} /> : null}
        </View>
        <StatusLine s={status} />
        <View style={{ height: 24 }} />
      </View>
      {mine.length > 0 && (
        <>
          <View style={Pad}><Label>YOUR SPOTIFY ALBUMS</Label></View>
          {mine.map(a => (
            <Row key={a.id} onPress={() => onImport(`spotify:album:${a.id}`)}>
              <Text numberOfLines={1} style={{ color: color.text, fontSize: 15 }}>{a.name}</Text>
              <Label style={{ marginTop: 3 }}>{`${a.artist} · TAP TO ADD`.toUpperCase()}</Label>
            </Row>
          ))}
          <View style={{ height: 24 }} />
        </>
      )}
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
          <Btn label="DELETE" onPress={onDelete} />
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
  const [source, setSource] = useState<SourceId>('all');
  const [songs, setSongs] = useState<Song[]>([]);
  const [status, setStatus] = useState<Status>({ kind: '', text: '' });
  const run = async (query: string, src: SourceId) => {
    setStatus({ kind: 'busy', text: query ? 'Searching…' : 'Loading what is popular…' });
    const r = await search(query.trim(), src);
    setSongs(r.songs);
    setStatus(r.notes.length || !r.songs.length
      ? { kind: 'error', text: r.notes.join(' ') || 'Nothing found.' }
      : { kind: '', text: '' });
  };
  useEffect(() => { void run('', 'all'); }, []);
  return (
    <View style={{ flex: 1 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>search</Title>
        <Field value={q} hint="Song, artist or album" onChange={setQ} onSubmit={() => run(q, source)} />
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          {(['all', 'audius', 'jamendo', 'server'] as SourceId[]).map(s => (
            <Btn key={s} label={s.toUpperCase()} accent={source === s} onPress={() => { setSource(s); void run(q, s); }} />
          ))}
        </View>
        <StatusLine s={status} />
      </View>
      <FlatList data={songs} keyExtractor={s => s.id} style={{ marginTop: 12 }}
        renderItem={({ item, index }) => (
          <Row onPress={() => onPlay(songs, index)}>
            <Text numberOfLines={1} style={{ color: color.text, fontSize: 16 }}>{item.title}</Text>
            <Label style={{ marginTop: 3 }}>{`${item.artist} · ${item.source ?? ''}`.toUpperCase()}</Label>
          </Row>
        )} />
    </View>
  );
}

export function SettingsScreen({ spConnected, status, onConnect, onDisconnect, onTestServer, onExport, onRestore, onBack }: {
  spConnected: boolean; status: Status; onConnect: () => void; onDisconnect: () => void; onTestServer: () => void;
  onExport: () => void; onRestore: () => void; onBack: () => void;
}) {
  const [lock, setLock] = useState(prefs.lockLyrics);
  const [prov, setProv] = useState({ ...prefs.providers });
  const [spId, setSpId] = useState('');
  const [ytKey, setYtKey] = useState('');
  const [audiusOn, setAudiusOn] = useState(prefs.audius);
  const [lineOn, setLineOn] = useState(prefs.lineBar);
  const [jmId, setJmId] = useState('');
  const [srvKind, setSrvKind] = useState('subsonic');
  const [srvUrl, setSrvUrl] = useState('');
  const [srvUser, setSrvUser] = useState('');
  const [srvPass, setSrvPass] = useState('');
  useEffect(() => {
    kv.get('sp_client').then(setSpId); kv.get('yt_key').then(setYtKey); kv.get('jm_client').then(setJmId);
    kv.get('srv_kind').then(k => setSrvKind(k || 'subsonic')); kv.get('srv_url').then(setSrvUrl);
    kv.get('srv_user').then(setSrvUser); secret.get('srv_pass').then(setSrvPass);
  }, []);
  const help = { color: color.dim, fontSize: 14, marginTop: 10, lineHeight: 20 } as const;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={Pad}>
        <View style={{ flexDirection: 'row', paddingTop: 12 }}><Btn label="BACK" onPress={onBack} /></View>
        <Title>settings</Title>
        <Divider />
        <ToggleRow title="LOCK SCREEN LYRICS" desc="Shows the current line on the lock screen media card while a song plays." value={lock}
          onChange={v => { setLock(v); void setLockLyrics(v).then(() => syncLock()); }} />
        <Divider />

        <ToggleRow title="LINE PROGRESS BAR" desc="Use a solid line instead of dots on the player." value={lineOn}
          onChange={v => { setLineOn(v); void setLineBar(v); }} />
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

        <View style={{ marginTop: 28, marginBottom: 6 }}><Label>BACKUP</Label></View>
        <Text style={{ color: color.dim, fontSize: 14, lineHeight: 20 }}>Saved songs, playlists, history and imported albums. Copy the backup, keep it somewhere safe, paste it back to restore.</Text>
        <View style={{ flexDirection: 'row', marginTop: 6 }}>
          <Btn label="COPY BACKUP" onPress={onExport} />
          <Btn label="PASTE BACKUP" onPress={onRestore} />
        </View>

        <View style={{ marginTop: 28 }}><Label>MUSIC SOURCES</Label></View>
        <Text style={{ color: color.dim, fontSize: 14, marginTop: 6 }}>Songs on your phone are always on. Turn on more below, then use Search.</Text>
        <Divider />
        <ToggleRow title="AUDIUS" desc="Free streaming from independent artists. No account needed." value={audiusOn}
          onChange={v => { setAudiusOn(v); void setAudius(v); }} />
        <Divider />

        <View style={{ marginTop: 20, marginBottom: 10 }}><Label>JAMENDO</Label></View>
        <Field value={jmId} hint="Client ID" onChange={v => { setJmId(v); void kv.set('jm_client', v); }} />
        <Text style={help}>Free licensed music. Get a Client ID at developer.jamendo.com.</Text>

        <View style={{ marginTop: 20, marginBottom: 6 }}><Label>YOUR SERVER</Label></View>
        <View style={{ flexDirection: 'row', marginBottom: 6 }}>
          <Btn label={`TYPE: ${srvKind === 'jellyfin' ? 'JELLYFIN' : 'NAVIDROME / SUBSONIC'}`}
            onPress={() => { const k = srvKind === 'jellyfin' ? 'subsonic' : 'jellyfin'; setSrvKind(k); void kv.set('srv_kind', k); void resetJf(); }} />
        </View>
        <Field value={srvUrl} hint="Address, e.g. http://192.168.1.5:4533" onChange={v => { setSrvUrl(v); void kv.set('srv_url', v); void resetJf(); }} />
        <View style={{ height: 8 }} />
        <Field value={srvUser} hint="Username" onChange={v => { setSrvUser(v); void kv.set('srv_user', v); void resetJf(); }} />
        <View style={{ height: 8 }} />
        <Field value={srvPass} hint="Password" secure onChange={v => { setSrvPass(v); void (v ? secret.set('srv_pass', v) : secret.del('srv_pass')); void resetJf(); }} />
        <View style={{ flexDirection: 'row', marginTop: 4 }}><Btn label="TEST SERVER" accent onPress={onTestServer} /></View>
        <Text style={help}>Works with Navidrome and other Subsonic servers, or Jellyfin. http:// addresses work on your home network.</Text>

        <View style={{ marginTop: 28, marginBottom: 10 }}><Label>SPOTIFY</Label></View>
        <Field value={spId} hint="Client ID" onChange={v => { setSpId(v); void kv.set('sp_client', v); }} />
        <View style={{ flexDirection: 'row', marginTop: 4 }}>
          <Btn label={spConnected ? 'DISCONNECT' : 'CONNECT'} accent={!spConnected} onPress={spConnected ? onDisconnect : onConnect} />
        </View>
        <Text style={help}>Create a free app at developer.spotify.com, set its redirect URI to dotmusic://callback, then paste its Client ID. Spotify requires the app owner to have Premium.</Text>

        <View style={{ marginTop: 28, marginBottom: 10 }}><Label>YOUTUBE MUSIC</Label></View>
        <Field value={ytKey} hint="YouTube Data API key" onChange={v => { setYtKey(v); void kv.set('yt_key', v); }} />
        <Text style={help}>Needed to read album links. YT Music has no official account login, so there is no sign-in: paste links in Albums (Share, then Copy link).</Text>
        <StatusLine s={status} />
      </View>
    </ScrollView>
  );
}
