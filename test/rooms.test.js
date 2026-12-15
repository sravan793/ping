import test from 'node:test';
import assert from 'node:assert/strict';
import { roomTitle, unreadCount, sortRooms, presenceText, directRoomKey } from '../src/lib/rooms.js';

test('roomTitle prefers the group name', () => {
  const room = { id: 'r1', name: 'Study group' };
  assert.equal(roomTitle(room, 'me', [{ user_id: 'me', display_name: 'Me' }]), 'Study group');
});

test('roomTitle for a direct chat shows the other person', () => {
  const room = { id: 'r1', name: null };
  const members = [
    { user_id: 'me', display_name: 'Sravan' },
    { user_id: 'you', display_name: 'Adhithya' }
  ];
  assert.equal(roomTitle(room, 'me', members), 'Adhithya');
});

test('roomTitle for a group without a name lists the others', () => {
  const room = { id: 'r1', name: null };
  const members = [
    { user_id: 'me', display_name: 'Sravan' },
    { user_id: 'a', display_name: 'Ana' },
    { user_id: 'b', display_name: 'Ravi' }
  ];
  assert.equal(roomTitle(room, 'me', members), 'Ana, Ravi');
});

test('roomTitle with only yourself says so', () => {
  assert.equal(roomTitle({ id: 'r1' }, 'me', [{ user_id: 'me', display_name: 'Sravan' }]), 'Just you');
});

test('unreadCount counts messages from other people only', () => {
  const messages = [
    { id: '1', sender_id: 'you', created_at: '2026-12-15T10:00:00Z' },
    { id: '2', sender_id: 'me', created_at: '2026-12-15T10:01:00Z' },
    { id: '3', sender_id: 'you', created_at: '2026-12-15T10:02:00Z' }
  ];
  assert.equal(unreadCount(messages, null, 'me'), 2);
});

test('unreadCount respects the last read time', () => {
  const messages = [
    { id: '1', sender_id: 'you', created_at: '2026-12-15T10:00:00Z' },
    { id: '2', sender_id: 'you', created_at: '2026-12-15T11:00:00Z' }
  ];
  assert.equal(unreadCount(messages, '2026-12-15T10:30:00Z', 'me'), 1);
});

test('unreadCount is zero when everything is read', () => {
  const messages = [{ id: '1', sender_id: 'you', created_at: '2026-12-15T10:00:00Z' }];
  assert.equal(unreadCount(messages, '2026-12-15T12:00:00Z', 'me'), 0);
});

test('sortRooms puts the most recent activity first', () => {
  const rooms = [
    { id: 'old', last_message_at: '2026-12-14T10:00:00Z' },
    { id: 'new', last_message_at: '2026-12-15T10:00:00Z' }
  ];
  assert.deepEqual(sortRooms(rooms).map((r) => r.id), ['new', 'old']);
});

test('sortRooms falls back to the creation time', () => {
  const rooms = [
    { id: 'a', created_at: '2026-12-14T10:00:00Z' },
    { id: 'b', created_at: '2026-12-15T10:00:00Z' }
  ];
  assert.deepEqual(sortRooms(rooms).map((r) => r.id), ['b', 'a']);
});

test('presenceText handles nobody', () => {
  assert.equal(presenceText([]), 'Nobody here');
  assert.equal(presenceText(null), 'Nobody here');
});

test('presenceText names one person', () => {
  assert.equal(presenceText(['Ana']), 'Ana is online');
});

test('presenceText names two people', () => {
  assert.equal(presenceText(['Ana', 'Ravi']), 'Ana and Ravi are online');
});

test('presenceText summarises a crowd', () => {
  assert.equal(presenceText(['Ana', 'Ravi', 'Sam']), 'Ana and 2 others are online');
});

test('directRoomKey is the same both ways round', () => {
  assert.equal(directRoomKey('a', 'b'), directRoomKey('b', 'a'));
});
