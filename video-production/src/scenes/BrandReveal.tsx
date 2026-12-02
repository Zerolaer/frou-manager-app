// SCENE 02 (2–4s): impact at 2.5s, wordmark rises letter by letter, module
// line, then the camera dives through the counter of the first "o" straight
// into the product (iris transition into SCENE 03).
import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { C, EASE, INTER } from '../theme';
import { Wordmark } from '../brand/Brand';
import { WORDMARK_VIEWBOX } from '../brand/paths';
import { ProductShot } from './Product';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const WM_W = 760;
const U = WM_W / WORDMARK_VIEWBOX.w; // px per glyph unit
const WM_LEFT = 540 - WM_W / 2;
const WM_TOP = 900 - (WORDMARK_VIEWBOX.h * U) / 2;
// counter of the first "o" in glyph units (from the path geometry)
const HOLE = { x: 100.72, y: 26.56, rx: 5.95, ry: 3.86 };
const HX = WM_LEFT + HOLE.x * U;
const HY = WM_TOP + HOLE.y * U;

export const BrandReveal: React.FC<{ f: number }> = ({ f }) => {
  // f = 0 at 2.0s; impact at f = 15 (2.5s)
  const hit = f - 15;
  const flash = interpolate(hit, [0, 1, 3], [0, 0.3, 0], cl);
  const ring = EASE.out(interpolate(hit, [0, 22], [0, 1], cl));
  const zoomP = EASE.expoIn(interpolate(f, [44, 60], [0, 1], cl));
  const zoom = Math.pow(95, zoomP);
  const sweep = interpolate(f, [26, 44], [-0.3, 1.3], cl);
  const sub = EASE.out(interpolate(f, [30, 40], [0, 1], cl));

  return (
    <AbsoluteFill>
      {/* soft key light that blooms with the impact */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(55% 30% at 50% 47%, rgba(255,255,255,${0.1 * ring * (1 - zoomP)}), transparent 70%)`,
        }}
      />
      {hit >= 0 && (
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          <circle cx={540} cy={900} r={20 + ring * 1000} fill="none" stroke="#fff" strokeWidth={2} opacity={(1 - ring) * 0.6} />
          <circle cx={540} cy={900} r={10 + ring * 620} fill="none" stroke="#fff" strokeWidth={1} opacity={(1 - ring) * 0.35} />
        </svg>
      )}

      {/* zooming group: wordmark + subline */}
      <AbsoluteFill style={{ transformOrigin: `${HX}px ${HY}px`, transform: `scale(${zoom})` }}>
        {hit >= 0 && (
          <div style={{ position: 'absolute', left: WM_LEFT, top: WM_TOP }}>
            <Wordmark
              width={WM_W}
              color="url(#wm-sweep)"
              defs={
                <linearGradient id="wm-sweep" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="216" y2="60">
                  <stop offset={0} stopColor="#d9dade" />
                  <stop offset={Math.max(0, sweep - 0.14)} stopColor="#d9dade" />
                  <stop offset={Math.min(1, Math.max(0, sweep))} stopColor="#ffffff" />
                  <stop offset={Math.min(1, sweep + 0.14)} stopColor="#d9dade" />
                  <stop offset={1} stopColor="#d9dade" />
                </linearGradient>
              }
              letterStyle={(i) => {
                const p = EASE.expoOut(interpolate(hit, [i * 1.6, i * 1.6 + 12], [0, 1], cl));
                return {
                  transform: `translateY(${(1 - p) * 26}px) scaleY(${0.6 + 0.4 * p})`,
                  opacity: p,
                };
              }}
            />
          </div>
        )}
        <div
          style={{
            position: 'absolute',
            top: 1040,
            width: 1080,
            textAlign: 'center',
            fontFamily: INTER,
            fontWeight: 600,
            fontSize: 25,
            letterSpacing: '0.32em',
            color: C.muted,
            opacity: sub * (1 - zoomP * 3),
            transform: `translateY(${(1 - sub) * 16}px)`,
          }}
        >
          TASKS · PROJECTS · FINANCE · NOTES · GOALS
        </div>
      </AbsoluteFill>

      {/* the product, seen through the counter of the "o" */}
      {zoomP > 0 && (
        <AbsoluteFill
          style={{
            clipPath: `ellipse(${HOLE.rx * U * zoom}px ${HOLE.ry * U * zoom}px at ${HX}px ${HY}px)`,
            background: '#050506',
          }}
        >
          <ProductShot f={0} />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: '#fff', opacity: flash * 0.85, mixBlendMode: 'screen' }} />
    </AbsoluteFill>
  );
};
