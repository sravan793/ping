# Ping

**Real-time chat — one-to-one and group rooms, live presence, full message history.**

[![tests](https://github.com/sravan793/ping/actions/workflows/ci.yml/badge.svg)](https://github.com/sravan793/ping/actions/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=black)](https://react.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Realtime-3ecf8e?logo=supabase&logoColor=white)](https://supabase.com)
[![Postgres](https://img.shields.io/badge/Postgres-15-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Chat is the classic "show me you understand realtime" project, and most versions of it are a socket server with no security model. This one is the opposite: the database *is* the permission system. Postgres row-level security decides who can read which room, and Supabase Realtime pushes the inserts to whoever is allowed to see them.

## What it does

- **One-to-one conversations** — starting a chat with someone reuses the room you already share instead of creating a duplicate
- **Group rooms** — named rooms with any number of members
- **Live presence** — who is in this conversation right now, tracked over a Supabase Realtime presence channel
- **Message history** — every message stored in Postgres, loaded per room
- **Live delivery** — new messages appear without a refresh, for every member of the room
- **Read state** — each membership row carries `last_read_at`, which drives the unread dot in the room list
- **Optimistic sends** — your message shows instantly and reconciles with the saved row when the insert returns

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 18 (function components + hooks, no UI framework) |
| Build | Vite |
| Data + realtime | Supabase (Postgres + Realtime) |
| Auth | Supabase Auth, email and password |
| Tests | Node's built-in test runner over the pure logic |

## How it fits together

```
browser                       Supabase
+--------------------+        +-------------------------------+
| React app          |  auth  | GoTrue                        |
|  useSession -------+------->|                               |
|  listRooms --------+------->| PostgREST -- RLS --> Postgres |
|  subscribeMessages |<-------| Realtime (postgres_changes)   |
|  subscribePresence |<------>| Realtime (presence)           |
+--------------------+        +-------------------------------+
```

Three realtime channels are used, each for one job:

1. `messages:<room_id>` — row inserts for the open room, filtered server-side so you only receive that room
2. `rooms:activity` — any insert, used to refresh the sidebar's previews and ordering
3. `presence:<room_id>` — the presence channel, where each client tracks `{ user_id, display_name }`

## The data model

```
profiles(id, display_name, avatar_url, created_at)
rooms(id, name, is_direct, created_by, created_at, last_message_at)
room_members(room_id, user_id, joined_at, last_read_at)
messages(id, room_id, sender_id, body, created_at, edited_at)
```

Every table has row-level security on:

- `profiles` — readable by any signed-in user, writable only by its owner
- `rooms` — readable only by members (`is_room_member(id)`)
- `room_members` — readable by members of that room; you can only update your own row
- `messages` — readable by members; insertable only as yourself, into a room you belong to

`is_room_member()` is `security definer`, which is what stops the `room_members` policy from recursing into itself.

Two triggers keep the data honest: one creates a profile when an auth user signs up, the other stamps `rooms.last_message_at` whenever a message lands.

## Setup

1. Create a project at [supabase.com](https://supabase.com) (the free tier is enough).
2. Open **SQL editor**, paste `supabase/schema.sql`, run it.
3. In **Project settings -> API**, copy the project URL and the publishable key.
4. Either put them in `src/lib/publicConfig.js`, or `cp .env.example .env` and set them there.
5. Install and run:

```bash
npm install
npm run dev
```

Sign up two accounts in two browser profiles, then message between them.

The Pages workflow builds and deploys on every push; a local `.env` overrides the committed config.

## Credentials, honestly

`src/lib/publicConfig.js` commits the project URL and the **publishable** key. That is deliberate: the publishable key ships to every browser anyway, and it can only do what the row-level security policies allow. The `secret` / `service_role` key is never used by this app and must never be committed — if it leaks, it bypasses every policy above.

## Tests

```bash
npm test
```

37 tests over the parts that don't need a network: message sorting and de-duplication, day grouping, grouping consecutive bubbles, unread state, room ordering, room titles and presence text. The React tree and the Supabase calls are thin and deliberately kept out of the tested surface.

## What I'd add next

- Typing indicators (another presence channel, throttled)
- Pagination on scroll rather than a fixed limit of the latest 300 messages
- Attachments through Supabase Storage with the same membership check
- Message search using Postgres full-text search
- End-to-end tests with Playwright against a seeded local Supabase

## License

MIT — see [LICENSE](LICENSE).

---

Built by [Sravan Samudrala](https://github.com/sravan793).
