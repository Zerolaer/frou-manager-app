// Recreation of the real Home dashboard (src/components/dashboard/HomeDashboard.tsx):
// sidebar + "Overview" header + 4-column bento grid with the same seven widgets.
import React from 'react';
import { interpolate } from 'remotion';
import {
  CalendarDays,
  CheckCircle2,
  Flag,
  Goal,
  Home,
  LayoutDashboard,
  Link2,
  ListTodo,
  PiggyBank,
  Receipt,
  StickyNote,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { C, EASE, INTER } from '../theme';
import { Card, Check, WidgetHeader, fmtMoney } from './primitives';
import { Wordmark } from '../brand/Brand';

export const DASH_W = 1600;
export const DASH_H = 1000;

const reveal = (frame: number, start: number) => EASE.out(interpolate(frame, [start, start + 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
const count = (frame: number, start: number, to: number, len = 24) =>
  to * EASE.out(interpolate(frame, [start, start + len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));

const NAV = [
  { label: 'Home', Icon: Home, active: true },
  { label: 'Finance', Icon: Wallet },
  { label: 'Tasks', Icon: ListTodo },
  { label: 'Notes', Icon: StickyNote },
  { label: 'Canvas', Icon: LayoutDashboard },
  { label: 'Worklinks', Icon: Link2 },
  { label: 'Invoices', Icon: Receipt },
  { label: 'Goals', Icon: Goal },
];

const Bars: React.FC<{ values: number[]; p: number; dark?: boolean }> = ({ values, p, dark }) => (
  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 64 }}>
    {values.map((v, i) => (
      <div
        key={i}
        style={{
          flex: 1,
          height: `${v * 100 * EASE.out(Math.min(1, Math.max(0, p * 1.6 - i * 0.08)))}%`,
          background: dark ? (i === values.length - 2 ? '#111' : '#d1d5db') : i === values.length - 2 ? '#111' : '#e5e7eb',
          borderRadius: 6,
        }}
      />
    ))}
  </div>
);

const W: React.FC<{ r: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ r, style, children }) => (
  <Card
    style={{
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      opacity: r,
      transform: `translateY(${(1 - r) * 40}px) scale(${0.96 + r * 0.04})`,
      boxShadow: `0 ${10 * r}px ${30 * r}px rgba(15,23,42,${0.06 * r})`,
      ...style,
    }}
  >
    {children}
  </Card>
);

const TODAY = [
  'Review Q4 roadmap',
  'Pay electricity bill',
  'Call with design team',
  'Gym — leg day',
  'Draft newsletter',
  'Book flights to Lisbon',
];

export const Dashboard: React.FC<{ frame: number; start?: number; step?: number }> = ({ frame, start = 0, step = 7.5 }) => {
  const r = (i: number) => reveal(frame, start + i * step);
  const ic = { size: 20, strokeWidth: 2 } as const;
  return (
    <div
      style={{
        width: DASH_W,
        height: DASH_H,
        background: C.ui.page,
        display: 'flex',
        fontFamily: INTER,
        borderRadius: 28,
        overflow: 'hidden',
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: 232,
          background: '#fff',
          borderRight: '1px solid #eef0f3',
          padding: '28px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div style={{ padding: '0 12px 28px' }}>
          <Wordmark width={92} color="#171717" />
        </div>
        {NAV.map(({ label, Icon, active }) => (
          <div
            key={label}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '11px 12px',
              borderRadius: 12,
              background: active ? '#171717' : 'transparent',
              color: active ? '#fff' : '#4b5563',
              fontSize: 15,
              fontWeight: active ? 600 : 500,
            }}
          >
            <Icon size={19} strokeWidth={2} />
            {label}
          </div>
        ))}
      </div>

      {/* Main */}
      <div style={{ flex: 1, padding: '24px 28px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em', color: '#111827' }}>Overview</div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 14px',
              background: '#fff',
              border: '1px solid #e5e7eb',
              borderRadius: 12,
              fontSize: 14,
              color: '#374151',
              fontWeight: 500,
            }}
          >
            <CalendarDays size={16} /> Nov 16 – Nov 22
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gridTemplateRows: '1fr 1fr',
            gap: 16,
          }}
        >
          <W r={r(0)}>
            <WidgetHeader icon={<ListTodo {...ic} />} title="Created" subtitle="This week" />
            <div style={{ padding: '18px 24px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 52, fontWeight: 700, letterSpacing: '-0.03em' }}>{Math.round(count(frame, start, 24))}</div>
              <Bars values={[0.4, 0.7, 0.55, 0.9, 0.65, 1, 0.3]} p={r(0)} />
            </div>
          </W>
          <W r={r(1)}>
            <WidgetHeader icon={<CheckCircle2 {...ic} />} title="Completed" subtitle="This week" />
            <div style={{ padding: '18px 24px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 52, fontWeight: 700, letterSpacing: '-0.03em' }}>
                {Math.round(count(frame, start + step, 18))}
              </div>
              <Bars values={[0.3, 0.6, 0.5, 0.8, 0.5, 0.9, 0.2]} p={r(1)} />
            </div>
          </W>
          <W r={r(2)}>
            <WidgetHeader icon={<TrendingUp {...ic} />} title="Productivity" subtitle="Completion rate" />
            <div style={{ padding: '18px 24px', flex: 1, display: 'flex', alignItems: 'center', gap: 20 }}>
              <svg width={110} height={110} viewBox="0 0 110 110">
                <circle cx={55} cy={55} r={46} stroke="#f3f4f6" strokeWidth={12} fill="none" />
                <circle
                  cx={55}
                  cy={55}
                  r={46}
                  stroke="#111"
                  strokeWidth={12}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={289}
                  strokeDashoffset={289 * (1 - 0.75 * EASE.out(Math.min(1, r(2))))}
                  transform="rotate(-90 55 55)"
                />
              </svg>
              <div>
                <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: '-0.03em' }}>
                  {Math.round(count(frame, start + step * 2, 75))}%
                </div>
                <div style={{ fontSize: 14, color: C.ui.sub }}>+12% vs last week</div>
              </div>
            </div>
          </W>
          <W r={r(3)} style={{ gridRow: 'span 2' }}>
            <WidgetHeader icon={<CalendarDays {...ic} />} title="Today" subtitle="6 tasks" />
            <div style={{ padding: '10px 18px', display: 'flex', flexDirection: 'column' }}>
              {TODAY.map((t, i) => {
                const on = interpolate(frame, [start + 30 + i * 9, start + 38 + i * 9], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                });
                const doneish = i < 4 ? on : 0;
                return (
                  <div
                    key={t}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '14px 8px',
                      borderBottom: i < TODAY.length - 1 ? '1px solid #f3f4f6' : 'none',
                      fontSize: 15,
                      fontWeight: 500,
                      color: doneish > 0.5 ? '#9ca3af' : '#111827',
                      textDecoration: doneish > 0.5 ? 'line-through' : 'none',
                    }}
                  >
                    <Check on={doneish} size={22} />
                    {t}
                  </div>
                );
              })}
            </div>
          </W>
          <W r={r(4)}>
            <WidgetHeader icon={<Flag {...ic} />} title="Priorities" subtitle="Open tasks" />
            <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {(
                [
                  ['High', 3, C.ui.high],
                  ['Medium', 5, C.ui.med],
                  ['Low', 4, C.ui.low],
                ] as const
              ).map(([l, n, col], i) => (
                <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 500,
                      padding: '4px 10px',
                      borderRadius: 99,
                      background: col.bg,
                      color: col.fg,
                      width: 64,
                      textAlign: 'center',
                    }}
                  >
                    {l}
                  </span>
                  <div style={{ flex: 1, height: 8, background: '#f3f4f6', borderRadius: 99 }}>
                    <div
                      style={{
                        height: '100%',
                        borderRadius: 99,
                        background: col.fg,
                        width: `${(n / 6) * 100 * EASE.out(Math.min(1, Math.max(0, r(4) * 1.4 - i * 0.15)))}%`,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: 15, fontWeight: 600, width: 14 }}>{n}</span>
                </div>
              ))}
            </div>
          </W>
          <W r={r(5)}>
            <WidgetHeader icon={<Receipt {...ic} />} title="Planned expenses" subtitle="November" />
            <div style={{ padding: '10px 24px', display: 'flex', flexDirection: 'column' }}>
              {(
                [
                  ['Rent', 'Nov 25', 1200],
                  ['Gym membership', 'Nov 27', 45],
                  ['Internet', 'Nov 30', 30],
                ] as const
              ).map(([l, d, v]) => (
                <div key={l} style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 500 }}>{l}</div>
                    <div style={{ fontSize: 12, color: C.ui.faint }}>{d}</div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>{fmtMoney(v)}</div>
                </div>
              ))}
            </div>
          </W>
          <W r={r(6)}>
            <WidgetHeader icon={<PiggyBank {...ic} />} title="Monthly budget" subtitle="November" />
            <div style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.03em' }}>
                  {fmtMoney(count(frame, start + step * 6, 2340))}
                </span>
                <span style={{ fontSize: 15, color: C.ui.sub }}>/ $3,200</span>
              </div>
              <div style={{ height: 10, background: '#f3f4f6', borderRadius: 99 }}>
                <div style={{ height: '100%', width: `${73 * r(6)}%`, background: '#111', borderRadius: 99 }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: C.ui.sub }}>
                <span>Spent 73%</span>
                <span style={{ color: C.ui.green, fontWeight: 600 }}>$860 left</span>
              </div>
            </div>
          </W>
        </div>
      </div>
    </div>
  );
};
