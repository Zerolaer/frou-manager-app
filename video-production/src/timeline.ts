// Single source of truth for picture timing. 120 BPM -> 1 beat = 15 frames.
// scripts/make-soundtrack.mjs uses the same cues (in seconds).
export const FPS = 30;
export const TOTAL = 450; // exactly 15.000 s

export const S1 = { from: 0, dur: 60 }; //  0.0–2.0  hook
export const S2 = { from: 60, dur: 60 }; // 2.0–4.0  transformation + logo
export const S3 = { from: 120, dur: 90 }; // 4.0–7.0  product reveal
export const S4 = { from: 210, dur: 120 }; // 7.0–11.0 features
export const S5 = { from: 330, dur: 60 }; // 11.0–13.0 big reveal
export const S6 = { from: 390, dur: 60 }; // 13.0–15.0 brand ending

// Feature cuts sit on the 8th-note grid (7.0, 8.0, 8.75, 9.5, 10.25 s)
export const FEATURE_CUTS = [0, 30, 52, 75, 97, 120]; // relative to S4.from
