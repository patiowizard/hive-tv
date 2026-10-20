import { useEffect, useState } from 'react';

export const STAGE_WIDTH = 3840;
export const STAGE_HEIGHT = 2160;

/** Uniform scale that fits the fixed 3840x2160 stage inside the window; other aspect ratios get black bars. */
export function useStageScale(): number {
  const [scale, setScale] = useState(() => fit());
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}

function fit(): number {
  return Math.min(window.innerWidth / STAGE_WIDTH, window.innerHeight / STAGE_HEIGHT);
}
