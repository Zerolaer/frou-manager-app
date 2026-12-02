// Portrait recreations of FROVO modules, styled after the real components:
// Tasks (WeekBoard + TaskCard), Projects (ProjectSidebar + TasksGanttView),
// Finance (finance grid + annual stats), Notes (NoteCard grid), Goals.
import React from 'react';
import { interpolate } from 'remotion';
import { Goal, ListTodo, Pin, StickyNote, Wallet, FolderKanban, Folder, ArrowUpRight } from 'lucide-react';
import { C, EASE, INTER } from '../theme';
import { Check, TaskCardUI, fmtMoney } from './primitives';

export const PANEL_W = 900;
export const PANEL_H = 1160;

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const rv = (f: number, a: number, len = 10) => EASE.out(interpolate(f, [a, a + len], [0, 1], cl));

const Shell: React.FC<{ title: string; icon: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  icon,
  right,
  children,
}) => (
  <div
    style={{
      width: PANEL_W,
      height: PANEL_H,
      background: C.ui.page,
      borderRadius: 48,
      overflow: 'hidden',
      fontFamily: INTER,
      color: C.ui.text,
      display: 'flex',
      flexDirection: 'column',
    }}
  >
    <div
      style={{
        height: 128,
        background: '#fff',
        borderBottom: '1px solid #eef0f3',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 48px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <div style={{ width: 64, height: 64, borderRadius: 18, background: '#171717', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {icon}
        </div>
        <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: '-0.03em' }}>{title}</div>
      </div>
      {right}
    </div>
    <div style={{ flex: 1, padding: 40, position: 'relative' }}>{children}</div>
  </div>
);

const Pill: React.FC<{ children: React.ReactNode; dark?: boolean }> = ({ children, dark }) => (
  <div
    style={{
      padding: '12px 22px',
      borderRadius: 16,
      border: dark ? 'none' : '1px solid #e5e7eb',
      background: dark ? '#171717' : '#fff',
      color: dark ? '#fff' : '#374151',
      fontSize: 24,
      fontWeight: 600,
    }}
  >
    {children}
  </div>
);

// ---------------------------------------------------------------- TASKS
export const TasksPanel: React.FC<{ f: number }> = ({ f }) => {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  // drag & drop: "Ship landing page" moves from Wed to Thu
  const drag = EASE.inOut(interpolate(f, [9, 24], [0, 1], cl));
  const lift = Math.sin(drag * Math.PI);
  const S = 1.75;
  const col = (title: string, date: string, active: boolean, children: React.ReactNode) => (
    <div style={{ flex: 1, background: '#fff', border: '1px solid #e5e7eb', borderRadius: 28, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '18px 0', textAlign: 'center', background: active ? '#171717' : '#f9fafb', color: active ? '#fff' : '#374151' }}>
        <div style={{ fontSize: 24, fontWeight: 600 }}>{title}</div>
        <div style={{ fontSize: 20, opacity: 0.6, marginTop: 2 }}>{date}</div>
      </div>
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16, position: 'relative', flex: 1 }}>{children}</div>
    </div>
  );
  return (
    <Shell title="Tasks" icon={<ListTodo size={34} />} right={<Pill dark>+ New Task</Pill>}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 32 }}>
        {days.map((d, i) => (
          <div
            key={d}
            style={{
              flex: 1,
              textAlign: 'center',
              padding: '14px 0',
              borderRadius: 18,
              background: i === 2 ? '#171717' : '#fff',
              color: i === 2 ? '#fff' : '#6b7280',
              border: i === 2 ? 'none' : '1px solid #eef0f3',
              fontSize: 22,
              fontWeight: 600,
              opacity: rv(f, i * 0.8, 8),
            }}
          >
            {d}
            <div style={{ fontSize: 30, fontWeight: 700, color: i === 2 ? '#fff' : '#111827', marginTop: 4 }}>{17 + i}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 24, height: 790 }}>
        {col(
          'Wednesday',
          'Nov 19',
          true,
          <>
            {[
              { title: 'Prepare investor update', priority: 'high' as const, tag: 'Work', project: 'Frovo Launch', projectColor: C.ui.blue },
              { title: 'Pay electricity bill', priority: 'med' as const, project: 'Home', projectColor: C.ui.amber },
            ].map((t, i) => (
              <div key={t.title} style={{ opacity: rv(f, 2 + i * 2), transform: `translateY(${(1 - rv(f, 2 + i * 2)) * 40}px)` }}>
                <TaskCardUI {...t} scale={S} />
              </div>
            ))}
            {/* ghost slot left behind by the dragged card */}
            <div style={{ height: 196, borderRadius: 21, border: '3px dashed #e5e7eb', opacity: drag > 0.05 ? 1 - drag : 0 }} />
          </>,
        )}
        {col(
          'Thursday',
          'Nov 20',
          false,
          <>
            {[{ title: 'Design review', priority: 'low' as const, tag: 'Design', progress: [3, 4] as [number, number] }].map((t, i) => (
              <div key={t.title} style={{ opacity: rv(f, 4 + i * 2), transform: `translateY(${(1 - rv(f, 4)) * 40}px)` }}>
                <TaskCardUI {...t} scale={S} />
              </div>
            ))}
            <div style={{ height: 196 * drag }} />
          </>,
        )}
      </div>
      {/* dragged card */}
      <div
        style={{
          position: 'absolute',
          left: 40 + 18 + drag * (403 + 24),
          top: 40 + 136 + 32 + 100 + 18 + 2 * (0) + 430 - drag * (430 - 206) - lift * 40,
          width: 362,
          transform: `rotate(${lift * -4}deg) scale(${1 + lift * 0.06})`,
          boxShadow: `0 ${30 * lift + 2}px ${60 * lift + 4}px rgba(15,23,42,${0.08 + lift * 0.18})`,
          borderRadius: 21,
          opacity: rv(f, 6),
        }}
      >
        <TaskCardUI title="Ship landing page" priority="high" tag="Launch" project="Frovo Launch" projectColor={C.ui.blue} scale={S} />
      </div>
    </Shell>
  );
};

// ---------------------------------------------------------------- PROJECTS
export const ProjectsPanel: React.FC<{ f: number }> = ({ f }) => {
  const projects = [
    { name: 'Frovo Launch', color: C.ui.blue, n: 12, bars: [[0, 4], [2, 7], [5, 10]] },
    { name: 'Home renovation', color: C.ui.amber, n: 7, bars: [[1, 5], [6, 9]] },
    { name: 'Marathon prep', color: C.ui.green, n: 9, bars: [[0, 11]] },
    { name: 'Side project', color: C.ui.violet, n: 4, bars: [[3, 6], [7, 11]] },
  ];
  const weeks = ['W45', 'W46', 'W47', 'W48', 'W49', 'W50'];
  return (
    <Shell title="Projects" icon={<FolderKanban size={34} />} right={<Pill>Gantt</Pill>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 36 }}>
        {projects.map((p, i) => (
          <div
            key={p.name}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 18,
              padding: '20px 26px',
              background: i === 0 ? '#eff6ff' : '#fff',
              border: `1px solid ${i === 0 ? '#93c5fd' : '#e5e7eb'}`,
              borderRadius: 20,
              fontSize: 28,
              fontWeight: 500,
              opacity: rv(f, i * 1.5, 8),
              transform: `translateX(${(1 - rv(f, i * 1.5, 8)) * -60}px)`,
            }}
          >
            <span style={{ width: 18, height: 18, borderRadius: 99, background: p.color }} />
            <span style={{ flex: 1 }}>{p.name}</span>
            <span style={{ fontSize: 22, color: C.ui.sub, background: '#f3f4f6', padding: '4px 14px', borderRadius: 99 }}>{p.n}</span>
          </div>
        ))}
      </div>
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 28, padding: '24px 28px' }}>
        <div style={{ display: 'flex', marginLeft: 0, marginBottom: 14 }}>
          {weeks.map((w) => (
            <div key={w} style={{ flex: 1, fontSize: 18, color: C.ui.faint, fontWeight: 600 }}>
              {w}
            </div>
          ))}
        </div>
        {projects.map((p, i) => (
          <div key={p.name} style={{ position: 'relative', height: 56, borderTop: '1px solid #f3f4f6' }}>
            {p.bars.map(([a, b], j) => {
              const g = EASE.out(interpolate(f, [4 + i * 2 + j * 2, 16 + i * 2 + j * 2], [0, 1], cl));
              return (
                <div
                  key={j}
                  style={{
                    position: 'absolute',
                    top: 12,
                    height: 32,
                    left: `${(a / 12) * 100}%`,
                    width: `${((b - a) / 12) * 100 * g}%`,
                    background: p.color,
                    opacity: 0.9,
                    borderRadius: 10,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </Shell>
  );
};

// ---------------------------------------------------------------- FINANCE
export const FinancePanel: React.FC<{ f: number }> = ({ f }) => {
  const months = [0.42, 0.55, 0.48, 0.62, 0.58, 0.7, 0.66, 0.74, 0.69, 0.82, 0.9, 0.78];
  const bal = 12480 * EASE.out(interpolate(f, [0, 18], [0, 1], cl));
  const rows: [string, number[], 'in' | 'out'][] = [
    ['Salary', [5200, 5200, 5400], 'in'],
    ['Freelance', [800, 1350, 960], 'in'],
    ['Rent', [1200, 1200, 1200], 'out'],
    ['Groceries', [420, 465, 398], 'out'],
    ['Transport', [96, 120, 88], 'out'],
  ];
  return (
    <Shell title="Finance" icon={<Wallet size={34} />} right={<Pill>2026</Pill>}>
      <div style={{ background: '#171717', color: '#fff', borderRadius: 32, padding: '34px 40px', marginBottom: 28 }}>
        <div style={{ fontSize: 24, opacity: 0.6, fontWeight: 500 }}>Balance · 2026</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
          <div style={{ fontSize: 92, fontWeight: 700, letterSpacing: '-0.04em', fontVariantNumeric: 'tabular-nums' }}>
            {fmtMoney(bal, true)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', color: '#4ade80', fontSize: 26, fontWeight: 600 }}>
            <ArrowUpRight size={28} /> 18%
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 120, marginTop: 18 }}>
          {months.map((v, i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: `${v * 100 * EASE.out(interpolate(f, [2 + i * 0.7, 12 + i * 0.7], [0, 1], cl))}%`,
                background: i === 10 ? '#fff' : 'rgba(255,255,255,0.22)',
                borderRadius: 8,
              }}
            />
          ))}
        </div>
      </div>
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 28, overflow: 'hidden' }}>
        <div style={{ display: 'flex', padding: '18px 28px', fontSize: 20, color: '#64748b', fontWeight: 600, borderBottom: '1px solid #eef0f3' }}>
          <div style={{ flex: 1.4 }}>Category</div>
          {['Sep', 'Oct', 'Nov'].map((m) => (
            <div key={m} style={{ flex: 1, textAlign: 'right', color: m === 'Nov' ? '#111827' : undefined }}>
              {m}
            </div>
          ))}
        </div>
        {rows.map(([name, vals, kind], i) => (
          <div
            key={name}
            style={{
              display: 'flex',
              padding: '17px 28px',
              fontSize: 25,
              borderBottom: '1px solid #f3f4f6',
              opacity: rv(f, 3 + i * 1.5, 8),
              background: i === 1 && f > 12 ? '#f8fafc' : '#fff',
            }}
          >
            <div style={{ flex: 1.4, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 10, height: 10, borderRadius: 99, background: kind === 'in' ? C.ui.green : '#9ca3af' }} />
              {name}
            </div>
            {vals.map((v, j) => (
              <div
                key={j}
                style={{
                  flex: 1,
                  textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                  color: kind === 'in' ? C.ui.green : '#111827',
                  fontWeight: j === 2 ? 600 : 400,
                }}
              >
                {Math.round(v * EASE.out(interpolate(f, [4 + i, 16 + i], [0, 1], cl))).toLocaleString('en-US')}
              </div>
            ))}
          </div>
        ))}
      </div>
    </Shell>
  );
};

// ---------------------------------------------------------------- NOTES
const NOTES = [
  { t: 'Product ideas', b: 'Weekly review ritual. Share annual stats as a card. Smart reminders.', folder: 'Work', pin: true, h: 290 },
  { t: 'Lisbon trip', b: 'Flights Dec 12 · Alfama stay · Pastéis de Belém · LX Factory', folder: 'Travel', h: 250 },
  { t: 'Reading list', b: 'Deep Work\nThe Psychology of Money\nAtomic Habits', folder: 'Personal', h: 270 },
  { t: 'Meeting notes', b: 'Ship beta to 50 users. Collect feedback by Friday.', folder: 'Work', pin: true, h: 250 },
  { t: 'Groceries', b: 'Oat milk, avocados, coffee beans, pasta', folder: 'Home', h: 210 },
  { t: 'Quarter goals', b: 'Run 3×/week. Save 20% of income. Launch v3.', folder: 'Personal', h: 250 },
];
export const NotesPanel: React.FC<{ f: number }> = ({ f }) => {
  const colA = NOTES.filter((_, i) => i % 2 === 0);
  const colB = NOTES.filter((_, i) => i % 2 === 1);
  const note = (n: (typeof NOTES)[0], k: number) => {
    const r = rv(f, k * 1.6, 9);
    return (
      <div
        key={n.t}
        style={{
          background: '#fff',
          border: '1px solid #e5e7eb',
          borderRadius: 28,
          padding: '28px 30px',
          height: n.h,
          boxSizing: 'border-box',
          opacity: r,
          transform: `translateY(${(1 - r) * 90}px) rotate(${(1 - r) * (k % 2 ? 3 : -3)}deg)`,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' }}>{n.t}</div>
          {n.pin && <Pin size={24} color="#111" fill="#111" />}
        </div>
        <div style={{ fontSize: 23, color: '#4b5563', lineHeight: 1.45, whiteSpace: 'pre-line', flex: 1, overflow: 'hidden' }}>{n.b}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 19, color: C.ui.faint, fontWeight: 500 }}>
          <Folder size={18} /> {n.folder}
        </div>
      </div>
    );
  };
  return (
    <Shell title="Notes" icon={<StickyNote size={34} />} right={<Pill dark>+ New Note</Pill>}>
      <div style={{ display: 'flex', gap: 24 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 24 }}>{colA.map((n, i) => note(n, i * 2))}</div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 24, marginTop: 40 }}>{colB.map((n, i) => note(n, i * 2 + 1))}</div>
      </div>
    </Shell>
  );
};

// ---------------------------------------------------------------- GOALS
const GOALS = [
  { t: 'Run a half marathon', sub: 'Marathon prep · 18 / 25 runs', p: 0.72, color: C.ui.green },
  { t: 'Save $10,000', sub: '$6,400 saved · Dec 31', p: 0.64, color: C.ui.blue },
  { t: 'Read 24 books', sub: '12 finished this year', p: 0.5, color: C.ui.violet },
];
export const GoalsPanel: React.FC<{ f: number }> = ({ f }) => (
  <Shell title="Goals" icon={<Goal size={34} />} right={<Pill>This year</Pill>}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
      {GOALS.map((g, i) => {
        const r = rv(f, i * 2, 8);
        const fill = EASE.out(interpolate(f, [3 + i * 2, 18 + i * 2], [0, 1], cl));
        const R = 66;
        const circ = 2 * Math.PI * R;
        return (
          <div
            key={g.t}
            style={{
              background: '#fff',
              border: '1px solid #e5e7eb',
              borderRadius: 32,
              padding: '30px 36px',
              display: 'flex',
              alignItems: 'center',
              gap: 34,
              opacity: r,
              transform: `translateY(${(1 - r) * 60}px)`,
            }}
          >
            <div style={{ position: 'relative', width: 160, height: 160 }}>
              <svg width={160} height={160} viewBox="0 0 160 160">
                <circle cx={80} cy={80} r={R} stroke="#f3f4f6" strokeWidth={16} fill="none" />
                <circle
                  cx={80}
                  cy={80}
                  r={R}
                  stroke={g.color}
                  strokeWidth={16}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={circ * (1 - g.p * fill)}
                  transform="rotate(-90 80 80)"
                />
              </svg>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, fontWeight: 700, letterSpacing: '-0.03em' }}>
                {Math.round(g.p * 100 * fill)}%
              </div>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-0.02em' }}>{g.t}</div>
              <div style={{ fontSize: 23, color: C.ui.sub, marginTop: 8 }}>{g.sub}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
                {Array.from({ length: 10 }).map((_, k) => (
                  <Check key={k} on={k < Math.round(g.p * 10 * fill) ? 1 : 0} size={26} />
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  </Shell>
);

export const MODULES = [
  { key: 'tasks', label: 'Tasks', Panel: TasksPanel },
  { key: 'projects', label: 'Projects', Panel: ProjectsPanel },
  { key: 'finance', label: 'Finance', Panel: FinancePanel },
  { key: 'notes', label: 'Notes', Panel: NotesPanel },
  { key: 'goals', label: 'Goals', Panel: GoalsPanel },
] as const;
