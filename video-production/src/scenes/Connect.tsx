// SCENE 05 (11–13s) — every module orbits one centre: FROVO.
// Lines draw from the app icon to each module; data pulses travel along them.
// Last frames: everything collapses into the icon for the brand ending.
import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { EASE, INTER } from '../theme';
import { AppIcon } from '../brand/Brand';
import { Dashboard, DASH_H, DASH_W } from '../ui/Dashboard';
import { MODULES, PANEL_H, PANEL_W } from '../ui/Modules';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const HUB = { x: 540, y: 1150, size: 184 };
const RX = 350;
const RY = 330;

const ITEMS: { w: number; h: number; scale: number; node: React.ReactNode }[] = [
  { w: DASH_W, h: DASH_H, scale: 0.215, node: <Dashboard frame={200} start={0} /> },
  ...MODULES.map((m) => ({ w: PANEL_W, h: PANEL_H, scale: 0.255, node: <m.Panel f={60} /> })),
];

const HEAD = [
  { t: 'ONE PLACE.', at: 1 },
  { t: 'EVERYTHING', at: 7 },
  { t: 'IN CONTROL.', at: 11 },
];

export const Connect: React.FC<{ f: number }> = ({ f }) => {
  const collapse = EASE.expoIn(interpolate(f, [52, 60], [0, 1], cl));
  const push = 1 + f * 0.0012;
  const hubPulse = interpolate(f, [0, 3, 14], [1.25, 1.25, 1], cl);
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: `radial-gradient(40% 24% at 50% ${(HUB.y / 1920) * 100}%, rgba(255,255,255,${0.07 * (1 - collapse)}), transparent 70%)`,
        }}
      />
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: `${HUB.x}px ${HUB.y}px` }}>
        {/* connection lines */}
        <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
          {ITEMS.map((_, k) => {
            const p = posOf(k, f, collapse);
            const draw = EASE.out(interpolate(f, [4 + k * 1.5, 16 + k * 1.5], [0, 1], cl)) * (1 - collapse);
            const x2 = HUB.x + (p.x - HUB.x) * draw;
            const y2 = HUB.y + (p.y - HUB.y) * draw;
            const pulseT = ((f * 0.045 + k * 0.17) % 1);
            return (
              <g key={k}>
                <line x1={HUB.x} y1={HUB.y} x2={x2} y2={y2} stroke="rgba(255,255,255,0.22)" strokeWidth={2} />
                {draw > 0.95 && (
                  <circle
                    cx={HUB.x + (p.x - HUB.x) * pulseT}
                    cy={HUB.y + (p.y - HUB.y) * pulseT}
                    r={4.5}
                    fill="#fff"
                    opacity={Math.sin(pulseT * Math.PI) * 0.9}
                  />
                )}
              </g>
            );
          })}
          <circle cx={HUB.x} cy={HUB.y} r={RY * 0.62 * (1 - collapse)} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={2} />
        </svg>
        {/* orbiting modules, back-to-front */}
        {ITEMS.map((it, k) => ({ it, k, p: posOf(k, f, collapse) }))
          .sort((a, b) => a.p.z - b.p.z)
          .map(({ it, k, p }) => {
            const enter = EASE.expoOut(interpolate(f, [k * 1.2, k * 1.2 + 12], [0, 1], cl));
            return (
              <div
                key={k}
                style={{
                  position: 'absolute',
                  left: p.x - it.w / 2,
                  top: p.y - it.h / 2,
                  width: it.w,
                  height: it.h,
                  transform: `perspective(2000px) rotateY(${p.ry}deg) rotateX(6deg) scale(${it.scale * p.depth * (0.4 + 0.6 * enter) * (1 - collapse * 0.95)})`,
                  opacity: enter * (1 - collapse * 0.6),
                  filter: `brightness(${0.62 + 0.38 * p.depth}) blur(${(1 - enter) * 30 + (1 - p.depth) * 4}px)`,
                  borderRadius: 48,
                  overflow: 'hidden',
                  boxShadow: '0 40px 120px rgba(0,0,0,0.8)',
                }}
              >
                {it.node}
              </div>
            );
          })}
        {/* hub */}
        <div
          style={{
            position: 'absolute',
            left: HUB.x - HUB.size / 2,
            top: HUB.y - HUB.size / 2,
            transform: `scale(${hubPulse})`,
            filter: 'drop-shadow(0 30px 60px rgba(0,0,0,0.6))',
            zIndex: 50,
          }}
        >
          <AppIcon size={HUB.size} />
        </div>
      </AbsoluteFill>

      {/* headline */}
      <div style={{ position: 'absolute', top: 262, width: 1080, textAlign: 'center', opacity: 1 - collapse }}>
        {HEAD.map((h, i) => {
          const p = EASE.expoOut(interpolate(f, [h.at, h.at + 10], [0, 1], cl));
          return (
            <div key={h.t} style={{ overflow: 'hidden', height: 112 }}>
              <div
                style={{
                  fontFamily: INTER,
                  fontWeight: 900,
                  fontSize: 112,
                  lineHeight: '112px',
                  letterSpacing: '-0.05em',
                  color: i === 0 ? '#fff' : i === 1 ? 'rgba(255,255,255,0.92)' : '#fff',
                  transform: `translateY(${(1 - p) * 112}px)`,
                }}
              >
                {h.t}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

function posOf(k: number, f: number, collapse: number) {
  const n = ITEMS.length;
  const ang = ((-90 + (k * 360) / n + f * 0.55) * Math.PI) / 180;
  const z = Math.sin(ang); // front when at bottom
  const depth = 0.84 + 0.16 * z;
  const x = HUB.x + Math.cos(ang) * RX;
  const y = HUB.y + Math.sin(ang) * RY;
  return {
    x: x + (HUB.x - x) * collapse,
    y: y + (HUB.y - y) * collapse,
    z,
    depth,
    ry: -Math.cos(ang) * 18,
  };
}
