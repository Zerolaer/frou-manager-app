// SCENE 04 (7–11s) — five real modules cut on the 8th-note grid.
// Each cut: outgoing panel whips out, incoming whips in, verb-led headline
// rises through a mask, giant graphite word sets the rhythm behind.
import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { C, EASE, INTER } from '../theme';
import { FEATURE_CUTS } from '../timeline';
import { MODULES, PANEL_H, PANEL_W } from '../ui/Modules';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const LINES = ['Plan your week.', 'Run every project.', 'Own your money.', 'Capture every idea.', 'Reach your goals.'];
type Dir = 'right' | 'up' | 'flip' | 'left' | 'depth';
const ENTER: Dir[] = ['depth', 'up', 'flip', 'right', 'depth'];

const PANEL_SCALE = 0.9;
const PANEL_CY = 1060;

function enterT(dir: Dir, e: number) {
  const k = 1 - e; // 1 -> 0
  switch (dir) {
    case 'right':
      return { x: k * 1100, y: 0, ry: k * -40, rx: 0, s: 1, blur: k * 18 };
    case 'left':
      return { x: -k * 1100, y: 0, ry: k * 40, rx: 0, s: 1, blur: k * 18 };
    case 'up':
      return { x: 0, y: k * 1500, ry: 0, rx: k * 30, s: 1, blur: k * 18 };
    case 'flip':
      return { x: k * 200, y: 0, ry: k * -95, rx: 0, s: 1, blur: k * 8 };
    case 'depth':
      return { x: 0, y: k * 200, ry: 0, rx: k * 25, s: 1 + k * 1.4, blur: k * 22 };
  }
}

export const Features: React.FC<{ f: number }> = ({ f }) => {
  return (
    <AbsoluteFill>
      {MODULES.map((m, k) => {
        const a = FEATURE_CUTS[k];
        const b = FEATURE_CUTS[k + 1];
        const isLast = k === MODULES.length - 1;
        if (f < a - 3 || f > b + 3) return null;
        const local = f - a;
        const e = EASE.expoOut(interpolate(f, [a - 2, a + 7], [0, 1], cl));
        const x = isLast ? 0 : EASE.expoIn(interpolate(f, [b - 4, b + 2], [0, 1], cl));
        const t = enterT(ENTER[k], e);
        // exits push in the direction the next panel arrives from
        const nextDir = ENTER[k + 1] ?? 'left';
        const ex =
          nextDir === 'up'
            ? { x: 0, y: -x * 1500, rx: -x * 30, ry: 0, s: 1 - x * 0.1 }
            : nextDir === 'depth'
              ? { x: 0, y: 0, rx: 0, ry: 0, s: 1 - x * 0.7 }
              : { x: -x * 1100, y: 0, rx: 0, ry: x * 40, s: 1 };
        const idle = local * 0.06;
        // headline swaps cleanly on the cut: old line fully out before the new one rises
        const he = EASE.expoOut(interpolate(f, [a, a + 7], [0, 1], cl));
        const hx = isLast ? 0 : EASE.expoIn(interpolate(f, [b - 4, b], [0, 1], cl));
        return (
          <AbsoluteFill key={m.key}>
            {/* giant word */}
            <div
              style={{
                position: 'absolute',
                top: 1500,
                left: 0,
                width: 1080,
                textAlign: 'center',
                fontFamily: INTER,
                fontWeight: 900,
                fontSize: 330,
                letterSpacing: '-0.06em',
                color: '#141418',
                whiteSpace: 'nowrap',
                transform: `translateX(${(1 - e) * 300 - local * 3 - x * 300}px)`,
                opacity: e * (1 - x),
              }}
            >
              {m.label.toUpperCase()}
            </div>
            {/* panel */}
            <div
              style={{
                position: 'absolute',
                left: 540 - PANEL_W / 2,
                top: PANEL_CY - PANEL_H / 2,
                width: PANEL_W,
                height: PANEL_H,
                transform: `perspective(2400px) translate(${t.x + ex.x}px, ${t.y + ex.y}px) rotateX(${t.rx + ex.rx + 4}deg) rotateY(${t.ry + ex.ry - 7 + idle}deg) scale(${PANEL_SCALE * t.s * ex.s})`,
                filter: t.blur + x * 18 > 0.5 ? `blur(${t.blur + x * 18}px)` : undefined,
                borderRadius: 48,
                boxShadow: '0 70px 140px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.14)',
              }}
            >
              <m.Panel f={local + 5} />
            </div>
            {/* headline */}
            <div style={{ position: 'absolute', top: 236, left: 0, width: 1080, textAlign: 'center' }}>
              <div
                style={{
                  fontFamily: INTER,
                  fontWeight: 600,
                  fontSize: 24,
                  letterSpacing: '0.34em',
                  color: C.muted,
                  opacity: he * (1 - hx),
                }}
              >
                0{k + 1} — {m.label.toUpperCase()}
              </div>
              <div style={{ overflow: 'hidden', height: 112, marginTop: 14 }}>
                <div
                  style={{
                    fontFamily: INTER,
                    fontWeight: 800,
                    fontSize: 86,
                    letterSpacing: '-0.045em',
                    color: '#fff',
                    whiteSpace: 'nowrap',
                    transform: `translateY(${(1 - he) * 110 - hx * 110}px)`,
                  }}
                >
                  {LINES[k]}
                </div>
              </div>
            </div>
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};
