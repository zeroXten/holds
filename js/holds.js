// The holds. Each has four levels (a position and a target time), a stick figure
// per level, and the criteria the camera uses to judge form.
//
// `areas` says what a hold works, as weights that add up to 1 (for the Progress
// screen's week by body area). `style` is 'hard' (external strength) or 'soft'
// (internal: qigong-style standing work).
// `video` is a YouTube search for demonstrations of the stance. Whether the phone is
// better on its side is worked out from each level's figure (see prefersLandscape).
//
// `sash`: the sash needed before the hold can be unlocked (as well as its coins). Holds
// are spread from white to black by how hard they are, and the later a hold unlocks,
// the harder its first level (see startAt).
//
// Criteria: value(body, side) → number, judged against min and/or max with a
// `soft` margin over which the score falls from 1 to 0. For one-sided holds
// `side.main` is the working leg and `side.other` the second leg.

import { kneeDrop, lean, dist, mid, angleAt } from './scoring.js';
import { legReaching, buildJoints, SEG } from './figure.js';

const SEG_THIGH = SEG.thigh, SEG_SHIN = SEG.shin;

const HIPS_SHOULDERS = [11, 12, 23, 24];

const upright = (max, cue = 'Chest up, back straight', soft = 15) => ({
  id: 'upright', label: 'Upright back', cue, value: b => b.torsoLean, max, soft, joints: HIPS_SHOULDERS,
});

const armsAtShoulders = cue => [
  {
    id: 'armHeight', label: 'Arms at shoulder height', cue,
    value: b => Math.max(Math.abs(b.arms.L.c.y - b.ls.y), Math.abs(b.arms.R.c.y - b.rs.y)) / b.torsoLen,
    max: 0.22, soft: 0.3, joints: [11, 12, 13, 14, 15, 16],
  },
  {
    id: 'armStraight', label: 'Straight arms', cue: 'Straighten your arms',
    value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 150, soft: 35, joints: [11, 12, 13, 14, 15, 16],
  },
];

// Signed distance of the hips from the straight line shoulders→`end`, as a
// fraction of that line's length. Positive = hips sagging below the line.
const hipSag = (b, end) => {
  const dx = end.x - b.sh.x, dy = end.y - b.sh.y, len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len, ny = dx / len;
  if (ny < 0) { nx = -nx; ny = -ny; }
  return ((b.hip.x - b.sh.x) * nx + (b.hip.y - b.sh.y) * ny) / len;
};
// Angle of the line a→b above or below horizontal, in degrees.
const tilt = (a, b) => Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 180 / Math.PI;
const kneesMid = b => mid(b.legs.L.b, b.legs.R.b);
const anklesMid = b => mid(b.la, b.ra);
const DEG = Math.PI / 180;

// How far the hand furthest from the middle of the body is from it, in shoulder widths.
// "Hands together in front of you" for the camera: about 0.1–0.35 with fingers linked
// or palms pressed, about 0.65 or more with the arms hanging at your sides.
// In balance and stillness holds every check but stillness is a gate (see scorePose).
const gates = list => list.map(c => (c.id === 'still' ? c : { ...c, gate: true }));

// Standing qigong: feet about hip width, legs long (the knees can stay soft).
const qigongLegs = () => [
  {
    id: 'feet', label: 'Feet hip width', joints: [27, 28],
    cue: { low: 'Step your feet a little wider, hip width', high: 'Bring your feet in to hip width' },
    value: b => dist(b.la, b.ra) / b.shoulderW, min: 0.45, max: 1.4, soft: 0.35,
  },
  {
    id: 'legs', label: 'Legs long', cue: 'Stand up tall on long legs', joints: [23, 24, 25, 26, 27, 28],
    value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 155, soft: 25,
  },
];

const handsOffCentre = b => Math.max(Math.abs(b.arms.L.c.x - b.sh.x), Math.abs(b.arms.R.c.x - b.sh.x)) / b.shoulderW;

// Hip Airplane. Side-on, a turned-open body shows its far hip and shoulder above the
// near ones: how far apart they are, in torso lengths (~0 facing the floor).
const hipsOpen = b => (Math.abs(b.ls.y - b.rs.y) + Math.abs(b.lh.y - b.rh.y)) / 2 / b.torsoLen;
// The hinge, in either position: tipped forward on a straight standing leg (the one with
// the lower foot), the other leg reaching back.
const airplaneHinge = level => {
  const legs = b => (b.legs.L.c.y > b.legs.R.c.y ? [b.legs.L, b.legs.R] : [b.legs.R, b.legs.L]);
  const tip = by(level, [40, 55, 70, 75]);
  return [
    {
      id: 'tip', label: 'Hinged forward', cue: 'Hinge further forward', weight: 1.5, joints: HIPS_SHOULDERS,
      value: b => b.torsoLean, min: tip, soft: 20,
    },
    {
      id: 'leg', label: 'Back leg reaching', cue: 'Reach your back leg higher behind you', joints: [23, 24, 25, 26, 27, 28],
      value: b => lean(legs(b)[1].a, legs(b)[1].c), min: tip - 5, soft: 20,
    },
    {
      id: 'stand', label: 'Standing leg long', cue: 'Lengthen your standing leg', joints: [23, 24, 25, 26, 27, 28],
      value: b => legs(b)[0].angle, min: 150, soft: 25,
    },
  ];
};
const airplaneFigure = (level, turn) => {
  const tip = by(level, [45, 60, 75, 80]);
  return { view: 'side', torso: 180 - tip, turn, legs: { L: [-tip, -tip], R: [0, 0] }, arms: { L: [0, 0], R: [2, 2] } };
};

// Holds that unlock at a high sash start partway up their ladder of positions: by then
// you're strong enough that the easiest lead-in (kneeling, a half-depth version) is a
// waste of a level. `criteria` and `figure` are written for the whole ladder of four
// positions; with startAt(2, …), level 1 is the second position, level 3 the top one,
// and level 4 holds the top position for longer.
const startAt = (from, hold) => {
  const position = level => Math.min(level + from - 1, 4);
  return { ...hold, startAt: from, criteria: level => hold.criteria(position(level)), figure: level => hold.figure(position(level)) };
};

// The bend of a knee that may point partly towards the camera (Empty Stance's back knee
// turns out with its foot). Seen flat, a turned leg's sideways bend shrinks and the knee
// looks straighter than it is, but how far the knee drops below the hip, and the ankle
// below the knee, doesn't change. So the bend is also worked out from those drops and the
// thigh and shin lengths (the longest seen of either leg, as turning only shortens them),
// and the more bent of the two readings counts. Near straight, small jitter in the drops
// looks like a lot of bend, so this only helps a knee the camera already sees bending
// (under `from`), by at most `most` degrees, and `margin` keeps it on the cautious side.
const turnedKnee = (main, other, { from = 165, most = 20, margin = 8 } = {}) => {
  if (main.angle > from) return main.angle;
  const tilt = (drop, len) => Math.acos(Math.max(-1, Math.min(1, drop / (len || 1)))) / DEG;
  const thigh = tilt(main.b.y - main.a.y, Math.max(main.upperLen, other.upperLen));
  const shin = tilt(main.c.y - main.b.y, Math.max(main.lowerLen, other.lowerLen));
  return Math.max(Math.min(main.angle, 180 - thigh - shin + margin), main.angle - most);
};

const chambered = { L: [25, -10], R: [-25, 10] };
const by = (level, values) => values[level - 1];
const lerp4 = (level, a, b) => a + (b - a) * (level - 1) / 3;

export const HOLDS = [
  {
    id: 'horse', name: 'Horse Stance', native: 'Mǎ Bù', view: 'front', sides: false, camera: true,
    areas: { legs: 1 }, style: 'hard', coins: 1.1,
    video: 'ma bu horse stance kung fu tutorial',
    about: 'The foundation stance. Builds leg strength, a stable root and patience.',
    masteryTarget: 600,
    levels: [
      { name: 'High horse', target: 30, desc: 'Feet about twice shoulder width, toes forward or turned out slightly, knees pointing the same way as your toes. Fists at your hips. Sink until your thighs slope about 45° down from level.' },
      { name: 'Mid horse', target: 60, desc: 'Sink lower: thighs about 30° from level. Knees pushed out over your toes.' },
      { name: 'Low horse', target: 120, desc: 'Thighs within about 15° of level. Back upright, chest open.' },
      { name: 'Full horse', target: 300, desc: 'Thighs level with the floor, fists at your hips. Back upright, knees pushed out, breathing slowly. Stay down to the end.' },
    ],
    criteria: level => [
      {
        // kneeDrop is ~0.71 with thighs 45° below level, 0.5 at 30°, 0.26 at 15°, 0 level.
        // The camera reads a real stance higher than it is, and more so the deeper you go:
        // knees pushed forward over the toes are nearer the camera (so look lower), and
        // leaning forward or back tips the pelvis and moves the hip points. So each limit
        // allows a margin past the described depth, growing with the level (thighs level
        // can read as ~0.3–0.4).
        id: 'depth', label: 'Depth', cue: 'Sink lower', weight: 2, joints: [23, 24, 25, 26],
        // (Standing up straight reads ~1.0, so level 1's margin stops short of it.)
        value: b => Math.max(kneeDrop(b.legs.L), kneeDrop(b.legs.R)), max: by(level, [0.88, 0.75, 0.58, 0.42]), soft: by(level, [0.12, 0.2, 0.2, 0.2]),
      },
      {
        id: 'even', label: 'Even weight', cue: 'Even out your weight', joints: [23, 24, 25, 26],
        value: b => Math.abs(kneeDrop(b.legs.L) - kneeDrop(b.legs.R)), max: 0.18, soft: 0.25,
      },
      upright(12),
      {
        id: 'width', label: 'Wide stance', cue: 'Widen your stance', joints: [27, 28],
        value: b => dist(b.la, b.ra) / b.shoulderW, min: 1.8, soft: 0.7,
      },
      {
        id: 'knees', label: 'Knees out', cue: 'Push your knees out', joints: [25, 26],
        value: b => Math.abs(b.legs.L.b.x - b.legs.R.b.x) / (Math.abs(b.la.x - b.ra.x) || 1), min: 0.8, soft: 0.25,
      },
    ],
    figure: level => {
      const thigh = lerp4(level, 45, 90), shin = lerp4(level, 8, 4);  // thighs 45°, 30°, 15° below level, then level
      return { view: 'front', torso: 180, legs: { L: [thigh, shin], R: [-thigh, -shin] }, arms: chambered };
    },
  },

  {
    id: 'bow', name: 'Bow Stance', native: 'Gōng Bù', view: 'side', sides: true, camera: true,
    areas: { legs: 1 }, style: 'hard',
    hint: 'Stand side-on to the phone',
    video: 'gong bu bow stance kung fu tutorial',
    about: 'A long forward stance: front leg bent like a bow, back leg straight like the arrow.',
    masteryTarget: 600,
    levels: [
      { name: 'Short bow', target: 60, desc: 'Long step forward, front toes pointing ahead, back foot turned out about 45°. Bend the front knee, keep the back leg straight and both heels down. Then switch legs.' },
      { name: 'Bow', target: 120, desc: 'Lower: front knee over the ankle, back leg locked straight. Press the back heel into the floor: you should feel it along the back of the calf.' },
      { name: 'Deep bow', target: 240, desc: 'Front thigh nearly level. Hips square, back upright.' },
      { name: 'Pushing bow', target: 360, desc: 'Front thigh level. Arms straight in front at shoulder height, palms pushing.' },
    ],
    criteria: level => [
      {
        id: 'front', label: 'Front knee bend', cue: 'Bend your front knee more', weight: 2,
        joints: s => s.main.idx, value: (b, s) => s.main.angle, max: by(level, [135, 120, 105, 95]), soft: 25,
      },
      {
        id: 'back', label: 'Straight back leg', cue: 'Straighten your back leg',
        joints: s => s.other.idx, value: (b, s) => s.other.angle, min: 160, soft: 25,
      },
      {
        id: 'shin', label: 'Knee over ankle', cue: 'Keep your front knee over the ankle',
        joints: s => s.main.idx.slice(1), value: (b, s) => lean(s.main.b, s.main.c), max: 15, soft: 15,
      },
      upright(15),
      {
        id: 'stride', label: 'Long stance', cue: 'Lengthen your stance', joints: [27, 28],
        value: (b, s) => Math.abs(s.main.c.x - s.other.c.x) / s.other.len, min: 0.75, soft: 0.35,
      },
      ...(level === 4 ? armsAtShoulders({ low: 'Push your palms forward at shoulder height', high: 'Lower your arms to shoulder height' }) : []),
    ],
    figure: level => {
      const thigh = by(level, [50, 65, 80, 90]);
      const h = 22 * Math.cos(thigh * Math.PI / 180) + 22;
      const back = -Math.acos(h / 44) * 180 / Math.PI;
      return {
        view: 'side', torso: 180,
        legs: { L: [thigh, 0], R: [back, back] },
        arms: level === 4 ? { L: [90, 90], R: [88, 88] } : { L: [-25, 80], R: [-22, 82] },
      };
    },
  },

  {
    id: 'cat', name: 'Empty Stance', native: 'Xū Bù', view: 'side', sides: true, bothLegs: [1], camera: true,
    areas: { legs: 0.7, balance: 0.3 }, style: 'hard',
    video: 'xu bu empty stance cat stance kung fu tutorial',
    hint: 'Stand side-on to the phone, front foot pointing across it',
    about: 'Also called cat stance. Nearly all your weight sits on the back leg; the front foot rests lightly. Unlike horse stance, the depth comes from the back ankle: with your hips over the back heel, the only way down is for that shin to tip forward over the foot. So the first level builds that ankle bend on both feet, before any weight goes onto one leg. If the back knee won’t go forward, don’t force it by pushing your hips back (that’s when your back starts to stick out): take a little less depth, and go back to the ankle bend. The camera allows for the back knee pointing partly towards it.',
    masteryTarget: 360,
    levels: [
      { name: 'Ankle bend', target: 60, desc: 'Feet flat and side by side, hip width, toes forward. Keeping your back upright and your heels heavy on the floor, let your knees sink forward and down over your toes. Your hips stay over your feet rather than sitting back: you should feel it low in the calves and the Achilles.' },
      { name: 'High cat', target: 60, desc: 'Almost all your weight on the back leg: knee bent, foot flat and turned out about 45°, and the knee pointing the same way as those toes, not straight ahead. Front foot forward with just the toes resting lightly, knee slightly bent. Hips square. Then switch legs.' },
      { name: 'Cat', target: 120, desc: 'Sit lower on the back leg: sit down, not back, as if onto a high stool right under you, tailbone tucked. Let the back knee travel forward and out over its toes, heel heavy, as in the ankle bend. If your back starts to stick out, slide the front foot a little further forward rather than forcing the knee. Front foot light enough to lift at any moment.' },
      { name: 'Low cat', target: 240, desc: 'Back thigh sinking towards level. Hips over the back heel, which stays heavy on the floor while the knee travels forward over the toes: a stretch for the Achilles.' },
    ],
    criteria: level => {
      if (level === 1) {
        const raise = f => (f.toe.y - f.heel.y) / (dist(f.heel, f.toe) || 1);  // ~0 flat, positive with the heel up
        return [
          {
            id: 'bend', label: 'Knees forward', cue: 'Let your knees sink forward over your toes', weight: 2, joints: [25, 26, 27, 28],
            value: b => Math.max(b.legs.L.angle, b.legs.R.angle), max: 140, soft: 20,
          },
          {
            id: 'heels', label: 'Heels down', cue: 'Keep your heels on the floor', joints: [27, 28, 29, 30, 31, 32],
            value: b => Math.max(raise(b.feet.L), raise(b.feet.R)), max: 0.15, soft: 0.2,
          },
          {
            id: 'over', label: 'Hips over feet', cue: 'Keep your hips over your feet: knees forward, not hips back', joints: [23, 24, 27, 28],
            value: b => Math.abs(b.hip.x - anklesMid(b).x) / ((b.legs.L.len + b.legs.R.len) / 2), max: 0.15, soft: 0.2,
          },
          upright(15),
        ];
      }
      return [
        {
          id: 'sit', label: 'Back knee bend', cue: 'Sit lower on your back leg', weight: 2,
          joints: s => s.main.idx, value: (b, s) => turnedKnee(s.main, s.other), max: by(level, [0, 150, 135, 120]), soft: 20,
        },
        {
          id: 'weight', label: 'Weight back', cue: 'Shift your weight onto the back leg', joints: s => [23, 24, s.main.idx[2]],
          value: (b, s) => Math.abs(b.hip.x - s.main.c.x) / s.main.len, max: 0.2, soft: 0.2,
        },
        {
          id: 'reach', label: 'Front foot out', cue: 'Reach your front foot further out', joints: [27, 28],
          value: (b, s) => Math.abs(s.other.c.x - s.main.c.x) / s.main.len, min: by(level, [0, 0.2, 0.25, 0.3]), soft: 0.2,
        },
        {
          id: 'long', label: 'Long front leg', cue: 'Keep the front leg long', joints: s => s.other.idx,
          value: (b, s) => s.other.angle, min: 130, soft: 30,
        },
        upright(15),
      ];
    },
    figure: level => {
      // The ankle bend: both shins tipped forward over flat feet, hips straight above them.
      if (level === 1) return { view: 'side', torso: 180, legs: { L: [32, -32], R: [32, -32] }, feet: { L: 0, R: 0 }, arms: { L: [80, 85], R: [77, 82] } };
      const knee = by(level, [0, 145, 130, 115]);
      const t = (180 - knee) / 2;
      const h = 44 * Math.cos(t * Math.PI / 180);
      return {
        view: 'side', torso: 180,
        legs: { R: [t, -t], L: legReaching(h, by(level, [0, 10, 20, 30])) },
        arms: { L: [60, 120], R: [35, 150] },
      };
    },
  },

  startAt(2, {
    id: 'crane', name: 'Crane Stance', native: 'Dú Lì Bù', view: 'side', sides: true, camera: true,
    areas: { balance: 0.6, legs: 0.4 }, style: 'hard', sash: 'blue',
    video: 'du li bu crane stance kung fu',
    about: 'Standing on one leg with the other knee raised: balance, focus and hip strength.',
    masteryTarget: 600,
    levels: [
      { name: 'Crane', target: 60, desc: 'Stand on one leg, standing leg straight but not locked, and raise the other knee until the thigh is level with the floor, lower leg tucked in under the knee, toes pointing down. Then switch legs.' },
      { name: 'High crane', target: 120, desc: 'Raised thigh level or higher. Hands together at the chest.' },
      { name: 'Golden rooster', target: 180, desc: 'Knee above the hip and one hand raised high overhead.' },
      { name: 'Long golden rooster', target: 360, desc: 'The golden rooster, held long on each leg. Still and tall.' },
    ],
    criteria: level => [
      {
        id: 'lift', label: 'Knee height', cue: 'Lift your knee higher', weight: 2, joints: s => s.main.idx.slice(0, 2),
        value: (b, s) => (s.main.b.y - s.main.a.y) / s.other.lowerLen, max: by(level, [0.6, 0.4, 0.15, 0.05]), soft: 0.3,
      },
      {
        id: 'stand', label: 'Straight standing leg', cue: 'Straighten your standing leg', joints: s => s.other.idx,
        value: (b, s) => s.other.angle, min: 160, soft: 20,
      },
      upright(12, 'Stand tall'),
      ...(level === 4 ? [{
        id: 'reach', label: 'Hand overhead', cue: 'Raise one hand high overhead', joints: [15, 16],
        value: b => (b.nose.y - Math.min(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.1, soft: 0.4,
      }] : []),
    ],
    figure: level => {
      const thigh = lerp4(level, 58, 98);
      return {
        view: 'side', torso: 180,
        legs: { L: [thigh, thigh - 95], R: [0, 0] },
        arms: level === 4 ? { L: [40, 150], R: [180, 180] } : level === 3 ? { L: [40, 150], R: [38, 152] } : { L: [6, 3], R: [-6, -3] },
      };
    },
  }),

  startAt(2, {
    id: 'drop', name: 'Drop Stance', native: 'Pū Bù', view: 'front', sides: true, camera: true,
    areas: { legs: 0.7, mobility: 0.3 }, style: 'hard', coins: 1.2, sash: 'brown',
    hint: 'Face the phone',
    video: 'pu bu drop stance kung fu tutorial',
    about: 'One leg folded deep, the other stretched out along the floor. Strength and flexibility together. From level 2, every 15 seconds you’re told to press the straight leg’s heel into the floor and squeeze it towards you for 5 seconds, then relax and sink lower: the inner thigh gets strong where it’s stretched.',
    press: { levels: [2, 3, 4], press: 'Press: heel down, squeeze the straight leg in', relax: 'Relax, and sink a little lower' },
    masteryTarget: 360,
    levels: [
      { name: 'Drop', target: 30, desc: 'Very wide stance, feet parallel and flat, toes forward. Sink low onto one bent leg with the other straight out to the side. Fists at your hips. Then switch legs.' },
      { name: 'Low drop', target: 60, desc: 'Hips close to the heel of the bent leg. Chest up, looking along the straight leg.' },
      { name: 'Full drop', target: 120, desc: 'Fully folded, hips just above the floor, extended leg straight and low.' },
      { name: 'Long full drop', target: 240, desc: 'The full drop, held long, both feet still flat. Press and relax when told, sinking a little lower each time.' },
    ],
    criteria: level => [
      {
        id: 'low', label: 'Hip height', cue: 'Sink lower', weight: 2, joints: s => [23, 24, s.main.idx[1]],
        value: (b, s) => (Math.max(b.la.y, b.ra.y) - b.hip.y) / s.other.len, max: by(level, [0.62, 0.48, 0.35, 0.22]), soft: 0.2,
      },
      {
        id: 'straight', label: 'Straight leg', cue: 'Straighten the extended leg', joints: s => s.other.idx,
        value: (b, s) => s.other.angle, min: 160, soft: 25,
      },
      {
        id: 'wide', label: 'Wide feet', cue: 'Slide your foot out wider', joints: [27, 28],
        value: (b, s) => Math.abs(b.la.x - b.ra.x) / s.other.len, min: 1.0, soft: 0.4,
      },
      upright(35, 'Lift your chest', 20),
    ],
    figure: level => {
      const thigh = lerp4(level, -80, -100), shin = lerp4(level, 15, 60);
      const h = 22 * Math.cos(thigh * Math.PI / 180) + 22 * Math.cos(shin * Math.PI / 180);
      const straight = Math.acos(h / 44) * 180 / Math.PI;
      return {
        view: 'front', torso: lerp4(level, 180, 172),
        legs: { R: [thigh, shin], L: [straight, straight] },
        arms: chambered,
      };
    },
  }),

  {
    id: 'post', name: 'Standing Post', native: 'Zhàn Zhuāng', view: 'front', sides: false, camera: true,
    areas: { legs: 0.4, upper: 0.6 }, style: 'soft', coins: 0.9,
    video: 'zhan zhuang standing post holding the ball',
    about: '"Holding the ball". A quiet standing meditation that slowly builds deep endurance in the legs and shoulders.',
    masteryTarget: 3600,
    levels: [
      { name: 'Wuji', target: 120, desc: 'Feet shoulder width, knees softly bent. Hands rounded in front of your belly.' },
      { name: 'Holding the ball', target: 300, desc: 'Raise the rounded arms to chest height, as if hugging a large ball. Elbows out.' },
      { name: 'Long post', target: 600, desc: 'Same posture, longer. Sink a little lower; relax the shoulders.' },
      { name: 'Deep post', target: 1200, desc: 'Lower again, and stay: still, breathing slowly, the arms up to the end.' },
    ],
    criteria: level => [
      {
        id: 'hands', label: 'Hand height', weight: 1.5, joints: [15, 16],
        // Measured downwards from the shoulders, so a low value is hands held high.
        cue: { low: 'Lower your hands a little', high: 'Raise your hands' },
        value: b => ((b.arms.L.c.y + b.arms.R.c.y) / 2 - b.sh.y) / b.torsoLen,
        ...(level === 1 ? { min: 0.35, max: 0.8 } : { min: -0.1, max: 0.45 }), soft: 0.2,
      },
      {
        id: 'round', label: 'Rounded arms', cue: 'Elbows out, hands in front of you', joints: [13, 14, 15, 16],
        value: b => Math.abs(b.arms.L.c.x - b.arms.R.c.x) / (Math.abs(b.arms.L.b.x - b.arms.R.b.x) || 1), max: 0.85, soft: 0.2,
      },
      {
        id: 'feet', label: 'Feet shoulder width', joints: [27, 28],
        cue: { low: 'Feet a little wider', high: 'Bring your feet in to shoulder width' },
        value: b => dist(b.la, b.ra) / b.shoulderW, min: 0.7, max: 1.8, soft: 0.4,
      },
      upright(8, 'Stand tall, crown up', 12),
      {
        id: 'level', label: 'Level shoulders', cue: 'Relax and level your shoulders', joints: [11, 12],
        value: b => Math.abs(b.ls.y - b.rs.y) / b.shoulderW, max: 0.1, soft: 0.15,
      },
    ],
    figure: level => ({
      view: 'front', torso: 180,
      legs: { L: [6, -2], R: [-6, 2] },
      arms: level === 1 ? { L: [25, -80], R: [-25, 80] } : { L: [45, -95], R: [-45, 95] },
    }),
  },

  {
    id: 'weituo', name: 'Wei Tuo Presents the Pestle', native: 'Wéi Tuó Xiàn Chǔ', view: 'front', sides: false, camera: true,
    areas: { upper: 0.8, balance: 0.2 }, style: 'soft', coins: 0.8,
    video: 'yi jin jing wei tuo presents the pestle',
    about: 'The first three postures of the Yi Jin Jing, the Shaolin “muscle-tendon changing” classic. Gentle on the legs; the work is in the arms, shoulders and slow breathing.',
    masteryTarget: 600,
    levels: [
      { name: 'Frontways', target: 60, desc: 'Stand tall, feet about a fist apart, knees soft. Palms together (or one hand cupped in the other) in front of your chest. Breathe slowly through the nose.' },
      { name: 'Sideways', target: 120, desc: 'Weight onto the balls of your feet. Arms straight out to the sides at shoulder height, palms up.' },
      { name: 'Upwards', target: 180, desc: 'Arms straight overhead, palms up as if holding up the sky, fingertips about a fist apart. Look up at your hands.' },
      { name: 'Upwards on tiptoe', target: 240, desc: 'Palms up overhead and rise onto your toes, knees straight. Hold steady and keep breathing slowly.' },
    ],
    criteria: level => [
      ...(level === 1 ? [
        {
          id: 'together', label: 'Palms together', cue: 'Bring your palms together', joints: [15, 16],
          value: handsOffCentre, max: 0.35, soft: 0.25,
        },
        {
          id: 'chest', label: 'Hands at chest', joints: [15, 16], cue: { low: 'Lower your hands to your chest', high: 'Raise your hands to your chest' },
          value: b => (mid(b.arms.L.c, b.arms.R.c).y - b.sh.y) / b.torsoLen, min: -0.05, max: 0.55, soft: 0.25,
        },
      ] : level === 2 ? [
        ...armsAtShoulders({ low: 'Raise your arms to shoulder height', high: 'Lower your arms to shoulder height' }),
        {
          id: 'wide', label: 'Arms wide', cue: 'Stretch your arms out wide', joints: [15, 16],
          value: b => dist(b.arms.L.c, b.arms.R.c) / b.shoulderW, min: 3, soft: 1,
        },
      ] : [
        {
          id: 'overhead', label: 'Palms overhead', cue: 'Push your palms up overhead', weight: 1.5, joints: [15, 16],
          value: b => (b.nose.y - Math.max(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.35, soft: 0.35,
        },
        {
          id: 'straight', label: 'Straight arms', cue: 'Straighten your elbows', joints: [13, 14],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 145, soft: 35,
        },
      ]),
      upright(8, 'Stand tall', 12),
    ],
    figure: level => ({
      view: 'front', torso: 180, ...(level === 4 ? { lift: 2 } : {}),
      legs: { L: [3, 0], R: [-3, 0] },
      arms: by(level, [{ L: [15, -115], R: [-15, 115] }, { L: [90, 90], R: [-90, -90] }, { L: [178, 188], R: [-178, -188] }, { L: [178, 188], R: [-178, -188] }]),
    }),
  },

  {
    id: 'stars', name: 'Plucking the Stars', native: 'Zhāi Xīng Huàn Dǒu', view: 'front', sides: true, camera: true,
    areas: { upper: 0.6, mobility: 0.4 }, style: 'soft', coins: 0.8, sash: 'yellow',
    video: 'yi jin jing plucking stars posture',
    about: 'A Yi Jin Jing posture: one hand reaches up above your head, the other rests behind your back. Opens the shoulders and sides gently.',
    masteryTarget: 600,
    levels: [
      { name: 'Reaching up', target: 60, desc: 'Feet hip width, knees soft. Raise one hand above your head, palm facing down towards it. Bend the other arm and rest the back of that hand on your lower back. Then switch sides.' },
      { name: 'Plucking the stars', target: 120, desc: 'Reach the top hand higher, elbow gently rounded, and look up at your palm. Turn your chest slightly towards the arm behind your back.' },
      { name: 'Long reach', target: 240, desc: 'The same, held longer. Breathe slowly and let the shoulders soften.' },
      { name: 'Still as the night', target: 360, desc: 'Completely still, gaze on the raised palm, held long on each side.' },
    ],
    criteria: level => {
      // Only the raised arm: the hand behind your back is hidden from the camera.
      const top = b => (b.arms.L.c.y < b.arms.R.c.y ? b.arms.L : b.arms.R);
      return [
        {
          id: 'reach', label: 'Hand above head', cue: 'Reach your hand higher above your head', weight: 2, joints: () => [13, 14, 15, 16],
          value: b => (b.nose.y - top(b).c.y) / b.torsoLen, min: level === 1 ? 0.1 : 0.25, soft: 0.3,
        },
        {
          id: 'over', label: 'Hand over your head', cue: 'Bring the raised hand over your head', joints: () => [15, 16],
          value: b => Math.abs(top(b).c.x - b.nose.x) / b.shoulderW, max: 1.1, soft: 0.6,
        },
        {
          id: 'round', label: 'Rounded arm', cue: { low: 'Soften the elbow a little less', high: 'Round the raised arm a little' }, joints: () => [13, 14],
          value: b => top(b).angle, min: 95, max: 172, soft: 25,
        },
        upright(15, 'Stand tall'),
      ];
    },
    figure: () => ({
      view: 'front', torso: 180,
      legs: { L: [4, 0], R: [-4, 0] },
      arms: { L: [160, -130], R: [-20, 70] },
    }),
  },

  {
    id: 'feet', name: 'Hands to Feet', native: 'Liǎng Shǒu Pān Zú', view: 'side', sides: false, camera: true,
    areas: { mobility: 0.7, core: 0.3 }, style: 'soft', coins: 0.8, sash: 'yellow',
    video: 'ba duan jin two hands hold the feet',
    about: 'From the Ba Duan Jin (Eight Brocades): a slow forward fold, said to strengthen the kidneys and waist. In plain terms, it stretches the back and hamstrings. Roll down and up slowly, one bone at a time, so the bend is shared along the whole spine rather than a few joints. From level 2 it becomes an active stretch: every 15 seconds you’re told to press (tense the backs of your legs as if to stand up, for 5 seconds) and then to relax and fold a little deeper. Getting strong at the end of your range is what lets your body allow more of it. If bending forward hurts during a back flare-up, leave this one until it settles.',
    press: { levels: [2, 3, 4], press: 'Press: tense the backs of your legs, as if to stand up', relax: 'Relax, and fold a little deeper' },
    masteryTarget: 300,
    levels: [
      { name: 'Hands to knees', target: 30, desc: 'Feet hip width. Roll down from the top: drop your chin to your chest and let the weight of your head take you down one bone at a time, arms hanging, legs as straight as is comfortable, until your hands reach your knees. Let your head hang. Come up the same way, head last.' },
      { name: 'Hands to shins', target: 60, desc: 'Fold further, hands down to your shins. Fold at the hips, belly towards your thighs. When you’re told to press, tense your hamstrings and calves hard for 5 seconds as if to stand up, without moving; then relax, breathe out and sink a little further.' },
      { name: 'Hands to ankles', target: 120, desc: 'Hands round your ankles, legs straight, back long. Use your arms to draw yourself gently into the fold, and on each press, pull against them with the backs of your legs.' },
      { name: 'Holding the feet', target: 180, desc: 'Hold your toes or put your palms by your feet, and press and relax as before. Press firmly but not all-out: build up the effort over weeks.' },
    ],
    criteria: level => [
      {
        id: 'reach', label: 'Reach', cue: 'Fold a little further, reaching down your legs', weight: 2, joints: [15, 16, 25, 26],
        value: b => (mid(b.arms.L.c, b.arms.R.c).y - kneesMid(b).y) / ((b.legs.L.lowerLen + b.legs.R.lowerLen) / 2),
        min: by(level, [-0.25, 0.35, 0.7, 1]), soft: 0.3,
      },
      {
        id: 'fold', label: 'Hinged forward', cue: 'Fold forward from your hips', joints: HIPS_SHOULDERS,
        value: b => b.torsoLean, min: by(level, [55, 80, 100, 115]), soft: 20,
      },
      {
        id: 'legs', label: 'Long legs', cue: 'Keep your legs as straight as is comfortable', joints: [25, 26],
        value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 155, soft: 25,
      },
    ],
    figure: level => {
      // Side-on, facing right, folded forward from the hips, arms hanging down.
      const fold = by(level, [75, 100, 117, 125]);
      return { view: 'side', torso: 180 - fold, legs: { L: [0, 0], R: [0, 0] }, arms: { L: [0, 0], R: [-2, -2] } };
    },
  },

  {
    id: 'sky', name: 'Holding Up the Sky', native: 'Liǎng Shǒu Tuō Tiān', view: 'front', sides: false, camera: true,
    areas: { upper: 0.5, mobility: 0.5 }, style: 'soft', coins: 0.9,
    video: 'ba duan jin two hands hold up the heavens',
    about: 'The first of the Ba Duan Jin (Eight Brocades), a slow, flowing movement rather than a still hold. Stand with your feet hip width apart and your legs long; they stay still throughout. Each cycle: hands at your belly, palms up → lift them up the front → turn the palms over at your chest and push up to the sky → stretch → float your arms down the sides. The camera counts each cycle. It can’t see your fingers: it checks your hands stay near the middle as they rise, are together and straight overhead, stay long as they float down, and come together at your belly.',
    // A flowing hold: levels set a number of slow cycles, a minimum time per cycle,
    // and how long to pause at the top. See flow.js.
    flow: {
      minCycle: [5, 6, 8, 8],
      dwell: [0.3, 1, 2, 2],
      say: {
        ready: 'Hands together in front of your belly, palms up',
        begin: 'Hands at your belly to begin',
        start: 'Slowly lift your hands up the front of your body',
        up: v => (v.hands > 0.15 ? 'Lift your hands up the front of your body' : 'Turn the palms over and push up to the sky'),
        turn: 'Turn the palms over and push up to the sky',
        hold: 'Stretch up through the palms… hold',
        top: 'Stretch up',
        down: 'Open your hands and float them down the sides',
        aims: { lift: 'Rise', high: 'Reach up', lower: 'Lower', low: 'Hands low' },
      },
      low: () => [
        {
          id: 'together', label: 'Hands together', cue: 'Bring your hands together in front of your belly', joints: [11, 12, 13, 14, 15, 16],
          value: handsOffCentre, max: 0.4, soft: 0.2,
        },
        {
          id: 'low', label: 'Hands at belly', cue: { low: 'Bring your hands down in front of your belly', high: 'Lift your hands to your belly' }, joints: [11, 12, 13, 14, 15, 16],
          value: b => (mid(b.arms.L.c, b.arms.R.c).y - b.sh.y) / b.torsoLen, min: 0.35, max: 1.05, soft: 0.25,
        },
        upright(10, 'Stand tall', 12),
        ...qigongLegs(),
      ],
      // On the way between: hands rising up the middle of the body, then arms floating
      // long down the sides.
      lift: () => [
        {
          id: 'middle', label: 'Hands up the middle', cue: 'Keep your hands close together as they rise up the front', joints: [11, 12, 13, 14, 15, 16],
          value: handsOffCentre, max: 0.6, soft: 0.4,
        },
        upright(10, 'Stand tall', 12),
        ...qigongLegs(),
      ],
      lower: () => [
        {
          id: 'long', label: 'Long arms', cue: 'Keep your arms long as they float down the sides', joints: [11, 12, 13, 14, 15, 16],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 130, soft: 40,
        },
        upright(10, 'Stand tall', 12),
        ...qigongLegs(),
      ],
      lowFigure: () => ({ view: 'front', torso: 180, legs: { L: [3, 0], R: [-3, 0] }, arms: { L: [20, -75], R: [-20, 75] } }),
    },
    masteryTarget: 50,
    levels: [
      { name: 'Gentle lift', target: 6, desc: 'Feet hip width. Hands together in front of your belly, fingers linked, palms up. Lift them up the front of your body; at your chest, turn the palms over and push them up overhead. Let go and float your arms down the sides back to your belly. At least 5 seconds each cycle.' },
      { name: 'Holding up the sky', target: 10, desc: 'Pause for a moment at the top, arms straight but not locked, stretching up through the palms. At least 6 seconds each.' },
      { name: 'Slow and full', target: 20, desc: 'Pause for two seconds at the top and look up at your hands. Let each cycle take 8 seconds or more.' },
      { name: 'On tiptoe', target: 30, desc: 'As you push up, rise onto your toes; lower your heels as your hands come down. Slow, unbroken cycles.' },
    ],
    // The high position (palms overhead); the low one is in flow.low.
    criteria: () => [
      {
        id: 'overhead', label: 'Palms overhead', cue: 'Push your palms up to the sky', weight: 1.5, joints: [11, 12, 13, 14, 15, 16],
        value: b => (b.nose.y - Math.max(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.4, soft: 0.35,
      },
      {
        id: 'straight', label: 'Straight arms', cue: 'Straighten your arms', joints: [11, 12, 13, 14, 15, 16],
        value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 150, soft: 35,
      },
      {
        id: 'together', label: 'Hands together', cue: 'Keep your hands together overhead', joints: [11, 12, 13, 14, 15, 16],
        value: handsOffCentre, max: 0.6, soft: 0.35,
      },
      upright(10, 'Stand tall', 12),
      ...qigongLegs(),
    ],
    figure: level => ({
      view: 'front', torso: 180, ...(level === 4 ? { lift: 2 } : {}),
      legs: { L: [3, 0], R: [-3, 0] }, arms: { L: [172, 196], R: [-172, -196] },
    }),
  },

  startAt(2, {
    id: 'sideplank', name: 'Side Plank', native: 'Cè Píngbǎn Zhīchēng', view: 'front', sides: true, camera: true,
    areas: { core: 0.8, upper: 0.2 }, style: 'hard', coins: 1.1, sash: 'blue',
    video: 'side plank progression tutorial',
    hint: 'Phone low to the ground, with your front facing it',
    about: 'Not strictly Shaolin, but one of the best holds for the sides of the core and a stable spine.',
    masteryTarget: 240,
    levels: [
      { name: 'Side plank', target: 60, desc: 'On one forearm, elbow under the shoulder, legs straight and feet stacked. Lift your hips so shoulders, hips and feet make one straight line. Then switch sides.' },
      { name: 'Straight-arm side plank', target: 120, desc: 'Up on your hand with the arm locked straight, hand under the shoulder.' },
      { name: 'Star side plank', target: 60, desc: 'Straight-arm side plank with the top leg lifted high and the top arm reaching to the sky.' },
      { name: 'Long star', target: 120, desc: 'The star, held long on each side. Keep the hips high and the top leg up.' },
    ],
    criteria: level => {
      const end = level === 1 ? kneesMid : level === 4 ? b => (b.la.y > b.ra.y ? b.la : b.ra) : anklesMid;
      const lowerArm = b => (b.arms.L.c.y > b.arms.R.c.y ? b.arms.L : b.arms.R);
      return [
        {
          id: 'line', label: 'Straight body', weight: 2, joints: [11, 12, 23, 24, 25, 26, 27, 28],
          cue: { high: 'Lift your hips', low: 'Lower your hips into a straight line' },
          value: b => hipSag(b, end(b)), min: -0.06, max: 0.04, soft: 0.06,
        },
        {
          id: 'down', label: 'In the side plank', cue: 'Get down into the side plank', weight: 2, joints: [11, 12, 27, 28],
          value: b => tilt(b.sh, end(b)), max: by(level, [40, 30, 38, 40]), soft: 20,
        },
        ...(level >= 3 ? [{
          id: 'arm', label: 'Straight supporting arm', cue: 'Straighten your supporting arm', joints: [13, 14],
          value: b => lowerArm(b).angle, min: 155, soft: 30,
        }] : []),
        ...(level === 4 ? [
          {
            id: 'leg', label: 'Top leg lifted', cue: 'Lift your top leg higher', joints: [27, 28],
            value: b => Math.abs(b.la.y - b.ra.y) / b.torsoLen, min: 0.9, soft: 0.4,
          },
          {
            id: 'reach', label: 'Top arm up', cue: 'Reach your top arm to the sky', joints: [15, 16],
            value: b => (Math.min(b.ls.y, b.rs.y) - Math.min(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.5, soft: 0.4,
          },
        ] : []),
      ];
    },
    figure: level => {
      // Lying on the right side facing the camera, head to the left. Solve the body's
      // tilt so the supporting elbow (or hand) and the knees (or feet) both touch the floor.
      const arm = level >= 3 ? 27 : 14, legToFloor = level === 1 ? 22 : 44;
      let a = 15;
      for (let i = 0; i < 4; i++) a = Math.asin((arm + 3 * Math.cos(a * DEG)) / (30 + legToFloor)) / DEG;
      const body = 90 - a;
      const legs = level === 1 ? [body, 200] : [body, body];
      return {
        view: 'front', compact: true, torso: -(90 + a),
        ...(level === 1 ? { ground: 'rKnee' } : {}),
        legs: { R: legs, L: level === 4 ? [body + 30, body + 30] : legs },
        arms: { R: level >= 3 ? [0, 0] : [0, -90], L: level === 4 ? [180, 180] : [body, body] },
      };
    },
  }),

  {
    id: 'birddog', name: 'Bird Dog', native: 'Niǎo Gǒu Shì', view: 'side', sides: true, camera: true,
    areas: { core: 0.7, balance: 0.3 }, style: 'hard', coins: 0.9, sash: 'yellow',
    video: 'bird dog exercise how to',
    hint: 'Phone low to the ground, side-on to you',
    about: 'Not strictly Shaolin, but a gentle, highly rated hold for the lower back and a core that resists twisting.',
    masteryTarget: 180,
    levels: [
      { name: 'Leg reach', target: 40, desc: 'On hands and knees, hands under shoulders. Reach one leg straight back, level with your back. Then switch legs.' },
      { name: 'Bird dog', target: 90, desc: 'Reach the opposite arm forward too, so arm, back and leg make one long level line.' },
      { name: 'Long bird dog', target: 180, desc: 'The same, held longer. Keep your hips square and your back flat.' },
      { name: 'Plank bird dog', target: 90, desc: 'From a high plank on hands and toes, lift one leg and the opposite arm level. Supporting leg straight.' },
    ],
    criteria: level => {
      const reachArm = b => (lean(b.arms.L.a, b.arms.L.c) > lean(b.arms.R.a, b.arms.R.c) ? b.arms.L : b.arms.R);
      return [
        {
          id: 'leg', label: 'Leg level', cue: 'Lift your leg level with your back', weight: 1.5, joints: s => s.main.idx,
          value: (b, s) => lean(s.main.a, s.main.c), min: by(level, [70, 75, 80, 80]), soft: 20,
        },
        {
          id: 'legStraight', label: 'Straight leg', cue: 'Straighten your back leg', joints: s => s.main.idx,
          value: (b, s) => s.main.angle, min: 155, soft: 25,
        },
        {
          id: 'flat', label: 'Flat back', cue: 'Keep your back flat', joints: HIPS_SHOULDERS,
          value: b => tilt(b.sh, b.hip), max: 15, soft: 15,
        },
        ...(level > 1 ? [
          {
            id: 'arm', label: 'Arm forward', cue: 'Reach your arm forward, level with your back', weight: 1.5, joints: [13, 14, 15, 16],
            value: b => lean(reachArm(b).a, reachArm(b).c), min: by(level, [0, 70, 80, 80]), soft: 20,
          },
          {
            id: 'armStraight', label: 'Straight arm', cue: 'Straighten your reaching arm', joints: [13, 14],
            value: b => reachArm(b).angle, min: 150, soft: 30,
          },
        ] : []),
        ...(level === 4 ? [{
          id: 'support', label: 'Knee off the floor', cue: 'Straighten your supporting leg, knee off the floor', joints: s => s.other.idx,
          value: (b, s) => s.other.angle, min: 160, soft: 20,
        }] : []),
      ];
    },
    figure: level => {
      // Side-on, facing right. Hands under shoulders; hips over the knee (or a straight leg to the toes).
      const reach = level > 1 ? [90, 90] : [2, 2];
      if (level === 4) {
        return { view: 'side', compact: true, torso: 90, legs: { L: [-90, -90], R: [-52, -52] }, arms: { R: [0, 0], L: reach } };
      }
      return {
        view: 'side', compact: true, torso: 90 + Math.asin(5 / 30) / DEG,
        legs: { L: [-90, -90], R: [0, -90] },
        arms: { R: [0, 0], L: reach },
      };
    },
  },

  startAt(2, {
    id: 'hollow', name: 'Hollow Hold', native: '', view: 'side', sides: false, camera: true,
    areas: { core: 1 }, style: 'hard', coins: 1.1, sash: 'blue',
    video: 'hollow body hold progression',
    hint: 'Phone low to the ground, side-on to you',
    about: 'Borrowed from gymnastics: lower back pressed into the floor, shoulders and legs lifted. Builds the front of the core.',
    masteryTarget: 180,
    levels: [
      { name: 'High hollow', target: 30, desc: 'On your back, legs straight with your feet high (about 45°). Lift your shoulders, reach your arms towards your feet, and press your lower back into the floor.' },
      { name: 'Hollow hold', target: 45, desc: 'Lower your straight legs until your feet hover just off the floor. Lower back stays pressed down.' },
      { name: 'Full hollow', target: 60, desc: 'Low legs, with your arms reaching overhead past your ears.' },
      { name: 'Long full hollow', target: 120, desc: 'The full hollow, held long. If your lower back starts to lift, raise your legs a little rather than arch.' },
    ],
    criteria: level => [
      {
        id: 'shoulders', label: 'Shoulders lifted', weight: 1.5, joints: HIPS_SHOULDERS,
        cue: { low: 'Lift your shoulders off the floor', high: 'Lower your shoulders a little' },
        value: b => (b.hip.y - b.sh.y) / b.torsoLen, min: 0.2, max: 0.7, soft: 0.15,
      },
      {
        id: 'legs', label: 'Leg height', weight: 1.5, joints: [23, 24, 27, 28],
        cue: { low: 'Lift your feet higher', high: 'Lower your legs' },
        value: b => (b.hip.y - anklesMid(b).y) / ((b.legs.L.len + b.legs.R.len) / 2),
        ...by(level, [{ min: 0.1, max: 1.2 }, { min: 0.45, max: 0.95 }, { min: 0.12, max: 0.45 }, { min: 0.12, max: 0.45 }]), soft: 0.15,
      },
      level === 1 ? {
        id: 'tuck', label: 'Knees in', cue: 'Pull your knees in', joints: [25, 26],
        value: b => Math.max(b.legs.L.angle, b.legs.R.angle), max: 110, soft: 30,
      } : {
        id: 'straight', label: 'Straight legs', cue: 'Straighten your legs', joints: [25, 26],
        value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 160, soft: 20,
      },
      ...(level === 4 ? [{
        id: 'reach', label: 'Arms overhead', cue: 'Reach your arms past your head', joints: [13, 14, 15, 16],
        value: b => (dist(b.hip, mid(b.arms.L.c, b.arms.R.c)) - dist(b.hip, b.sh)) / b.torsoLen, min: 0.6, soft: 0.4,
      }] : []),
    ],
    figure: level => {
      // On the back, head to the left, resting on the lower back.
      const up = 20;
      const legs = by(level, [[165, 75], [125, 125], [105, 105], [105, 105]]);
      const arms = level === 4 ? [-(90 + up + 5), -(90 + up + 5)] : [90, 90];
      return {
        view: 'side', compact: true, torso: -(90 + up), ground: 'pelvis', groundGap: 5,
        legs: { L: legs, R: legs }, arms: { L: arms, R: arms },
      };
    },
  }),

  {
    id: 'squat', name: 'Deep Squat', native: 'Shēn Dūn', view: 'side', sides: false, camera: true,
    areas: { mobility: 0.6, legs: 0.4 }, style: 'hard', coins: 0.9, sash: 'orange',
    video: 'deep squat hold mobility how to',
    about: 'Not strictly Shaolin, but resting in a deep squat restores hip and ankle mobility, and makes every low stance easier. From level 2, every 15 seconds you’re told to press (push the floor away as if to stand, without rising, for 5 seconds), then relax and sink deeper with your heels heavy.',
    press: { levels: [2, 3, 4], press: 'Press: push the floor away, as if to stand', relax: 'Relax, sink deeper, heels heavy' },
    masteryTarget: 600,
    levels: [
      { name: 'Supported squat', target: 30, desc: 'Feet a little wider than your hips, toes slightly out. Hold a door frame or post and sink until your thighs are level. If your heels lift, rest them on a rolled towel; over a few weeks they’ll come down on their own.' },
      { name: 'Deep squat', target: 60, desc: 'Let go and sink all the way: hips below your knees, heels flat on the floor. Let your knees travel forward over your toes and keep your heels heavy: you should feel it in the ankles and low in the calves.' },
      { name: 'Prayer squat', target: 120, desc: 'Deep squat with your palms together at your chest, elbows pressing your knees out. Chest up.' },
      { name: 'Long prayer squat', target: 300, desc: 'The prayer squat, held long: palms together at your chest, elbows pressing your knees out, heels down, chest up. At this length it becomes a place to rest, as it is for much of the world.' },
    ],
    criteria: level => [
      {
        id: 'depth', label: 'Depth', cue: 'Sink lower, hips below your knees', weight: 2, joints: [23, 24, 25, 26],
        value: b => Math.max(kneeDrop(b.legs.L), kneeDrop(b.legs.R)), max: by(level, [0.15, -0.1, -0.1, -0.1]), soft: 0.25,
      },
      {
        // Feet turned out put the near toes closer to the camera, so lower in the picture
        // than the heel even with the foot flat: about 0.2 at 45°. Only clear lifts count.
        id: 'heels', label: 'Heels down', cue: 'Keep your heels down', joints: [29, 30, 31, 32],
        value: b => Math.max(b.P[31].y - b.P[29].y, b.P[32].y - b.P[30].y) / ((b.legs.L.lowerLen + b.legs.R.lowerLen) / 2), max: 0.25, soft: 0.2,
      },
      upright(by(level, [55, 45, 45, 45]), 'Lift your chest', 20),
      ...(level >= 3 ? [
        {
          id: 'hands', label: 'Hands at chest', cue: 'Bring your palms together at your chest', joints: [15, 16],
          value: b => (mid(b.arms.L.c, b.arms.R.c).y - b.sh.y) / b.torsoLen, min: -0.2, max: 0.6, soft: 0.25,
        },
        {
          id: 'elbows', label: 'Elbows bent', cue: 'Bend your elbows, palms together', joints: [13, 14],
          value: b => Math.max(b.arms.L.angle, b.arms.R.angle), max: 120, soft: 30,
        },
      ] : []),
    ],
    figure: level => {
      // Side-on, facing right: knees forward over the toes, hips sitting back and low.
      const thigh = level === 1 ? 85 : 100;
      const arms = by(level, [[90, 90], [80, 85], [40, 150], [40, 150]]);
      return {
        view: 'side', torso: 145,
        legs: { L: [thigh, -25], R: [thigh, -25] },
        arms: { L: arms, R: [arms[0] - 3, arms[1] - 3] },
      };
    },
  },

  startAt(2, {
    id: 'bridge', name: 'Iron Bridge', native: '', view: 'side', sides: false, camera: true,
    areas: { core: 0.7, legs: 0.3 }, style: 'hard', coins: 1.3, sash: 'red',
    video: 'iron bridge between two chairs bodyweight hold',
    hint: 'Phone low to the ground; lie side-on to it',
    about: 'The body held rigid as an iron plank, built up from a floor bridge to the strongman-style demonstration of lying stiff between two chairs. A demonstration feat rather than a classical stance.',
    masteryTarget: 300,
    levels: [
      { name: 'Reverse plank', target: 30, desc: 'Sit with your legs straight, hands under your shoulders, fingers towards your feet. Lift your hips into a straight board from shoulders to heels.' },
      { name: 'Bench bridge', target: 60, desc: 'Upper back on a sturdy bench or chair, heels on the floor, legs straight, arms folded. Hold shoulders, hips and heels in one line.' },
      { name: 'Iron bridge', target: 60, desc: 'Upper back on one chair, heels on another, nothing underneath, body level and rigid. Use solid chairs and have a spotter the first few times.' },
      { name: 'Long iron bridge', target: 180, desc: 'Long between the chairs, body level and rigid. Keep a spotter close.' },
    ],
    criteria: level => {
      const end = level === 1 ? kneesMid : anklesMid;
      return [
        {
          id: 'line', label: 'Straight body', weight: 2, joints: [11, 12, 23, 24, 25, 26, 27, 28],
          cue: { high: 'Lift your hips', low: 'Lower your hips into a straight line' },
          value: b => hipSag(b, end(b)), min: -0.06, max: 0.04, soft: 0.06,
        },
        {
          id: 'lying', label: level === 4 ? 'Level body' : 'Lying back', weight: 2, joints: [11, 12, 27, 28],
          cue: level === 4 ? 'Keep your body level' : 'Lie back into the bridge',
          value: b => tilt(b.sh, end(b)), max: by(level, [45, 40, 35, 12]), soft: 20,
        },
        ...(level > 1 ? [{
          id: 'knees', label: 'Straight legs', cue: 'Lock your knees', joints: [25, 26],
          value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 165, soft: 20,
        }] : []),
        ...(level === 2 ? [{
          id: 'arms', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 155, soft: 30,
        }] : []),
      ];
    },
    figure: level => {
      // Lying face up, head to the left. Legs: 22+22, torso: 30, arm: 27.
      if (level === 1) {
        const shin = 15;
        const a = Math.asin((22 * Math.cos(shin * DEG) - 6) / 52) / DEG;  // shoulders resting on the floor
        return { view: 'side', compact: true, torso: -(90 - a), head: -90, legs: { L: [90 + a, shin], R: [90 + a, shin] }, arms: { L: [85, 90], R: [85, 90] } };
      }
      const rise = by(level, [0, 27, 25, 0]);  // shoulder height above the heels
      const a = Math.asin(rise / 74) / DEG;
      const folded = { L: [135, 45], R: [133, 47] };
      return {
        view: 'side', compact: true, torso: -(90 + a), legs: { L: [90 - a, 90 - a], R: [90 - a, 90 - a] },
        arms: level === 2 ? { L: [0, 0], R: [2, 2] } : folded,
        ...(level === 3 ? { props: [{ under: 'neck', w: 16, gap: 3 }] } : {}),
        ...(level === 4 ? { lift: 24, props: [{ under: 'neck', w: 16, gap: 3 }, { under: 'lAnkle', w: 12, gap: 2 }] } : {}),
      };
    },
  }),

  startAt(2, {
    id: 'swallow', name: 'Swallow Balance', native: 'Yàn Shì Píng Héng', view: 'side', sides: true, camera: true,
    areas: { balance: 0.4, legs: 0.4, core: 0.2 }, style: 'hard', coins: 1.2, sash: 'brown',
    hint: 'Stand side-on to the phone',
    video: 'yan shi ping heng swallow balance wushu',
    about: 'Balance on one leg with the body tipped forward and the other leg reaching back, like a swallow in flight.',
    masteryTarget: 240,
    levels: [
      { name: 'Half swallow', target: 30, desc: 'Stand on one leg and tip forward, lifting the other leg straight behind you, torso and back leg about 30° from level. Both legs straight. Then switch legs.' },
      { name: 'Swallow', target: 60, desc: 'Torso and back leg level with the floor, arms spread out to the sides like wings.' },
      { name: 'Flying swallow', target: 90, desc: 'Fully level, back leg as high as your head, arms reaching forward in line with your body.' },
      { name: 'Long flying swallow', target: 120, desc: 'The flying swallow, held long on each leg, steady to the end.' },
    ],
    criteria: level => [
      {
        id: 'tip', label: 'Torso forward', cue: 'Tip your chest further forward', weight: 1.5, joints: HIPS_SHOULDERS,
        value: b => b.torsoLean, min: by(level, [40, 60, 75, 80]), soft: 20,
      },
      {
        id: 'leg', label: 'Back leg height', cue: 'Lift your back leg higher', weight: 1.5, joints: s => s.main.idx,
        value: (b, s) => lean(s.main.a, s.main.c), min: by(level, [40, 60, 75, 85]), soft: 20,
      },
      {
        id: 'raised', label: 'Straight back leg', cue: 'Straighten your back leg', joints: s => s.main.idx,
        value: (b, s) => s.main.angle, min: 155, soft: 25,
      },
      {
        id: 'stand', label: 'Straight standing leg', cue: 'Straighten your standing leg', joints: s => s.other.idx,
        value: (b, s) => s.other.angle, min: 160, soft: 20,
      },
      ...(level === 4 ? [{
        id: 'reach', label: 'Arms forward', cue: 'Reach your arms out in front', joints: [13, 14, 15, 16],
        value: b => (dist(b.hip, mid(b.arms.L.c, b.arms.R.c)) - dist(b.hip, b.sh)) / b.torsoLen, min: 0.6, soft: 0.4,
      }] : []),
    ],
    figure: level => {
      const tip = by(level, [45, 65, 80, 88]), leg = by(level, [45, 65, 80, 92]);
      const arms = level === 4 ? [180 - tip, 180 - tip] : [-(tip + 30), -(tip + 30)];
      return {
        view: 'side', torso: 180 - tip,
        legs: { L: [-leg, -leg], R: [0, 0] },
        arms: { L: arms, R: [arms[0] + 3, arms[1] + 3] },
      };
    },
  }),

  startAt(2, {
    id: 'kick', name: 'Kick Hold', native: 'Dēng Tuǐ', view: 'side', sides: true, camera: true,
    areas: { legs: 0.5, balance: 0.3, mobility: 0.2 }, style: 'hard', coins: 1.2, sash: 'brown',
    hint: 'Stand side-on to the phone',
    video: 'deng tui heel kick kung fu',
    about: 'Hold a front heel kick out in the air: hip strength, hamstring flexibility and balance.',
    masteryTarget: 120,
    levels: [
      { name: 'Knee kick', target: 20, desc: 'Kick one leg forward and hold it there, straight, heel pushing out, foot at about knee height or higher. Fists up in guard, both legs straight. Then switch legs.' },
      { name: 'Waist kick', target: 40, desc: 'Kicking leg level with the floor, at waist height. Stay tall.' },
      { name: 'High kick', target: 60, desc: 'Foot above waist height, towards your chest. Both legs locked straight.' },
      { name: 'Long high kick', target: 90, desc: 'The high kick, held long on each leg. Stay tall; don’t lean back to find the height.' },
    ],
    criteria: level => [
      {
        id: 'height', label: 'Kick height', cue: 'Lift your kick higher', weight: 2, joints: s => s.main.idx,
        value: (b, s) => lean(s.main.a, s.main.c), min: by(level, [35, 60, 85, 110]), soft: 20,
      },
      {
        id: 'kickStraight', label: 'Straight kicking leg', cue: 'Straighten your kicking leg', weight: 1.5, joints: s => s.main.idx,
        value: (b, s) => s.main.angle, min: 160, soft: 25,
      },
      {
        id: 'stand', label: 'Straight standing leg', cue: 'Straighten your standing leg', joints: s => s.other.idx,
        value: (b, s) => s.other.angle, min: 160, soft: 25,
      },
      upright(by(level, [15, 20, 25, 30]), 'Stand tall, don’t lean back'),
    ],
    figure: level => {
      const kick = by(level, [40, 65, 90, 115]);
      return {
        view: 'side', torso: 180 + by(level, [3, 6, 10, 14]),
        legs: { L: [kick, kick], R: [0, 0] },
        arms: { L: [40, 150], R: [35, 155] },
      };
    },
  }),

  {
    id: 'plank', name: 'Fist Plank', native: '', view: 'side', sides: false, switches: [3], camera: true, uneven: [3],
    areas: { core: 0.6, upper: 0.4 }, style: 'hard',
    video: 'knuckle plank fist plank',
    hint: 'Phone low to the ground, side-on to you',
    about: 'The top of a knuckle push-up, held. Builds the core, wrists and shoulders that strikes come from.',
    masteryTarget: 120,
    levels: [
      { name: 'Kneeling plank', target: 45, desc: 'On your fists and knees, fists under your shoulders. Hold shoulders, hips and knees in one straight line.' },
      { name: 'Fist plank', target: 60, desc: 'On fists and toes, arms straight. One straight line from shoulders to heels.' },
      { name: 'One-leg plank', target: 90, desc: 'Fist plank with one foot lifted off the floor. Switch feet halfway.' },
      { name: 'Low plank', target: 60, desc: 'Lower halfway into a push-up, elbows bent to 90° and tucked in, body straight. Hold.' },
    ],
    criteria: level => {
      // Measure to the supporting foot, so a lifted foot (level 3) doesn't bend the line.
      const end = level === 1 ? kneesMid : b => (b.la.y > b.ra.y ? b.la : b.ra);
      return [
        {
          id: 'line', label: 'Straight body', weight: 2, joints: [11, 12, 23, 24, 25, 26, 27, 28],
          cue: { high: 'Tighten your stomach, lift your hips', low: 'Lower your hips into a straight line' },
          value: b => hipSag(b, end(b)), min: -0.06, max: 0.04, soft: 0.06,
        },
        {
          id: 'down', label: 'In the plank', cue: 'Get down into the plank', weight: 2, joints: [11, 12, 27, 28],
          value: b => tilt(b.sh, end(b)), max: by(level, [42, 32, 32, 22]), soft: 20,
        },
        level === 4 ? {
          id: 'arms', label: 'Elbows at 90°', joints: [13, 14],
          cue: { low: 'Push up a little', high: 'Lower until your elbows are at 90°' },
          value: b => (b.arms.L.angle + b.arms.R.angle) / 2, min: 70, max: 115, soft: 25,
        } : {
          id: 'arms', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 155, soft: 30,
        },
        ...(level > 1 ? [{
          id: 'knees', label: 'Straight legs', cue: 'Lock your knees', joints: [25, 26],
          value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 160, soft: 20,
        }] : []),
        ...(level === 3 ? [{
          id: 'foot', label: 'Foot lifted', cue: 'Lift one foot off the floor', joints: [27, 28],
          value: b => Math.abs(b.la.y - b.ra.y) / b.torsoLen, min: 0.2, soft: 0.15,
        }] : []),
      ];
    },
    figure: level => {
      // Face down, head to the left. Shoulder height is set by the arms.
      if (level === 1) {
        const a = Math.asin(27 / 52) / DEG;
        return { view: 'side', compact: true, torso: -(90 + a), legs: { L: [90 - a, 90], R: [90 - a, 90] }, arms: { L: [0, 0], R: [2, 2] } };
      }
      const arms = level === 4 ? { L: [35, -55], R: [37, -53] } : { L: [0, 0], R: [2, 2] };
      const rise = level === 4 ? 14 * Math.cos(35 * DEG) + 13 * Math.cos(55 * DEG) : 27;
      const a = Math.asin(rise / 74) / DEG;
      const leg = 90 - a;
      return {
        view: 'side', compact: true, torso: -(90 + a),
        legs: { L: [leg, leg], R: level === 3 ? [leg + 22, leg + 22] : [leg, leg] },
        arms,
      };
    },
  },

  {
    id: 'forearm', name: 'Forearm Plank', native: '', view: 'side', sides: false, switches: [3], camera: true, uneven: [3],
    areas: { core: 0.85, upper: 0.15 }, style: 'hard', sash: 'orange',
    video: 'forearm plank form tutorial',
    hint: 'Phone low to the ground, side-on to you',
    about: 'Not strictly Shaolin. With your weight on the forearms, the shoulders and wrists do little and the stomach does nearly all the work, so it trains the core for longer than the Fist Plank can.',
    masteryTarget: 180,
    levels: [
      { name: 'Kneeling forearm plank', target: 60, desc: 'On your forearms and knees, elbows under your shoulders, forearms flat and pointing forward. Hold shoulders, hips and knees in one straight line.' },
      { name: 'Forearm plank', target: 120, desc: 'On forearms and toes, elbows under your shoulders. One straight line from shoulders to heels; don’t let the hips sag or lift.' },
      { name: 'One-leg forearm plank', target: 120, desc: 'Forearm plank with one foot lifted off the floor, hips level. Switch feet halfway.' },
      { name: 'Long-lever plank', target: 90, desc: 'Walk your elbows forward a hand’s width past your shoulders, body still straight. The longer lever makes the stomach work much harder.' },
    ],
    criteria: level => {
      // Measure to the supporting foot, so a lifted foot (level 3) doesn't bend the line.
      const end = level === 1 ? kneesMid : b => (b.la.y > b.ra.y ? b.la : b.ra);
      const upperArm = b => Math.max(lean(b.arms.L.a, b.arms.L.b), lean(b.arms.R.a, b.arms.R.b));
      return [
        {
          id: 'line', label: 'Straight body', weight: 2, joints: [11, 12, 23, 24, 25, 26, 27, 28],
          cue: { high: 'Tighten your stomach, lift your hips', low: 'Lower your hips into a straight line' },
          value: b => hipSag(b, end(b)), min: -0.06, max: 0.04, soft: 0.06,
        },
        {
          id: 'down', label: 'In the plank', cue: 'Get down into the plank', weight: 2, joints: [11, 12, 27, 28],
          value: b => tilt(b.sh, end(b)), max: by(level, [28, 22, 22, 22]), soft: 20,
        },
        {
          id: 'arms', label: 'On your forearms', joints: [13, 14, 15, 16],
          cue: { low: 'Forearms forward, flat on the floor', high: 'Down onto your forearms' },
          value: b => (b.arms.L.angle + b.arms.R.angle) / 2, min: 65, max: 120, soft: 25,
        },
        level === 4 ? {
          id: 'elbows', label: 'Elbows forward', cue: 'Walk your elbows forward of your shoulders', joints: [11, 12, 13, 14],
          value: upperArm, min: 15, soft: 12,
        } : {
          id: 'elbows', label: 'Elbows under shoulders', cue: 'Elbows under your shoulders', joints: [11, 12, 13, 14],
          value: upperArm, max: 22, soft: 20,
        },
        ...(level > 1 ? [{
          id: 'knees', label: 'Straight legs', cue: 'Lock your knees', joints: [25, 26],
          value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 160, soft: 20,
        }] : []),
        ...(level === 3 ? [{
          id: 'foot', label: 'Foot lifted', cue: 'Lift one foot off the floor', joints: [27, 28],
          value: b => Math.abs(b.la.y - b.ra.y) / b.torsoLen, min: 0.2, soft: 0.15,
        }] : []),
      ];
    },
    figure: level => {
      // Face down, head to the left, forearms flat and pointing forward. Shoulder height is the upper arm.
      const upper = level === 4 ? -25 : 0;
      const arms = { L: [upper, -90], R: [upper + 2, -88] };
      const rise = 14 * Math.cos(upper * DEG);
      if (level === 1) {
        const a = Math.asin(rise / 52) / DEG;
        return { view: 'side', compact: true, torso: -(90 + a), legs: { L: [90 - a, 90], R: [90 - a, 90] }, arms };
      }
      const a = Math.asin(rise / 74) / DEG, leg = 90 - a;
      return {
        view: 'side', compact: true, torso: -(90 + a),
        legs: { L: [leg, leg], R: level === 3 ? [leg + 22, leg + 22] : [leg, leg] },
        arms,
      };
    },
  },

  {
    id: 'rest', name: 'Rest Stance', native: 'Xiē Bù', view: 'side', sides: true, camera: true,
    areas: { legs: 0.7, mobility: 0.3 }, style: 'hard', sash: 'green',
    video: 'xie bu rest stance kung fu tutorial',
    about: 'A low, cross-legged “resting” stance, like sitting down with your legs crossed while standing. Used for turning and coiling between moves. The camera checks that you’re low with both knees bent; it can’t see the legs cross, so keep that part honest.',
    masteryTarget: 360,
    levels: [
      { name: 'High rest', target: 40, desc: 'Turn your front foot out and step the other foot behind it so your legs cross. Both feet stay on the floor: front foot flat, back foot on its toes with the heel up. Bend both knees a little. Then switch sides.' },
      { name: 'Rest', target: 90, desc: 'Sink to about half-squat: your back knee tucks in behind your front calf. Front foot flat, back heel up, chest upright.' },
      { name: 'Low rest', target: 180, desc: 'Sit low, almost onto your back heel, thighs pressed together. Twist your chest towards the front foot.' },
      { name: 'Deep rest', target: 240, desc: 'Fully seated on your back heel, back knee just off the floor. Upright and still.' },
    ],
    // Only what the camera can see reliably: how low you sit, both knees bent, chest up.
    criteria: level => [
      {
        id: 'low', label: 'Sitting low', cue: 'Sink lower', weight: 2, joints: [23, 24, 27, 28],
        value: b => (Math.max(b.la.y, b.ra.y) - b.hip.y) / b.torsoLen, max: by(level, [1.35, 1.22, 1.08, 0.95]), soft: 0.15,
      },
      {
        id: 'bent', label: 'Both knees bent', cue: 'Bend both knees and sit down into it', joints: [25, 26],
        value: b => Math.max(b.legs.L.angle, b.legs.R.angle), max: by(level, [160, 145, 130, 120]), soft: 25,
      },
      upright(20, 'Chest up'),
    ],
    figure: level => {
      // Side-on, facing right, both feet on the floor. Front leg: shin upright, foot flat.
      // Back leg: knee low, tucked in behind the front calf; foot planted behind on its toes.
      const front = by(level, [40, 55, 68, 78]);
      const height = 22 * Math.cos(front * DEG) + 22 * Math.cos(5 * DEG);
      const kneeUp = Math.max(by(level, [14, 10, 6, 3]), height - 21);  // back knee's height off the floor
      const drop = height - kneeUp;
      const thigh = Math.atan2(Math.sqrt(22 * 22 - drop * drop), drop) / DEG;
      const shin = -Math.atan2(Math.sqrt(22 * 22 - kneeUp * kneeUp), kneeUp) / DEG;
      return {
        view: 'side', torso: 180,
        legs: { L: [front, 5], R: [thigh, shin] },
        arms: { L: [-25, 80], R: [-22, 82] },
      };
    },
  },

  // ---- Arms and upper body ----

  {
    id: 'tray', name: 'Carrying the Tray', native: '', view: 'side', sides: false, camera: true,
    areas: { upper: 1 }, style: 'hard', sash: 'orange',
    hint: 'Stand side-on to the phone',
    video: 'isometric bicep hold 90 degrees',
    about: 'An isometric hold for the biceps and forearms: elbows bent to a right angle at your sides, palms up, as if carrying a heavy tray. Empty hands is gentle; something in each hand (water bottles, tins, a bag of books) makes it real work.',
    masteryTarget: 360,
    levels: [
      { name: 'Empty tray', target: 60, desc: 'Stand tall, upper arms against your sides. Bend your elbows to 90° so your forearms point straight ahead, palms up. Squeeze your arms as if a heavy tray rests on your palms.' },
      { name: 'Loaded tray', target: 90, desc: 'The same, holding something in each hand: a full water bottle or a tin. Elbows stay tucked in; don’t lean back.' },
      { name: 'Heavy tray', target: 120, desc: 'Something heavier in each hand (2 litre bottles, or a bag of books across both palms). Shoulders down, elbows still at 90°.' },
      { name: 'Iron tray', target: 240, desc: 'Your heaviest load, held long. Keep breathing; the forearms stay level to the end.' },
    ],
    criteria: () => [
      {
        id: 'bend', label: 'Elbows at 90°', weight: 2, joints: [13, 14, 15, 16],
        cue: { low: 'Lift your hands a little: forearms level', high: 'Bend your elbows to 90°' },
        value: b => (b.arms.L.angle + b.arms.R.angle) / 2, min: 70, max: 110, soft: 20,
      },
      {
        id: 'tucked', label: 'Elbows at your sides', cue: 'Tuck your elbows in against your sides', joints: [11, 12, 13, 14],
        value: b => Math.max(lean(b.arms.L.a, b.arms.L.b), lean(b.arms.R.a, b.arms.R.b)), max: 25, soft: 20,
      },
      {
        id: 'level', label: 'Forearms level', cue: 'Keep your forearms level, palms up', joints: [13, 14, 15, 16],
        value: b => Math.max(tilt(b.arms.L.b, b.arms.L.c), tilt(b.arms.R.b, b.arms.R.c)), max: 20, soft: 20,
      },
      upright(10, 'Stand tall, don’t lean back', 12),
    ],
    figure: () => ({ view: 'side', torso: 180, legs: { L: [2, 0], R: [-2, 0] }, arms: { L: [3, 93], R: [1, 91] } }),
  },

  {
    id: 'claws', name: 'Showing Claws, Spreading Wings', native: 'Chū Zhǎo Liàng Chì', view: 'side', sides: false, camera: true,
    areas: { upper: 1 }, style: 'soft', coins: 0.8, sash: 'green',
    hint: 'Stand side-on to the phone',
    video: 'yi jin jing show claws spread wings',
    about: 'A Yi Jin Jing posture: the palms push slowly forward from the chest until the arms are straight in front at shoulder height, fingers up and spread. Works the fronts of the shoulders and the arms.',
    masteryTarget: 600,
    levels: [
      { name: 'Pushing palms', target: 60, desc: 'Feet hip width, knees soft. From your chest, push your palms slowly forward until your arms are straight in front at shoulder height, palms facing away, fingers pointing up.' },
      { name: 'Spreading wings', target: 120, desc: 'Spread your fingers wide and press out through the heels of the hands, as if pushing a wall away. Shoulders down.' },
      { name: 'Long push', target: 240, desc: 'The same, held longer, breathing slowly. Arms stay level.' },
      { name: 'Unmoving claws', target: 360, desc: 'Completely still, for longer again. Press forward a little more with every out-breath.' },
    ],
    criteria: () => [
      ...armsAtShoulders({ low: 'Raise your arms to shoulder height', high: 'Lower your arms to shoulder height' }),
      {
        id: 'forward', label: 'Arms forward', cue: 'Reach straight out in front', joints: [13, 14, 15, 16],
        value: b => Math.min(Math.abs(b.arms.L.c.x - b.arms.L.a.x) / b.arms.L.len, Math.abs(b.arms.R.c.x - b.arms.R.a.x) / b.arms.R.len), min: 0.85, soft: 0.25,
      },
      upright(10, 'Stand tall', 12),
    ],
    figure: () => ({ view: 'side', torso: 180, legs: { L: [2, 0], R: [-2, 0] }, arms: { L: [90, 90], R: [88, 88] } }),
  },

  {
    id: 'wings', name: 'Iron Wings', native: '', view: 'front', sides: false, camera: true,
    areas: { upper: 1 }, style: 'hard',
    video: 'isometric arms out to the sides hold',
    about: 'Arms held straight out to the sides at shoulder height: a classic kung fu shoulder endurance drill. Simple, and much harder than it looks after the first minute.',
    masteryTarget: 600,
    levels: [
      { name: 'Palms down', target: 60, desc: 'Feet together, standing tall. Arms straight out to the sides at shoulder height, palms down, fingers together.' },
      { name: 'Palms up', target: 120, desc: 'The same with the palms turned up. Shoulders stay down, away from your ears.' },
      { name: 'Iron fists', target: 180, desc: 'Make fists, palms down, and squeeze them. Arms level to the end.' },
      { name: 'Weighted wings', target: 300, desc: 'Hold something in each hand (a water bottle or a tin), arms straight and level.' },
    ],
    criteria: () => [
      ...armsAtShoulders({ low: 'Raise your arms to shoulder height', high: 'Lower your arms to shoulder height' }),
      {
        id: 'wide', label: 'Arms wide', cue: 'Stretch your arms out wide to the sides', joints: [15, 16],
        value: b => dist(b.arms.L.c, b.arms.R.c) / b.shoulderW, min: 3, soft: 1,
      },
      upright(8, 'Stand tall', 12),
    ],
    figure: () => ({ view: 'front', torso: 180, legs: { L: [2, 0], R: [-2, 0] }, arms: { L: [90, 90], R: [-90, -90] } }),
  },
  {
    id: 'jar', name: 'Grabbing the Jar', native: 'Zhuā Tán', view: 'front', sides: false, switches: [1, 2, 3], camera: true,
    areas: { upper: 1 }, style: 'hard', sash: 'yellow',
    hint: 'Face the phone',
    video: 'kung fu jar training grip strength',
    about: 'Traditional kung fu grip training: holding a jar by its rim with the fingertips, arm out from the body. It loads the tendons of the fingers, hand and forearm, which few other holds reach. Use something wide and unbreakable you can pinch with your fingertips, 7 cm or more across: a plastic jar or tub by its rim, or a wide reusable bottle by its base. Fill it with sand, rice, dried beans or water, so you can set the weight, and train over carpet or a mat so a drop doesn’t matter. How heavy: fill it until the last 10 seconds of each hold are hard, and add more when they aren’t. For most people that’s 1.5–3 kg; a kilo or less does very little. The camera checks your arm; the grip is on your honour: fingertips on one side, thumb on the other, palm off.',
    masteryTarget: 120,
    levels: [
      { name: 'Shoulder height', target: 60, desc: 'Pinch the jar with your fingertips, thumb on the other side, palm off. Arm straight out to the side at shoulder height, wrist level. Fill it so the last 10 seconds are hard. One hand, then switch halfway.' },
      { name: 'Long hold', target: 120, desc: 'Longer on each hand, at shoulder height. Same rule: the last 10 seconds should be hard, so add weight when they aren’t.' },
      { name: 'Heavy jar', target: 90, desc: 'Fill it heavier, until your grip only just lasts its time on each hand. If it starts to slip, set it down: that’s the end of the set, not a failure.' },
      { name: 'Two jars', target: 60, desc: 'A jar in each hand, both arms straight out to the sides at shoulder height, filled so the end is hard. Shoulders down, wrists level.' },
    ],
    criteria: level => {
      if (level === 4) return [
        ...armsAtShoulders({ low: 'Raise both arms to shoulder height', high: 'Lower your arms to shoulder height' }),
        {
          id: 'wide', label: 'Arms wide', cue: 'Arms straight out to the sides', joints: [15, 16],
          value: b => dist(b.arms.L.c, b.arms.R.c) / b.shoulderW, min: 3, soft: 1,
        },
        upright(8, 'Stand tall', 12),
      ];
      // One arm: the one held further out. Its angle from hanging straight down, in degrees.
      const raised = b => [b.arms.L, b.arms.R].sort((x, y) => lean(y.a, y.c) - lean(x.a, x.c))[0];
      return [
        {
          id: 'arm', label: 'Arm at shoulder height', weight: 2, joints: [11, 12, 13, 14, 15, 16],
          cue: { low: 'Raise your arm to shoulder height', high: 'Lower your arm to shoulder height' },
          value: b => lean(raised(b).a, raised(b).c), min: 78, max: 105, soft: 20,
        },
        {
          id: 'straight', label: 'Straight arm', cue: 'Straighten your arm', joints: [11, 12, 13, 14, 15, 16],
          value: b => raised(b).angle, min: 150, soft: 30,
        },
        upright(8, 'Stand tall, don’t lean away from the jar', 12),
      ];
    },
    figure: level => {
      return {
        view: 'front', torso: 180, legs: { L: [2, 0], R: [-2, 0] },
        arms: { L: [90, 90], R: level === 4 ? [-90, -90] : [-6, -3] },
        // Fingers hooked down over the jar's rim.
        hands: level === 4 ? { L: 0, R: 0 } : { L: 0 },
      };
    },
  },

  {
    id: 'drawbow', name: 'Drawing the Bow', native: 'Zuǒ Yòu Kāi Gōng', view: 'front', sides: true, camera: true,
    areas: { upper: 0.6, legs: 0.4 }, style: 'soft', sash: 'blue',
    video: 'ba duan jin drawing the bow to shoot the vulture',
    about: 'The second of the Ba Duan Jin, held still: in a horse-riding stance, one arm pushes out straight to the side while the other draws the string back to your chest. Works the upper back and shoulders, with the legs.',
    masteryTarget: 600,
    levels: [
      { name: 'High stance', target: 60, desc: 'Feet wide, knees a little bent. One arm straight out to the side at shoulder height, index finger up, looking along it. The other fist pulled back to the front of your shoulder, elbow out at shoulder height. Then switch sides.' },
      { name: 'Drawing the bow', target: 120, desc: 'Sink a little lower. Pull the drawing elbow back further and open the chest.' },
      { name: 'Full draw', target: 240, desc: 'Lower again, thighs about 45° from level. Push the bow arm away and pull the string as if they stretch apart.' },
      { name: 'Shooting the vulture', target: 360, desc: 'Held long on each side, steady and low, eyes on the raised finger.' },
    ],
    criteria: level => {
      const bow = (b, s) => b.arms[s.key], string = (b, s) => b.arms[s.key === 'L' ? 'R' : 'L'];
      const bowIdx = s => (s.key === 'L' ? [11, 13, 15] : [12, 14, 16]), stringIdx = s => (s.key === 'L' ? [12, 14, 16] : [11, 13, 15]);
      return [
        {
          id: 'push', label: 'Bow arm straight', cue: 'Push the bow arm out straight', joints: bowIdx,
          value: (b, s) => bow(b, s).angle, min: 155, soft: 30,
        },
        {
          id: 'out', label: 'Arm out to the side', cue: 'Reach the bow arm out to the side', joints: bowIdx,
          value: (b, s) => Math.abs(bow(b, s).c.x - bow(b, s).a.x) / bow(b, s).len, min: 0.8, soft: 0.25,
        },
        {
          id: 'draw', label: 'String drawn', cue: 'Pull your fist back to your shoulder', weight: 1.5, joints: stringIdx,
          value: (b, s) => string(b, s).angle, max: 70, soft: 30,
        },
        {
          id: 'height', label: 'Arms at shoulder height', joints: s => [...bowIdx(s), ...stringIdx(s)],
          cue: { low: 'Raise your arms to shoulder height', high: 'Lower your arms to shoulder height' },
          value: (b, s) => Math.max(Math.abs(bow(b, s).c.y - bow(b, s).a.y), Math.abs(string(b, s).b.y - string(b, s).a.y)) / b.torsoLen, max: 0.25, soft: 0.3,
        },
        {
          id: 'depth', label: 'Sitting into the stance', cue: 'Bend your knees and sink a little', joints: [23, 24, 25, 26],
          value: b => Math.max(kneeDrop(b.legs.L), kneeDrop(b.legs.R)), max: by(level, [0.9, 0.8, 0.65, 0.65]), soft: 0.25,
        },
        {
          id: 'width', label: 'Wide stance', cue: 'Widen your stance', joints: [27, 28],
          value: b => dist(b.la, b.ra) / b.shoulderW, min: 1.5, soft: 0.6,
        },
        upright(12),
      ];
    },
    figure: level => {
      const thigh = by(level, [28, 38, 50, 50]), shin = 6;
      return {
        view: 'front', torso: 180,
        legs: { L: [thigh, shin], R: [-thigh, -shin] },
        arms: { L: [90, 90], R: [-90, 70] },
      };
    },
  },

  {
    id: 'oxen', name: 'Pulling Nine Oxen Tails', native: 'Dào Zhuài Jiǔ Niú Wěi', view: 'side', sides: true, camera: true,
    areas: { legs: 0.5, upper: 0.5 }, style: 'soft', sash: 'green',
    hint: 'Stand side-on to the phone',
    video: 'yi jin jing pulling nine oxen tails',
    about: 'A posture of the Yi Jin Jing, the tendon-changing classic: in a bow stance, one fist reaches forward and up while the other pulls back and down behind you, as if dragging nine oxen backwards by their tails. Squeeze both fists hard and twist the chest a little towards the back arm: the pull runs from the back heel, through the back and shoulders, to the grip. It works the legs, the grip, the forearms and the muscles between the shoulder blades.',
    masteryTarget: 600,
    levels: [
      { name: 'High stance', target: 60, desc: 'Long step forward into a short bow stance, back leg straight and both heels down. Front fist forward at about eye height, elbow a little bent, looking at it. Back arm straight behind you and down, fist clenched. Squeeze both fists. Then switch sides.' },
      { name: 'Pulling the tails', target: 120, desc: 'Sink lower into the bow. Grip both fists as hard as you can and pull them apart, as if the back hand is dragging something heavy. Pull with your back and legs, not by bending the arms.' },
      { name: 'Low pull', target: 240, desc: 'Lower again, front thigh nearly level. Turn the chest a little towards the back arm, shoulders down. Breathe slowly through the nose.' },
      { name: 'Nine oxen', target: 360, desc: 'Front thigh level, held long on each side. Back heel pressed into the floor, both fists squeezing to the end.' },
    ],
    criteria: level => {
      // Facing: the way the front foot is from the back one. The front fist is the one
      // further that way, the back fist the other, whichever side leads.
      const facing = s => Math.sign(s.main.c.x - s.other.c.x) || 1;
      const ahead = (arm, s) => (arm.c.x - arm.a.x) * facing(s) / arm.len;
      const arms = (b, s) => (ahead(b.arms.L, s) >= ahead(b.arms.R, s) ? [b.arms.L, b.arms.R] : [b.arms.R, b.arms.L]);
      const ARMS = [11, 12, 13, 14, 15, 16];
      return [
        {
          id: 'front', label: 'Front knee bend', cue: 'Bend your front knee more', weight: 2,
          joints: s => s.main.idx, value: (b, s) => s.main.angle, max: by(level, [145, 130, 115, 105]), soft: 25,
        },
        {
          id: 'back', label: 'Straight back leg', cue: 'Straighten your back leg',
          joints: s => s.other.idx, value: (b, s) => s.other.angle, min: 160, soft: 25,
        },
        {
          id: 'stride', label: 'Long stance', cue: 'Lengthen your stance', joints: [27, 28],
          value: (b, s) => Math.abs(s.main.c.x - s.other.c.x) / s.other.len, min: 0.7, soft: 0.35,
        },
        upright(15),
        {
          id: 'reach', label: 'Front fist forward', cue: 'Reach your front fist forward', joints: ARMS,
          value: (b, s) => ahead(arms(b, s)[0], s), min: 0.35, soft: 0.3,
        },
        {
          id: 'height', label: 'Front fist at eye height', joints: ARMS,
          cue: { low: 'Raise your front fist to eye height', high: 'Lower your front fist to eye height' },
          value: (b, s) => (arms(b, s)[0].a.y - arms(b, s)[0].c.y) / b.torsoLen, min: -0.1, max: 0.8, soft: 0.3,
        },
        {
          id: 'pull', label: 'Back arm pulling', cue: 'Pull your back fist further behind you', weight: 1.5, joints: ARMS,
          value: (b, s) => -ahead(arms(b, s)[1], s), min: 0.4, soft: 0.3,
        },
        {
          id: 'straight', label: 'Straight back arm', cue: 'Straighten the back arm and pull', joints: ARMS,
          value: (b, s) => arms(b, s)[1].angle, min: 145, soft: 30,
        },
      ];
    },
    figure: level => {
      const thigh = by(level, [40, 55, 70, 80]);
      const h = 22 * Math.cos(thigh * Math.PI / 180) + 22;
      const back = -Math.acos(h / 44) * 180 / Math.PI;
      return {
        view: 'side', torso: 180,
        legs: { L: [thigh, 0], R: [back, back] },
        // Front fist forward and up at about eye height; back arm straight, behind and down.
        arms: { R: [100, 135], L: [-40, -40] },
      };
    },
  },

  {
    id: 'palms', name: 'Pressing Palms', native: 'Hé Zhǎng', view: 'front', sides: false, camera: true,
    areas: { upper: 1 }, style: 'hard', coins: 0.9, sash: 'green',
    video: 'isometric palm press chest exercise',
    about: 'The palms-together salute turned into a strength hold: press your palms into each other as hard as you can in front of your chest. Works the chest, shoulders and arms with nothing but yourself to push against.',
    masteryTarget: 300,
    levels: [
      { name: 'Prayer press', target: 45, desc: 'Stand tall. Palms together in front of your chest, fingers up, forearms level and elbows out to the sides. Press the palms together firmly.' },
      { name: 'Firm press', target: 90, desc: 'Press harder, about three quarters of your strength. Keep breathing; don’t hold your breath.' },
      { name: 'Forward press', target: 120, desc: 'Slide your pressed hands a fist’s width forward from your chest, elbows still level. Press with everything.' },
      { name: 'Iron palms', target: 180, desc: 'Full pressure, held long. Shoulders down, chest open, steady breaths.' },
    ],
    criteria: () => [
      {
        id: 'together', label: 'Palms together', cue: 'Press your palms together in the middle', weight: 1.5, joints: [15, 16],
        value: handsOffCentre, max: 0.3, soft: 0.25,
      },
      {
        id: 'chest', label: 'Hands at chest', joints: [15, 16], cue: { low: 'Lower your hands to your chest', high: 'Raise your hands to your chest' },
        value: b => (mid(b.arms.L.c, b.arms.R.c).y - b.sh.y) / b.torsoLen, min: -0.05, max: 0.5, soft: 0.25,
      },
      {
        id: 'elbows', label: 'Elbows out', cue: 'Lift your elbows out to the sides', joints: [13, 14],
        value: b => Math.abs(b.arms.L.b.x - b.arms.R.b.x) / b.shoulderW, min: 1.4, soft: 0.5,
      },
      {
        id: 'level', label: 'Forearms level', cue: 'Lift your elbows: forearms level', joints: [13, 14, 15, 16],
        value: b => Math.max(tilt(b.arms.L.b, b.arms.L.c), tilt(b.arms.R.b, b.arms.R.c)), max: 25, soft: 20,
      },
      upright(8, 'Stand tall', 12),
    ],
    figure: () => ({ view: 'front', torso: 180, legs: { L: [2, 0], R: [-2, 0] }, arms: { L: [35, -90], R: [-35, 90] } }),
  },

  {
    id: 'prone', name: 'Prone Y', native: '', view: 'side', sides: false, camera: true,
    areas: { upper: 0.8, core: 0.2 }, style: 'hard', coins: 0.9, sash: 'yellow',
    hint: 'Phone low to the ground, side-on to you',
    video: 'prone y raise lower trap',
    about: 'Lying face down with your arms lifted in a Y. It strengthens the lower trapezius, the muscle that draws the shoulder blades back and down. When it’s weak, a tight chest wins the tug-of-war and the shoulders round forward, which makes reaching overhead harder. Few other holds reach it. To check, stand with your back and hips flat against a wall and raise your arms overhead: if your lower back has to lift off the wall before your arms get there, this hold is for you.',
    masteryTarget: 240,
    levels: [
      { name: 'Elbow lift', target: 30, desc: 'Lie face down, forehead on the floor. Clasp your hands behind your head and lift your elbows as high as they go, squeezing the shoulder blades together and down. Head and chest stay down.' },
      { name: 'Y hold', target: 45, desc: 'Face down, arms reaching past your head in a Y, thumbs pointing up. Lift both arms off the floor and hold, shoulder blades drawn down towards your back pockets. Head and chest stay down; don’t shrug.' },
      { name: 'Long Y', target: 90, desc: 'The Y held longer, arms long and straight, thumbs up. Lift from the shoulder blades, not the neck.' },
      { name: 'Weighted Y', target: 120, desc: 'Hold something light in each hand (a small water bottle or a tin) and lift into the Y. Arms straight, chest down.' },
    ],
    criteria: level => {
      const hands = b => mid(b.arms.L.c, b.arms.R.c);
      return [
        {
          id: 'down', label: 'Lying face down', cue: 'Lie face down on the floor', weight: 1.5, joints: [11, 12, 23, 24],
          value: b => tilt(b.sh, b.hip), max: 25, soft: 20,
        },
        {
          id: 'chest', label: 'Chest down', cue: 'Keep your chest on the floor; lift only your arms', joints: [11, 12, 23, 24],
          value: b => (b.hip.y - b.sh.y) / b.torsoLen, max: 0.2, soft: 0.15,
        },
        ...(level === 1 ? [
          {
            id: 'hands', label: 'Hands behind head', cue: 'Clasp your hands behind your head', joints: [0, 15, 16],
            value: b => dist(hands(b), b.nose) / b.torsoLen, max: 0.5, soft: 0.3,
          },
          {
            id: 'elbows', label: 'Elbows lifted', cue: 'Lift your elbows higher', weight: 2, joints: [11, 12, 13, 14],
            value: b => (b.sh.y - mid(b.arms.L.b, b.arms.R.b).y) / b.torsoLen, min: 0.25, soft: 0.2,
          },
        ] : [
          {
            id: 'reach', label: 'Arms past your head', cue: 'Reach your arms forward past your head', joints: [13, 14, 15, 16],
            value: b => (dist(b.hip, hands(b)) - dist(b.hip, b.sh)) / b.torsoLen, min: 0.55, soft: 0.4,
          },
          {
            id: 'lift', label: 'Arms lifted', cue: 'Lift your arms off the floor', weight: 2, joints: [11, 12, 13, 14, 15, 16],
            value: b => (b.sh.y - hands(b).y) / b.torsoLen, min: 0.12, soft: 0.15,
          },
          {
            id: 'straight', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14],
            value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 150, soft: 30,
          },
        ]),
      ];
    },
    figure: level => {
      // Face down, head to the left, flat on the floor.
      const arms = level === 1 ? [-175, -40] : [-110, -110];
      return {
        view: 'side', compact: true, torso: -90, ground: 'pelvis', groundGap: 5,
        legs: { L: [90, 90], R: [90, 90] }, arms: { L: arms, R: arms },
      };
    },
  },

  startAt(2, {
    id: 'yanfei', name: 'Little Swallow Flies', native: 'Xiǎo Yàn Fēi', view: 'side', sides: false, camera: true,
    areas: { core: 0.8, upper: 0.2 }, style: 'hard', sash: 'purple',
    hint: 'Phone low to the ground, side-on to you',
    video: 'xiao yan fei back exercise',
    about: 'A classic Chinese back exercise: lying face down, lift your chest (and later your legs) off the floor like a swallow in flight. Strengthens the lower back, the backs of the shoulders and the glutes.',
    masteryTarget: 180,
    levels: [
      { name: 'Swallow', target: 30, desc: 'Lie face down, arms by your sides, palms up. Lift your chest and your straight legs off the floor together; only your belly and hips stay down. Look at the floor just ahead.' },
      { name: 'Flying swallow', target: 45, desc: 'Chest and legs up, and lift your arms back beside you like wings, squeezing your shoulder blades together.' },
      { name: 'Superman', target: 60, desc: 'Chest and legs up with your arms stretched forward past your head. The hardest lever for the back.' },
      { name: 'Long superman', target: 120, desc: 'Superman, held long. Keep breathing, and reach long through your fingers and toes.' },
    ],
    criteria: level => [
      {
        id: 'down', label: 'Lying face down', cue: 'Lie face down on the floor', joints: [11, 12, 23, 24],
        value: b => tilt(b.sh, b.hip), max: 40, soft: 20,
      },
      {
        id: 'chest', label: 'Chest lifted', cue: 'Lift your chest off the floor', weight: 1.5, joints: [11, 12, 23, 24],
        value: b => (b.hip.y - b.sh.y) / b.torsoLen, min: 0.2, soft: 0.15,
      },
      ...(level > 1 ? [
        {
          id: 'legs', label: 'Legs lifted', cue: 'Lift your legs off the floor', joints: [23, 24, 25, 26, 27, 28],
          value: b => (b.hip.y - anklesMid(b).y) / b.torsoLen, min: 0.08, soft: 0.1,
        },
        {
          id: 'straight', label: 'Straight legs', cue: 'Straighten your legs', joints: [25, 26],
          value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 150, soft: 30,
        },
      ] : []),
      ...(level === 4 ? [{
        id: 'reach', label: 'Arms forward', cue: 'Stretch your arms forward past your head', joints: [13, 14, 15, 16],
        value: b => (dist(b.hip, mid(b.arms.L.c, b.arms.R.c)) - dist(b.hip, b.sh)) / b.torsoLen, min: 0.6, soft: 0.4,
      }] : []),
    ],
    figure: level => {
      // Face down, head to the left, resting on the belly and hips.
      const up = 18, legs = level === 1 ? [88, 88] : [102, 102];
      const arms = level === 4 ? [-(90 + up + 5), -(90 + up + 5)] : level === 3 ? [112, 112] : [96, 96];
      return {
        view: 'side', compact: true, torso: -(90 + up), ground: 'pelvis', groundGap: 5,
        legs: { L: legs, R: legs }, arms: { L: arms, R: arms },
      };
    },
  }),

  {
    id: 'backbend', name: 'Back Bend', native: 'Xià Yāo', view: 'side', sides: false, camera: true,
    areas: { mobility: 0.6, core: 0.2, upper: 0.2 }, style: 'soft', sash: 'orange',
    hint: 'Phone low to the ground, side-on to you',
    video: 'sphinx cobra bridge wheel pose progression',
    about: 'Lowering the waist (xià yāo) is Shaolin’s backbend. Most holds fold you forward or keep you flat; this one opens the front of the body (spine, chest, shoulders and hip flexors) and, at the wheel, loads the wrists bent back. Press into each position rather than hanging in it: holding a stretch under load is what tendons respond to.',
    masteryTarget: 120,
    levels: [
      { name: 'Sphinx', target: 60, desc: 'Lie face down, elbows under your shoulders and forearms flat on the floor. Press your forearms down and lift your chest, shoulders away from your ears. Hips and legs stay heavy on the floor.' },
      { name: 'Cobra', target: 60, desc: 'Hands under your shoulders. Press up until your arms are straight, hips and thighs staying on the floor. Push the floor away and let your chest open forward. Stop if your lower back pinches.' },
      { name: 'Bridge', target: 90, desc: 'Lie on your back, knees bent and feet flat near your hips. Press through your heels and lift your hips as high as they go, hands reaching towards your heels. Push your chest towards your chin.' },
      { name: 'Wheel', target: 60, desc: 'On your back, hands by your ears with fingers pointing towards your shoulders, feet flat. Press up through hands and feet until your arms are straight and your back is arched. Use a mat, and come down slowly with your chin tucked.' },
    ],
    criteria: level => {
      const height = (p, b) => (anklesMid(b).y - p.y) / b.torsoLen;  // above the feet (the floor)
      if (level <= 2) return [
        {
          id: 'down', label: 'Lying face down', cue: 'Lie face down, legs long behind you', weight: 2, joints: [23, 24, 25, 26, 27, 28],
          value: b => tilt(b.hip, anklesMid(b)), max: 20, soft: 20,
        },
        {
          id: 'chest', label: 'Chest lifted', weight: 2, joints: [11, 12, 23, 24],
          cue: { low: level === 1 ? 'Press your forearms down and lift your chest' : 'Press up higher, chest forward', high: 'Ease your chest down a little' },
          value: b => (b.hip.y - b.sh.y) / b.torsoLen, min: by(level, [0.22, 0.55]), max: by(level, [0.75, 1]), soft: 0.15,
        },
        {
          id: 'hips', label: 'Hips down', cue: 'Keep your hips on the floor', joints: [23, 24, 27, 28],
          value: b => height(b.hip, b), max: 0.3, soft: 0.2,
        },
        level === 1 ? {
          id: 'arms', label: 'On your forearms', cue: 'Elbows under your shoulders, forearms flat', joints: [13, 14, 15, 16],
          value: b => Math.max(b.arms.L.angle, b.arms.R.angle), max: 125, soft: 30,
        } : {
          id: 'arms', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14, 15, 16],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 150, soft: 30,
        },
      ];
      return [
        {
          id: 'lift', label: 'Hips high', weight: 2, joints: [11, 12, 23, 24, 27, 28],
          cue: level === 3 ? 'Press through your heels, hips higher' : 'Press up, hips higher',
          value: b => height(b.hip, b), min: by(level, [0, 0, 0.45, 0.85]), soft: 0.25,
        },
        {
          id: 'arch', label: 'Hips above shoulders', cue: level === 3 ? 'Keep your shoulders on the floor' : 'Push your chest towards your hands', weight: 1.5, joints: [11, 12, 23, 24],
          value: b => (b.sh.y - b.hip.y) / b.torsoLen, min: by(level, [0, 0, 0.35, 0.1]), soft: 0.2,
        },
        {
          id: 'knees', label: 'Knees bent, feet flat', cue: 'Bend your knees, feet flat near your hips', joints: [23, 24, 25, 26, 27, 28],
          value: b => (b.legs.L.angle + b.legs.R.angle) / 2, min: level === 3 ? 50 : 70, max: level === 3 ? 115 : 150, soft: 25,
        },
        ...(level === 4 ? [
          {
            id: 'arms', label: 'Straight arms', cue: 'Press through your hands, arms straight', joints: [13, 14, 15, 16],
            value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 145, soft: 30,
          },
          {
            id: 'hands', label: 'Hands on the floor', cue: 'Hands flat on the floor by your head', joints: [15, 16, 27, 28],
            value: b => Math.abs(height(mid(b.arms.L.c, b.arms.R.c), b)), max: 0.25, soft: 0.25,
          },
        ] : []),
      ];
    },
    figure: level => {
      // Side-on, head to the left.
      if (level <= 2) {
        // Face down on the hips, chest lifted on the forearms (sphinx) or straight arms (cobra).
        const up = by(level, [20, 44]);
        const rise = 5 + 30 * Math.sin(up * DEG);  // shoulder height
        const arms = level === 1
          ? (() => { const u = Math.acos(Math.min(1, (rise - 2) / 14)) / DEG; return [-u, -90]; })()
          : (() => { const u = Math.acos(Math.min(1, (rise - 1) / 27)) / DEG; return [-u, -u]; })();
        return {
          view: 'side', compact: true, torso: -(90 + up), head: -(90 + up + 15), ground: 'pelvis', groundGap: 5,
          legs: { L: [88, 90], R: [88, 90] }, arms: { L: arms, R: [arms[0] + 2, arms[1] + 2] },
        };
      }
      if (level === 3) {
        // On the back: shoulders down, hips high, knees bent, feet flat.
        const a = 34, hip = 2 + 30 * Math.sin(a * DEG), thigh = 98;
        const knee = hip - SEG_THIGH * Math.cos(thigh * DEG);
        const shin = -Math.acos(Math.min(1, knee / SEG_SHIN)) / DEG;
        return {
          view: 'side', compact: true, torso: -(90 - a), head: -100,
          legs: { L: [thigh, shin], R: [thigh, shin] }, arms: { L: [80, 86], R: [81, 87] },
        };
      }
      // Wheel: hands and feet on the floor, hips highest, arms straight.
      const thigh = 48, shin = -10;
      const hip = SEG_THIGH * Math.cos(thigh * DEG) + SEG_SHIN * Math.cos(shin * DEG);
      const arm = -8, neck = 27 * Math.cos(arm * DEG);
      const a = Math.asin(Math.max(0, (hip - neck) / 30)) / DEG;
      return {
        view: 'side', compact: true, torso: -(90 - a), head: -25,
        legs: { L: [thigh, shin], R: [thigh, shin] }, arms: { L: [arm, arm], R: [arm + 2, arm + 2] },
      };
    },
  },

  {
    id: 'kneel', name: 'Kneeling Sit', native: '', view: 'side', sides: false, camera: true,
    areas: { mobility: 0.7, legs: 0.3 }, style: 'soft', sash: 'yellow',
    hint: 'Phone low, side-on to you',
    video: 'seiza toes tucked kneeling sit feet',
    about: 'Kneeling with your seat on your heels, as in Japanese seiza: it keeps the knees able to bend fully and the ankles and feet supple. With the toes tucked under, it stretches the soles and the big-toe joints, the base every stance stands on, which nothing else here reaches. Use a mat, and a cushion between heels and seat until you can sit back fully. Pins and needles: shift your weight or come out.',
    masteryTarget: 300,
    levels: [
      { name: 'Cushioned kneel', target: 120, desc: 'Kneel on a mat, knees together, tops of your feet flat on the floor behind you. Sit back onto a cushion resting on your heels. Back upright, hands on your thighs.' },
      { name: 'Seiza', target: 300, desc: 'No cushion: sit right back onto your heels, tops of the feet flat. Upright and still. If your ankles complain, a folded towel under them helps.' },
      { name: 'Toes tucked', target: 60, desc: 'Curl your toes under so you kneel on the balls of your feet, heels up, and sit back onto your heels. Intense on the soles: start with a little weight forward on your hands if you need to.' },
      { name: 'Long toes tucked', target: 180, desc: 'Toes tucked, sitting fully back, upright, hands on your thighs, held long. Breathe slowly into the soles of your feet.' },
    ],
    criteria: level => {
      const leg = b => (b.legs.L.c.y > b.legs.R.c.y ? b.legs.L : b.legs.R);  // the leg drawn lower
      const tucked = level >= 3;
      return [
        {
          id: 'kneel', label: 'Kneeling, knees fully bent', cue: 'Kneel and sit back towards your heels', weight: 2, joints: [23, 24, 25, 26, 27, 28],
          value: b => leg(b).angle, max: by(level, [65, 32, 40, 40]), soft: 20,
        },
        {
          id: 'seat', label: level === 1 ? 'Sitting back' : 'Sitting on your heels', cue: 'Sit back onto your heels', joints: [23, 24, 25, 26],
          value: b => (leg(b).b.y - b.hip.y) / b.torsoLen, max: by(level, [0.6, 0.36, 0.55, 0.55]), soft: 0.15,
        },
        {
          id: 'feet', label: tucked ? 'Toes tucked, heels up' : 'Tops of the feet flat', joints: [25, 26, 27, 28],
          cue: tucked ? 'Tuck your toes under, heels up' : 'Lay the tops of your feet flat',
          // How far the ankle sits above the knee, in shin lengths: ~0 with the feet flat, ~0.3 up on the toes.
          value: b => (leg(b).b.y - leg(b).c.y) / (leg(b).lowerLen || 1), ...(tucked ? { min: 0.2 } : { max: 0.15 }), soft: 0.12,
        },
        upright(15, 'Sit tall, back upright', 12),
      ];
    },
    figure: level => {
      // Side-on, facing right: knees on the floor, shins along it behind, seat on the heels.
      if (level >= 3) {
        const shin = -110, thigh = 52;
        return { view: 'side', torso: 180, legs: { L: [thigh, shin], R: [thigh + 2, shin] }, arms: { L: [25, 75], R: [23, 73] }, feet: { L: 96, R: 96 } };
      }
      const thigh = level === 1 ? 52 : 66;
      return {
        view: 'side', torso: 180, legs: { L: [thigh, -90], R: [thigh + 2, -90] }, arms: { L: [25, 75], R: [23, 73] }, feet: { L: 156, R: 156 },
        ...(level === 1 ? { props: [{ under: 'pelvis', w: 12, gap: 1 }] } : {}),
      };
    },
  },

  {
    id: 'ninety', name: 'Ninety-Ninety', native: '', view: 'front', sides: false, switches: [1, 2, 3, 4], camera: true,
    areas: { mobility: 0.8, legs: 0.2 }, style: 'soft', sash: 'yellow',
    hint: 'Sit facing the phone, the phone low',
    video: '90 90 hip stretch sitting',
    about: 'Sitting on the floor with both knees bent to 90°: one leg folded in front of you, the other out to the side and folded behind. It takes the hips to the ends of their rotation, turning out in the front leg and in in the back leg, which no stance reaches. From level 3 it becomes an active stretch: every 15 seconds you’re told to lift the back knee for 5 seconds, then relax. Switch legs halfway. A cushion under the front hip helps if you tip to one side.',
    press: { levels: [3, 4], press: 'Press: lift the back knee off the floor', relax: 'Relax, and sit tall' },
    masteryTarget: 600,
    levels: [
      { name: 'Hands down', target: 60, desc: 'Sit with your front leg folded in front of you, shin across your body, and your back leg out to the side with the knee bent so the foot points behind you. Both knees at about 90°. Hands on the floor beside you, sitting up as tall as you can. Switch legs halfway.' },
      { name: 'Hands free', target: 120, desc: 'The same, hands together at your chest. Sit tall on both sit bones, chest facing over the front shin. Switch legs halfway.' },
      { name: 'Lifting the back knee', target: 240, desc: 'Hands at your chest. When told to press, lift the back knee a little off the floor and hold it there, without leaning away; then relax. Switch legs halfway.' },
      { name: 'Long ninety-ninety', target: 360, desc: 'Long on each side, pressing and relaxing as before. Stay tall throughout. Switch legs halfway.' },
    ],
    criteria: level => [
      {
        id: 'seated', label: 'Sitting on the floor', cue: 'Sit down on the floor', weight: 2, joints: [23, 24, 25, 26],
        value: b => Math.abs(kneesMid(b).y - b.hip.y) / b.torsoLen, max: 0.3, soft: 0.25,
      },
      {
        id: 'wide', label: 'Knees out to the sides', cue: 'Front knee out to one side, back knee to the other', joints: [25, 26],
        value: b => Math.abs(b.legs.L.b.x - b.legs.R.b.x) / b.shoulderW, min: 2.2, soft: 0.8,
      },
      {
        // The back foot lies out to the side behind its knee; sitting cross-legged, both feet
        // tuck in near the middle.
        id: 'back', label: 'Back foot out to the side', cue: 'Take the back foot out to the side, behind its knee', joints: [23, 24, 27, 28],
        value: b => Math.max(Math.abs(b.la.x - b.hip.x), Math.abs(b.ra.x - b.hip.x)) / b.shoulderW, min: 1.2, soft: 0.5,
      },
      ...(level > 1 ? [{
        id: 'hands', label: 'Hands at your chest', cue: 'Bring your hands together at your chest', joints: [15, 16],
        value: b => (b.hip.y - mid(b.arms.L.c, b.arms.R.c).y) / b.torsoLen, min: 0.35, soft: 0.25,
      }] : []),
      upright(level === 1 ? 20 : 12, 'Sit tall', 12),
    ],
    figure: level => ({
      // Facing the camera: the front leg folded across in front, the back leg out to the
      // side with its shin going back behind (seen end-on, so drawn rising away), the front
      // shin a little lower as it's nearer the camera.
      view: 'front', torso: 180, ground: 'pelvis', groundGap: 2,
      legs: { L: [84, -66], R: [-86, -158] },
      arms: level === 1 ? { L: [25, 25], R: [-25, -25] } : { L: [30, -95], R: [-30, 95] },
    }),
  },

  startAt(2, {
    id: 'nordic', name: 'Reverse Nordic', native: '', view: 'side', sides: false, camera: true,
    areas: { legs: 0.8, core: 0.2 }, style: 'hard', coins: 1.3, sash: 'red',
    hint: 'Phone low, side-on to you',
    video: 'reverse nordic hold',
    about: 'Kneeling upright, lean back from the knees in one straight line and hold. It loads the fronts of the thighs and the tendons around the knee, which few other holds reach.',
    masteryTarget: 90,
    levels: [
      { name: 'Lean back', target: 20, desc: 'Kneel on a mat or cushion, knees hip width, shins and the tops of your feet flat behind you. Arms crossed on your chest. Squeeze your glutes and lean back about 25° from upright in one straight line from knees to shoulders: don’t bend at the hips.' },
      { name: 'Deep lean', target: 30, desc: 'About 35° back. Breathe steadily; your thighs do all the work.' },
      { name: 'Full lean', target: 30, desc: 'About 45° back, still in one straight line. Come back up slowly, and stop if your knees complain.' },
      { name: 'Long full lean', target: 60, desc: 'About 45° back, held long. Come back up slowly.' },
    ],
    criteria: level => {
      const leg = b => (b.legs.L.c.y > b.legs.R.c.y ? b.legs.L : b.legs.R);  // the leg drawn lower (on the floor)
      return [
        {
          id: 'lean', label: 'Leaning back', weight: 2, joints: [11, 12, 23, 24, 25, 26],
          cue: { low: 'Lean back further from the knees', high: 'Come up a little' },
          // Degrees the knee-to-shoulder line tips back from upright: back is the way the feet point.
          value: b => {
            const knee = leg(b).b, back = Math.sign(leg(b).c.x - knee.x) || 1;
            return Math.sign(b.sh.x - knee.x) === back ? lean(b.sh, knee) : -lean(b.sh, knee);
          },
          min: by(level, [15, 25, 35, 45]), soft: 10,
        },
        {
          id: 'line', label: 'Straight hips', cue: 'Don’t bend at the hips: one line from knees to shoulders', joints: [11, 12, 23, 24, 25, 26],
          value: b => angleAt(b.sh, b.hip, leg(b).b), min: 160, soft: 20,
        },
        {
          id: 'kneel', label: 'Kneeling', cue: 'Kneel with your shins flat on the floor', joints: [25, 26, 27, 28],
          value: b => Math.abs(leg(b).b.y - leg(b).c.y) / b.torsoLen, max: 0.2, soft: 0.2,
        },
      ];
    },
    figure: level => {
      // Side-on, facing right: shins flat behind the knees, thighs and torso in one line tipped back.
      const back = by(level, [18, 28, 38, 48]);
      return {
        view: 'side', torso: 180 + back, head: 180 + back,
        legs: { L: [back, -90], R: [back, -90] },
        arms: { L: [back + 20, back + 160], R: [back + 18, back + 158] },
      };
    },
  }),

  {
    id: 'toes', name: 'Rising on the Toes', native: '', view: 'side', sides: false, switches: [4], camera: true, uneven: [4],
    areas: { legs: 0.7, balance: 0.3 }, style: 'hard', coins: 0.9, sash: 'yellow',
    hint: 'Stand side-on to the phone, feet in view',
    video: 'calf raise hold isometric',
    about: 'Standing high on the balls of your feet and holding: it strengthens the feet, ankles and calves, the tendons every stance stands on. It comes from the last movement of the Ba Duan Jin, where you rise onto your toes.',
    masteryTarget: 240,
    levels: [
      { name: 'Heels up', target: 30, desc: 'Feet hip width, legs straight. Rise onto the balls of your feet, heels well off the floor, and hold. Weight over the big toes, not rolling out.' },
      { name: 'High and steady', target: 60, desc: 'Heels as high as they go, held longer. Stand tall through the crown of your head.' },
      { name: 'Arms overhead', target: 120, desc: 'High on your toes with both arms reaching overhead. A higher centre is harder to keep steady.' },
      { name: 'One foot', target: 120, desc: 'On the toes of one foot, the other foot tucked behind your ankle. Switch feet halfway.' },
    ],
    criteria: level => {
      const raise = f => (f.toe.y - f.heel.y) / (dist(f.heel, f.toe) || 1);  // ~0 flat, ~0.65 high on the toes
      const stand = b => (b.feet.L.toe.y > b.feet.R.toe.y ? b.feet.L : b.feet.R);
      const lifted = b => (stand(b) === b.feet.L ? b.feet.R : b.feet.L);
      const standLeg = b => (b.legs.L.c.y > b.legs.R.c.y ? b.legs.L : b.legs.R);
      return [
        {
          id: 'heels', label: 'Heels high', cue: 'Rise higher onto your toes', weight: 2, joints: [27, 28, 29, 30, 31, 32],
          value: b => (level === 4 ? raise(stand(b)) : Math.min(raise(b.feet.L), raise(b.feet.R))), min: by(level, [0.3, 0.4, 0.4, 0.3]), soft: 0.2,
        },
        {
          id: 'legs', label: 'Legs straight', cue: 'Straighten your legs', joints: [23, 24, 25, 26, 27, 28],
          value: b => (level === 4 ? standLeg(b).angle : Math.min(b.legs.L.angle, b.legs.R.angle)), min: 160, soft: 20,
        },
        upright(10, 'Stand tall', 12),
        ...(level === 3 ? [{
          id: 'reach', label: 'Arms overhead', cue: 'Reach both arms overhead', joints: [13, 14, 15, 16],
          value: b => (b.nose.y - Math.max(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.1, soft: 0.35,
        }] : []),
        ...(level === 4 ? [{
          id: 'lift', label: 'Other foot up', cue: 'Lift the other foot behind your ankle', joints: [27, 28, 31, 32],
          value: b => (stand(b).toe.y - lifted(b).toe.y) / b.torsoLen, min: 0.1, soft: 0.1,
        }] : []),
      ];
    },
    figure: level => ({
      view: 'side', torso: 180,
      legs: level === 4 ? { L: [0, 0], R: [12, -50] } : { L: [0, 0], R: [-1, -1] },
      feet: level === 4 ? { L: 40, R: 20 } : { L: 40, R: 40 },
      arms: level === 3 ? { L: [178, 182], R: [176, 180] } : { L: [6, 3], R: [-6, -3] },
    }),
  },

  {
    id: 'heel', name: 'Heel Stand', native: '', view: 'side', sides: false, camera: true,
    areas: { legs: 0.8, balance: 0.2 }, style: 'hard', coins: 0.8,
    hint: 'Stand side-on to the phone, feet in view',
    video: 'tibialis raise wall hold',
    about: 'Standing on your heels with your toes pulled up towards your shins. It works the muscle down the front of the shin, which catches each foot as it lands and spares the knees. Rising on the Toes trains the back of the lower leg; this trains the front. The camera checks that your toes are up and how far you lean back; how high the toes go is on your honour.',
    masteryTarget: 180,
    levels: [
      { name: 'Wall lean', target: 30, desc: 'Back flat against a wall, heels about a foot out from it, legs straight. Pull your toes up towards your shins as high as they go and hold them there, your weight on your heels and the wall.' },
      { name: 'Further out', target: 60, desc: 'Walk your heels further from the wall, so you lean back more and your shins work harder. Toes as high as they go.' },
      { name: 'Free heel stand', target: 60, desc: 'Away from the wall: stand on your heels with your toes lifted and your legs straight. Lean forward just enough to keep your balance.' },
      { name: 'Arms overhead', target: 120, desc: 'On your heels, toes up, with both arms reaching overhead. A higher centre is harder to keep steady.' },
    ],
    criteria: level => {
      // ~0 with the foot flat, negative with the toes lifted above the heel (about -0.4 pulled right up).
      const raise = f => (f.toe.y - f.heel.y) / (dist(f.heel, f.toe) || 1);
      // Degrees the ankle-to-shoulder line tips back from upright: back is away from the toes.
      const back = b => {
        const ankle = anklesMid(b), behind = Math.sign(ankle.x - mid(b.feet.L.toe, b.feet.R.toe).x) || 1;
        return Math.sign(b.sh.x - ankle.x) === behind ? lean(b.sh, ankle) : -lean(b.sh, ankle);
      };
      return [
        {
          id: 'toes', label: 'Toes up', cue: 'Pull your toes up towards your shins', weight: 2, joints: [27, 28, 29, 30, 31, 32],
          value: b => Math.max(raise(b.feet.L), raise(b.feet.R)), max: -0.15, soft: 0.15,
        },
        {
          id: 'legs', label: 'Legs straight', cue: 'Straighten your legs', joints: [23, 24, 25, 26, 27, 28],
          value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 160, soft: 20,
        },
        ...(level <= 2 ? [
          {
            id: 'lean', label: 'Leaning back', weight: 1.5, joints: [11, 12, 27, 28],
            cue: { low: 'Walk your heels further from the wall', high: 'Bring your heels a little closer to the wall' },
            value: back, min: by(level, [5, 11]), max: 30, soft: 6,
          },
          {
            id: 'line', label: 'Straight body', cue: 'Keep your back flat against the wall', joints: [11, 12, 23, 24, 25, 26],
            value: b => angleAt(b.sh, b.hip, anklesMid(b)), min: 160, soft: 20,
          },
        ] : [upright(15, 'Stand tall')]),
        ...(level === 4 ? [{
          id: 'reach', label: 'Arms overhead', cue: 'Reach both arms overhead', joints: [13, 14, 15, 16],
          value: b => (b.nose.y - Math.max(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.1, soft: 0.35,
        }] : []),
      ];
    },
    figure: level => {
      // Side-on, facing right, toes pulled up. The body leans back against the wall in
      // levels 1–2 (feet forward of the hips), and a little forward to balance after that.
      const back = by(level, [10, 16, -3, -3]);
      return {
        view: 'side', torso: 180 + back,
        legs: { L: [back, back], R: [back - 1, back - 1] },
        feet: { L: -28, R: -28 },
        arms: level === 4 ? { L: [178, 182], R: [176, 180] } : { L: [back + 4, back + 2], R: [back + 2, back] },
      };
    },
  },

  {
    id: 'dand', name: 'Hindu Push-up', native: 'Dand', view: 'side', sides: false, camera: true,
    areas: { upper: 0.6, mobility: 0.3, core: 0.1 }, style: 'hard', coins: 1.1, sash: 'purple',
    hint: 'Phone low to the ground, side-on to you',
    video: 'hindu push up dand how to',
    about: 'The dand, from the wrestling schools of India: a flowing push-up that dives down and scoops up, taking the shoulders through nearly their whole range while they carry your weight, and arching the upper back the way a day in a chair never does. It builds range you own more than pressing strength. Each cycle: hips high in an upside-down V → dive your chest down between your hands → scoop forward and up until your arms are straight and your chest is open → push back to the V. The camera counts each cycle. If you’ve had shoulder surgery or feel pinching at the top of the shoulder, keep the scoop shallow.',
    flow: {
      minCycle: [5, 6, 8, 8],
      dwell: [0.3, 1, 2, 2],
      say: {
        ready: 'Hands and feet on the floor, hips high in an upside-down V',
        begin: 'Hips high in a V to begin',
        start: 'Dive your chest down between your hands, then scoop forward and up',
        up: 'Dive down between your hands and scoop forward and up',
        hold: 'Arms straight, chest open… hold',
        top: 'Open your chest',
        down: 'Push your hips back up into the V',
        aims: { high: 'Scoop', low: 'Hips high' },
      },
      // The start: an upside-down V, hips high above the hands and feet.
      low: () => [
        {
          id: 'hips', label: 'Hips high', cue: 'Push your hips up high', weight: 1.5, joints: HIPS_SHOULDERS,
          value: b => (b.sh.y - b.hip.y) / b.torsoLen, min: 0.35, soft: 0.25,
        },
        {
          id: 'feet', label: 'Hips over your feet', cue: 'Lift your hips up away from your feet', joints: [23, 24, 27, 28],
          value: b => (anklesMid(b).y - b.hip.y) / ((b.legs.L.len + b.legs.R.len) / 2), min: 0.5, soft: 0.25,
        },
        {
          id: 'arms', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 140, soft: 35,
        },
      ],
      lowFigure: () => ({ view: 'side', compact: true, torso: -45, legs: { L: [24, 24], R: [24, 24] }, arms: { L: [-45, -45], R: [-43, -43] } }),
    },
    masteryTarget: 100,
    levels: [
      { name: 'Dand', target: 5, desc: 'Hands and feet on the floor a little wider than your shoulders, hips high in an upside-down V. Bend your elbows and dive your chest down between your hands, skimming the floor, then scoop forward and up until your arms are straight and your chest is open. Push your hips back up to the V. At least 5 seconds each cycle.' },
      { name: 'Steady dand', target: 10, desc: 'Pause for a moment at the top, chest open and shoulders down, away from your ears. At least 6 seconds each.' },
      { name: 'Slow dand', target: 20, desc: 'Pause for two seconds at the top and look up. Let each cycle take 8 seconds or more, and lower back to the V just as slowly.' },
      { name: 'Long dand', target: 40, desc: 'Slow cycles without stopping. Keep the dive low and the scoop smooth to the end.' },
    ],
    // The high position (the scoop: hips low, arms straight, chest up); the start is flow.low.
    criteria: () => [
      {
        id: 'chest', label: 'Chest up', cue: 'Scoop up: lift your chest', weight: 1.5, joints: HIPS_SHOULDERS,
        value: b => (b.hip.y - b.sh.y) / b.torsoLen, min: 0.4, soft: 0.25,
      },
      {
        id: 'low', label: 'Hips low', cue: 'Let your hips sink towards the floor', joints: [23, 24, 27, 28],
        value: b => tilt(b.hip, anklesMid(b)), max: 30, soft: 20,
      },
      {
        id: 'arms', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14],
        value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 150, soft: 30,
      },
    ],
    figure: () => ({
      // Face down, head to the left: arms straight down to the floor, hips low, chest lifted.
      view: 'side', compact: true, torso: -129, legs: { L: [80, 80], R: [80, 80] }, arms: { L: [0, 0], R: [2, 2] },
    }),
  },

  {
    id: 'airplane', name: 'Hip Airplane', native: '', view: 'side', sides: false, switches: [1, 2, 3, 4], camera: true, uneven: [1, 2, 3, 4],
    areas: { balance: 0.5, mobility: 0.3, legs: 0.2 }, style: 'hard', coins: 1.2, sash: 'purple',
    hint: 'Stand side-on to the phone',
    video: 'hip airplane exercise',
    about: 'Balanced on one leg and tipped forward, turn your hips open towards the ceiling and slowly back. Walking hands your whole weight to one hip while the pelvis turns over it; this trains that turn, which sitting takes away first. Your balance will give out before your strength does. The camera counts each cycle: it checks the hinge and the back leg, and sees the hips and shoulders open. If you’ve had a hip replacement, check with your surgeon or physio first.',
    flow: {
      minCycle: [5, 6, 8, 8],
      dwell: [0.3, 1, 2, 2],
      say: {
        ready: 'Balance on one leg and hinge forward, back leg reaching behind you',
        begin: 'Hinge forward on one leg to begin',
        start: 'Slowly turn your hips open towards the ceiling',
        up: 'Turn your hips open towards the ceiling',
        hold: 'Hips open… hold',
        top: 'Hips open',
        down: 'Slowly turn your hips back to face the floor',
        aims: { high: 'Open', low: 'Closed' },
      },
      low: level => [...airplaneHinge(level), {
        id: 'closed', label: 'Hips facing the floor', cue: 'Turn your hips back to face the floor', joints: HIPS_SHOULDERS,
        value: hipsOpen, max: 0.12, soft: 0.12,
      }],
      lowFigure: level => airplaneFigure(level, 0),
    },
    masteryTarget: 40,
    levels: [
      { name: 'Airplane', target: 6, desc: 'Stand on one leg, knee soft. Hinge forward and reach the other leg straight back until your body is tipped about 45° from upright. Turn your hips open towards the ceiling, then slowly back to face the floor. The back leg stays where it is. Switch legs halfway. At least 5 seconds each cycle.' },
      { name: 'Lower airplane', target: 10, desc: 'Hinge further: body and back leg about 30° from level. Pause for a moment with your hips open. At least 6 seconds each.' },
      { name: 'Level airplane', target: 16, desc: 'Body and back leg level with the floor. Pause for two seconds open, and take 8 seconds or more each cycle.' },
      { name: 'Long airplane', target: 24, desc: 'Fully level, slow cycles, half on each leg. Stay low the whole time.' },
    ],
    // The high position (hips turned open); the start is flow.low.
    criteria: level => [...airplaneHinge(level), {
      id: 'open', label: 'Hips open', cue: 'Turn your hips open towards the ceiling', weight: 1.5, joints: HIPS_SHOULDERS,
      value: hipsOpen, min: 0.25, soft: 0.15,
    }],
    figure: level => airplaneFigure(level, 70),
  },

  startAt(2, {
    id: 'fingertips', name: 'Fingertip Plank', native: '', view: 'side', sides: false, camera: true,
    areas: { upper: 0.6, core: 0.4 }, style: 'hard', coins: 1.3, sash: 'black',
    hint: 'Phone low to the ground, side-on to you',
    video: 'fingertip plank hold',
    about: 'A plank on your fingertips, palms off the floor: Shaolin’s classic way to strengthen the fingers, hands and forearms. The camera checks the plank and that your wrists are lifted off the floor; how many fingers you use is on your honour. Build up slowly, and keep the fingers slightly bent, never bending backwards.',
    masteryTarget: 60,
    levels: [
      { name: 'Fingertip plank', target: 20, desc: 'Hands under your shoulders, fingers spread. Rise onto your fingertips, palms and wrists off the floor, and hold a straight plank from shoulders to heels on all ten fingertips. Keep the fingers firm and slightly bent.' },
      { name: 'Long fingertip plank', target: 45, desc: 'Longer on the fingertips, not collapsing flat.' },
      { name: 'Three fingers', target: 30, desc: 'Thumb, index and middle finger on each hand only. On your honour: the camera can’t count fingers.' },
      { name: 'Two fingers', target: 30, desc: 'Thumb and index finger on each hand only, again on your honour. Build up to it over weeks, not days.' },
    ],
    criteria: level => {
      const end = level === 1 ? kneesMid : b => (b.la.y > b.ra.y ? b.la : b.ra);
      const wristLift = arm => b => (b.tips[arm].y - b.arms[arm].c.y) / (b.arms[arm].lowerLen || 1);
      return [
        {
          id: 'line', label: 'Straight body', weight: 2, joints: [11, 12, 23, 24, 25, 26, 27, 28],
          cue: { high: 'Tighten your stomach, lift your hips', low: 'Lower your hips into a straight line' },
          value: b => hipSag(b, end(b)), min: -0.06, max: 0.04, soft: 0.06,
        },
        {
          id: 'down', label: 'In the plank', cue: 'Get down into the plank', weight: 2, joints: [11, 12, 27, 28],
          value: b => tilt(b.sh, end(b)), max: by(level, [42, 32, 32, 32]), soft: 20,
        },
        {
          id: 'arms', label: 'Straight arms', cue: 'Straighten your arms', joints: [13, 14],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 155, soft: 30,
        },
        {
          // A gate: a plank on flat palms is a different hold, however good the plank.
          id: 'tips', label: 'On fingertips', cue: 'Rise onto your fingertips, palms off the floor', weight: 1.5, gate: true, joints: [15, 16, 19, 20],
          value: b => Math.min(wristLift('L')(b), wristLift('R')(b)), min: 0.15, soft: 0.12,
        },
        ...(level > 1 ? [{
          id: 'knees', label: 'Straight legs', cue: 'Lock your knees', joints: [25, 26],
          value: b => Math.min(b.legs.L.angle, b.legs.R.angle), min: 160, soft: 20,
        }] : []),
      ];
    },
    figure: level => {
      // Face down, head to the left, on the fingertips: the hands add their length under the wrists.
      const hands = { L: 0, R: 2 }, rise = 27 + 4;
      if (level === 1) {
        const a = Math.asin(rise / 52) / DEG;
        return { view: 'side', compact: true, torso: -(90 + a), legs: { L: [90 - a, 90], R: [90 - a, 90] }, arms: { L: [0, 0], R: [2, 2] }, hands };
      }
      const a = Math.asin(rise / 74) / DEG;
      return { view: 'side', compact: true, torso: -(90 + a), legs: { L: [90 - a, 90 - a], R: [90 - a, 90 - a] }, arms: { L: [0, 0], R: [2, 2] }, hands };
    },
  }),

  {
    id: 'bear', name: 'Bear Crawl Hold', native: '', view: 'side', sides: false, switches: [3, 4], camera: true, uneven: [3, 4],
    areas: { core: 0.6, upper: 0.2, legs: 0.2 }, style: 'hard', coins: 1.1, sash: 'purple',
    hint: 'Phone low to the ground, side-on to you',
    video: 'bear crawl hold',
    about: 'On hands and toes with your knees hovering just off the floor: a hold for the core, shoulders and thighs together. From the side, hovering knees look just like resting ones, so the camera checks your shape and the hover is on your honour.',
    masteryTarget: 180,
    levels: [
      { name: 'Hover', target: 30, desc: 'Start on hands and knees: hands under your shoulders, knees under your hips, toes tucked under. Press into your hands and lift your knees 2–3 cm off the floor. Back flat, knees still bent at 90°. If your knees touch down, that’s a rest, not the hold.' },
      { name: 'Long hover', target: 60, desc: 'Knees hovering 2–3 cm off the floor, held longer. Keep the back flat as a table; don’t let your hips rise.' },
      { name: 'Reach', target: 90, desc: 'Knees hovering, reach one arm straight forward, level with your back. Switch arms halfway.' },
      { name: 'Bear bird dog', target: 90, desc: 'Knees hovering, reach one arm forward and the opposite leg straight back, both level with your back. Switch sides halfway. The supporting knee stays just off the floor.' },
    ],
    criteria: level => {
      const support = b => (lean(b.legs.L.a, b.legs.L.c) < lean(b.legs.R.a, b.legs.R.c) ? b.legs.L : b.legs.R);
      const reachLeg = b => (support(b) === b.legs.L ? b.legs.R : b.legs.L);
      const reachArm = b => (lean(b.arms.L.a, b.arms.L.c) > lean(b.arms.R.a, b.arms.R.c) ? b.arms.L : b.arms.R);
      return [
        {
          id: 'flat', label: 'Flat back', cue: 'Keep your back flat as a table', weight: 1.5, joints: HIPS_SHOULDERS,
          value: b => tilt(b.sh, b.hip), max: 15, soft: 15,
        },
        {
          id: 'knee', label: 'Knees at 90°', cue: { low: 'Knees under your hips', high: 'Bend your knees to 90°' }, joints: [23, 24, 25, 26, 27, 28],
          value: b => support(b).angle, min: 65, max: 115, soft: 25,
        },
        {
          id: 'thigh', label: 'Knees under hips', cue: 'Bring your knees under your hips', joints: [23, 24, 25, 26],
          value: b => lean(support(b).a, support(b).b), max: 25, soft: 20,
        },
        {
          id: 'arms', label: 'Arms straight', cue: 'Press into straight arms', joints: [11, 12, 13, 14, 15, 16],
          value: b => Math.min(b.arms.L.angle, b.arms.R.angle), min: 150, soft: 30,
        },
        ...(level >= 3 ? [{
          id: 'reach', label: 'Arm forward', cue: 'Reach one arm forward, level with your back', weight: 1.5, joints: [13, 14, 15, 16],
          value: b => lean(reachArm(b).a, reachArm(b).c), min: 70, soft: 20,
        }] : []),
        ...(level === 4 ? [{
          id: 'leg', label: 'Leg back', cue: 'Reach the opposite leg straight back', weight: 1.5, joints: [23, 24, 25, 26, 27, 28],
          value: b => lean(reachLeg(b).a, reachLeg(b).c), min: 70, soft: 20,
        }] : []),
      ].map(c => (c.id === 'knee' || c.id === 'thigh' || c.id === 'arms') && level >= 3
        // With a hand or foot lifted, judge the supporting limbs only.
        ? { ...c, value: c.id === 'arms' ? b => (reachArm(b) === b.arms.L ? b.arms.R : b.arms.L).angle : c.value } : c);
    },
    figure: level => {
      // Side-on, facing right. Hands under shoulders, knees under hips hovering just off the floor, on the toes.
      const shin = -(90 - Math.asin(3 / 22) / DEG);
      const arms = level >= 3 ? { R: [0, 0], L: [90, 90] } : { R: [0, 0], L: [2, 2] };
      return {
        view: 'side', compact: true, torso: 90 + Math.asin(2 / 30) / DEG,
        legs: { L: level === 4 ? [-90, -90] : [0, shin], R: [0, shin] },
        arms,
      };
    },
  },

  // ---- Balance and stillness: scored mostly on how little you move ----
  // `still` holds have a sway meter (body.sway, see SwayMeter): their position checks are
  // loose, and the score comes mainly from staying steady.

  {
    id: 'balance', name: 'One-Leg Balance', native: 'Dú Lì', view: 'side', sides: true, camera: true, still: true,
    areas: { balance: 0.8, legs: 0.2 }, style: 'soft', coins: 0.9, sash: 'orange',
    hint: 'Stand side-on to the phone',
    video: 'standing on one leg balance training',
    about: 'Balance as its own practice: standing on one leg, scored on how still you stay rather than the exact shape. Fix your eyes on one spot and let the standing foot grip the floor.',
    masteryTarget: 240,
    levels: [
      { name: 'Foot off the floor', target: 60, desc: 'Stand on one leg and lift the other foot just off the floor, hands together at your chest. Stay as still as you can. Then switch legs.' },
      { name: 'Knee up', target: 120, desc: 'Raise the other knee to hip height. Keep the standing leg long and your gaze steady.' },
      { name: 'Hands overhead', target: 240, desc: 'Knee up, and reach both hands overhead. A higher centre is harder to keep still.' },
      { name: 'Eyes closed', target: 120, desc: 'Knee up, hands at your chest, eyes closed. Without your eyes, every wobble shows. (The camera can’t see your eyes, so that part is on your honour.)' },
    ],
    criteria: level => gates([
      {
        id: 'still', label: 'Steady', cue: 'Find a spot to look at and settle', weight: 3, joints: [11, 12, 23, 24],
        value: b => b.sway ?? 0, max: by(level, [0.03, 0.027, 0.03, 0.035]), soft: 0.025,
      },
      {
        id: 'lift', label: 'Foot lifted', joints: s => s.other.idx,
        cue: level === 1 ? 'Lift your foot off the floor' : 'Raise your knee to hip height',
        value: (b, s) => (s.main.c.y - s.other.c.y) / b.torsoLen, min: level === 1 ? 0.1 : 0.45, soft: 0.15,
      },
      {
        id: 'stand', label: 'Standing leg long', cue: 'Lengthen your standing leg', joints: s => s.main.idx,
        value: (b, s) => s.main.angle, min: 155, soft: 25,
      },
      ...(level === 3 ? [{
        id: 'reach', label: 'Hands overhead', cue: 'Reach both hands overhead', joints: [13, 14, 15, 16],
        value: b => (b.nose.y - Math.max(b.arms.L.c.y, b.arms.R.c.y)) / b.torsoLen, min: 0.1, soft: 0.35,
      }] : []),
    ]),
    figure: level => ({
      view: 'side', torso: 180,
      legs: { L: level === 1 ? [25, -40] : [90, 0], R: [0, 0] },
      arms: level === 3 ? { L: [178, 182], R: [176, 180] } : { L: [30, 150], R: [28, 152] },
    }),
  },

  {
    id: 'wuji', name: 'Standing Meditation', native: 'Wújí Zhuāng', view: 'front', sides: false, camera: true, still: true,
    areas: { stillness: 1 }, style: 'soft', coins: 0.8,
    hint: 'Face the phone, whole body in view',
    video: 'wuji standing meditation qigong',
    about: 'Wuji, “standing in emptiness”: the stillest posture of all. Stand naturally and do nothing at all, as still as a mountain. Scored almost entirely on how little you move.',
    masteryTarget: 3600,
    levels: [
      { name: 'Settling', target: 120, desc: 'Feet hip width, knees soft, arms hanging loosely at your sides. Crown up, chin slightly in. Breathe slowly and let everything settle.' },
      { name: 'Sinking', target: 300, desc: 'The same, for longer. Let your weight sink into your feet; stop correcting and simply stand.' },
      { name: 'Quiet mind', target: 900, desc: 'When thoughts wander, come back to the breath without moving.' },
      { name: 'Mountain', target: 1800, desc: 'As still as the mountain behind the temple.' },
    ],
    criteria: level => gates([
      {
        id: 'still', label: 'Still', cue: 'Let everything settle and stay still', weight: 3, joints: [0, 11, 12, 23, 24],
        // Sway in torso lengths: ~0.012 for ±1 cm of movement in any part, ~0.025 for ±2 cm.
        value: b => b.sway ?? 0, max: by(level, [0.015, 0.014, 0.013, 0.012]), soft: 0.015,
      },
      {
        id: 'arms', label: 'Arms relaxed', cue: 'Let your arms hang at your sides', joints: [13, 14, 15, 16],
        value: b => (mid(b.arms.L.c, b.arms.R.c).y - b.hip.y) / b.torsoLen, min: -0.3, soft: 0.25,
      },
      upright(8, 'Stand tall, crown up', 12),
      ...qigongLegs(),
    ]),
    figure: () => ({ view: 'front', torso: 180, legs: { L: [3, 0], R: [-3, 0] }, arms: { L: [8, 4], R: [-8, -4] } }),
  },

  {
    id: 'zuochan', name: 'Seated Meditation', native: 'Zuò Chán', view: 'front', sides: false, camera: true, still: true,
    masteryTarget: 7200,  // two hours: three would be more than a sitting
    areas: { stillness: 1 }, style: 'soft', coins: 1, sash: 'green',
    hint: 'Sit facing the phone, the phone at about chest height',
    video: 'zazen seated meditation posture',
    about: 'Chan (Zen) began at Shaolin: seated meditation is where the monks’ training started. Sit cross-legged on a cushion, or on the front of a chair, and keep still, from five minutes up to two hours. Scored on stillness and an upright back.',
    levels: [
      { name: 'First sitting', target: 300, desc: 'Sit cross-legged on a cushion (or on the front edge of a chair, feet flat). Back upright, hands resting in your lap, one palm in the other. Breathe slowly through the nose.' },
      { name: 'Counting breaths', target: 600, desc: 'Count breaths from one to ten, then start again.' },
      { name: 'Just sitting', target: 1200, desc: 'Let the breath count fall away and just sit. If your legs go numb, use a chair; stillness matters more than the shape.' },
      { name: 'Long sitting', target: 2700, desc: 'Long, unbroken stillness, as the Chan monks sit.' },
    ],
    criteria: level => gates([
      {
        id: 'still', label: 'Still', cue: 'Settle, and let the body be still', weight: 3, joints: [0, 11, 12, 23, 24],
        // Sway in torso lengths: ~0.012 for ±1 cm of movement in any part, ~0.025 for ±2 cm.
        value: b => b.sway ?? 0, max: by(level, [0.015, 0.014, 0.013, 0.012]), soft: 0.015,
      },
      {
        id: 'seated', label: 'Seated', cue: 'Sit down: cross-legged or on a chair', joints: [23, 24, 25, 26],
        value: b => Math.abs(kneesMid(b).y - b.hip.y) / b.torsoLen, max: 0.35, soft: 0.25,
      },
      {
        id: 'lap', label: 'Hands in your lap', cue: 'Rest your hands in your lap', joints: [15, 16],
        value: b => (mid(b.arms.L.c, b.arms.R.c).y - b.hip.y) / b.torsoLen, min: -0.45, max: 0.3, soft: 0.2,
      },
      upright(10, 'Sit tall, back upright', 12),
    ]),
    figure: () => ({
      view: 'front', torso: 180, ground: 'lKnee',
      legs: { L: [80, -100], R: [-80, 100] },
      arms: { L: [10, -60], R: [-10, 60] },
    }),
  },
];

export const holdById = id => HOLDS.find(h => h.id === id);

// Whether a level's pose is better filmed with the phone on its side. A 4:3 camera held
// sideways sees a quarter less height, so turning it only helps when the body (padded
// the way the auto-framing pads it) is wider than it is tall; for an upright pose it
// means standing about a third further away. Landscape when it lets you stand at least
// 10% closer.
const landscapeCache = new Map();
export function prefersLandscape(hold, level = 1) {
  const key = `${hold.id}:${level}`;
  if (!landscapeCache.has(key)) {
    const j = Object.values(buildJoints(hold.figure(level)));
    const xs = j.map(p => p[0]), ys = j.map(p => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const pw = w * 1.1 + h * 0.35, ph = h * 1.3 + w * 0.15;  // framing.js targetView's padding
    const distance = orient => (orient === 'portrait' ? Math.max(pw / 3, ph / 4) : Math.max(pw / 4, ph / 3));
    landscapeCache.set(key, distance('landscape') <= 0.9 * distance('portrait'));
  }
  return landscapeCache.get(key);
}

// How the home screen groups the holds, each group roughly easiest to hardest. Plans
// (plans.js) refer to the groups by key.
// Holds that work two areas sit where most of the effort goes.
export const HOLD_GROUPS = [
  { key: 'stances', name: 'Stances', ids: ['horse', 'bow', 'cat', 'rest', 'drop', 'crane', 'kick', 'swallow', 'squat', 'nordic', 'toes', 'heel', 'airplane', 'ninety'] },
  { key: 'upper', name: 'Arms & upper body', ids: ['tray', 'palms', 'wings', 'prone', 'jar', 'claws', 'drawbow', 'dand', 'fingertips'] },
  { key: 'core', name: 'Core & back', ids: ['plank', 'forearm', 'sideplank', 'birddog', 'bear', 'hollow', 'bridge', 'yanfei', 'backbend'] },
  { key: 'qigong', name: 'Qigong', ids: ['post', 'weituo', 'stars', 'oxen', 'sky', 'feet'] },
  { key: 'still', name: 'Balance & stillness', ids: ['balance', 'kneel', 'wuji', 'zuochan'] },
];

export const AREAS = { legs: 'Legs', core: 'Core', upper: 'Arms & shoulders', balance: 'Balance', mobility: 'Mobility', stillness: 'Stillness' };
export const STYLES = { hard: 'Hard', soft: 'Soft' };
// The area a hold works most.
export const mainArea = hold => Object.entries(hold.areas).sort((x, y) => y[1] - x[1])[0][0];

// Landmarks that must be visible for the camera to judge a hold.
export const REQUIRED = [11, 12, 23, 24, 25, 26, 27, 28];
export const requiredFor = (hold, level) => {
  const set = new Set(REQUIRED);
  for (const c of hold.criteria(level)) if (Array.isArray(c.joints)) c.joints.forEach(j => set.add(j));
  return [...set];
};
