import React from 'react';
import { FAVICON_F, WORDMARK_LETTERS, WORDMARK_VIEWBOX } from './paths';

/** FROVO wordmark. `letter(i)` lets scenes animate each glyph independently. */
export const Wordmark: React.FC<{
  width: number;
  color?: string;
  letterStyle?: (i: number) => React.CSSProperties;
  style?: React.CSSProperties;
  defs?: React.ReactNode;
}> = ({ width, color = '#fff', letterStyle, style, defs }) => {
  const h = (width * WORDMARK_VIEWBOX.h) / WORDMARK_VIEWBOX.w;
  return (
    <svg
      width={width}
      height={h}
      viewBox={`0 0 ${WORDMARK_VIEWBOX.w} ${WORDMARK_VIEWBOX.h}`}
      style={{ overflow: 'visible', ...style }}
    >
      {defs && <defs>{defs}</defs>}
      {WORDMARK_LETTERS.map((d, i) => (
        <path
          key={i}
          d={d}
          fill={color}
          style={{ transformBox: 'fill-box', transformOrigin: '50% 100%', ...(letterStyle?.(i) ?? {}) }}
        />
      ))}
    </svg>
  );
};

/** App icon exactly as public/favicon.svg: white squircle, black F. */
export const AppIcon: React.FC<{ size: number; style?: React.CSSProperties; shine?: number }> = ({
  size,
  style,
  shine,
}) => (
  <svg width={size} height={size} viewBox="0 0 64 64" style={style}>
    <defs>
      <linearGradient id="icon-shine" x1="0" y1="0" x2="1" y2="1">
        <stop offset={Math.max(0, (shine ?? -1) - 0.12)} stopColor="#fff" stopOpacity="0" />
        <stop offset={Math.max(0, shine ?? -1)} stopColor="#dfe6ee" stopOpacity="0.9" />
        <stop offset={Math.min(1, (shine ?? -1) + 0.12)} stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="20" fill="#fff" />
    {shine !== undefined && <rect width="64" height="64" rx="20" fill="url(#icon-shine)" />}
    <path d={FAVICON_F} fill="#000" />
  </svg>
);
