import { useEffect, useState } from 'react';
import { displayConfig } from '../config.ts';
import type { Playback } from '../hooks/usePlayback.ts';
import type { DisplayParams } from '../lib/params.ts';
import { PLATFORMS, SLIDE_IDS, cycleMs, jumpToSlide, positionAt, stepSlide } from '../lib/schedule.ts';
import type { Platform, Timing } from '../lib/schedule.ts';

interface Props {
  playback: Playback;
  timing: Timing;
  params: DisplayParams;
  platform: Platform;
  platformOverride: Platform | null;
  onPlatformOverride: (platform: Platform | null) => void;
}

const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ['← →', 'previous / next slide'],
  [SLIDE_IDS.map((_, index) => index + 1).join(' '), SLIDE_IDS.join(' / ')],
  ['Space', 'pause or resume'],
  ['P', 'platform: auto → Instagram → LinkedIn'],
  ['F', 'fullscreen'],
  ['H', 'this help'],
];

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Operator bar for `?preview=1`. Never rendered on the real display. */
export function PreviewControls({ playback, timing, params, platform, platformOverride, onPlatformOverride }: Props) {
  const [helpOpen, setHelpOpen] = useState(params.warnings.length > 0);
  const [, setTick] = useState(0);
  const { position, paused, seek, togglePause, getElapsedMs } = playback;

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 250);
    return () => window.clearInterval(id);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  };
  const nextOverride = () => {
    const order: Array<Platform | null> = [null, ...PLATFORMS];
    onPlatformOverride(order[(order.indexOf(platformOverride) + 1) % order.length]!);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const slideNumber = Number(key);
      if (key === 'arrowright') seek(stepSlide(getElapsedMs(), 1, timing));
      else if (key === 'arrowleft') seek(stepSlide(getElapsedMs(), -1, timing));
      else if (slideNumber >= 1 && slideNumber <= SLIDE_IDS.length) seek(jumpToSlide(getElapsedMs(), SLIDE_IDS[slideNumber - 1]!, timing));
      else if (key === ' ') togglePause();
      else if (key === 'p') nextOverride();
      else if (key === 'f') toggleFullscreen();
      else if (key === 'h') setHelpOpen((open) => !open);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const press = (action: () => void) => (event: React.MouseEvent<HTMLButtonElement>) => {
    action();
    event.currentTarget.blur();
  };
  const elapsed = getElapsedMs();
  const live = positionAt(elapsed, timing);

  return (
    <div className="preview" role="toolbar" aria-label="Preview controls">
      {helpOpen && (
        <div className="preview__help">
          <h2>Preview mode</h2>
          <dl>
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys}>
                <dt>{keys}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p>
            URL options: <code>?slide={SLIDE_IDS.join('|')}</code> <code>&amp;duration=3..120</code> <code>&amp;platform=instagram|linkedin</code>
          </p>
          {params.warnings.map((warning) => (
            <p key={warning} className="preview__warning">
              {warning}
            </p>
          ))}
        </div>
      )}
      <div className="preview__bar">
        <button onClick={press(() => seek(stepSlide(elapsed, -1, timing)))}>◀ Prev</button>
        <button onClick={press(togglePause)}>{paused ? '▶ Play' : '❚❚ Pause'}</button>
        <button onClick={press(() => seek(stepSlide(elapsed, 1, timing)))}>Next ▶</button>
        <span className="preview__group">
          {SLIDE_IDS.map((id, index) => (
            <button key={id} aria-pressed={position.slideId === id} onClick={press(() => seek(jumpToSlide(elapsed, id, timing)))}>
              {index + 1} {id}
            </button>
          ))}
        </span>
        <button onClick={press(nextOverride)}>Platform: {platformOverride ? displayConfig.accounts[platformOverride].label : 'Auto'}</button>
        <button onClick={press(toggleFullscreen)}>Fullscreen</button>
        <button aria-pressed={helpOpen} onClick={press(() => setHelpOpen((open) => !open))}>Help</button>
        <span className="preview__readout">
          {live.slideId} · {clock(live.slotElapsedMs)} / {clock(timing.slotMs)} · loop {live.loop + 1} · {displayConfig.accounts[platform].label}
          {paused ? ' · paused' : ''} · full loop {clock(cycleMs(timing))}
        </span>
      </div>
    </div>
  );
}
