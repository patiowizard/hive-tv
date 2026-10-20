import type { ReactNode } from 'react';
import { STAGE_HEIGHT, STAGE_WIDTH, useStageScale } from '../hooks/useStageScale.ts';

/** A fixed 3840x2160 canvas scaled as one piece and centred, so layouts never reflow. */
export function Stage({ children }: { children: ReactNode }) {
  const scale = useStageScale();
  return (
    <div className="viewport">
      <div className="stage" style={{ width: STAGE_WIDTH, height: STAGE_HEIGHT, transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}
