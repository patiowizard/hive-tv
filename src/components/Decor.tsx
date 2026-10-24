/**
 * Brand geometry for the non-logo slides, drawn on the fixed 3840x2160 stage.
 * - Honeycomb: true regular pointy-top hexagons on one shared lattice, never
 *   rotated, cropped only by the stage edge (brand/visual/hexagons.md).
 * - Slants: bands cut at 77 degrees that run fully through the stage edges
 *   (brand/visual/graphic-elements.md).
 */

const RADIUS = 190;
const CELL_WIDTH = Math.sqrt(3) * RADIUS;
const ROW_STEP = 1.5 * RADIUS;
const STROKE = RADIUS * 0.055;

/** Run of a 77 degree line per unit of height. */
export const SLANT = 1 / Math.tan((77 * Math.PI) / 180);

type CellStyle = 'outline' | 'gold';
type Cell = readonly [col: number, row: number, style: CellStyle];

/** Lattice coordinates; odd rows sit half a cell to the right, as in a true honeycomb. */
const CLUSTER: readonly Cell[] = [
  [0, 0, 'gold'],
  [-1, 0, 'outline'],
  [-1, 1, 'gold'],
  [-2, 1, 'outline'],
  [0, 1, 'outline'],
];

const CLUSTER_ORIGIN = { x: 3840 - 130, y: 90 };

function hexPoints(cx: number, cy: number): string {
  return Array.from({ length: 6 }, (_, k) => {
    const angle = ((-90 + 60 * k) * Math.PI) / 180;
    return `${(cx + RADIUS * Math.cos(angle)).toFixed(1)},${(cy + RADIUS * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

function Cluster() {
  return (
    <g strokeWidth={STROKE} strokeLinejoin="miter">
      {/* Fills draw last so their black seams cut cleanly through shared outline edges. */}
      {[...CLUSTER].sort((a, b) => Number(a[2] === 'gold') - Number(b[2] === 'gold')).map(([col, row, style]) => {
        const cx = CLUSTER_ORIGIN.x + col * CELL_WIDTH + (row & 1 ? CELL_WIDTH / 2 : 0);
        const cy = CLUSTER_ORIGIN.y + row * ROW_STEP;
        return <polygon key={`${col},${row}`} className={`hex hex--${style}`} points={hexPoints(cx, cy)} />;
      })}
    </g>
  );
}

/** One band: bottom edge starts at `x0` on the bottom of the box and leans right at 77 degrees. */
function band(x0: number, width: number, height: number): string {
  const over = 12;
  const topX = x0 + (height + over) * SLANT;
  const bottomX = x0 - over * SLANT;
  return [
    [topX, -over],
    [topX + width, -over],
    [bottomX + width, height + over],
    [bottomX, height + over],
  ]
    .map(([x, y]) => `${x!.toFixed(1)},${y!.toFixed(1)}`)
    .join(' ');
}

/** A thick and a thin band with a clear gap, as in the approved video-wall banner. */
export function SlantPair({ x0, width, height }: { x0: number; width: number; height: number }) {
  const thick = Math.round(width * 0.66);
  const thin = Math.round(width * 0.2);
  return (
    <g className="slant">
      <polygon points={band(x0, thick, height)} />
      <polygon points={band(x0 + thick + (width - thick - thin), thin, height)} />
    </g>
  );
}

/** Honeycomb in the top-right corner and a slant pair cutting the top-left and bottom-right corners. The rest of the stage stays open for content. */
export function EdgeDecor() {
  return (
    <svg className="decor" viewBox="0 0 3840 2160" aria-hidden="true">
      <Cluster />
      <SlantPair x0={3700} width={84} height={2160} />
      <g transform="rotate(180 1920 1080)">
        <SlantPair x0={3700} width={84} height={2160} />
      </g>
    </svg>
  );
}
