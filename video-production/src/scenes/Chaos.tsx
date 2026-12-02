// SCENE 01 (0–2s) + first half of SCENE 02 (2.0–2.5s)
// Information overload: fragments of everyday life slam in on 16th notes and
// drift chaotically. At 1.94s everything freezes; from 2.0s it is sucked into
// a single point. Rendered as one component so the freeze/pull is continuous.
import React from 'react';
import { AbsoluteFill, interpolate, random } from 'remotion';
import { AlarmClock, Bell, CalendarDays, CreditCard, Mail, StickyNote } from 'lucide-react';
import { C, EASE, INTER } from '../theme';
import { TaskCardUI } from '../ui/primitives';

const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

type Frag = { kind: string; render: () => React.ReactNode; w: number };

const glass: React.CSSProperties = {
  background: 'rgba(28,28,32,0.92)',
  border: '1px solid rgba(255,255,255,0.10)',
  borderRadius: 26,
  color: '#fff',
  fontFamily: INTER,
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: '22px 28px',
  boxShadow: '0 30px 60px rgba(0,0,0,0.5)',
};
const iconBox = (bg = 'rgba(255,255,255,0.1)'): React.CSSProperties => ({
  width: 56,
  height: 56,
  borderRadius: 16,
  background: bg,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
});
const big = (size: number, color = '#fff'): React.CSSProperties => ({
  fontFamily: INTER,
  fontWeight: 800,
  fontSize: size,
  letterSpacing: '-0.04em',
  color,
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
});

const Notif: React.FC<{ icon: React.ReactNode; title: string; body: string; bg?: string }> = ({ icon, title, body, bg }) => (
  <div style={glass}>
    <div style={iconBox(bg)}>{icon}</div>
    <div>
      <div style={{ fontSize: 26, fontWeight: 700 }}>{title}</div>
      <div style={{ fontSize: 22, opacity: 0.6, marginTop: 2 }}>{body}</div>
    </div>
  </div>
);

const FRAGS: Frag[] = [
  { kind: 'task', w: 420, render: () => <TaskCardUI title="Q4 report — due today" priority="high" tag="Work" scale={1.9} /> },
  { kind: 'notif', w: 520, render: () => <Notif icon={<Bell size={28} />} title="Reminder" body="Dentist · 09:00" /> },
  { kind: 'num', w: 600, render: () => <div style={big(118)}>−$1,240.00</div> },
  { kind: 'notif', w: 520, render: () => <Notif icon={<AlarmClock size={28} />} title="3 overdue tasks" body="Tap to review" bg="#dc2626" /> },
  { kind: 'task', w: 400, render: () => <TaskCardUI title="Call the bank" priority="med" project="Personal" projectColor="#f59e0b" scale={1.9} /> },
  { kind: 'num', w: 360, render: () => <div style={big(150)}>23:59</div> },
  { kind: 'notif', w: 500, render: () => <Notif icon={<CreditCard size={28} />} title="Rent due" body="Nov 25 · $1,200" /> },
  { kind: 'note', w: 430, render: () => (
    <div style={{ ...glass, flexDirection: 'column', alignItems: 'flex-start', background: '#fff', color: '#111827', border: '1px solid #e5e7eb' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 26, fontWeight: 700 }}><StickyNote size={26} /> Ideas</div>
      <div style={{ fontSize: 22, color: '#4b5563', lineHeight: 1.4 }}>Newsletter draft, pitch deck v3,<br/>book flights…</div>
    </div>
  ) },
  { kind: 'num', w: 480, render: () => <div style={big(104, '#4ade80')}>+$3,800</div> },
  { kind: 'notif', w: 460, render: () => <Notif icon={<Mail size={28} />} title="Inbox" body="12 unread" /> },
  { kind: 'task', w: 400, render: () => <TaskCardUI title="Renew passport" priority="low" tag="Admin" scale={1.9} /> },
  { kind: 'word', w: 640, render: () => <div style={{ ...big(120), color: 'transparent', WebkitTextStroke: '2px rgba(255,255,255,0.85)' }}>DEADLINE</div> },
  { kind: 'notif', w: 470, render: () => <Notif icon={<CalendarDays size={28} />} title="Meeting in 5 min" body="Design sync" /> },
  { kind: 'num', w: 330, render: () => <div style={big(130, '#fca5a5')}>−$86</div> },
  { kind: 'task', w: 420, render: () => <TaskCardUI title="Book flights to Lisbon" priority="med" tag="Travel" scale={1.9} /> },
];

// Hand-placed anchors so the chaos has composition (thirds, overlaps, edges).
const ANCHORS = [
  [300, 520], [760, 380], [560, 1430], [300, 1180], [800, 1040], [820, 720], [260, 860], [770, 1560],
  [300, 300], [600, 1700], [180, 1500], [520, 980], [820, 230], [880, 1320], [420, 680],
];

export const APPEAR = FRAGS.map((_, k) => Math.round(2 + k * 3.75)); // 16th notes

export const Chaos: React.FC<{ frame: number }> = ({ frame }) => {
  const FREEZE = 58; // 1.94s — everything stops
  const tm = Math.min(frame, FREEZE);
  const pull = EASE.expoIn(interpolate(frame, [60, 75], [0, 1], cl)); // 2.0 → 2.5s
  const cx = 540;
  const cy = 960;
  // focus pull once the headline lands
  const focus = interpolate(frame, [14, 20], [0, 1], cl);
  // camera: slow push + jolts on each new fragment
  const lastHit = APPEAR.filter((a) => a <= tm).pop() ?? 0;
  const jolt = frame <= FREEZE ? Math.exp(-(tm - lastHit) * 0.6) : 0;
  const camScale = 1 + tm * 0.0016;
  const shakeX = (random(`sx${lastHit}`) - 0.5) * 22 * jolt;
  const shakeY = (random(`sy${lastHit}`) - 0.5) * 22 * jolt;

  return (
    <AbsoluteFill style={{ transform: `translate(${shakeX}px, ${shakeY}px) scale(${camScale})` }}>
      {FRAGS.map((fr, k) => {
        const a = APPEAR[k];
        if (frame < a) return null;
        const age = tm - a;
        const depth = 0.55 + random(`d${k}`) * 0.75; // 0.55..1.3
        const vx = (random(`vx${k}`) - 0.5) * 7 * depth;
        const vy = (random(`vy${k}`) - 0.5) * 7 * depth;
        const rot0 = (random(`r${k}`) - 0.5) * 22;
        const vr = (random(`vr${k}`) - 0.5) * 0.9;
        const pop = EASE.out(interpolate(frame, [a, a + 5], [0, 1], cl));
        let x = ANCHORS[k][0] + vx * age;
        let y = ANCHORS[k][1] + vy * age;
        let s = depth * (1.35 - 0.35 * pop);
        let rot = rot0 + vr * age;
        // suck into the centre
        x = x + (cx - x) * pull;
        y = y + (cy - y) * pull;
        s = s * (1 - pull * 0.97);
        rot = rot * (1 - pull) + pull * 90 * (k % 2 ? 1 : -1);
        const blurDepth = Math.abs(depth - 1) * 7;
        const blur = blurDepth + focus * (3 + (1.3 - depth) * 4) * (1 - pull) + pull * 10;
        const dim = 1 - focus * 0.45;
        const flash = interpolate(frame, [a, a + 2], [1, 0], cl);
        return (
          <div
            key={k}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: fr.w,
              transform: `translate(-50%, -50%) rotate(${rot}deg) scale(${s})`,
              opacity: pop * dim * (1 - pull * 0.3),
              filter: `blur(${blur}px) brightness(${1 + flash * 0.8})`,
              zIndex: Math.round(depth * 100),
            }}
          >
            {fr.render()}
          </div>
        );
      })}
      <Headline frame={frame} pull={pull} />
    </AbsoluteFill>
  );
};

const WORDS: { text: string; at: number; line: number }[] = [
  { text: 'TOO', at: 15, line: 0 },
  { text: 'MUCH', at: 19, line: 0 },
  { text: 'GOING', at: 23, line: 1 },
  { text: 'ON?', at: 27, line: 1 },
];

const Headline: React.FC<{ frame: number; pull: number }> = ({ frame, pull }) => {
  if (frame < 15) return null;
  const lines = [0, 1].map((l) => WORDS.filter((w) => w.line === l));
  return (
    <AbsoluteFill
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 500,
        transform: `scale(${1 - pull * 0.97})`,
        filter: `blur(${pull * 12}px)`,
        opacity: 1 - pull * 0.4,
      }}
    >
      <AbsoluteFill style={{ background: 'radial-gradient(60% 22% at 50% 50%, rgba(5,5,6,0.85), transparent 100%)' }} />
      <div style={{ position: 'relative', textAlign: 'center' }}>
        {lines.map((ws, l) => (
          <div key={l} style={{ display: 'flex', justifyContent: 'center', gap: 34 }}>
            {ws.map((w) => {
              const p = interpolate(frame, [w.at, w.at + 4], [0, 1], cl);
              if (frame < w.at) return <span key={w.text} style={{ ...word, opacity: 0 }}>{w.text}</span>;
              return (
                <span
                  key={w.text}
                  style={{
                    ...word,
                    transform: `scale(${1.45 - 0.45 * EASE.out(p)})`,
                    filter: `blur(${(1 - p) * 10}px)`,
                    opacity: Math.min(1, p * 2),
                  }}
                >
                  {w.text}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const word: React.CSSProperties = {
  display: 'inline-block',
  fontFamily: INTER,
  fontWeight: 900,
  fontSize: 168,
  lineHeight: 0.92,
  letterSpacing: '-0.055em',
  color: C.white,
};
