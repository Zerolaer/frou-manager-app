import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, interpolate } from 'remotion';
import { Finish, Stage } from './fx/Atmosphere';
import { Chaos } from './scenes/Chaos';
import { BrandReveal } from './scenes/BrandReveal';
import { ProductShot } from './scenes/Product';
import { Features } from './scenes/Features';
import { Connect } from './scenes/Connect';
import { EndCard } from './scenes/EndCard';
import { S1, S2, S3, S4, S5, S6 } from './timeline';

const Local: React.FC<{ from: number; render: (f: number) => React.ReactNode }> = ({ from, render }) => {
  const frame = useCurrentFrame();
  return <>{render(frame - from)}</>;
};

export const Commercial: React.FC = () => {
  const frame = useCurrentFrame();
  const stageLight = interpolate(frame, [0, 60, 75, 120, 330, 390, 450], [0.35, 0.5, 0.15, 0.9, 1, 0.6, 0.7], {
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{ backgroundColor: '#050506' }}>
      <Stage light={stageLight} />

      {/* 0–2.5s chaos (freezes at 1.94s, sucked into centre 2.0–2.5s) */}
      <Sequence from={S1.from} durationInFrames={76} name="01 Hook">
        <Local from={0} render={(f) => <Chaos frame={f} />} />
      </Sequence>

      <Sequence from={S2.from} durationInFrames={S2.dur} name="02 Transformation">
        <Local from={0} render={(f) => <BrandReveal f={f} />} />
      </Sequence>

      <Sequence from={S3.from} durationInFrames={S3.dur} name="03 Product reveal">
        <Local from={0} render={(f) => <ProductShot f={f} />} />
      </Sequence>

      <Sequence from={S4.from - 3} durationInFrames={S4.dur + 3} name="04 Features">
        <Local from={3} render={(f) => <Features f={f} />} />
      </Sequence>

      <Sequence from={S5.from} durationInFrames={S5.dur} name="05 Big reveal">
        <Local from={0} render={(f) => <Connect f={f} />} />
      </Sequence>

      <Sequence from={S6.from} durationInFrames={S6.dur} name="06 Brand ending">
        <Local from={0} render={(f) => <EndCard f={f} />} />
      </Sequence>

      <Finish />
      <Audio src={staticFile('soundtrack.wav')} />
    </AbsoluteFill>
  );
};
