# FROVO — 15s Vertical Commercial · Final Storyboard

**Output:** `output/frovo-commercial-15s.mp4` · 1080×1920 · 30 fps · 450 frames · H.264 High / yuv420p (BT.709) · AAC 320k 48 kHz · 15.000 s · −14.6 LUFS, −0.4 dBTP

**Concept:** *Noise → one point → order.* The film starts with the overload of everyday life, pulls all of it into one point, and that point turns out to be FROVO. Every picture cut lands on the beat (120 BPM: 1 beat = 15 frames).

**Look:** deep graphite stage, one soft key light, fine film grain, vignette. The real product UI stays light (as it ships) and floats in the dark like a lit object. Type: Inter (the product typeface), 800–900 weight, tight tracking. No neon and no particles. The only colours are the app's own (priority pills, project dots, finance greens).

| # | Time | Frames | Picture | Sound |
|---|------|--------|---------|-------|
| 01 Hook | 0.0–2.0 | 0–59 | Black. 15 fragments of real life (TaskCards, reminders, overdue alerts, −$1,240.00, 23:59, DEADLINE, notes) slam in on 16th notes at random depths with depth-of-field blur. The camera jolts on each hit and pushes in slowly. **TOO MUCH / GOING ON?** lands word by word from 0.5 s while the background racks out of focus. | Sub heartbeat on every beat, bit-crushed glitch ticks on every fragment, headline impact, dissonant cluster, noise riser. |
| 02 Transformation | 2.0–4.0 | 60–119 | **Freeze at 1.94 s.** Silence. Everything is sucked into one point (2.0–2.5 s). Impact: thin shockwave rings, and the **frovo** wordmark (the app's own SVG paths) rises letter by letter while a light sweep crosses it. Then "TASKS · PROJECTS · FINANCE · NOTES · GOALS". The camera dives through the counter of the first "o", an iris into the product. | Hard cut to silence → reverse suck → big sub-drop impact at 2.5 s, Dm9 pad, bell shimmer, short riser. |
| 03 Product reveal | 4.0–7.0 | 120–209 | The iris opens on the "Completed" widget. The camera pulls back and tilts the real Home dashboard (sidebar, Overview, 7 bento widgets) into a floating 3D slab. Widgets land on 8th notes, counters roll, the productivity ring fills, Today's tasks tick off one by one. On the 6.0 s downbeat it cuts to a low, close angle on Productivity, Today and Monthly budget, then whips out. | **Drop:** four-on-the-floor, side-chained bass, claps, 16th hats, UI blips on each widget. |
| 04 Features | 7.0–11.0 | 210–329 | Five modules cut on the 8th-note grid (30/22/23/22/23 frames, so the montage speeds up): **01 Tasks**: "Plan your week." (week board, a card is dragged from Wed to Thu). **02 Projects**: "Run every project." (project list + Gantt bars). **03 Finance**: "Own your money." (balance counts to +$12,480, annual bars, category × month grid). **04 Notes**: "Capture every idea." (pinned notes cascade). **05 Goals**: "Reach your goals." (progress rings fill). Each cut uses a different move (depth punch, vertical push, 3D flip, whip), and a giant graphite word sits behind each module. | Whoosh + snare + rising bell on every cut, a 16th arpeggio drives it, a break and a riser into 11 s. |
| 05 Big reveal | 11.0–13.0 | 330–389 | **ONE PLACE. / EVERYTHING / IN CONTROL.** The dashboard and all five modules orbit the FROVO app icon in 3D. Connection lines draw from the icon to each module, with data pulses running along them. In the last 8 frames everything collapses into the icon. | Impact at 11.0 s, full groove returns, reverse suck into 13 s. |
| 06 Brand ending | 13.0–15.0 | 390–449 | Signature hit with a shockwave. The app icon springs up to the final position, the wordmark rises, then **GET YOUR LIFE IN ORDER.** (13.6 s). A light sweep crosses the icon. The final frame is clean and holds. | Final impact + Dm(add9) chord + bell. The tail decays to silence by 14.95 s. |

## Production notes
- **Real product:** UI is recreated in `src/ui/` from the app's own components and tokens (BentoCard `#E9F2F6` borders, `WidgetHeader`, `TaskCard` priority colours from `lib/taskHelpers`, sidebar nav from `Sidebar.tsx`). The logo and icon paths are copied verbatim from `FrovoLogoMark.tsx` and `public/favicon.svg`. Nothing in the app was modified.
- **Goals:** the app has a Goals nav entry but no shipped Goals screen yet. The Goals panel is designed in the app's existing card and progress language and should be checked against the final product.
- **Music:** `scripts/make-soundtrack.mjs` synthesises the entire track from oscillators and noise (kick, bass, pads, hats, claps, impacts, risers, whooshes, bells, Schroeder reverb). It contains no samples or third-party audio, so it is fully original and has no licensing restrictions.
- **Safe areas:** headlines sit between y≈236 and y≈640, and the end card between y≈680 and y≈1240. Both stay clear of the Reels/TikTok top bar and bottom caption/button zone.

## Rebuild
```
cd video-production
npm install
npm run build        # audio → Remotion render → final H.264 encode
npm run studio       # interactive editing in Remotion Studio
```
