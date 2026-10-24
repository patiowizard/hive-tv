import { useEffect, useMemo, useState } from 'react';
import { LogoSlide } from '../components/LogoSlide.tsx';
import { PreviewControls } from '../components/PreviewControls.tsx';
import { SlackSlide } from '../components/SlackSlide.tsx';
import { SocialSlide } from '../components/SocialSlide.tsx';
import { Stage } from '../components/Stage.tsx';
import { displayConfig } from '../config.ts';
import { sampleData } from '../data/sample.ts';
import { apiSource } from '../data/api.ts';
import { UnlockDisplay } from '../components/UnlockDisplay.tsx';
import { useDisplayData } from '../hooks/useDisplayData.ts';
import { useNow } from '../hooks/useNow.ts';
import { usePlayback } from '../hooks/usePlayback.ts';
import { useReducedMotion } from '../hooks/useReducedMotion.ts';
import { parseParams, timingFor } from '../lib/params.ts';
import { SLIDE_IDS, platformForLoop, slackChannelForLoop } from '../lib/schedule.ts';
import type { Platform } from '../lib/schedule.ts';

export default function PreviewApp() {
  const params = useMemo(() => parseParams(window.location.search), []);
  useEffect(() => {
    document.body.classList.toggle('is-preview', params.preview);
  }, [params.preview]);
  const reducedMotion = useReducedMotion();
  const timing = useMemo(
    () => ({ ...timingFor(params, displayConfig.timing), ...(reducedMotion ? { fadeMs: 0 } : {}) }),
    [params, reducedMotion],
  );

  // ?slide= starts on that slide and holds it; without it the loop starts on the logo and runs.
  const startIndex = params.slide ? SLIDE_IDS.indexOf(params.slide) : 0;
  const playback = usePlayback(timing, startIndex * timing.slotMs, params.slide !== null);
  const { position } = playback;

  const [platformOverride, setPlatformOverride] = useState<Platform | null>(params.platform);
  const platform = platformOverride ?? platformForLoop(position.loop);

  const { data, locked } = useDisplayData(apiSource, displayConfig.dataRefreshMs, sampleData);
  const now = useNow(15_000);

  const slides = {
    logo: <LogoSlide />,
    social: <SocialSlide data={data.social} platform={platform} active={position.slideIndex === SLIDE_IDS.indexOf('social')} />,
    slack: <SlackSlide data={data.slack} channel={slackChannelForLoop(position.loop)} active={position.slideIndex === SLIDE_IDS.indexOf('slack')} now={now} />,
  };

  if (locked) return <UnlockDisplay />;

  return (
    <>
      <Stage>
        {SLIDE_IDS.map((id, index) => {
          const state = index === position.slideIndex ? 'current' : position.fadeProgress !== null && index === position.nextIndex ? 'entering' : 'off';
          return (
            <div
              key={id}
              className={`layer layer--${state}`}
              style={{ transitionDuration: `${timing.fadeMs}ms` }}
              aria-hidden={state === 'off'}
              inert={state === 'off'}
            >
              {slides[id]}
            </div>
          );
        })}
        <div className={`wipe-band${position.fadeProgress !== null ? ' wipe-band--run' : ''}`}
          style={{ transitionDuration: `${timing.fadeMs}ms` }} aria-hidden />
      </Stage>
      {params.preview && (
        <PreviewControls
          playback={playback}
          timing={timing}
          params={params}
          platform={platform}
          platformOverride={platformOverride}
          onPlatformOverride={setPlatformOverride}
        />
      )}
    </>
  );
}
