// SCENE 03 (4–7s) — the real dashboard as a floating slab under a moving camera.
import React from 'react';
import { AbsoluteFill, interpolate } from 'remotion';
import { EASE } from '../theme';
import { Dashboard, DASH_H, DASH_W } from '../ui/Dashboard';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Cam = { s: number; rx: number; rz: number; tx: number; ty: number };
export function camAt(f: number): Cam {
  if (f < 60) {
    // pull back from the iris into a 3D slab, then drift
    const p = EASE.inOut(interpolate(f, [0, 30], [0, 1], cl));
    const d = interpolate(f, [30, 60], [0, 1], cl);
    return {
      s: lerp(3.0, 0.8, p) + d * 0.05,
      rx: lerp(0, 50, p),
      rz: lerp(0, -32, p) + d * 5,
      tx: lerp(50, 0, p),
      ty: lerp(160, 0, p) + d * -20,
    };
  }
  // 6.0s downbeat: hard cut to a low, close angle on Productivity + Today
  const p = interpolate(f, [60, 90], [0, 1], cl);
  const whip = EASE.expoIn(interpolate(f, [84, 90], [0, 1], cl));
  return {
    s: lerp(1.55, 1.8, p) + whip * 1.6,
    rx: lerp(38, 30, p),
    rz: lerp(-22, -14, p),
    tx: lerp(-420, -470, p),
    ty: lerp(40, 100, p),
  };
}

export const ProductShot: React.FC<{ f: number; dashStart?: number }> = ({ f, dashStart = -12 }) => {
  const c = camAt(f);
  const whip = EASE.expoIn(interpolate(f, [84, 90], [0, 1], cl));
  const sweep = interpolate(f, [20, 80], [-0.4, 1.4], cl);
  return (
    <AbsoluteFill style={{ perspective: 2600, perspectiveOrigin: '50% 45%' }}>
      <div
        style={{
          position: 'absolute',
          left: 540 - DASH_W / 2,
          top: 960 - DASH_H / 2,
          width: DASH_W,
          height: DASH_H,
          transformOrigin: '50% 50%',
          transform: `rotateX(${c.rx}deg) rotateZ(${c.rz}deg) scale(${c.s}) translate(${c.tx}px, ${c.ty}px)`,
          borderRadius: 28,
          boxShadow: '0 60px 140px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.18)',
          filter: whip > 0 ? `blur(${whip * 14}px)` : undefined,
        }}
      >
        <Dashboard frame={f} start={dashStart} />
        {/* specular sweep */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 28,
            background: `linear-gradient(115deg, transparent ${sweep * 100 - 18}%, rgba(255,255,255,0.35) ${sweep * 100}%, transparent ${sweep * 100 + 18}%)`,
            mixBlendMode: 'soft-light',
          }}
        />
      </div>
      <AbsoluteFill style={{ background: '#050506', opacity: whip * 0.0 }} />
    </AbsoluteFill>
  );
};
