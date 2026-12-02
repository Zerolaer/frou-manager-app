// SCENE 06 (13–15s) — signature hit, icon rises, wordmark, tagline. Clean hold.
import React from 'react';
import { AbsoluteFill, interpolate, spring } from 'remotion';
import { EASE, INTER, C } from '../theme';
import { AppIcon, Wordmark } from '../brand/Brand';
import { HUB } from './Connect';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export const EndCard: React.FC<{ f: number }> = ({ f }) => {
  const move = spring({ frame: f, fps: 30, config: { damping: 16, stiffness: 120, mass: 0.9 } });
  const iconSize = HUB.size + (236 - HUB.size) * move;
  const iconY = HUB.y + (800 - HUB.y) * move;
  const pulse = interpolate(f, [0, 2, 10], [1.18, 1.18, 1], cl);
  const ring = EASE.out(interpolate(f, [0, 26], [0, 1], cl));
  const flash = interpolate(f, [0, 1, 5], [0.28, 0.28, 0], cl);
  const shine = interpolate(f, [26, 48], [-0.2, 1.2], cl);
  const tag = EASE.expoOut(interpolate(f, [18, 30], [0, 1], cl));
  const light = EASE.out(interpolate(f, [0, 30], [0, 1], cl));

  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: `radial-gradient(50% 26% at 50% 46%, rgba(255,255,255,${0.075 * light}), transparent 72%)`,
        }}
      />
      {/* shockwave */}
      <div
        style={{
          position: 'absolute',
          left: 540,
          top: HUB.y,
          width: 200,
          height: 200,
          borderRadius: '50%',
          border: '1.5px solid #fff',
          transform: `translate(-50%,-50%) scale(${1 + ring * 9})`,
          opacity: (1 - ring) * 0.5,
        }}
      />
      {/* icon */}
      <div
        style={{
          position: 'absolute',
          left: 540 - iconSize / 2,
          top: iconY - iconSize / 2,
          transform: `scale(${pulse})`,
          filter: 'drop-shadow(0 40px 80px rgba(0,0,0,0.7))',
        }}
      >
        <AppIcon size={iconSize} shine={shine} />
      </div>
      {/* wordmark */}
      <div style={{ position: 'absolute', left: 540 - 250, top: 1000 }}>
        <Wordmark
          width={500}
          letterStyle={(i) => {
            const p = EASE.expoOut(interpolate(f, [6 + i * 1.5, 18 + i * 1.5], [0, 1], cl));
            return { opacity: p, transform: `translateY(${(1 - p) * 30}px)` };
          }}
        />
      </div>
      {/* tagline */}
      <div style={{ position: 'absolute', top: 1170, width: 1080, textAlign: 'center', overflow: 'hidden', height: 70 }}>
        <div
          style={{
            fontFamily: INTER,
            fontWeight: 700,
            fontSize: 44,
            letterSpacing: '0.16em',
            color: C.white,
            transform: `translateY(${(1 - tag) * 70}px)`,
            opacity: tag,
          }}
        >
          GET YOUR LIFE IN ORDER.
        </div>
      </div>
      <AbsoluteFill style={{ background: '#fff', opacity: flash, mixBlendMode: 'screen' }} />
    </AbsoluteFill>
  );
};
