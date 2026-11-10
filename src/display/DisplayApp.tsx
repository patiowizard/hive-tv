import { CalendarSlide } from '../components/CalendarSlide.tsx';
import { ClockSlide } from '../components/ClockSlide.tsx';
import { memo, useEffect } from 'react';
import { LogoSlide } from '../components/LogoSlide.tsx';
import { SlackSlide } from '../components/SlackSlide.tsx';
import { SocialSlide } from '../components/SocialSlide.tsx';
import { Stage } from '../components/Stage.tsx';
import { UnlockDisplay } from '../components/UnlockDisplay.tsx';
import { displayConfig } from '../config.ts';
import { apiSource } from '../data/api.ts';
import { sampleData } from '../data/sample.ts';
import type { PlayerSettings } from '../data/settings.ts';
import { useDisplayData } from '../hooks/useDisplayData.ts';
import { useNow } from '../hooks/useNow.ts';
import { usePlayerSettings } from '../hooks/usePlayerSettings.ts';
import { useReducedMotion } from '../hooks/useReducedMotion.ts';
import { useScreenWakeLock } from '../hooks/useScreenWakeLock.ts';
import { PLAYER_FADE_MS, playerPositionAt } from '../lib/player-schedule.ts';
import { StableImage } from './StableImage.tsx';

// The schedule samples timestamps frequently; full 4K feeds only render when their inputs change.
const DisplayLogo = memo(LogoSlide);
const DisplaySocial = memo(SocialSlide);
const DisplaySlack = memo(SlackSlide);
const DisplayCalendar = memo(CalendarSlide);
const DisplayImage = memo(StableImage);

function DisplayContent({ settings, clockOffset }: { settings: PlayerSettings; clockOffset: number }) {
  const { data, locked } = useDisplayData(apiSource, displayConfig.dataRefreshMs, sampleData);
  const now = useNow(100) + clockOffset;
  const reduced = useReducedMotion();
  const position = playerPositionAt(settings, now, reduced);
  if (locked) return <UnlockDisplay />;
  if (!position) return <Stage><LogoSlide /></Stage>;
  return <Stage>
    {position.slides.map(slide => {
      const current = slide.id === position.slide.id;
      const entering = position.fadeProgress !== null && slide.id === position.nextSlide.id;
      const state = current ? 'current' : entering ? 'entering' : 'off';
      const active = current || entering;
      const platform = entering ? position.nextPlatform : position.platform;
      const channel = entering ? position.nextChannel : position.channel;
      const budgetMs = Math.max(1, slide.durationSeconds * 1000 - (reduced ? 0 : PLAYER_FADE_MS));
      return <div key={slide.id} className={`layer layer--${state}`}
        style={{ transitionDuration: `${position.fadeMs}ms` }} aria-hidden={!active} inert={!active}>
        {slide.kind === 'logo' ? <DisplayLogo imageUrl={slide.imageUrl} />
          : slide.kind === 'clock' ? <ClockSlide now={now} />
          : slide.kind === 'calendar' ? <DisplayCalendar data={data.calendar} active={active} now={Math.floor(now / 15_000) * 15_000} />
          : slide.kind === 'social' ? <DisplaySocial data={data.social} platform={platform} active={active} budgetMs={budgetMs} />
          : slide.kind === 'slack' ? <DisplaySlack data={data.slack} channel={channel} active={active} now={Math.floor(now / 15_000) * 15_000} />
          : <section className="slide slide--logo"><DisplayImage src={slide.imageUrl} alt={slide.title} /></section>}
      </div>;
    })}
    <div className={`wipe-band${position.fadeProgress !== null ? ' wipe-band--run' : ''}`}
      style={{ transitionDuration: `${position.fadeMs}ms` }} aria-hidden />
  </Stage>;
}

/** TV surface: administration is handled remotely through /admin. */
export default function DisplayApp() {
  const wakeLock = useScreenWakeLock();
  const { settings, clockOffset, locked } = usePlayerSettings();
  useEffect(() => { document.body.classList.remove('is-preview'); }, []);
  const showWakeStatus = new URLSearchParams(window.location.search).get('awake') === '1';
  return <>
    {locked ? <UnlockDisplay /> : settings ? <DisplayContent settings={settings} clockOffset={clockOffset} /> : <Stage><LogoSlide /></Stage>}
    {showWakeStatus && <aside className="wake-status" aria-label="Screen wake lock test">
      <p role="status">Keep awake: <strong>{wakeLock.state}</strong></p>
      <p>{wakeLock.state === 'active' ? 'Browser granted the screen wake lock. Leave this tab visible to test.'
        : wakeLock.message || 'The display retries automatically. Click anywhere to retry now.'}</p>
      <a href={window.location.pathname}>Hide status</a>
    </aside>}
  </>;
}
