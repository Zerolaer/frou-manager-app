import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C } from '../theme';

/** Deep graphite stage with a soft key light — no neon, just falloff. */
export const Stage: React.FC<{ light?: number; x?: number; y?: number; warm?: boolean }> = ({
  light = 1,
  x = 50,
  y = 42,
}) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(120% 70% at ${x}% ${y}%, rgba(58,60,68,${0.55 * light}) 0%, rgba(22,22,26,${0.6 * light}) 38%, ${C.bg} 78%)`,
      backgroundColor: C.bg,
    }}
  />
);

/** Fine animated film grain + vignette, applied over the whole film. */
export const Finish: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill
        style={{
          background: 'radial-gradient(130% 85% at 50% 48%, transparent 55%, rgba(0,0,0,0.55) 100%)',
        }}
      />
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.075, mixBlendMode: 'overlay' }}>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={frame % 30} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};
