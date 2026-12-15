// Everything that talks to Supabase lives here: queries, realtime and presence.
import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';
import { roomTitle } from './rooms.js';

export { config };

export const supabase = config.isConfigured
  ? createClient(config.url, config.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true }
    })
  : null;

function client() {
  if (!supabase) throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env');
  return supabase;
}

/* ---------- auth ---------- */

export async function getSession() {
  const { data, error } = await client().auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function signIn(email, password) {
  const { error } = await client().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUp(email, password, displayName) {
  const { data, error } = await client().auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName } }
  });
  if (error) throw error;
  if (data.user) {
    await client().from('profiles').upsert({ id: data.user.id, display_name: displayName });
  }
  return data;
}

export async function signOut() {
  const { error } = await client().auth.signOut();
  if (error) throw error;
}

/* ---------- reads ---------- */

export async function fetchProfile(userId) {
  const { data, error } = await client()
    .from('profiles')
    .select('id, display_name, avatar_url')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data || { id: userId, display_name: 'You', avatar_url: null };
}

export async function listPeople() {
  const { data, error } = await client()
    .from('profiles')
    .select('id, display_name')
    .order('display_name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listRooms(userId) {
  const { data: rows, error } = await client()
    .from('room_members')
    .select('room_id, last_read_at, rooms (id, name, is_direct, created_at)')
    .eq('user_id', userId);
  if (error) throw error;

  const rooms = (rows || [])
    .filter((row) => row.rooms)
    .map((row) => Object.assign({}, row.rooms, { last_read_at: row.last_read_at }));

  if (rooms.length === 0) return [];
  const ids = rooms.map((room) => room.id);

  const { data: memberRows } = await client()
    .from('room_members')
    .select('room_id, user_id, profiles (display_name)')
    .in('room_id', ids);

  const membersByRoom = new Map();
  for (const row of memberRows || []) {
    const list = membersByRoom.get(row.room_id) || [];
    list.push({ user_id: row.user_id, display_name: (row.profiles && row.profiles.display_name) || 'Unknown' });
    membersByRoom.set(row.room_id, list);
  }

  const { data: recent } = await client()
    .from('messages')
    .select('id, room_id, sender_id, body, created_at')
    .in('room_id', ids)
    .order('created_at', { ascending: false })
    .limit(300);

  const lastByRoom = new Map();
  for (const message of recent || []) {
    if (!lastByRoom.has(message.room_id)) lastByRoom.set(message.room_id, message);
  }

  return rooms.map((room) => {
    const members = membersByRoom.get(room.id) || [];
    return Object.assign({}, room, {
      members,
      last_message: lastByRoom.get(room.id) || null,
      title: roomTitle(room, userId, members)
    });
  });
}

export async function fetchMessages(roomId, limit = 300) {
  const { data, error } = await client()
    .from('messages')
    .select('id, room_id, sender_id, body, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

/* ---------- writes ---------- */

export async function sendMessage(roomId, senderId, body) {
  const { data, error } = await client()
    .from('messages')
    .insert({ room_id: roomId, sender_id: senderId, body })
    .select('id, room_id, sender_id, body, created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function markRead(roomId, userId) {
  const { error } = await client()
    .from('room_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('room_id', roomId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function createRoom(name, userId, memberIds = []) {
  const { data: room, error } = await client()
    .from('rooms')
    .insert({ name, is_direct: memberIds.length === 1, created_by: userId })
    .select('id, name, is_direct, created_at')
    .single();
  if (error) throw error;

  const rows = [{ room_id: room.id, user_id: userId }].concat(
    memberIds.map((id) => ({ room_id: room.id, user_id: id }))
  );
  const { error: memberError } = await client().from('room_members').insert(rows);
  if (memberError) throw memberError;
  return room;
}

export async function ensureDirectRoom(otherUserId) {
  const { data, error } = await client().rpc('create_direct_room', { other_user: otherUserId });
  if (error) throw error;
  return data;
}

/* ---------- realtime ---------- */

export function subscribeMessages(roomId, onInsert) {
  const channel = client()
    .channel('messages:' + roomId)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: 'room_id=eq.' + roomId },
      (payload) => onInsert(payload.new)
    )
    .subscribe();
  return () => client().removeChannel(channel);
}

export function subscribeRoomChanges(onChange) {
  const channel = client()
    .channel('rooms:activity')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => onChange())
    .subscribe();
  return () => client().removeChannel(channel);
}

export function subscribePresence(roomId, me, onSync) {
  const channel = client().channel('presence:' + roomId, {
    config: { presence: { key: me.user_id } }
  });

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const people = Object.keys(state).flatMap((key) =>
        state[key].map((entry) => ({
          user_id: entry.user_id,
          display_name: entry.display_name
        }))
      );
      onSync(people);
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') channel.track(me);
    });

  return () => client().removeChannel(channel);
}
