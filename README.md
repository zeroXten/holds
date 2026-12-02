# Mabu

A gamified trainer for Shaolin isometric stances. Prop your phone up, step back, and the front camera watches your stance. You earn coins while you hold good form, with spoken coaching when your form slips.

- **Camera form checking** runs entirely on the phone with [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker). No video leaves the device. A tracker (`js/tracker.js`) locks on while you're standing clearly in view, then follows you: it undoes left/right swaps and holds back points that jump further than a body could move, which steadies awkward positions like a deep forward fold.
- **Forty-two holds, four levels each,** each tagged **hard** (external strength) or **soft** (internal, qigong-style) and by the body areas it works. From Shaolin training: Horse, Bow, Empty (cat), Crane, Drop, Standing Post, Swallow Balance, Kick Hold, Fist Plank, Iron Bridge and Rest. Soft holds from the Yi Jin Jing and Ba Duan Jin: Wei Tuo Presents the Pestle, Plucking the Stars, Pulling Nine Oxen Tails, Hands to Feet, and Holding Up the Sky, a **flowing** hold where the camera counts slow cycles (hands low → palms overhead → low) instead of timing a still position; cycles that are too quick don't count. Two more flowing holds: the Hindu Push-up (dand, from Indian wrestling: an upside-down V → dive and scoop up) and the Hip Airplane (on one leg, hinged forward, turning the hips open and closed). Grabbing the Jar (zhuā tán) pinches a wide jar or bottle with the fingertips, arm out to the side at shoulder height, filled so the last 10 seconds are hard, for the finger and forearm tendons (the camera checks the arm; the grip is on your honour). Kneeling Sit goes from seiza to kneeling with the toes tucked under, for the knees, ankles and soles of the feet; Ninety-Ninety sits with both knees at 90°, one leg in front and one behind, for hip rotation, with press-and-relax lifts of the back knee from level 3. Back Bend (xià yāo) opens the front of the body, from sphinx and cobra to bridge and wheel. Plus non-Shaolin holds for all-round value, such as Side Plank, Bird Dog, Hollow Hold, Deep Squat and Heel Stand, and the Prone Y (face down, arms lifted in a Y) for the lower trapezius, against rounded shoulders. Each level asks for a harder position as well as a longer time, each target about double the last: level 1 is what a beginner can manage, level 4 nears a master's. After level 4 comes the **mastery test**: level 4's position for a master's time (`masteryTarget`: 10 minutes of full horse, say), on camera with 90+ form. Passing it marks the hold in gold, with a full-screen celebration, and its page then opens on the master's time. Every hold uses the camera.
- **Calm view:** in still holds, once you've held good form for 5 seconds the busy screen fades back. A glowing orb swells to fill an ensō (Zen brush circle, in your sash colour) as you breathe in and shrinks as you breathe out, with rings rippling outwards, at about six breaths a minute (4 s in, 6 s out). The orb turns cool blue for the in-breath and warm amber for the out-breath, and with sounds on a single soft tone marks each turn: higher for in, lower for out, so you can follow it with your eyes closed. Nothing in it counts time. The time stays small at the bottom, and shows large at halfway and for the last 10 seconds. Form slipping, switching sides, pausing or a tap brings the full screen straight back. Spoken coaching carries on throughout. It doesn't apply to flowing holds, and it can be turned off in Settings (`js/calm.js`).
- **Body balance:** the app tracks recent work per body area (fading by half each day). If one area has done most of the work lately, the home screen suggests holds that spare it, and the hold of the day and Shuffle steer away from it. The Progress screen shows the last 7 days by area.
- **Coins:** reaching a target pays the same base at a given level, however long its target: 5, 7, 10 and 14 coins for levels 1–4, × the hold's difficulty rating (`coins` in holds.js: 0.8 for the gentlest holds up to 1.3 for the hardest; Seated Meditation's long sits rise to 3.5×), × form (0.75× at the threshold, 1.25× at perfect form). 80% builds up evenly over the target and 20% is paid on reaching it. Bonus time past the target carries on at the same base rate × 1.5, then × 2 from +50%, then × 3 from double the target. The hold of the day, streak weeks and milestone days multiply it all.
- **Plans (optional):** a new player just starts with the hold of the day; the welcome screen, a dismissible home card (back once after 3 more sessions) and the Plan tab offer a plan. Once you start one, the app is plan-first (Plan is the default tab) until you end it in the builder. Pick minutes a day (5, 10, 15 or 20), a focus (balanced, legs, arms or core) and a length (1, 2, 4 or 6 weeks). Each week follows the focus's pattern of hard days and easy days (a focus gets three hard days a week), and each day is filled from your open holds until it reaches its minutes: a few holds first, then more sets of them, then more holds. Easy days are soft holds at 60% of the minutes; longer plans ease in at the start and off at the end; the last day's main section and holds get a day's rest. The home screen's hero card shows the next hold in today's plan with today's time against the plan's, and after each hold the summary goes straight on to the next. A missed day waits. Finishing a plan pays 10 coins per full day and 5 per part day (`js/plans.js`).
- **Active stretching:** from level 2 of Hands to Feet, Drop Stance and Deep Squat, every 15 seconds (starting 5 seconds in) you're told to press for 5 seconds, tensing the stretched muscles as if to pull out of the stretch, then to relax and sink deeper. It's spoken and shown on screen (`press` in holds.js, `PRESS` in session.js). Strength at the end of your range is what lets your body allow more of it.
- **Hold of the day:** picked from your unlocked holds using the date as the seed, so it's the same all day. It earns 3× coins.
- **Unlocking holds:** Horse Stance, Iron Wings, Fist Plank and Wei Tuo are free. Spend coins to unlock the others; each unlock costs more than the last (20, 30, 45 … coins). Most holds also need a sash, spread from white to black by how hard the hold is (Fingertip Plank needs the black sash). Holds that unlock late start partway up their ladder of positions, so their first level isn't a beginner's version.
- **Streaks:** each streak day adds 5% to your coins (up to +50%), and milestones at 1 week, 2 weeks, 1, 2, ~3, 6 and 12 months pay bonus coins (some with a free streak freeze). Protect a streak with a planned rest day (5 coins, booked ahead), a streak freeze (15, used automatically) or a repair after the fact (40 per missed day).
- **Bets on yourself:** stake coins on a goal (three holds today, ten minutes today, a 90+ form target, bonus time, five days this week, an unbroken week; one bet a day). The bonus time bet pays in steps as you hold past your target, all within one hold and measured against that hold's own target: half again, double, twice over, four times over and win more back. Wins get a full-screen celebration; results are kept in a bet history.
- **Level tests:** take the next level early; pass with 80+ form and it unlocks for free, fail and it costs coins.
- **Your temple:** a pixel-art Shaolin courtyard, drawn entirely in code, across the top of the home screen. It starts bare; buy 15 features (path, bamboo, lanterns, hall, pagoda…) and 6 themes (dawn, day, dusk, autumn, night, snow) that also recolour the app. `node tools/render-temple.mjs <dir>` renders scenes to PNG.
- **Levelling up:** reach a level's target with 70+ average form on 3 different days to unlock the next level.
- **Also:** sash ranks from mastery points (one for each level reached beyond the first on any hold, one more for mastering it), badges in three stages (bronze for getting started, silver for the path, gold for mastery, each celebrated when earned), a training heatmap and personal bests. Plain HTML/CSS/JS with no build step. Installs as an app and works offline.

## Run locally

```bash
python3 tools/serve.py 8765
```

Then open http://localhost:8765. Camera access needs `localhost` or HTTPS.

- `?demo` replaces the camera with a scripted stick figure, so you can try the whole flow on a laptop. `?demo=fast` runs it at 5× speed.
- `npm test` checks that every hold's stick figure passes its own form criteria, that standing upright fails them, and that each level is harder than the one before. It then runs a scripted demo session for every hold and level.

## Versions

The version (semver) lives in `js/version.js`, and is shown at the bottom of Settings, which also checks online for a newer one. Bump it for every release, in `js/version.js`, `sw.js` and `package.json` together; `npm test` checks they match.

## Deploy to GitHub Pages

Push this folder to a GitHub repository, then go to **Settings → Pages → Deploy from a branch → `main` / root**. The site is served at `https://<user>.github.io/<repo>/`.

## Using it

- Put the phone 2–3 m away, around waist height. Each stance tells you whether to face the camera or stand side-on. For the floor holds (Iron Bridge, Fist Plank, Side Plank, Bird Dog, Hollow Hold), turn the phone to landscape and put it low to the ground.
- Wear fitted clothes and use decent light. Baggy trousers hide your knees.
- Progress is stored in your browser. On iPhone, **add the app to your home screen**, otherwise Safari may clear its data after a week without use. You can also export a backup from Settings.

## Changing the holds

Everything lives in `js/holds.js`. Each hold has:

- `levels`: a name, a description and a target time in seconds for each of the four levels
- `masteryTarget`: the mastery test's time (or cycles), in level 4's position
- `figure(level)`: the stick figure, given as joint angles (see `js/figure.js`)
- `criteria(level)`: what the camera checks. Each criterion measures something from the body (a knee angle, the hips' height relative to the knees, torso lean…) and has a `min`/`max` and a `soft` margin over which the score drops from full to zero.

After editing, run `npm test` to confirm the figures still match their criteria.
