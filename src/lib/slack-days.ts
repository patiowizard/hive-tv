import type { SlackMessage } from '../data/types.ts';
import { civilDateOf, dateKey } from './calendar.ts';

export interface MessageDay { key: string; label: string; messages: SlackMessage[] }

/** API snapshots are newest first. Group oldest → newest by the display's local day. */
export function groupMessageDays(messages: readonly SlackMessage[], now: number, timeZone: string): MessageDay[] {
  const today = civilDateOf(now, timeZone);
  const todayKey = dateKey(today);
  const groups: MessageDay[] = [];
  for (const message of [...messages].reverse()) {
    const instant = Date.parse(message.postedAt);
    const date = civilDateOf(instant, timeZone);
    const key = dateKey(date);
    let group = groups.at(-1);
    if (group?.key !== key) {
      const label = key === todayKey ? 'Today' : new Intl.DateTimeFormat('en-US', {
        timeZone, weekday: 'long', month: 'long', day: 'numeric',
        ...(date.year !== today.year ? { year: 'numeric' } : {}),
      }).format(instant);
      group = { key, label, messages: [] };
      groups.push(group);
    }
    group!.messages.push(message);
  }
  return groups;
}
