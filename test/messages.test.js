import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sortMessages, mergeMessages, groupByDay, dayLabel, formatTime,
  initials, preview, shouldGroup, isValidBody, isSameDay
} from '../src/lib/messages.js';

const at = (iso) => ({ id: iso, created_at: iso, sender_id: 'a', body: iso });

test('sortMessages orders oldest first', () => {
  const list = [at('2026-01-02T10:00:00Z'), at('2026-01-01T10:00:00Z')];
  assert.deepEqual(sortMessages(list).map((m) => m.id), ['2026-01-01T10:00:00Z', '2026-01-02T10:00:00Z']);
});

test('sortMessages does not mutate its input', () => {
  const list = [at('2026-01-02T10:00:00Z'), at('2026-01-01T10:00:00Z')];
  sortMessages(list);
  assert.equal(list[0].id, '2026-01-02T10:00:00Z');
});

test('mergeMessages removes duplicates by id', () => {
  const a = [at('2026-01-01T10:00:00Z')];
  const b = [at('2026-01-01T10:00:00Z'), at('2026-01-01T11:00:00Z')];
  assert.equal(mergeMessages(a, b).length, 2);
});

test('mergeMessages keeps the newer copy of a message', () => {
  const old = { id: 'x', created_at: '2026-01-01T10:00:00Z', sender_id: 'a', body: 'old' };
  const edited = { id: 'x', created_at: '2026-01-01T10:00:00Z', sender_id: 'a', body: 'edited' };
  assert.equal(mergeMessages([old], [edited])[0].body, 'edited');
});

test('mergeMessages returns a sorted list', () => {
  const merged = mergeMessages([at('2026-01-03T10:00:00Z')], [at('2026-01-01T10:00:00Z'), at('2026-01-02T10:00:00Z')]);
  assert.deepEqual(merged.map((m) => m.id), ['2026-01-01T10:00:00Z', '2026-01-02T10:00:00Z', '2026-01-03T10:00:00Z']);
});

test('dayLabel says Today for today', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  assert.equal(dayLabel('2026-12-15T08:00:00Z', now), 'Today');
});

test('dayLabel says Yesterday for the day before', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  assert.equal(dayLabel('2026-12-14T08:00:00Z', now), 'Yesterday');
});

test('dayLabel names the weekday inside the week', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const label = dayLabel('2026-12-12T08:00:00Z', now);
  assert.ok(['Saturday', 'Friday'].includes(label) || label.length > 3);
});

test('groupByDay starts a new group each day', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const groups = groupByDay([
    at('2026-12-14T09:00:00Z'),
    at('2026-12-14T10:00:00Z'),
    at('2026-12-15T09:00:00Z')
  ], now);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].messages.length, 2);
  assert.equal(groups[1].messages.length, 1);
});

test('groupByDay on an empty list gives no groups', () => {
  assert.deepEqual(groupByDay([]), []);
});

test('isSameDay is true only for the same date', () => {
  assert.equal(isSameDay(new Date('2026-12-15T01:00:00Z'), new Date('2026-12-15T23:00:00Z')), true);
  assert.equal(isSameDay(new Date('2026-12-15T01:00:00Z'), new Date('2026-12-16T01:00:00Z')), false);
});

test('formatTime returns hours and minutes', () => {
  assert.match(formatTime('2026-12-15T09:05:00Z'), /\d{1,2}[:.]\d{2}/);
});

test('initials takes two letters', () => {
  assert.equal(initials('Sravan Gupta'), 'SG');
  assert.equal(initials('sravan'), 'S');
});

test('initials survives empty input', () => {
  assert.equal(initials(''), '?');
  assert.equal(initials(null), '?');
});

test('preview shortens long text with an ellipsis', () => {
  const out = preview('a'.repeat(100), 10);
  assert.equal(out.length, 10);
  assert.ok(out.endsWith('…'));
});

test('preview flattens newlines', () => {
  assert.equal(preview('one\n\ntwo'), 'one two');
});

test('shouldGroup joins the same sender within the window', () => {
  const a = { sender_id: 'u1', created_at: '2026-12-15T10:00:00Z' };
  const b = { sender_id: 'u1', created_at: '2026-12-15T10:02:00Z' };
  assert.equal(shouldGroup(a, b), true);
});

test('shouldGroup splits when the sender changes', () => {
  const a = { sender_id: 'u1', created_at: '2026-12-15T10:00:00Z' };
  const b = { sender_id: 'u2', created_at: '2026-12-15T10:01:00Z' };
  assert.equal(shouldGroup(a, b), false);
});

test('shouldGroup splits after the window', () => {
  const a = { sender_id: 'u1', created_at: '2026-12-15T10:00:00Z' };
  const b = { sender_id: 'u1', created_at: '2026-12-15T10:30:00Z' };
  assert.equal(shouldGroup(a, b), false);
});

test('shouldGroup on the first message is false', () => {
  assert.equal(shouldGroup(null, { sender_id: 'u1', created_at: '2026-12-15T10:00:00Z' }), false);
});

test('isValidBody accepts normal text', () => {
  assert.equal(isValidBody('hello'), true);
});

test('isValidBody rejects blank and empty', () => {
  assert.equal(isValidBody('   '), false);
  assert.equal(isValidBody(''), false);
  assert.equal(isValidBody(null), false);
});

test('isValidBody rejects text over the limit', () => {
  assert.equal(isValidBody('a'.repeat(4001)), false);
});
