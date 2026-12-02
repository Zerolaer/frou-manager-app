import { Composition } from 'remotion';
import { Commercial } from './Commercial';
import { FPS, TOTAL } from './timeline';

export const RemotionRoot: React.FC = () => (
  <Composition
    id="FrovoCommercial"
    component={Commercial}
    durationInFrames={TOTAL}
    fps={FPS}
    width={1080}
    height={1920}
  />
);
