// Every hold's own stick figure should pass its criteria, and standing upright
// should not. Run: node tests/scoring.test.mjs
import { HOLDS, HOLD_GROUPS } from '../js/holds.js';
import { syntheticLandmarks, standing } from '../js/figure.js';
import { makeBody, scorePose, SwayMeter, viewing, visible, missingParts, missingText, edgeParts } from '../js/scoring.js';
import { requiredFor } from '../js/holds.js';

let failures = 0;
const W = 720, H = 1280;
const score = (hold, level, spec, noise = 0) => scorePose(hold, level, makeBody(syntheticLandmarks(spec, { width: W, height: H, noise }), W, H, viewing(hold, level)));

for (const hold of HOLDS.filter(h => h.camera)) {
  for (let level = 1; level <= 4; level++) {
    const r = score(hold, level, hold.figure(level));
    const noisy = score(hold, level, hold.figure(level), 0.004);
    const stand = score(hold, level, standing(hold.view));
    // Standing Meditation's position is simply standing: only its stillness is judged.
    const ok = r.score >= 90 && noisy.score >= 75 && (stand.score < 50 || hold.id === 'wuji');
    if (!ok) failures++;
    const weak = r.results.filter(x => x.s < 1).map(x => `${x.id}=${x.value.toFixed(2)}`).join(' ');
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${hold.id} L${level}: figure ${r.score} noisy ${noisy.score} standing ${stand.score} ${weak}`);
  }
  // A deeper level's figure should also pass easier levels (some holds' levels change the position, e.g. knees to straight legs, rather than deepening it).
  // (Bear Crawl's last level reaches one arm and leg, which its even levels don't expect.
  // Heel Stand leans back on a wall, then stands free; Iron Bridge now starts at the
  // straight-armed reverse plank; Back Bend turns from face down to face up; Kneeling Sit
  // tucks the toes under; Empty Stance starts with both feet side by side.)
  if (['prone', 'post', 'plank', 'bear', 'squat', 'sideplank', 'hollow', 'weituo', 'stars', 'sky', 'toes', 'heel', 'bridge', 'backbend', 'kneel', 'cat'].includes(hold.id)) continue;
  const r = score(hold, 1, hold.figure(4));
  if (r.score < 90) { failures++; console.log(`FAIL ${hold.id}: L4 figure scores ${r.score} at L1`); }
}
// Levels must actually get harder: an easier level's pose shouldn't pass the next level.
// (Horse Stance is left out: its depth limits allow for the camera reading real stances
// high, so the stick figures, drawn at the exact described depths, overlap the next level.
// Its limits still fall level by level; see below.)
for (const id of ['bow', 'oxen', 'cat', 'crane', 'drop', 'swallow', 'kick', 'sideplank', 'hollow', 'squat', 'feet', 'nordic', 'backbend']) {
  const hold = HOLDS.find(h => h.id === id);
  // (A hold that starts partway up its ladder holds the top position longer at level 4, as
  // does Deep Squat: its last level is the prayer squat, held much longer.)
  for (let level = 1; level < (hold.startAt || id === 'squat' ? 3 : 4); level++) {
    const r = score(hold, level + 1, hold.figure(level));
    const ok = r.score < 90;
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}: L${level} pose at L${level + 1} scores ${r.score}`);
  }
}

// Empty Stance's back knee points out over its turned-out foot, partly towards the camera,
// so seen flat it looks straighter than it is. Turned 45°, each level's pose should still
// pass; and a straight back leg mustn't be read as bent (below 55, under the lowest score
// that starts a hold). (Level 1, the ankle bend, is on both feet, toes forward.)
{
  const hold = HOLDS.find(h => h.id === 'cat');
  const turn = (lm, phi) => lm.map((p, i) => ([26, 28, 30, 32].includes(i) ? { ...p, x: lm[24].x + (p.x - lm[24].x) * Math.cos(phi * Math.PI / 180) } : p));
  for (let level = 2; level <= 4; level++) {
    let sum = 0;
    for (let i = 0; i < 60; i++) sum += scorePose(hold, level, makeBody(turn(syntheticLandmarks(hold.figure(level), { width: W, height: H, noise: 0.004 }), 45), W, H, viewing(hold, level))).score;
    const ok = sum / 60 >= 80;
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} cat L${level} with the back knee turned 45°: ${Math.round(sum / 60)}`);
  }
  const straight = { view: 'side', torso: 180, legs: { R: [0, 0], L: [25, 15] }, arms: { L: [60, 120], R: [35, 150] } };
  let worst = 0;
  for (let i = 0; i < 50; i++) worst = Math.max(worst, score(hold, 2, straight, 0.004).score);
  const ok = worst < 55;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} cat with a straight back leg at L2: at most ${worst}`);
}

// Sitting cross-legged mustn't pass as Ninety-Ninety (below 55, the lowest score that
// starts a hold); and kneeling on a cushion mustn't pass as full seiza.
{
  const ninety = HOLDS.find(h => h.id === 'ninety'), cross = HOLDS.find(h => h.id === 'zuochan');
  for (let level = 1; level <= 4; level++) {
    const r = score(ninety, level, cross.figure(1));
    const ok = r.score < 55;
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} cross-legged as ninety L${level} scores ${r.score}`);
  }
  const kneel = HOLDS.find(h => h.id === 'kneel');
  const r = score(kneel, 2, kneel.figure(1));
  const ok = r.score < 90;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} cushioned kneel as seiza scores ${r.score}`);
}

// The arm holds look alike to the camera in places; each one's pose must fail the others.
for (const [a, b] of [['tray', 'claws'], ['claws', 'tray'], ['wings', 'palms'], ['palms', 'wings'], ['wings', 'drawbow'], ['drawbow', 'wings']]) {
  const ha = HOLDS.find(h => h.id === a), hb = HOLDS.find(h => h.id === b);
  const r = score(hb, 1, ha.figure(1));
  const ok = r.score < 50;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${a} pose as ${b} scores ${r.score}`);
}

// The two planks look alike from the side; each one's pose must fail the other.
// (Below 55, the lowest score that starts a hold.)
for (const [a, b] of [['plank', 'forearm'], ['forearm', 'plank']]) {
  const ha = HOLDS.find(h => h.id === a), hb = HOLDS.find(h => h.id === b);
  const r = score(hb, 2, ha.figure(2));
  const ok = r.score < 55;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${a} pose as ${b} scores ${r.score}`);
}

// Side-on, the camera guesses the hidden far arm, often confidently. For holds where both
// sides match, the near side stands in for it, so a wrong guess doesn't spoil the score.
{
  const hold = HOLDS.find(h => h.id === 'plank');
  const lm = syntheticLandmarks(hold.figure(2), { width: W, height: H });
  // The near side (left) sits closer to the camera; the far elbow and wrist are guessed bent.
  lm.forEach((p, i) => { if (i >= 11) p.z = i % 2 ? -0.05 : 0.05; });
  lm[14] = { ...lm[14], x: lm[14].x + 0.07 };
  const near = scorePose(hold, 2, makeBody(lm, W, H, viewing(hold, 2))).score;
  const raw = scorePose(hold, 2, makeBody(lm, W, H)).score;
  const ok = near >= 90 && raw < 75;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} plank with the far arm guessed wrong: ${near} (was ${raw})`);
}

// Hand-height cues point the right way: hands too high are told to come down.
{
  const post = HOLDS.find(h => h.id === 'post');
  const high = score(post, 1, post.figure(2)).results.find(r => r.id === 'hands');
  const low = score(post, 2, post.figure(1)).results.find(r => r.id === 'hands');
  const ok = /Lower/.test(high.cue ?? '') && /Raise/.test(low.cue ?? '');
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} standing post hand cues: too high "${high.cue}", too low "${low.cue}"`);
}

// Every hold appears in exactly one home screen group.
{
  const grouped = HOLD_GROUPS.flatMap(g => g.ids);
  const ok = grouped.length === HOLDS.length && HOLDS.every(h => grouped.includes(h.id));
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} hold groups cover every hold once`);
}

// Sway: tracking jitter on a still body reads well inside the stillest limit; a gentle
// sway of about 3% of the picture each way doesn't.
{
  const wuji = HOLDS.find(h => h.id === 'wuji');
  const limit = wuji.criteria(4).find(c => c.id === 'still').max;
  const sway = wobble => {
    const m = new SwayMeter();
    let v = 0;
    for (let i = 0; i < 120; i++) {
      const dx = wobble * Math.sin(i / 30 * Math.PI);  // one sway every 2s at 30 fps
      const lm = syntheticLandmarks(wuji.figure(1), { width: W, height: H, noise: 0.002 }).map(p => ({ ...p, x: p.x + dx }));
      v = m.update(makeBody(lm, W, H), 1 / 30);
    }
    return v;
  };
  const still = sway(0), wobbly = sway(0.03);
  const ok = still < limit * 0.5 && wobbly > limit;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} sway: still ${still.toFixed(3)}, swaying ${wobbly.toFixed(3)} (stillest limit ${limit})`);
  // One hand fidgeting (the rest still) counts in full rather than being averaged away.
  const easiest = wuji.criteria(1).find(c => c.id === 'still').max;
  const m = new SwayMeter();
  let fidget = 0;
  for (let i = 0; i < 90; i++) {
    const lm = syntheticLandmarks(wuji.figure(1), { width: W, height: H, noise: 0.002 }).map((p, k) => ([15, 17, 19, 21].includes(k) ? { ...p, x: p.x + 0.02 * Math.sin(i / 15 * Math.PI) } : p));
    fidget = m.update(makeBody(lm, W, H), 1 / 30);
  }
  const fok = fidget > easiest * 1.5;  // a ±3 cm fidget, once a second
  if (!fok) failures++;
  console.log(`${fok ? 'ok  ' : 'FAIL'} sway: one hand fidgeting ${fidget.toFixed(3)} (easiest limit ${easiest})`);
}

// Reverse Nordic: leaning back by bending at the hips (thighs upright, torso tipped back)
// is the classic cheat, and must fail even though the shoulders are just as far back.
{
  const hold = HOLDS.find(h => h.id === 'nordic');
  const spec = hold.figure(3);
  const cheat = { ...spec, legs: { L: [0, -90], R: [0, -90] }, torso: 180 + 50, head: 180 + 50 };
  const r = score(hold, 3, cheat);
  const line = r.results.find(x => x.id === 'line');
  const ok = r.score < 50 && line.s < 0.5;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} nordic: bending at the hips scores ${r.score} (hip line ${Math.round(line.value)}°)`);
}

// Fingertip Plank: the same plank on flat palms (wrists on the floor) must fail.
{
  const hold = HOLDS.find(h => h.id === 'fingertips');
  const palms = { ...hold.figure(2), hands: { L: 85, R: 87 } };  // hands flat forward from the wrist
  const r = score(hold, 2, palms);
  const ok = r.score < 50;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} fingertips: flat palms score ${r.score}`);
}

// Horse Stance: each level asks for more depth than the last, and standing up straight
// fails even level 1.
{
  const hold = HOLDS.find(h => h.id === 'horse');
  const limits = [1, 2, 3, 4].map(l => hold.criteria(l).find(c => c.id === 'depth').max);
  const falling = limits.every((m, i) => i === 0 || m < limits[i - 1]);
  const stand = score(hold, 1, standing('front'));
  const ok = falling && stand.score < 50;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} horse: depth limits ${limits.join(' > ')}, standing scores ${stand.score}`);
}

// A sagging iron bridge (hips dropped ~15°) should fail.
{
  const hold = HOLDS.find(h => h.id === 'bridge');
  const spec = hold.figure(4);
  const sag = { ...spec, torso: spec.torso - 15, legs: { L: [spec.legs.L[0] + 15, spec.legs.L[1] + 15], R: [spec.legs.R[0] + 15, spec.legs.R[1] + 15] } };
  const r = score(hold, 4, sag);
  const cue = r.results.find(x => x.id === 'line').cue;
  const ok = r.score < 50 && cue === 'Lift your hips';
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} bridge: sagging scores ${r.score}, cue "${cue}"`);
}

// Holding Up the Sky's start position with realistic hands: fingers linked in front of
// the belly leave the wrists a good way apart (here 0.5 shoulder widths), which must pass;
// arms hanging at the sides must not.
{
  const hold = HOLDS.find(h => h.id === 'sky');
  const low = { criteria: hold.flow.low, sides: false };
  const lm = syntheticLandmarks(hold.flow.lowFigure(1), { width: W, height: H });
  const sw = Math.abs(lm[11].x - lm[12].x), cx = (lm[11].x + lm[12].x) / 2;
  const spread = (k) => lm.map((p, i) => ([15, 17, 19, 21].includes(i) ? { ...p, x: cx + sw * k / 2 } : [16, 18, 20, 22].includes(i) ? { ...p, x: cx - sw * k / 2 } : p));
  const linked = scorePose(low, 1, makeBody(spread(0.5), W, H)).score;
  const apart = scorePose(low, 1, makeBody(spread(0.7), W, H)).score;
  const hanging = scorePose(low, 1, makeBody(syntheticLandmarks(standing('front'), { width: W, height: H }), W, H)).score;
  // Overhead: arms straight up at shoulder width (the natural push) must pass.
  const highLm = syntheticLandmarks(hold.figure(1), { width: W, height: H });
  const hsw = Math.abs(highLm[11].x - highLm[12].x), hcx = (highLm[11].x + highLm[12].x) / 2;
  const up = highLm.map((p, i) => ([15, 17, 19, 21].includes(i) ? { ...p, x: hcx + hsw / 2 } : [16, 18, 20, 22].includes(i) ? { ...p, x: hcx - hsw / 2 } : p));
  const overhead = scorePose({ criteria: hold.criteria, sides: false }, 1, makeBody(up, W, H)).score;
  console.log(`     sky overhead with hands shoulder-width apart: ${overhead}`);
  const ok = linked >= 85 && apart >= 70 && hanging < 50 && overhead >= 85;
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} sky start position: wrists 0.5 apart ${linked}, 0.7 apart ${apart}, arms hanging ${hanging}`);
}

// When the camera loses you, say which part and why. A side-on plank with the
// shoulders pushed off the top of the picture, then with the feet unclear.
{
  const plank = HOLDS.find(h => h.id === 'plank'), req = requiredFor(plank, 2), view = viewing(plank, 2);
  const lm = syntheticLandmarks(plank.figure(2), { width: 1280, height: 960 });
  const offTop = lm.map((p, i) => ([11, 12].includes(i) ? { ...p, y: -0.05 } : p));
  const a = missingParts(offTop, req, view), ta = missingText(a);
  const unclear = lm.map((p, i) => ([27, 28].includes(i) ? { ...p, visibility: 0.2 } : p));
  const b = missingParts(unclear, req, view), tb = missingText(b);
  const nearTop = lm.map((p, i) => ([0, 11, 12].includes(i) ? { ...p, y: 0.05 } : p));
  const lost = missingText({ parts: edgeParts(nearTop, [11, 12]), edge: true, lost: true });
  console.log(`     near the edge: [${edgeParts(nearTop, [11, 12])}] then "${lost}"`);
  const ok = edgeParts(lm, [11, 12]).length === 0 && edgeParts(nearTop, [11, 12]).join() === 'head,shoulders'
    && visible(lm, req, view) && !visible(offTop, req, view) && a.edge && a.parts.join() === 'shoulders'
    && !b.edge && b.parts.join() === 'feet' && missingText(null).startsWith('Can’t see you');
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} missing parts: "${ta}" / "${tb}"`);
}

// Deep Squat: flat feet turned out look a little heel-up from the side (the near toes are
// lower in the picture), which is fine; heels well off the floor still aren't.
{
  const hold = HOLDS.find(h => h.id === 'squat');
  for (let level = 1; level <= 4; level++) {
    const heels = k => {
      const lm = syntheticLandmarks(hold.figure(level), { width: W, height: H, noise: 0 });
      const shin = Math.hypot((lm[25].x - lm[27].x) * W, (lm[25].y - lm[27].y) * H) / H;
      for (const [heel, toe] of [[29, 31], [30, 32]]) lm[toe] = { ...lm[toe], y: lm[heel].y + k * shin };
      return scorePose(hold, level, makeBody(lm, W, H, viewing(hold, level))).results.find(x => x.id === 'heels');
    };
    const out = heels(0.22), up = heels(0.45);
    const ok = out.s === 1 && !out.cue && up.s < 0.1 && !!up.cue;
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} squat L${level} heels: turned out ${out.s.toFixed(2)}, lifted ${up.s.toFixed(2)}`);
  }
}

console.log(failures ? `${failures} failure(s)` : 'all passed');
process.exit(failures ? 1 : 0);
