// Room list helpers: titles, unread counts, ordering, presence text.

export function roomTitle(room, userId, members = []) {
  if (room.name) return room.name;
  const others = members.filter((m) => m.user_id !== userId);
  if (others.length === 0) return 'Just you';
  if (others.length === 1) return others[0].display_name || 'Unknown';
  return others.map((m) => m.display_name || 'Unknown').join(', ');
}

export function unreadCount(messages, lastReadAt, userId) {
  const cutoff = lastReadAt ? new Date(lastReadAt).getTime() : 0;
  return messages.filter((m) => {
    if (m.sender_id === userId) return false;
    return new Date(m.created_at).getTime() > cutoff;
  }).length;
}

export function sortRooms(rooms) {
  return rooms.slice().sort((a, b) => {
    const at = new Date(a.last_message_at || a.created_at || 0).getTime();
    const bt = new Date(b.last_message_at || b.created_at || 0).getTime();
    if (bt !== at) return bt - at;
    return String(a.id).localeCompare(String(b.id));
  });
}

export function presenceText(online) {
  const list = (online || []).filter(Boolean);
  if (list.length === 0) return 'Nobody here';
  if (list.length === 1) return `${list[0]} is online`;
  if (list.length === 2) return `${list[0]} and ${list[1]} are online`;
  return `${list[0]} and ${list.length - 1} others are online`;
}

export function directRoomKey(a, b) {
  return [a, b].sort().join(':');
}
