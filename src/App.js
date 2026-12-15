import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  config, supabase, getSession, signIn, signUp, signOut,
  fetchProfile, listRooms, fetchMessages, sendMessage, markRead,
  createRoom, ensureDirectRoom, listPeople,
  subscribeMessages, subscribeRoomChanges, subscribePresence
} from './lib/chatApi.js';
import { sortRooms, presenceText } from './lib/rooms.js';
import { preview, mergeMessages, isValidBody } from './lib/messages.js';
import { Avatar, RoomList, MessageList, Composer } from './components/ui.js';

const h = React.createElement;

export default function App() {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [people, setPeople] = useState([]);
  const [online, setOnline] = useState([]);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    if (!supabase) return;
    getSession().then((s) => setSession(s));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async (userId) => {
    const found = await fetchProfile(userId);
    setProfile(found);
  }, []);

  useEffect(() => {
    if (session && session.user) loadProfile(session.user.id).catch((e) => setError(e.message));
  }, [session, loadProfile]);

  const refreshRooms = useCallback(async () => {
    if (!session || !session.user) return;
    try {
      const list = await listRooms(session.user.id);
      setRooms(list);
      if (!activeId && list.length > 0) setActiveId(list[0].id);
    } catch (e) {
      setError(e.message);
    }
  }, [session, activeId]);

  useEffect(() => {
    if (session && session.user) {
      refreshRooms();
      listPeople().then(setPeople).catch(() => {});
    }
  }, [session, refreshRooms]);

  useEffect(() => {
    if (!session || !session.user) return;
    const stop = subscribeRoomChanges(() => refreshRooms());
    return stop;
  }, [session, refreshRooms]);

  const activeRoom = useMemo(() => rooms.find((room) => room.id === activeId) || null, [rooms, activeId]);

  useEffect(() => {
    if (!activeRoom || !session || !session.user) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setMessages([]);
    fetchMessages(activeRoom.id)
      .then((list) => { if (!cancelled) setMessages(list); })
      .catch((e) => setError(e.message));

    const stop = subscribeMessages(activeRoom.id, (message) => {
      setMessages((current) => mergeMessages(current, [message]));
    });
    markRead(activeRoom.id, session.user.id).catch(() => {});

    return () => { cancelled = true; stop(); };
  }, [activeRoom, session]);

  useEffect(() => {
    if (!activeRoom || !session || !session.user) return;
    const name = (profile && profile.display_name) || session.user.email || 'Someone';
    const stop = subscribePresence(activeRoom.id, { user_id: session.user.id, display_name: name }, setOnline);
    return stop;
  }, [activeRoom, session, profile]);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, activeId]);

  const nameFor = useCallback(
    (userId) => {
      if (userId === (session && session.user && session.user.id)) return (profile && profile.display_name) || 'You';
      const member = ((activeRoom && activeRoom.members) || []).find((m) => m.user_id === userId);
      return (member && member.display_name) || 'Someone';
    },
    [activeRoom, session, profile]
  );

  const handleSend = useCallback(
    async (text) => {
      if (!activeRoom || !session || !session.user) return;
      if (!isValidBody(text)) return;
      const optimistic = {
        id: 'temp-' + Date.now(),
        room_id: activeRoom.id,
        sender_id: session.user.id,
        body: text,
        created_at: new Date().toISOString()
      };
      setMessages((current) => mergeMessages(current, [optimistic]));
      try {
        const saved = await sendMessage(activeRoom.id, session.user.id, text);
        setMessages((current) => current.filter((m) => m.id !== optimistic.id).concat(saved));
      } catch (e) {
        setMessages((current) => current.filter((m) => m.id !== optimistic.id));
        setError(e.message);
      }
    },
    [activeRoom, session]
  );

  const handleCreateGroup = useCallback(
    async (name) => {
      if (!session || !session.user) return;
      try {
        const room = await createRoom(name, session.user.id, []);
        await refreshRooms();
        setActiveId(room.id);
      } catch (e) {
        setError(e.message);
      }
    },
    [session, refreshRooms]
  );

  const handleStartDirect = useCallback(
    async (otherId) => {
      if (!session || !session.user) return;
      try {
        const roomId = await ensureDirectRoom(otherId);
        await refreshRooms();
        setActiveId(roomId);
      } catch (e) {
        setError(e.message);
      }
    },
    [session, refreshRooms]
  );

  if (!config.isConfigured) return h(SetupScreen);
  if (session === undefined) return h('div', { className: 'center' }, 'Loading…');
  if (!session) return h(AuthScreen, { onError: setError, error });

  const sorted = sortRooms(
    rooms.map((room) => {
      const last = room.last_message;
      return Object.assign({}, room, { preview: last ? preview(last.body) : '' });
    })
  );

  const unreadFor = (room) => {
    const last = room.last_message;
    if (!last || last.sender_id === session.user.id) return false;
    if (!room.last_read_at) return true;
    return new Date(last.created_at).getTime() > new Date(room.last_read_at).getTime();
  };

  return h(
    'div',
    { className: 'app' },
    h(
      'aside',
      { className: 'sidebar' },
      h(
        'div',
        { className: 'sidebar-top' },
        h(Avatar, { name: (profile && profile.display_name) || 'You', small: true }),
        h('span', { className: 'me' }, (profile && profile.display_name) || session.user.email),
        h('button', { type: 'button', className: 'link', onClick: () => signOut() }, 'Sign out')
      ),
      h(NewRoom, { people, session, onCreate: handleCreateGroup, onDirect: handleStartDirect }),
      h(RoomList, {
        rooms: sorted,
        activeRoomId: activeId,
        onSelect: setActiveId,
        userId: session.user.id,
        unreadFor
      })
    ),
    h(
      'main',
      { className: 'chat' },
      activeRoom
        ? h(
            React.Fragment,
            null,
            h(
              'header',
              { className: 'chat-head' },
              h(Avatar, { name: activeRoom.title, small: true }),
              h(
                'div',
                null,
                h('h1', null, activeRoom.title),
                h('p', { className: 'presence' }, presenceText(online.map((p) => p.display_name)))
              )
            ),
            h(MessageList, { messages, userId: session.user.id, nameFor, endRef }),
            h(Composer, { onSend: handleSend })
          )
        : h('div', { className: 'center' }, 'Pick a conversation, or start a new one.')
    ),
    error ? h('div', { className: 'toast', onClick: () => setError('') }, error) : null
  );
}

function NewRoom({ people, session, onCreate, onDirect }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const others = people.filter((p) => p.id !== (session && session.user && session.user.id));

  if (!open) {
    return h('button', { type: 'button', className: 'new-room', onClick: () => setOpen(true) }, '+ New chat');
  }

  return h(
    'div',
    { className: 'new-room-panel' },
    h(
      'form',
      {
        onSubmit: (e) => {
          e.preventDefault();
          if (name.trim()) onCreate(name.trim());
          setName('');
          setOpen(false);
        }
      },
      h('input', {
        placeholder: 'Group name',
        value: name,
        onChange: (e) => setName(e.target.value),
        autoFocus: true
      }),
      h('button', { type: 'submit' }, 'Create')
    ),
    others.length > 0
      ? h(
          'div',
          { className: 'people' },
          h('p', { className: 'label' }, 'Message someone'),
          others.slice(0, 8).map((person) =>
            h(
              'button',
              {
                key: person.id,
                type: 'button',
                className: 'person',
                onClick: () => {
                  onDirect(person.id);
                  setOpen(false);
                }
              },
              h(Avatar, { name: person.display_name, small: true }),
              person.display_name
            )
          )
        )
      : h('p', { className: 'empty' }, 'Invite someone to Pally first, then they show up here.'),
    h('button', { type: 'button', className: 'link', onClick: () => setOpen(false) }, 'Cancel')
  );
}

function AuthScreen({ onError, error }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === 'signin') await signIn(email, password);
      else await signUp(email, password, displayName || email.split('@')[0]);
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return h(
    'div',
    { className: 'center' },
    h(
      'form',
      { className: 'auth', onSubmit: submit },
      h('h1', null, 'Ping'),
      h('p', { className: 'tagline' }, 'Real-time chat. Rooms, presence, history.'),
      mode === 'signup'
        ? h('input', {
            placeholder: 'Display name',
            value: displayName,
            onChange: (e) => setDisplayName(e.target.value),
            required: true
          })
        : null,
      h('input', {
        type: 'email',
        placeholder: 'you@example.com',
        value: email,
        onChange: (e) => setEmail(e.target.value),
        required: true
      }),
      h('input', {
        type: 'password',
        placeholder: 'Password',
        value: password,
        onChange: (e) => setPassword(e.target.value),
        required: true,
        minLength: 6
      }),
      h('button', { type: 'submit', disabled: busy }, mode === 'signin' ? 'Sign in' : 'Create account'),
      h(
        'button',
        {
          type: 'button',
          className: 'link',
          onClick: () => setMode(mode === 'signin' ? 'signup' : 'signin')
        },
        mode === 'signin' ? 'No account? Sign up' : 'Already have an account? Sign in'
      ),
      error ? h('p', { className: 'notice' }, error) : null
    )
  );
}

function SetupScreen() {
  return h(
    'div',
    { className: 'center' },
    h(
      'div',
      { className: 'setup' },
      h('h1', null, 'Almost there'),
      h('p', null, 'This app needs a Supabase project. It is free and takes about five minutes:'),
      h(
        'ol',
        null,
        h('li', null, 'Create a project at supabase.com'),
        h('li', null, 'Open the SQL editor and run the contents of supabase/schema.sql'),
        h('li', null, 'Copy the project URL and anon key into a .env file:'),
        h('pre', null, 'VITE_SUPABASE_URL=…\nVITE_SUPABASE_ANON_KEY=…'),
        h('li', null, 'npm install && npm run dev')
      )
    )
  );
}
