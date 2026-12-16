import React, { useEffect, useState } from 'react';
import { BackHandler, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { color } from './src/theme';
import { loadPrefs, loadAlbums, saveAlbums } from './src/store';
import { loadSongs, requestAccess } from './src/library';
import { playQueue } from './src/player';
import { importFromText } from './src/importer';
import * as Spotify from './src/spotify';
import { kv } from './src/store';
import { AlbumsScreen, DetailScreen, LibraryScreen, LyricsScreen, PlayerScreen, QueueScreen, SearchScreen, SettingsScreen, YoursScreen } from './src/screens';
import { testServer } from './src/sources';
import * as Clipboard from 'expo-clipboard';
import { loadUserData, restore, snapshot } from './src/userdata';
import type { Album, Song, Status } from './src/types';

type Screen = 'library' | 'player' | 'settings' | 'albums' | 'detail' | 'search' | 'yours' | 'lyrics' | 'queue';
const BACK: Record<Screen, Screen> = {
  library: 'library', player: 'library', settings: 'library', search: 'library', yours: 'library',
  albums: 'yours', detail: 'albums', lyrics: 'player', queue: 'player',
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('library');
  const [songs, setSongs] = useState<Song[]>([]);
  const [denied, setDenied] = useState(false);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [openId, setOpenId] = useState('');
  const [status, setStatus] = useState<Status>({ kind: '', text: '' });
  const [spConnected, setSpConnected] = useState(false);
  const [mine, setMine] = useState<{ id: string; name: string; artist: string }[]>([]);

  useEffect(() => {
    (async () => {
      try { await loadPrefs(); } catch {}
      try { await loadUserData(); } catch {}
      try { setAlbums(await loadAlbums()); } catch {}
      try { setSpConnected(await Spotify.connected()); } catch {}
      try {
        if (await requestAccess()) setSongs(await loadSongs()); else setDenied(true);
      } catch (e: any) { setStatus({ kind: 'error', text: String(e?.message ?? e) }); }
    })();
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'library') return false;
      setScreen(BACK[screen]);
      return true;
    });
    return () => sub.remove();
  }, [screen]);

  const play = (list: Song[], i: number) => { void playQueue(list, i); setScreen('player'); };

  const doImport = async (text: string) => {
    setStatus({ kind: 'busy', text: 'Importing…' });
    const r = await importFromText(text);
    if (r.album) {
      const next = [r.album, ...albums.filter(a => a.id !== r.album!.id)];
      setAlbums(next); await saveAlbums(next);
      setStatus({ kind: 'ok', text: `Added ${r.album.name} (${r.album.tracks.length} tracks)` });
    } else setStatus({ kind: 'error', text: r.error ?? 'Import failed' });
  };

  const connect = async () => {
    const id = (await kv.get('sp_client')).trim();
    if (!id) return setStatus({ kind: 'error', text: 'Paste your Spotify Client ID first.' });
    setStatus({ kind: 'busy', text: 'Opening Spotify login…' });
    const err = await Spotify.connect(id);
    setSpConnected(await Spotify.connected());
    setStatus(err ? { kind: 'error', text: err } : { kind: 'ok', text: 'Spotify connected' });
  };

  const exportBackup = async () => {
    await Clipboard.setStringAsync(JSON.stringify({ app: 'dot', v: 1, ...snapshot(), albums }));
    setStatus({ kind: 'ok', text: 'Backup copied. Paste it somewhere safe.' });
  };
  const restoreBackup = async () => {
    try {
      const d = JSON.parse(await Clipboard.getStringAsync());
      if (d?.app !== 'dot') throw new Error('not a backup');
      restore(d);
      if (Array.isArray(d.albums)) { setAlbums(d.albums); await saveAlbums(d.albums); }
      setStatus({ kind: 'ok', text: 'Backup restored' });
    } catch {
      setStatus({ kind: 'error', text: 'The clipboard does not hold a dot. backup. Copy one first.' });
    }
  };

  const album = albums.find(a => a.id === openId);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }}>
        <View style={{ flex: 1 }}>
          {screen === 'library' && (
            <LibraryScreen songs={songs} denied={denied} onPlay={i => play(songs, i)}
              onSearch={() => setScreen('search')} onYours={() => setScreen('yours')} onSettings={() => setScreen('settings')} onOpenPlayer={() => setScreen('player')} />
          )}
          {screen === 'player' && <PlayerScreen onBack={() => setScreen('library')} onQueue={() => setScreen('queue')} onLyrics={() => setScreen('lyrics')} />}
          {screen === 'lyrics' && <LyricsScreen onBack={() => setScreen('player')} />}
          {screen === 'queue' && <QueueScreen onBack={() => setScreen('player')} />}
          {screen === 'yours' && <YoursScreen onPlay={play} onAlbums={() => setScreen('albums')} onBack={() => setScreen('library')} />}
          {screen === 'search' && <SearchScreen onPlay={play} onBack={() => setScreen('library')} />}
          {screen === 'settings' && (
            <SettingsScreen spConnected={spConnected} status={status} onConnect={connect} onExport={exportBackup} onRestore={restoreBackup}
              onTestServer={async () => {
                setStatus({ kind: 'busy', text: 'Testing server…' });
                const err = await testServer();
                setStatus(err ? { kind: 'error', text: err } : { kind: 'ok', text: 'Server connected' });
              }}
              onDisconnect={async () => { await Spotify.disconnect(); setSpConnected(false); setMine([]); setStatus({ kind: 'ok', text: 'Spotify disconnected' }); }}
              onBack={() => setScreen('library')} />
          )}
          {screen === 'albums' && (
            <AlbumsScreen albums={albums} status={status} mine={mine} spConnected={spConnected} onImport={doImport}
              onLoadMine={async () => {
                setStatus({ kind: 'busy', text: 'Loading your Spotify albums…' });
                const m = await Spotify.myAlbums(); setMine(m);
                setStatus(m.length ? { kind: 'ok', text: 'Tap an album to add it' } : { kind: 'error', text: 'No albums found. Reconnect Spotify in Settings.' });
              }}
              onOpen={id => { setOpenId(id); setScreen('detail'); }} onBack={() => setScreen('yours')} />
          )}
          {screen === 'detail' && album && (
            <DetailScreen album={album} songs={songs} onPlayLocal={play}
              onDelete={async () => { const next = albums.filter(a => a.id !== album.id); setAlbums(next); await saveAlbums(next); setScreen('albums'); }}
              onBack={() => setScreen('albums')} onError={t => setStatus({ kind: 'error', text: t })} />
          )}
          {(['library', 'search', 'yours', 'settings'].includes(screen)) && (
            <View style={{ flexDirection: 'row', paddingTop: 9, paddingBottom: 8, paddingHorizontal: 10, backgroundColor: '#0D0C0D', borderTopWidth: 1, borderTopColor: '#292426' }}>
              {([
                ['library', '⌂', 'Home'], ['search', '⌕', 'Search'], ['yours', '▤', 'Library'], ['settings', '⚙', 'Settings'],
              ] as const).map(([target, glyph, label]) => {
                const active = screen === target;
                return <Pressable key={target} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setScreen(target)}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 }}>
                  <View style={{ minWidth: 54, height: 31, paddingHorizontal: 13, borderRadius: 18, backgroundColor: active ? '#382025' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: active ? '#FF6675' : '#898286', fontSize: 21, fontWeight: active ? '800' : '400' }}>{glyph}</Text>
                  </View>
                  <Text style={{ color: active ? '#F5F2F2' : '#898286', fontSize: 10, marginTop: 4, fontWeight: active ? '800' : '600' }}>{label}</Text>
                </Pressable>;
              })}
            </View>
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
