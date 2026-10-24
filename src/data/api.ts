import type { DisplayData, DisplayDataSource } from './types.ts';

export class DisplayLockedError extends Error {}

export const apiSource: DisplayDataSource = {
  async load(signal) {
    const timeout = AbortSignal.timeout(8_000);
    const response = await fetch('/api/display', {
      signal: AbortSignal.any([signal, timeout]), credentials: 'same-origin', cache: 'no-store',
    });
    if (response.status === 401) throw new DisplayLockedError('Display locked');
    if (!response.ok) throw new Error('Display unavailable');
    const data = await response.json() as DisplayData;
    if (!data?.social || !data.calendar || !data.slack || !Array.isArray(data.slack.announcements) || !Array.isArray(data.slack.socialEvents)) {
      throw new Error('Invalid display response');
    }
    return data;
  },
};
