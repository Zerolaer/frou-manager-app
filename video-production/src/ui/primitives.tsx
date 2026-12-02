// Faithful, render-safe recreations of FROVO product UI primitives.
// Styling mirrors the real app: Inter, white rounded-3xl bento cards with
// #E9F2F6 borders, gray-50 icon chips, black primary, TaskCard priority pills.
import React from 'react';
import { C, INTER } from '../theme';

export const Card: React.FC<{
  style?: React.CSSProperties;
  children?: React.ReactNode;
  radius?: number;
}> = ({ style, children, radius = 24 }) => (
  <div
    style={{
      background: C.ui.card,
      border: `1px solid ${C.ui.border}`,
      borderRadius: radius,
      overflow: 'hidden',
      fontFamily: INTER,
      color: C.ui.text,
      boxSizing: 'border-box',
      ...style,
    }}
  >
    {children}
  </div>
);

/** WidgetHeader from src/components/dashboard/widgets/WidgetHeader.tsx */
export const WidgetHeader: React.FC<{ icon: React.ReactNode; title: string; subtitle?: string; scale?: number }> = ({
  icon,
  title,
  subtitle,
  scale = 1,
}) => (
  <div
    style={{
      padding: `${16 * scale}px ${24 * scale}px`,
      borderBottom: '1px solid #f3f4f6',
      display: 'flex',
      alignItems: 'center',
      gap: 12 * scale,
    }}
  >
    <div style={{ padding: 8 * scale, borderRadius: 8 * scale, background: '#f9fafb', display: 'flex', color: '#000' }}>
      {icon}
    </div>
    <div>
      <div style={{ fontWeight: 600, fontSize: 16 * scale, lineHeight: 1.2, color: '#111827' }}>{title}</div>
      {subtitle && <div style={{ fontSize: 14 * scale, color: C.ui.sub, marginTop: 4 * scale }}>{subtitle}</div>}
    </div>
  </div>
);

export type Priority = 'high' | 'med' | 'low';
const PRIORITY_LABEL: Record<Priority, string> = { high: 'High', med: 'Medium', low: 'Low' };

/** TaskCard from src/components/TaskCard.tsx */
export const TaskCardUI: React.FC<{
  title: string;
  priority?: Priority;
  tag?: string;
  project?: string;
  projectColor?: string;
  progress?: [number, number];
  done?: boolean;
  scale?: number;
  style?: React.CSSProperties;
}> = ({ title, priority, tag, project, projectColor, progress, done, scale = 1, style }) => {
  const s = scale;
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #e5e7eb',
        borderRadius: 12 * s,
        padding: 12 * s,
        fontFamily: INTER,
        boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8 * s,
        opacity: done ? 0.55 : 1,
        ...style,
      }}
    >
      {priority && (
        <span
          style={{
            alignSelf: 'flex-start',
            fontSize: 12 * s,
            fontWeight: 500,
            padding: `${4 * s}px ${8 * s}px`,
            borderRadius: 999,
            background: C.ui[priority].bg,
            color: C.ui[priority].fg,
          }}
        >
          {PRIORITY_LABEL[priority]}
        </span>
      )}
      <div
        style={{
          fontSize: 14 * s,
          fontWeight: 500,
          color: '#111827',
          textDecoration: done ? 'line-through' : 'none',
          lineHeight: 1.35,
        }}
      >
        {title}
      </div>
      {tag && (
        <span
          style={{
            alignSelf: 'flex-start',
            fontSize: 12 * s,
            fontWeight: 500,
            padding: `${4 * s}px ${12 * s}px`,
            borderRadius: 999,
            background: '#e5e7eb',
            color: '#4b5563',
          }}
        >
          {tag}
        </span>
      )}
      {progress && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 * s, color: C.ui.sub }}>
            <span>Progress</span>
            <span>
              {progress[0]}/{progress[1]}
            </span>
          </div>
          <div style={{ height: 6 * s, background: '#e5e7eb', borderRadius: 99, marginTop: 4 * s }}>
            <div
              style={{ height: '100%', width: `${(progress[0] / progress[1]) * 100}%`, background: '#000', borderRadius: 99 }}
            />
          </div>
        </div>
      )}
      {project && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 * s, fontSize: 12 * s, color: C.ui.sub }}>
          <span style={{ width: 8 * s, height: 8 * s, borderRadius: 99, background: projectColor ?? '#9ca3af' }} />
          {project}
        </div>
      )}
    </div>
  );
};

/** Round checkbox used across tasks/today widget */
export const Check: React.FC<{ on: number; size?: number }> = ({ on, size = 20 }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: 99,
      border: `${Math.max(1.5, size / 12)}px solid ${on > 0.5 ? '#111' : '#d1d5db'}`,
      background: on > 0.5 ? '#111' : '#fff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      transform: `scale(${1 + Math.sin(Math.min(1, on) * Math.PI) * 0.18})`,
    }}
  >
    <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24">
      <path
        d="M5 12.5l4.5 4.5L19 7.5"
        fill="none"
        stroke="#fff"
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={24}
        strokeDashoffset={24 * (1 - Math.min(1, Math.max(0, on)))}
      />
    </svg>
  </div>
);

export const fmtMoney = (n: number, sign = false) => {
  const s = Math.round(Math.abs(n)).toLocaleString('en-US');
  return `${sign ? (n < 0 ? '−' : '+') : n < 0 ? '−' : ''}$${s}`;
};
