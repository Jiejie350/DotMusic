import * as AuthSession from 'expo-auth-session';
import { kv, secret } from './store';
import type { Album, Track } from './types';

const API = 'https://api.spotify.com/v1';
const discovery = {
  authorizationEndpoint: 'https://accounts.spotify.com/authorize',
  tokenEndpoint: 'https://accounts.spotify.com/api/token',
};
export const redirectUri = AuthSession.makeRedirectUri({ scheme: 'dotmusic', path: 'callback' });

export const connected = async () => !!(await secret.get('sp_refresh'));

export async function disconnect() {
  for (const k of ['sp_access', 'sp_refresh', 'sp_exp']) await secret.del(k);
}

async function save(t: AuthSession.TokenResponse) {
  await secret.set('sp_access', t.accessToken);
  await secret.set('sp_exp', String(Date.now() + (t.expiresIn ?? 3600) * 1000));
  if (t.refreshToken) await secret.set('sp_refresh', t.refreshToken);
}

/** PKCE login with your own Client ID. Returns '' on success, otherwise a reason. */
export async function connect(clientId: string): Promise<string> {
  const req = new AuthSession.AuthRequest({
    clientId, redirectUri, usePKCE: true, scopes: ['user-library-read', 'playlist-read-private'],
  });
  const res = await req.promptAsync(discovery);
  if (res.type !== 'success') return 'Login was cancelled';
  try {
    const tok = await AuthSession.exchangeCodeAsync(
      { clientId, code: res.params.code, redirectUri, extraParams: { code_verifier: req.codeVerifier ?? '' } },
      discovery,
    );
    await save(tok);
    return '';
  } catch { return 'Spotify rejected the login'; }
}

async function token(): Promise<string> {
  if (Date.now() < Number((await secret.get('sp_exp')) || 0) - 30000) return secret.get('sp_access');
  const refreshToken = await secret.get('sp_refresh');
  const clientId = (await kv.get('sp_client')).trim();
  if (!refreshToken || !clientId) return '';
  try {
    const t = await AuthSession.refreshAsync({ clientId, refreshToken }, discovery);
    await save(t);
    return t.accessToken;
  } catch { return ''; }
}

async function api(url: string): Promise<any> {
  const t = await token();
  if (!t) return null;
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${t}` } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

async function paged(first: string): Promise<any[]> {
  const out: any[] = [];
  let url: string | null = first;
  for (let n = 0; url && n < 10; n++) {
    const j = await api(url);
    if (!j?.items) break;
    out.push(...j.items);
    url = j.next ?? null;
  }
  return out;
}

const artistOf = (o: any) => o?.artists?.[0]?.name ?? '';
const toTrack = (o: any, fallback: string): Track | null =>
  o?.name && o?.id
    ? { title: o.name, artist: artistOf(o) || fallback, durationMs: o.duration_ms ?? 0, openUrl: `https://open.spotify.com/track/${o.id}` }
    : null;

export async function album(id: string): Promise<Album | null> {
  const j = await api(`${API}/albums/${id}`);
  if (!j) return null;
  const artist = artistOf(j);
  const items = await paged(`${API}/albums/${id}/tracks?limit=50`);
  return { id: 'sp:' + id, name: j.name, artist, source: 'SPOTIFY', tracks: items.map(t => toTrack(t, artist)).filter(Boolean) as Track[] };
}

/** Spotify only returns items for playlists you own or collaborate on. */
export async function playlist(id: string): Promise<Album | null> {
  const j = await api(`${API}/playlists/${id}`);
  if (!j) return null;
  const items = await paged(`${API}/playlists/${id}/items?limit=100`);
  const tracks = items.map(i => toTrack(i.item ?? i.track, '')).filter(Boolean) as Track[];
  return { id: 'sp:' + id, name: j.name, artist: j.owner?.display_name ?? '', source: 'SPOTIFY', tracks };
}

export async function myAlbums(): Promise<{ id: string; name: string; artist: string }[]> {
  const items = await paged(`${API}/me/albums?limit=50`);
  return items.map(i => ({ id: i.album?.id, name: i.album?.name, artist: artistOf(i.album) })).filter(a => a.id);
}
