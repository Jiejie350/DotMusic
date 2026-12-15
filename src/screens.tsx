import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, ScrollView, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { color, GUTTER, mono } from './theme';
import { Btn, CircleBtn, CrossFade, DotBar, EasedFade, Field, Hang, Label, Row, StatusLine, ToggleRow } from './ui';
import { cycleSource, seek, skip, syncLock, toggle, usePlayer } from './player';
import { kv, PROVIDERS, prefs, setLockLyrics, setProvider } from './store';
import { matchSong } from './importer';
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

export function LibraryScreen({ songs, denied, onPlay, onAlbums, onSettings, onOpenPlayer }: {
  songs: Song[]; denied: boolean; onPlay: (i: number) => void;
  onAlbums: () => void; onSettings: () => void; onOpenPlayer: () => void;
}) {
  const p = usePlayer();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ ...Pad, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 8 }}>
        <Text style={{ fontFamily: mono, fontSize: 32, color: color.text, fontWeight: '700' }}>
          dot<Text style={{ color: color.accent }}>.</Text>
        </Text>
        <View style={{ flexDirection: 'row' }}>
          <Btn label="ALBUMS" onPress={onAlbums} />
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

export function PlayerScreen({ onBack }: { onBack: () => void }) {
  const p = usePlayer();
  const src = p.source === 'auto' ? 'AUTO' : (PROVIDERS.find(x => x.id === p.source)?.name ?? p.source);
  const stage = useMemo(() => (
    <View>
      <Hang text={p.prev} size={16} tint={color.dim} />
      <View style={{ marginVertical: 8 }}><Hang text={p.cur} size={26} tint={color.text} bold /></View>
      <Hang text={p.next} size={16} tint={color.dim} />
    </View>
  ), [p.prev, p.cur, p.next]);
  return (
    <View style={{ flex: 1, ...Pad }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 }}>
        <Btn label="BACK" onPress={onBack} />
        <Btn label={`LYRICS: ${src}`} onPress={cycleSource} />
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <View>
          <CrossFade id={p.cur || '-'} height={190}>{stage}</CrossFade>
          <EasedFade at="top" h={24} />
          <EasedFade at="bottom" h={24} />
        </View>
      </View>
      <Text numberOfLines={2} style={{ color: color.text, fontSize: 20, fontWeight: '700' }}>{p.song?.title ?? ''}</Text>
      <Label style={{ marginTop: 4 }}>{(p.song?.artist ?? '').toUpperCase()}</Label>
      <View style={{ marginTop: 24 }}><DotBar progress={p.dur ? p.pos / p.dur : 0} onSeek={seek} /></View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Label>{fmt(p.pos)}</Label><Label>{fmt(p.dur)}</Label>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: 28 }}>
        <CircleBtn size={60} kind="prev" onPress={() => skip(-1)} label="Previous" />
        <CircleBtn size={84} filled kind={p.playing ? 'pause' : 'play'} onPress={toggle} label={p.playing ? 'Pause' : 'Play'} />
        <CircleBtn size={60} kind="next" onPress={() => skip(1)} label="Next" />
      </View>
    </View>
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

export function SettingsScreen({ spConnected, status, onConnect, onDisconnect, onBack }: {
  spConnected: boolean; status: Status; onConnect: () => void; onDisconnect: () => void; onBack: () => void;
}) {
  const [lock, setLock] = useState(prefs.lockLyrics);
  const [prov, setProv] = useState({ ...prefs.providers });
  const [spId, setSpId] = useState('');
  const [ytKey, setYtKey] = useState('');
  useEffect(() => { kv.get('sp_client').then(setSpId); kv.get('yt_key').then(setYtKey); }, []);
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

        <View style={{ marginTop: 28, marginBottom: 4 }}><Label>LYRICS PROVIDERS</Label></View>
        <Text style={{ color: color.dim, fontSize: 14 }}>Tried top to bottom until one has synced lyrics. Tap LYRICS on the player to pick one for a single song.</Text>
        {PROVIDERS.map(p => (
          <View key={p.id}>
            <Divider />
            <ToggleRow title={p.name} value={prov[p.id]} onChange={v => { setProv({ ...prov, [p.id]: v }); void setProvider(p.id, v); }} />
          </View>
        ))}
        <Divider />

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
