import React from 'react';
import { groupByDay, formatTime, initials, shouldGroup } from '../lib/messages.js';

const h = React.createElement;

export function Avatar({ name, url, small }) {
  return h(
    'div',
    { className: 'avatar' + (small ? ' avatar-sm' : ''), title: name },
    url ? h('img', { src: url, alt: '' }) : initials(name)
  );
}

export function RoomList({ rooms, activeRoomId, onSelect, userId, unreadFor }) {
  if (rooms.length === 0) {
    return h('p', { className: 'empty' }, 'No conversations yet. Start one above.');
  }
  return h(
    'ul',
    { className: 'rooms' },
    rooms.map((room) => {
      const unread = unreadFor(room);
      return h(
        'li',
        { key: room.id },
        h(
          'button',
          {
            type: 'button',
            className: 'room' + (room.id === activeRoomId ? ' room-active' : ''),
            onClick: () => onSelect(room.id)
          },
          h(Avatar, { name: room.title, small: true }),
          h(
            'span',
            { className: 'room-text' },
            h('span', { className: 'room-title' }, room.title),
            h('span', { className: 'room-preview' }, room.preview || 'No messages yet')
          ),
          unread ? h('span', { className: 'badge', title: 'Unread' }, '') : null
        )
      );
    })
  );
}

export function MessageList({ messages, userId, nameFor, endRef }) {
  const groups = groupByDay(messages);
  return h(
    'div',
    { className: 'messages' },
    groups.map((group) =>
      h(
        'section',
        { key: group.label, className: 'day' },
        h('div', { className: 'day-label' }, h('span', null, group.label)),
        group.messages.map((message, index) => {
          const previous = index > 0 ? group.messages[index - 1] : null;
          const mine = message.sender_id === userId;
          const grouped = shouldGroup(previous, message);
          return h(
            'div',
            {
              key: message.id,
              className: ['bubble-row', mine ? 'mine' : 'theirs', grouped ? 'grouped' : ''].join(' ').trim()
            },
            mine || grouped ? null : h(Avatar, { name: nameFor(message.sender_id), small: true }),
            h(
              'div',
              { className: 'bubble' },
              mine || grouped ? null : h('span', { className: 'sender' }, nameFor(message.sender_id)),
              h('span', { className: 'body' }, message.body),
              h('span', { className: 'time' }, formatTime(message.created_at))
            )
          );
        })
      )
    ),
    h('div', { ref: endRef })
  );
}

export function Composer({ onSend, disabled }) {
  const [value, setValue] = React.useState('');
  const [sending, setSending] = React.useState(false);

  async function submit(event) {
    event.preventDefault();
    const text = value.trim();
    if (!text || sending || disabled) return;
    setSending(true);
    try {
      await onSend(text);
      setValue('');
    } finally {
      setSending(false);
    }
  }

  return h(
    'form',
    { className: 'composer', onSubmit: submit },
    h('textarea', {
      rows: 1,
      value,
      placeholder: disabled ? 'Pick a conversation' : 'Write a message…',
      disabled: disabled || sending,
      onChange: (e) => setValue(e.target.value),
      onKeyDown: (e) => {
        if (e.key === 'Enter' && !e.shiftKey) submit(e);
      }
    }),
    h('button', { type: 'submit', className: 'send', disabled: disabled || sending || !value.trim() }, 'Send')
  );
}
