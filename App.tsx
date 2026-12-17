import React, { useEffect, useState } from 'react';
import { BackHandler, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { color } from './src/theme';
import { DotGrid, Enter } from './src/motion';
import { loadPrefs, loadAlbums, saveAlbums } from './src/store';
import { fillMetadata, loadSongs, requestAccess } from './src/library';
import { applyLocalMeta, enrichLocal } from './src/enrichment';
import { loadAccount } from './src/account';
import { playQueue } from './src/player';
import { importFromText } from './src/importer';
import { secret } from './src/store';
import { AlbumsScreen, DetailScreen, LibraryScreen, LyricsScreen, PlayerScreen, QueueScreen, SearchScreen, CollectionScreen, SettingsScreen, SignInScreen, YoursScreen } from './src/screens';
import * as Clipboard from 'expo-clipboard';
import { loadUserData, restore, snapshot } from './src/userdata';
import type { Album, Song, Status } from './src/types';
import type { Collection } from './src/sources';

type Screen = 'library' | 'player' | 'settings' | 'albums' | 'detail' | 'search' | 'yours' | 'lyrics' | 'queue' | 'collection' | 'signin';
const BACK: Record<Screen, Screen> = {
  library: 'library', player: 'library', settings: 'library', search: 'library', yours: 'library',
  albums: 'yours', detail: 'albums', lyrics: 'player', queue: 'player', collection: 'library', signin: 'settings',
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('library');
  const [songs, setSongs] = useState<Song[]>([]);
  const [denied, setDenied] = useState(false);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [openId, setOpenId] = useState('');
  const [coll, setColl] = useState<Collection | null>(null);
  const [status, setStatus] = useState<Status>({ kind: '', text: '' });

  useEffect(() => {
    (async () => {
      try { await loadPrefs(); } catch {}
      try { await loadUserData(); } catch {}
      try { await loadAccount(); } catch {}
      try { setAlbums(await loadAlbums()); } catch {}
      // Clear logins left behind by older versions (Spotify, Navidrome, Jellyfin).
      for (const k of ['sp_access', 'sp_refresh', 'sp_exp', 'srv_pass', 'jf_token', 'jf_uid']) secret.del(k).catch(() => {});
      try {
        if (await requestAccess()) {
          let list = await applyLocalMeta(await loadSongs());
          setSongs(list);
          // Covers and artist tags are read from the files after the list is on screen.
          try { const filled = await fillMetadata(); if (filled) { list = await applyLocalMeta(filled); setSongs(list); } } catch {}
          // Whatever is still missing is looked up online, a few at a time.
          try { await enrichLocal(list, setSongs); } catch {}
        } else setDenied(true);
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
        <DotGrid />
        <View style={{ flex: 1 }}>
          <Enter key={screen}>
          {screen === 'library' && (
            <LibraryScreen songs={songs} denied={denied} onPlay={i => play(songs, i)}
              onPlayList={play} onOpenCollection={c => { setColl(c); setScreen('collection'); }} onAccount={() => setScreen('settings')} onYours={() => setScreen('yours')} onOpenPlayer={() => setScreen('player')} />
          )}
          {screen === 'player' && <PlayerScreen onBack={() => setScreen('library')} onQueue={() => setScreen('queue')} onLyrics={() => setScreen('lyrics')} />}
          {screen === 'lyrics' && <LyricsScreen onBack={() => setScreen('player')} />}
          {screen === 'queue' && <QueueScreen onBack={() => setScreen('player')} />}
          {screen === 'yours' && <YoursScreen songs={songs} onPlay={play} onAlbums={() => setScreen('albums')} onSettings={() => setScreen('settings')} onOpenCollection={c => { setColl(c); setScreen('collection'); }} />}
          {screen === 'collection' && coll && <CollectionScreen c={coll} onPlay={play} onBack={() => setScreen('library')} />}
          {screen === 'search' && <SearchScreen onPlay={play} onBack={() => setScreen('library')} />}
          {screen === 'settings' && (
            <SettingsScreen status={status} onExport={exportBackup} onRestore={restoreBackup} onSignIn={() => setScreen('signin')} />
          )}
          {screen === 'signin' && <SignInScreen onBack={() => setScreen('settings')} onDone={() => setScreen('library')} />}
          {screen === 'albums' && (
            <AlbumsScreen albums={albums} status={status} onImport={doImport}
              onOpen={id => { setOpenId(id); setScreen('detail'); }} onBack={() => setScreen('yours')} />
          )}
          {screen === 'detail' && album && (
            <DetailScreen album={album} songs={songs} onPlayLocal={play}
              onDelete={async () => { const next = albums.filter(a => a.id !== album.id); setAlbums(next); await saveAlbums(next); setScreen('albums'); }}
              onBack={() => setScreen('albums')} onError={t => setStatus({ kind: 'error', text: t })} />
          )}
          </Enter>
          {(['library', 'search', 'yours', 'settings'].includes(screen)) && (
            <View style={{ flexDirection: 'row', paddingTop: 3, paddingBottom: 3, paddingHorizontal: 10, backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.line }}>
              {([
                ['library', '⌂', 'Home'], ['search', '⌕', 'Search'], ['yours', '▤', 'Library'], ['settings', '⚙', 'Settings'],
              ] as const).map(([target, glyph, label]) => {
                const active = screen === target;
                return <Pressable key={target} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => setScreen(target)}
                  style={{ flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingVertical: 1 }}>
                  <View style={{ minWidth: 42, height: 23, paddingHorizontal: 10, borderRadius: 18, backgroundColor: active ? '#211A1C' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: active ? color.accentText : '#898286', fontSize: 18, fontWeight: active ? '800' : '400' }}>{glyph}</Text>
                  </View>
                  <Text style={{ color: active ? '#F5F2F2' : '#898286', fontSize: 9, marginTop: 1, fontWeight: active ? '800' : '600' }}>{label}</Text>
                </Pressable>;
              })}
            </View>
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
