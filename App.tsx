import React, { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { color } from './src/theme';
import { loadPrefs, loadAlbums, saveAlbums } from './src/store';
import { loadSongs, requestAccess } from './src/library';
import { playQueue } from './src/player';
import { importFromText } from './src/importer';
import * as Spotify from './src/spotify';
import { kv } from './src/store';
import { AlbumsScreen, DetailScreen, LibraryScreen, PlayerScreen, SettingsScreen } from './src/screens';
import type { Album, Song, Status } from './src/types';

type Screen = 'library' | 'player' | 'settings' | 'albums' | 'detail';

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
      setScreen(screen === 'detail' ? 'albums' : 'library');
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

  const album = albums.find(a => a.id === openId);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }}>
        <View style={{ flex: 1 }}>
          {screen === 'library' && (
            <LibraryScreen songs={songs} denied={denied} onPlay={i => play(songs, i)}
              onAlbums={() => setScreen('albums')} onSettings={() => setScreen('settings')} onOpenPlayer={() => setScreen('player')} />
          )}
          {screen === 'player' && <PlayerScreen onBack={() => setScreen('library')} />}
          {screen === 'settings' && (
            <SettingsScreen spConnected={spConnected} status={status} onConnect={connect}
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
              onOpen={id => { setOpenId(id); setScreen('detail'); }} onBack={() => setScreen('library')} />
          )}
          {screen === 'detail' && album && (
            <DetailScreen album={album} songs={songs} onPlayLocal={play}
              onDelete={async () => { const next = albums.filter(a => a.id !== album.id); setAlbums(next); await saveAlbums(next); setScreen('albums'); }}
              onBack={() => setScreen('albums')} onError={t => setStatus({ kind: 'error', text: t })} />
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
