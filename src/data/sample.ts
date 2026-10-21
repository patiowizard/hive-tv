import type { DisplayData, DisplayDataSource } from './types.ts';

/**
 * Blank starting content. Nothing is connected, so nothing is invented: edit
 * these values to preview how real posts, events and messages will look.
 * Used as the initial blank state while the server-backed adapter loads.
 */
export const sampleData: DisplayData = {
  social: { status: 'not-configured', latest: { instagram: null, linkedin: null } },
  calendar: { status: 'not-configured', events: [] },
  slack: { status: 'not-configured', announcements: [], socialEvents: [] },
};

export const sampleSource: DisplayDataSource = {
  load: () => Promise.resolve(sampleData),
};
