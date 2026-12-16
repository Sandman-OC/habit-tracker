# How the dashboard works

This guide explains the front end of the habit tracker: the one phone screen,
tonight's habit checklist, the effects, sound and vibration, and how it is
tested. Read
`how-it-works.md` first for the server side.

## The big picture

```
 iPhone, Chrome (WebKit)
 +--------------------------------------------+
 |  React screen (web/src/App.tsx)            |
 |    Hero: streak, tier, flame, countdown    |
 |    Tonight: eleven habit rows, Play buttons|
 |    Calendar: the last 26 weeks             |
 |                                            |
 |  Effect stage (web/src/effects/stage.ts)   |
 |    PixiJS canvas over the screen           |
 +--------------------------------------------+
          |  fetch /api/today, /api/history
          |  POST /api/checkins, DELETE /api/checkins/:id
          |  POST /api/celebrations/:id/seen
          v
     the habit server (serves this page at / too)
```

- **React** draws the screen from data. Each part is a *component*, a function
  that takes data and returns what to show: `Hero`, `Checklist`, `Calendar` in
  `web/src/components/`. When data changes, React redraws only what changed.
- **Vite** turns the TypeScript and React source into plain files a browser
  can load. `npm run build` writes them to `web/dist/`, and the server serves
  that folder at `/`. Built files get a content hash in their name, such as
  `index-0bOO7zq7.js`, so the phone can cache them forever; `index.html` is
  always fetched fresh, so a new deploy shows up on the next open.
- **PixiJS** draws the effects with the phone's graphics chip (WebGL), which
  is far faster than moving page elements around. **pixi-filters** adds
  ready-made screen effects: the shockwave ripple, colour split, zoom blur
  and glow.

## Running it on your PC

```sh
npm run build      # build the dashboard once
npm start          # open http://127.0.0.1:8787
```

While you change the screen, run the server in one terminal and
`npm run dev:web` in another, then open the address Vite prints. Vite reloads
the page on every save and passes `/api` calls to the server.

## The screen

| Part | What it shows | Where |
| --- | --- | --- |
| Tier and streak | The tier name in its colour and the night streak | `Hero.tsx` |
| Flame | Calm before 6 PM, flickering from 6 PM, pulsing red with STREAK IN DANGER from 9 PM until the night ends at 4 AM, while tonight is unchecked; blazing once checked | `Flame.tsx`, `clock.ts` |
| Countdown | Nights to the next tier and a bar for progress within this one | `Hero.tsx` |
| Tonight | One row per habit, and how many of the daily habits are done | `Checklist.tsx`, `habits.ts` |
| Calendar | 26 columns of weeks, Monday at the top; lit cells are nights you checked in | `Calendar.tsx` |
| Best and total | Your longest streak ever and every check-in so far | `App.tsx` |
| Data | A link under the totals to the data page | `App.tsx` |

A streak of 0 has nothing to lose, so its flame stays grey and it never shows
STREAK IN DANGER. The screen reads the server again every 30 seconds and
whenever you switch back to it, so a chat check-in appears without a reload.
When two reads overlap, only the newest one's answer is shown, so an older
answer arriving late cannot bring back a night that 4 AM has ended.

## Tonight's checklist

The Tonight card lists every habit the server has, in its order, under two
headings. DAILY, with a count such as `2 / 6`, holds evening check-in, eat
within diet, drink water (2L), 30 minutes walking, softdev practice (1 hour)
and slept 7.5 hours. THIS WEEK, with a count of quotas met such as
`1 / 5 MET`, holds food prep, gym, friends hang out, clean spaces and job
applications. Each row has the habit's icon and colour, its name, a hint, a
Play button once its activity is unlocked, and a real switch.

| Kind | Rows | What the row shows | What a tap on the switch does |
| --- | --- | --- | --- |
| Daily | check-in, diet, water, walk, softdev, sleep | On once tonight's target is met (water needs more than one glass only if its target is raised) | Off: adds a tick. On: takes back tonight's last tick |
| Weekly, once a night | food prep, gym, friends, clean spaces | "N / T this week" and a pip per tick; on once ticked tonight | Off: adds a tick. On: takes back tonight's tick |
| Weekly, no nightly limit | job applications | "N / T this week · K tonight"; on once any are ticked tonight | Always adds another tick. A minus button beside it takes back tonight's last one |

- **Taking a tick back** calls `DELETE /api/checkins/:id` with the habit's
  `lastTickId`, which removes the row from the database, so a mistaken tap
  leaves no trace in the counts. It plays nothing. Ticking again plays the
  effect again. Taking back the evening check-in takes tonight out of the
  streak until you tick it again.
- **Optional extra:** once a weekly quota is met, the row keeps its switch,
  gets a dashed border and an OPTIONAL EXTRA badge, and the server saves the
  next tick with `extra = 1`. A row that is met and cannot take another tick
  tonight shows QUOTA MET instead. Extra ticks show as hollow pips.
- **Play** appears once a habit has a tick tonight and its activity is built.
  It opens the activity, which stays playable until the night ends at 4 AM.
  So far the evening check-in's Strike the Slacker, job applications'
  Résumé Shuriken, gym's Iron Slam, drink water's Hydro Hunk, friends
  hang out's Tag Team, slept 7.5 hours' Lights Out, 30 minutes walking's
  Couch Escape, clean spaces' Scrub Down, eat within diet's Craving
  Cutter and food prep's Kitchen Rush are built.
- The DAILY heading counts the daily habits done, such as `2 / 6`.

The rules for what a row shows and what a tap does are pure functions in
`web/src/habits.ts`, read straight from the server's numbers.

## One tick, step by step

1. **By tap:** you tap a row. The page sends `POST /api/checkins` with
   `{"source": "tap", "habitId": "water"}` and plays the habit's effect at once.
2. **By chat:** you say "checking in", or log another habit, and the chat
   calls the server's tools. Your phone is not involved, so it cannot play
   anything yet. The next time you open the dashboard, `/api/today` lists
   the tick under `celebrations`, and the screen shows a sealed reward: "Tap
   to break the seal". Each habit with ticks waiting gets its own seal, one
   after another in checklist order; a seal holding several ticks of one
   habit says so, such as ×2.
3. Either way, when the effect ends (or you tap to skip it) the page sends
   `POST /api/celebrations/:id/seen`, so the reward plays once.

The sealed reward is not only for show. iPhones allow sound and the haptic
tick only after a real finger tap, so the tap that breaks the seal is what
lets the reward play with sound.

## Which effect a tick plays

`web/src/effects/registry.ts` maps each habit's `effect` name from the
server's `habits` table to the code that plays it. An effect loads its code
the first time it plays.

- `seal-slam`, the evening check-in's, is the seal slam below.
- `resume-strike`, job applications', is Résumé Strike below.
- `iron-drop`, gym's, is **Iron Drop**: see Iron Slam below.
- `tidal-burst`, drink water's, is Tidal Burst (see Tidal Burst and Hydro
  Hunk below).
- `squad-up`, friends hang out's, is Squad Up (see Squad Up and Tag Team
  below).
- `full-recharge`, slept 7.5 hours', is Full Recharge (see Full Recharge
  and Lights Out below).
- `stride-dash`, 30 minutes walking's, is Stride Dash (see Stride Dash and
  Couch Escape below).
- `sparkle-sweep`, clean spaces', is Sparkle Sweep (see Sparkle Sweep and
  Scrub Down below).
- `clean-plate`, eat within diet's, is Clean Plate (see Clean Plate and
  Craving Cutter below).
- `let-him-cook`, softdev practice's, is Let Him Cook (see Let Him Cook and
  Bug Fry below).
- `knife-rush`, food prep's, is Knife Rush (see Knife Rush and Kitchen Rush
  below).
- Every habit now has its own effect. A habit added later without one plays
  the **colour burst**
  (`burst.ts`): a ring, rays and sparks in the habit's colour from its row,
  its name and a line such as `QUOTA MET · 2 / 2 THIS WEEK`, about 1.3
  seconds.
- Ticking the last of the six daily habits plays **FULL CLEAR** after that
  habit's effect: bands in each daily habit's colour sweep in and meet in a
  white impact flash, and FULL CLEAR slams down. Taking one back and ticking
  it again plays it again.

Likewise `web/src/activities.ts` maps each habit's `minigame` name to its
activity screen. A habit's own effect or activity is one entry in each
file; `effects/overlay.ts` runs a timeline of tracks for new effects, the
same way the seal slam's does.

## The seal slam

`web/src/effects/plan.ts` decides *what* plays; `stage.ts` draws it.

Every check-in plays the **seal slam**: a red seal falls from above, squashes
onto tonight's row, throws debris and stamps CHECKED IN. Each tier adds its
row of the ladder on top of every row below it:

| Night | Tier | Adds |
| --- | --- | --- |
| 1 | Spark | white flash, the night number pops |
| 3 | Ignite | anime speed lines, a sound sting |
| 7 | Fury | screen shake, ドン ("don", a heavy-impact sound word) |
| 14 | Rampage | a black-and-white impact frame: three hard frames before the hit lands |
| 30 | Ascend | a shockwave ring that ripples the screen |
| 60 | Overdrive | lightning bolts and an RGB colour split |
| 100 | Legend | a full-screen cut-in banner with the tier name |
| 180 | Mythic | the screen cracks and shatters into falling shards |
| 365 | Transcend | gold transformation: the seal and screen turn gold, with light rays and sparks |

- An ordinary night lasts about 2 seconds.
- A **milestone** night (the night you reach a tier) plays a longer cutscene
  once: the night counts up on a black screen, the seal slams with every
  layer, then a title card names the tier you unlocked and the next one.
  It ends within 6 seconds.
- About one check-in in eight is a **Critical**: CRITICAL! in red, a second
  hit, more shake. The roll comes from the check-in's id, so replaying the
  same check-in rolls the same way.
- Any tap skips the effect.

Everything runs on one timeline of *tracks*: each track has a start and end in
milliseconds and an update function called every frame with its progress from
0 to 1. The page's own clock drives it, which is what lets the tests stop an
effect on any frame.

## Résumé Strike

Every job applications tick plays **Résumé Strike**, about 2.3 seconds:

1. A résumé pops up over the row, tilts and folds edge-on (0 to 0.4 s),
   then opens out as a paper shuriken.
2. The shuriken arcs up the screen trailing green lines (0.52 to 0.86 s).
3. It sticks: two impact frames, black with white spokes then its
   negative (0.86 to 0.92 s), the screen shakes, green cracks spread from
   it and paper scraps spray out.
4. A red rubber stamp slams down over the row: **SENT**, then the tick's
   line, such as `4 / 5 THIS WEEK`.
5. The tick that meets the week's quota adds **WEEK CLEARED** in gold, with
   a chime. Ticks past the quota stamp **EXTRA** instead, over the line
   `OPTIONAL EXTRA · 6 / 5 THIS WEEK`.

Its sounds, all made in code, are a paper rustle, the throw, a thunk and
the stamp. The code is `effects/resume/strike.ts`; the résumé and shuriken
drawings it shares with the activity are in `effects/resume/paper.ts`.

## Résumé Shuriken

Once job applications has a tick tonight, its Play button opens **Résumé
Shuriken** against the Ghoster: a faceless suit who never writes back,
drifting over a night office block. There is no score and no timer.

- **One shuriken at a time** rests at the bottom centre. The next appears
  only once the thrown one has hit or left the screen.
- **Circle to spin.** Each full circle a finger draws round it adds 1.5
  turns a second in that direction, up to 8; circling the other way slows it
  and turns it round. Lifting the finger keeps it spinning; with no finger on
  it, it loses 1 turn a second each second. A finger held on it keeps its
  spin.
- **Spin tiers** colour the paper, with a meter under it notched at each
  tier: white under 1.5, **SPIN** green from 1.5, **FAST** blue from 3,
  **BLAZING** purple from 5, **MAX** crimson with a white-hot core at 8.
  Each climb bursts a ring in the tier's colour with a whoosh and the tier's
  word. The halo, blur and speed streaks grow with the spin. At MAX it
  trembles, sheds sparks, the screen's edges glow crimson and a thin high
  whine plays.
- **Flick up to throw** from anywhere on the screen; a tap throws straight
  up. A lift that is not a fast upward flick throws nothing. The flick is
  read over the finger's last 100 ms, at 900 to 2300 units a second, so a
  circle can end in a flick in one stroke.
- **Spin curves the flight:** clockwise bends right and anticlockwise left,
  600 units a second squared sideways per turn a second, so MAX bends about
  a third of the screen on its way up.
- **Damage and hits grow with the tier.** The Ghoster has 12 health; a hit
  does 1, 2, 3, 4 or 6 from white to MAX. White lands the impact kit's
  Light hit; SPIN and FAST a Heavy hit whose tint frames are the tier's
  colour; BLAZING the same plus a crack across the screen; MAX the Finisher:
  eight impact frames through a 720 ms freeze, 1.5 s of slow motion, the
  shuriken drilling into the suit throwing sparks, a bigger crack, ズガァン
  and MAX HIT. Every hit sticks the shuriken in it and throws white sparks
  and paper strips. Every few seconds it fades out for about a second and
  throws pass straight through.
- At 0 it shreds into paper with ビリビリッ and GHOSTED BACK (at least a
  Heavy hit). About 2.6 seconds later it drops back in with full health,
  so you can keep going as long as you like.
- Hits are clean: white sparks and paper, no blood, as chosen in the plan.

The screen is `components/ShurikenScreen.tsx`; the game is
`effects/resume/shuriken.ts` and its rules, unit tested, are
`effects/resume/rules.ts`. The first tap unlocks sound, so it opens
straight into play with no start button.

## Strike the Slacker

Once tonight's check-in is done, the check-in row's Play button opens
**Strike the Slacker**: a short fight against the Slacker, a hoodie-and-slides thug drawn
in code who stands for the urge to skip. You can fight him as often as you
like that night.

1. Tap **FIGHT**. ROUND 1, then FIGHT! and a bell.
2. Put a finger on the fist at the bottom, drag it back and let go. The
   further you pull (up to about a third of the screen), the harder and
   higher the punch: a weak one lands on his legs, a full pull at his head.
   The angle of the drag aims it; the fist flies the opposite way.
3. **The pull.** The further back, the darker the screen's edges, the louder
   and higher a low rumble (`pullRumble()` in `sound.ts`), and the closer
   white speed lines close in. At a full pull the fist trembles with a white
   rim and a white rim flickers round the screen.
4. **The release.** The fist covers the distance in 120 ms as a smear (a
   streak and fading copies of the fist) while the camera punches in toward
   his head.
5. **Contact.** Every hit is the impact kit's Heavy hit: 4 impact frames in a
   320 ms freeze. A full pull (power 0.95 and up) holds 6 frames in a 500 ms
   freeze. The frames show the Slacker and the fist as one-colour
   silhouettes, the Slacker bent as the punch left him. Then a shockwave,
   cracks torn in the floor, a much deeper dent in his body, a slide back
   with dust trailing from his feet, a big sound word (バキッ on the head,
   ドゴォッ on the body, ズドン on the legs), a sub-bass boom, 0.6 s of slow
   motion as he reels, and a stagger.
6. **One punch at a time.** After a release the fist is locked for 2.5 s
   while a ring round it fills; it sits dimmed, and a pull does nothing. A
   flash and a ping say it is ready. A fumbled drag (too short, or towards
   him) throws nothing and does not lock it.
7. Hits within 3.5 seconds of each other build a combo that adds up to 60%
   damage, so punching again as soon as the fist is ready keeps it going.
   Your streak tier makes every punch hit harder: Spark ×1.00 up to
   Transcend ×1.64, shown under the health bar.
8. **K.O.** The K.O. blow is the kit's Finisher (8 frames in a 720 ms
   freeze) with 2 s of slow motion; the screen cracks like glass from the
   hit, he flies far off, spinning down to a twinkle (キラーン), then the
   K.O. banner. If 40 seconds run out first, it is TIME! and he walks away.
9. The result shows your K.O. time. The fastest is kept on the phone
   (`localStorage`) and shown before the next fight. REMATCH starts again.

Full pulls to the head K.O. in 6 at Spark and 4 at Transcend, combo or not
(a full head hit at Spark is 145 × 1.4 = 203 of his 1,200). Solid pulls
about every 3 seconds K.O. in about 29 seconds at Spark.

The game sits in `web/src/effects/fight/`, built to take more thugs later
(a gym thug, say):

- `rules.ts`: the numbers: drag to punch, damage, combo, tier bonus, the
  fist's lock (`FistLock`, 2.5 s), round length and the best time. Pure
  functions, unit tested.
- `fighter.ts`: what a thug is: size, drawing for each mood (idle, hurt,
  knocked out), hit zones and lines.
- `body.ts`: draws a thug's picture on a bendable mesh and moves its points
  with springs, which is the squash, bulge, lean and twist. A copy of the
  mesh on the same points gives the impact frames his bent silhouette.
- `engine.ts`: the round itself: input, the fist and its lock, the pull's
  screen effects, the hit presets on the impact kit (`PUNCH_HIT`,
  `MAX_PUNCH_HIT`, `KO_HIT`), effects, HUD, K.O. and TIME!. It takes any
  fighter.
- `slacker.ts`: the Slacker's drawing, zones and taunts.

A new thug is a new fighter file passed to the same engine.

## Iron Drop and Iron Slam

Gym's check-off and activity live in `web/src/effects/iron/`.

**Iron Drop** (`drop.ts`, about 2.1 seconds) plays when you tick gym:

1. A barbell loaded with one plate a side per gym session this week falls
   onto the screen with speed lines behind it.
2. At 260 ms it lands: two hard impact frames (black, then white) with the
   bar's silhouette, a shockwave, and the screen cracks out from the bar in
   orange. The gym row squashes flat under it and wobbles back, and the
   screen shakes.
3. ドゴォン ("dogon", a heavy crash) slams in with dust, white sparks and
   the tick's line, such as `1 / 2 THIS WEEK`.
4. The tick that meets the week's quota adds a gold **QUOTA MET**; a tick
   past it adds **BONUS ROUND** over its `OPTIONAL EXTRA · 3 / 2 THIS WEEK`
   line.

**Iron Slam** opens from gym's Play button. It has no score and no timer:

1. Tap **LIFT**. The Excuse, a smug lounger in a tracksuit waving a note,
   stands on the gym floor saying things like "Leg day tomorrow."
2. Tap anywhere, fast, to press the bar overhead. Each tap is a rep; the
   bar sinks back between taps, so slow taps never get it up. The bar
   carries one plate a side per gym session this week (at least one, at
   most six), and each plate makes it a tap heavier and sink a little
   faster.
3. Overhead, SWIPE DOWN appears. Swipe down and the bar slams onto the
   Excuse: a hit-stop, three black-and-white impact frames, a shockwave,
   the floor cracks, ドゴォッ and CRUSHED. Its body squashes flat on the
   fight's bendable mesh (`DeformBody.crush`) and stays flat under the bar.
4. There is no blood: white sparks fly and its note tears into paper scraps
   that flutter to the floor.
5. After about 1.6 seconds it peels itself up, springs back with a wobble,
   says "That didn't count.", and the bar is back in your hands. Leave with
   the ✕.

`rules.ts` holds the numbers (plates, taps, sinking, crush strength),
`excuse.ts` the Excuse's drawing, `slam.ts` the activity, and `barbell.ts`
the barbell and crack drawing both share. `components/IronSlamScreen.tsx`
is its start screen.

## Tidal Burst and Hydro Hunk

Drink water's tick plays **Tidal Burst** (`effects/water/tidal.ts`), about
2.1 seconds:

1. A curling wave with foam on its crest sweeps in from the left over the
   dimmed screen.
2. At 600 ms it hits the water row: an impact frame of white impact lines,
   the wave's outline and drops on black, then the same in black on white.
3. Rings spread from the row, about 70 drops fly up and fall, and ザバァッ
   ("zabaa", the sound of crashing water) slams in. Under it comes HYDRATED,
   or GLASS 2 / 3 if the water target is ever raised above one glass a night.
4. Its sounds are a surge for the wave, then a splash, a boom and bubbles.

Once water is ticked, its Play button opens **Hydro Hunk** on a sunny beach
(`components/HydroScreen.tsx`, `effects/water/`). Its slug is still
`tidal-cannon`, the name of the game it replaced, so the server and saved
habits are unchanged. There is no score or timer.

1. Tap **TOSS**. A skinny man in board shorts stands in the middle with his
   hands up; a water bottle waits at the bottom, and twelve empty bottle
   pips sit under the title.
2. Flick up from anywhere to toss the bottle; it spins along an arc. A tap,
   a slow drag or a downward flick tosses nothing. The flick's speed is the
   finger's over its last 120 ms before letting go, so resting a thumb on the
   bottle first does not weaken it. It sets how high the bottle flies, kept
   between 1,200 and 1,500 phone units a second: even the slowest toss rises
   past his hands, so its direction alone decides a catch.
3. If the bottle passes within reach of his raised hands he catches it,
   chugs it (ゴクッ ゴクッ, "goku goku", gulping, with three glugs) and
   crumples it, tosses it away and flexes with a white flash. A wide toss
   lands in the sand with a puff and MISS, and a new bottle pops up.
4. He grows with every catch. His drawing changes at the 3rd, 6th and 9th
   catch (skinny, fit, buff, huge), each change landing a light hit from the
   impact kit with his new silhouette and FIT!, BUFF! or HUGE!; in between,
   his upper body swells smoothly on a bending mesh, and each flex pumps it.
5. From the third catch, men and women walk in from both sides, one more a
   catch, up to ten. They cheer, hop, throw hearts and flash phone cameras,
   and stand closer the bigger he gets.
6. The twelfth catch fills him. He freezes, his cheeks balloon and his
   stomach gurgles (ゴロゴロ, "goro goro") while the crowd leans in. Then a
   Finisher from the impact kit (eight impact frames, a long freeze and slow
   motion) as a jet of clear water bursts from his mouth (ブシャアアアッ,
   "bushaa", a gush) over the hiss of the spray.
7. He swings his head: the jet blasts down to his left, sweeps across to his
   right and back to the middle, about 3.6 seconds of game time. Each person
   it reaches is knocked back on their own: a short freeze with one impact
   frame of their silhouette, a splash, a sound word, then they tumble,
   bounce and lie flat. Only one person is knocked in a frame; a second
   waits for the next. Fourteen patches of sand are torn up one by one where
   the jet lands, each leaving a crater and throwing sand. Its three
   strongest bursts (ドバァッ, "dobaa") each land two impact frames, six in
   all.
8. Then he shrinks back to skinny, coughs twice (ゲホッ, "geho") and gives a
   thumbs up: HYDRATED. The crowd sits up dazed under spinning stars and
   wanders off, and it starts again with AGAIN. ✕ goes back to tonight's
   list. As chosen for every activity, there is no blood: only water and
   sand.

The rules (a toss's flight and whether it is caught, size stages, the crowd
count and the jet's sweep) live in `effects/water/rules.ts`, the drawings of
the man, the crowd and the bottle in `hunk.ts`, and the game in `hydro.ts`.

## Squad Up and Tag Team

Friends hang out counts once a week, one tick a night. Its tick plays
**Squad Up** (`effects/friends/squad.ts`), about 2.1 seconds:

1. Two friend silhouettes, one rimmed pink and one blue, leap in from both
   sides of the screen in an arc toward the friends row, speed lines behind.
2. At 420 ms their raised hands meet over the row in a high-five: a white
   flash with white impact lines, then a white shockwave ring that ripples
   the screen, a shake, white sparks and confetti.
3. パァン ("paan", the slap) pops at the hands, SQUAD UP slams in under the
   friends, and under it the week's line from `tickLine()`: `QUOTA MET · 1 /
   1 THIS WEEK` on the tick that meets the week, `OPTIONAL EXTRA · 2 / 1
   THIS WEEK` past it.
4. Its sounds are a whoosh, the clap (two quick slaps of filtered noise), a
   shockwave rumble and a rising cheer, with the sting on QUOTA MET. A tap
   skips it.

Once friends is ticked tonight, its Play button opens **Tag Team** against
the Loner Shade, a hooded shadow with pale eyes that drains the colour out
of a park strung with party lights (`components/TagTeamScreen.tsx`,
`effects/friends/`). It stays playable until 4 AM, like every activity, and
has no score or timer.

1. Tap **TEAM UP**, a real switch, so the tap gives the haptic tick and
   unlocks sound. The team is one friend per hang-out this week, at least
   one and at most five. You (in orange) and your first friend stand
   side by side at the bottom, seen from behind; the others wait either
   side, smaller.
2. Friends' hands slide in from the left and right in turn, one reaching
   the centre ring every second. Tap anywhere as a hand reaches the ring:
   within 70 ms of its arrival is PERFECT, within 160 ms GOOD, and further
   off is a MISS. A hand left past the ring is a miss too. A tap nowhere
   near a hand does nothing.
3. Each high-five charges the ENERGY meter and brings colour back to the
   grey scene, and a blue-white aura grows round you and your first
   friend. With one friend eight PERFECT high-fives fill it; each friend
   past the first adds a quarter to every high-five, so three friends need
   six and five friends four. GOOD counts half, and a miss drains a
   little back.
4. A full meter stops the hands. FULL ENERGY pops, and you and your friend
   step forward and cup your hands at your sides: **HOLD TO CHARGE**.
5. Hold a finger anywhere. A ball of blue-white light grows between your
   hands, the sky darkens, the ground shakes harder and harder, rocks lift
   off the ground, lightning crackles round the ball, and streaks in the
   other friends' colours stream into it (the party lights' colours, with
   one friend), over a rising hum. At 1.5 seconds the ball is full: it
   trembles and **LET GO!** shows. Letting go sooner, or a short tap,
   fires nothing: the ball fades and the next hold starts from empty.
6. Let go of a full ball and the **Twin Wave** fires: TWIN WAVE, and one
   thick beam from both of your hands reaches the Loner Shade, which
   braces with two shadow arms and holds it back for 0.8 seconds while
   the beam drives it backwards, under ドドドドド ("dododododo", a menacing
   rumble), a shaking screen and a roar.
7. Then it breaks through: the impact kit's freeze with 10 impact frames
   of 120 ms (1.2 seconds), each the shade's outline with light breaking
   through cracks that spread across it, followed by slow motion.
8. As the freeze lets go the shade blows apart into 64 dark fragments
   flung across the whole screen, a dome of light swells, a white ring
   races out with a shockwave ripple, the screen whites out, and ズドォォン
   ("zudooon", a huge blast) pops. Smoke rolls out and clears to show a
   crater on the ground. As chosen for every activity, there is no blood.
9. About 3 seconds after it blew apart, the shade pulls its fragments back
   to where they were and gathers itself again. The meter is empty, the
   colour drains, the two of you step back and the hands return. Play as
   long as you like; ✕ goes back to tonight's list.

The numbers live in `effects/friends/rules.ts` (with `TWIN_WAVE_HIT`, the
kit's Finisher stretched to ten frames), the drawings of the friends,
hands, fighters and shade in `figures.ts`, and the game in `tag.ts`. The
stage reports `data-state` (`play`, `ready`, `charging`, `wave`, `burst`
or `reform`), `data-prompt`, `data-charge`, `data-push` (how far the beam
has driven the shade back), `data-fragments` and `data-crater` beside the
impact kit's attributes.
## Full Recharge and Lights Out

Slept 7.5 hours' tick plays **Full Recharge** (`effects/sleep/recharge.ts`),
about 2 seconds:

1. The screen dims to night blue and stars twinkle in (0 to 0.3 s).
2. A crescent moon drops onto the sleep row and squashes softly as it
   lands (0.62 s). Z's drift up from it.
3. A battery appears above the moon and fills from 0% to 100%, its cells
   turning from red through amber to green (0.7 to 1.3 s).
4. At 1.3 s it powers up: a white flash, rays and white sparks from the
   battery, and a small shake.
5. **FULLY RESTED** slams in over the tick's line, `DONE TONIGHT`.

Its sounds are a hush, a soft chime as the moon lands, a rising charge and
a bright power-up chord.

Once sleep is ticked, its Play button opens **Lights Out** against the
Doomscroller, a cloaked phantom whose face is a glowing phone with a badge
that never clears (`components/LightsOutScreen.tsx`,
`effects/sleep/lights-out.ts`). It opens straight into play, and the first
tap unlocks sound. There is no score and no timer.

1. The Doomscroller hovers over a sleeper in bed and throws glowing
   notification bubbles ("12 unread", "Just one more") that arc down to the
   sleeper's head. Swipe across a bubble to send it flying off with white
   sparks and シュッ ("shu", a swish). A finger resting on a bubble, or
   moving slower than a swipe, does nothing. A bubble that gets through
   pings and wakes the sleeper for a moment; nothing is lost.
2. Once the wave is gone, a pillow appears: HOLD TO WIND UP. Hold anywhere
   and it winds back under your finger, a ring filling round it; at full
   (0.9 s) it trembles and says LET GO!. A quick tap only flops it.
3. Let go to slam: the pillow flies into the Doomscroller's face, the game
   freezes for a moment (hit-stop) with a black-and-white impact frame,
   ボフッ ("bofu", a pillow thump), a shake and a puff of feathers, and one
   of the three pips under the title fills. Each slam makes the next wave
   bigger: 3, then 5, then 7 bubbles.
4. The third slam bursts it into white feathers that drift down, with
   ボフンッ and LIGHTS OUT, and the room goes dark. As chosen for every
   activity, there is no blood.
5. About 2.8 seconds later a new Doomscroller drifts in and the first wave
   starts again. Leave with the ✕.

The numbers (wind-up, what counts as a swipe, three slams, wave sizes) live
in `effects/sleep/rules.ts`; the crescent both share is `effects/sleep/moon.ts`.

## Stride Dash and Couch Escape

30 minutes walking's tick plays **Stride Dash** (`effects/walk/stride.ts`),
2 seconds:

1. Speed lines in white and yellow rush right to left past the row.
2. A yellow sneaker drops from above and stamps onto the row at 360 ms: a
   short white flash, a white shockwave ring along the ground with the
   screen rippling under it, a ring of dust rolling out, white sparks and a
   shake.
3. ダッ ("da", the sound word for a dash) pops in above the row, then
   **30 MIN** under it, then the tick's line from `tickLine()`:
   `DONE TONIGHT`.
4. Its sounds are rushing air, the stomp and the shockwave's rumble.

Once walking is ticked, its Play button opens **Couch Escape** against the
Couch Wraith, a sagging purple sofa ghost on a wispy tail with glowing eyes
in its backrest and cushion hands on stretchy arms: the couch you never got
off (`components/CouchScreen.tsx`, `effects/walk/`). It opens straight into
play; the first tap unlocks sound. There is no score and no timer.

1. You run right down a night street; the Wraith floats behind you at the
   left. Nothing moves until your first tap.
2. Tap the left and right halves of the screen in turn. Each tap on the
   other side from the last is a stride: a footstep sound, a puff of dust
   off the heel and the camera dipping on the footfall. The runner's knees
   lift higher, the arms pump harder and the body leans further into the run
   the faster you go, and the speed lines across the screen grow in number
   and thickness with your pace. The same side twice is a STUMBLE: the
   runner catches a toe, pitches forward with arms thrown out and recovers,
   and it moves you nowhere. The L and R pads at the bottom light the side to
   tap next.
3. Speed follows your strides over the last second: 5 a second is full
   speed. Above half speed (more than 2.5 strides a second) the Wraith falls back;
   below it, it gains, and its hands stretch out toward you. Its grabs come
   every 1.4 seconds: the arms pull back and it leans away (the wind-up),
   shoot out past their reach with a whoosh, then snap back. Only the gap
   decides a catch. Its eyes widen, pupils shrinking, the faster you run.
   Standing still, it catches you in 2 seconds: GRABBED, "Sit down. Just
   one more episode.", and the run starts again.
4. At 4 or more strides a second you are at top speed and the KICK meter
   fills. It drains twice as fast as it fills when you drop below, so one
   stumble costs a little, not the whole run. Hold top speed about
   5 seconds and the meter is full: FLYING KICK, and a 0.4 second
   slow-motion **wind-up** with the camera zooming in on the runner, who
   turns and crouches as focus lines close in. Then the **leap**: the
   Wraith lunges in to meet you and the foot goes into the middle of its
   backrest.
5. **Contact** lands a Finisher from the impact kit (eight impact frames,
   the Wraith's outline in yellow, in a 720 ms freeze) with ドッ. Then the
   **x-ray**: the screen turns deep blue-black, the camera closes on the
   couch, its cushions go see-through and its inner wooden frame and springs
   show white like bones. Three beats of 0.35 seconds follow, each with its
   own pale blue impact frame of the bones, a punch toward the break, a
   crunch and its sound word: the backrest's top beam cracks (バキッ), the
   spine rail under the seat snaps in two (ボキッ), and the legs splinter
   (メキャッ), cracks running along each beam and splinters flying. The world
   stays frozen through all three.
6. **Back to colour** in slow motion: the Wraith folds round the foot and
   flies off, tumbling and shedding stuffing, springs and cushion scraps; a
   huge white shockwave rolls out, the screen shakes hard, and ドガァァン
   ("dogaan", a huge crash) and ESCAPED pop up. As chosen for every
   activity, there is no blood: stuffing, springs, wood splinters and white
   sparks.
7. About 3 seconds later it has sewn itself back together and the game waits
   for your next tap to run again. ✕ goes back to tonight's list.

The numbers live in `effects/walk/rules.ts`: the running rules, the lean and
eye sizes by speed, the grab's wind-up, lunge and snap, and the kick's
timings (wind-up, x-ray beats and what breaks on each). The drawings of the
sneaker, runner, crouch, Wraith, its x-ray bones and its folded shape are in
`drawings.ts`, and the game in `couch.ts`, which takes its freezes, impact
frames and slow motion from the impact kit. Its stage reports the kit's
attributes and its own: `data-state` (ready, running, caught, windup, kick,
xray, burst), `data-trip`, `data-grab` and `data-grabs`, `data-zoom`,
`data-xray` and `data-breaks`.

## Sparkle Sweep and Scrub Down

Clean spaces' tick plays **Sparkle Sweep** (`effects/clean/sweep.ts`), about
2 seconds:

1. A grey dust cloud hangs over the clean spaces row on the dimmed screen.
2. A broom blurs across the row left to right (140 to 440 ms), then back
   (500 to 800 ms), with ghost copies and speed lines behind it. Each
   stroke wipes away the dust it passes.
3. At 800 ms the last of the dust bursts into white four-point sparkles
   with a white flash and pale blue rays.
4. キラーン ("kiraan", the sound word for a shine) pops with a glint, then
   **SPOTLESS**, then the tick's week line from `tickLine()`: gold
   `QUOTA MET · 1 / 1 THIS WEEK` on the tick that meets the quota, pale blue
   `OPTIONAL EXTRA · 2 / 1 THIS WEEK` past it.
5. Its sounds are two bristly sweeps, a glitter of pings and a ringing
   shine, with the gold chime on QUOTA MET.

Once clean spaces is ticked, its Play button opens **Scrub Down** against
the Dust Tyrant, a crowned heap of dust wearing twelve pieces of junk as
armour (`components/ScrubScreen.tsx`, `effects/clean/`). It opens straight
into play; the first touch unlocks sound. There is no score and no timer.

1. Grime covers the whole screen, with the room and the Tyrant faintly
   showing through.
2. Drag a finger to scrub; a sponge follows it. One pass wipes a little
   over half the grime under it, so each stretch needs going back and
   forth. Holding still wipes nothing. The bar at the bottom shows how
   clean the room is.
3. The screen is split into 12 patches. Each patch wiped clean knocks a
   piece of junk off the Tyrant: it flies off spinning, with ポイッ ("poi",
   a toss), white sparkles and paper scraps.
4. At 70% clean the grime stops: whatever junk is left flies off, the
   Tyrant asks "Wait. Is that cleaner?" and a trigger bottle of pale green
   cleaner slides in above it with **SPRAY**. Scrubbing now wipes nothing.
5. A tap sprays it: three spritzes of green-white mist (シュッ, シュッ,
   シューッ!), each through the impact kit (see the impact kit below), Light,
   Light, then Heavy, with the Tyrant's silhouette in the impact frames. The
   mist takes the rest of the grime with it.
6. Then the Tyrant reacts, for about 15 seconds on purpose: the spray is
   meant to be uncomfortable to watch. The stages and their times are
   `ACID_STAGES` in `rules.ts`:
   - howl (1.6 s): its jagged grin tears open into a howl (ギャアアアッ, a
     Light hit); the heap becomes the fight's bending mesh (`fight/body.ts`)
     and the scream starts.
   - writhe (4 s): uneven spasms throw, twist and jerk its body, its face
     flickers between the howl and a wide-eyed shriek, two dust claws scrabble
     at the floor and score it, and its crown slides off and clatters down.
   - burn (7.4 s), with no flames: foam bubbles up and pops on it, white-grey
     smoke curls off it, dark scorch patches spread and then pits eat into it
     (two skins on the same mesh), grey sludge drips, and it sags and
     shrinks in four steps, each with a deflating sound.
   - gurgle (10.6 s): the howls weaken into gurgles (ゴボゴボ…), its face goes
     slack and it only twitches.
   - puddle (12.6 s): it collapses into a fizzing grey puddle (ベチャッ, a
     Heavy hit).
   - sparkle (14 s): the puddle evaporates into sparkles under a white flash
     and rays, キラーン and SPOTLESS.
   A sickly green edge pulses round the screen while it suffers. Taps do
   nothing until it is over; ✕ still leaves at any point.
7. At 15.2 seconds of game time (about 16 seconds of real time, with the
   freezes) it returns with its junk under fresh grime. Scrub as often as
   you like; ✕ goes back to tonight's list.

The scream (`Sound.scream()` in `sound.ts`) is made up in code: sawtooth
voices through three vowel bands, with vibrato, pitch cracks and breath
noise, eight howls that start long, break into shrieks, then weaken and go
hoarse, three bubbling gurgles, and a crackling sizzle under it all. It is
the loudest sound in the app on purpose: it runs through its own hard
limiter (-2 dBFS, 20:1, 1 ms) instead of the cue bus's compressor, with its
output at 0.75 so the limiter's overshoot never clips. Rendered offline,
its loudest 400 ms is about -8.6 dBFS RMS with peaks near -1 dBFS; the next
loudest sound, the Finisher's impact boom, is about -11.4 dBFS RMS.
No blood or gore anywhere: dust, foam, smoke and sludge.

The wiping rules and the reaction's stages live in `effects/clean/rules.ts`,
the drawings of the Tyrant and its faces, junk, broom, sponge, crown, claws,
scorch and cleaner bottle in `art.ts`, and the game in `scrub.ts`.

## Clean Plate and Craving Cutter

Eat within diet's tick and activity live in `web/src/effects/diet/`.

**Clean Plate** (`plate.ts`, about 2 seconds) plays when you tick eat within
diet:

1. The screen dims and a white plate spins down from the top onto the row,
   wobbling, with speed lines behind it (0 to 0.48 s).
2. It lands with a squash, a white dust ring and a small shake.
3. A pair of chopsticks swings in from the upper right, open over the plate,
   and snaps shut at 0.76 s: the screen flashes white and amber spokes burst
   from the row.
4. A bright band sweeps across the plate, three glints sparkle on it, and
   キラッ ("kira", the sound word for a glint) pops up, then the tick's line,
   DONE TONIGHT.
5. Its sounds are a whir, a plop on landing, the chopsticks' snap and a
   glinting chime. A tap skips it.

Once eat within diet is ticked, its Play button opens **Craving Cutter**
against the Craving, a grinning burger-bun imp with horns and a toothy grin
(`components/CutterScreen.tsx`, `effects/diet/cutter.ts`). There is no score
and no timer, and it opens straight into play: the first touch unlocks sound.

1. The Craving bobs over a night kitchen and lobs burgers, fries and
   doughnuts, in turn, down at the plate on the counter: two at a time,
   about every second, and three at a time once it has taken four cuts.
2. Swipe through a piece to cut it. A cut needs a moving finger, at least
   450 phone units a second; a resting or slow-dragging thumb cuts nothing.
   The cut follows the swipe's whole line, so a fast swipe cannot skip over
   a piece between two touch samples.
3. Each cut lands a Light hit (see the impact kit under Bug Fry): the
   kitchen freezes for 120 ms on two impact frames of the piece's outline
   with the cut line through it, and the camera punches in. Then the piece's
   two flat halves part sideways along the swipe, with a white cut edge and
   white sparks, and flutter down like paper. A third cut within a second is
   a Heavy hit instead: four frames in a 320 ms freeze, more sparks and
   ザンッ ("zan", a hard slash). スパッ ("supa", a clean slice) pops on some
   other cuts.
4. Ten slots under the title light up, one per cut. At ten the Craving
   stops throwing and reels dizzy, with spiral eyes and stars circling its
   horns; the kitchen dims, and what is still in the air drops away. Half a
   second later FINISH HIM slams in over its head in big red letters with a
   white outline, over a double drum hit, and waits.
5. One swipe through its body at cutting speed is the slice. The swipe must
   pass through the inner 80% of the body; a swipe that misses or only
   clips its edge does nothing, and FINISH HIM keeps waiting.
6. The slice is a Finisher: a 720 ms freeze on eight impact frames of the
   Craving's outline split by a white line (one of them red on black), then
   a still beat of 0.8 s with only a thin white line glowing along the cut.
   Then, in slow motion, the part above the line slides off along it with
   ズバァッ ("zubaa", a big slash) and white sparks, showing a clean cream
   bun-crumb face; both pieces fall to the counter with a thud and a puff
   of dust, and CRAVING CUT comes up.
7. The cut follows the swipe's own line at any angle: the game draws the
   Craving into a texture once and shows it twice, each copy under a mask of
   everything on one side of that line.
8. The pieces puff into paper confetti with パンッ. About 2.4 seconds later
   the Craving puffs back up with its slots empty and starts throwing again.
9. A piece of junk that reaches the plate lands with a plop and fades in a
   white puff. Nothing is lost for it. As chosen for every activity, there
   is no blood: sparks, paper halves, crumb and confetti only.

`rules.ts` holds the numbers and the pure rules, unit tested: FINISH HIM at
ten cuts and not before, a third cut within a second being Heavy, the swipe
speed, whether a swipe step passes through a piece, whether a swipe slices
the body, which side of the line each piece is on, which way the halves part,
the lob that lands a piece on the plate, and the order of the junk. `junk.ts`
draws the plate, chopsticks, junk food and the Craving, dizzy or not, and
their one-colour outlines for impact frames. Leave Craving Cutter with the ✕.

## Let Him Cook and Bug Fry

Softdev practice, which you call cooking, plays **Let Him Cook**
(`effects/cook/cook.ts`), about 2 seconds:

1. A wok drops onto the softdev row with speed lines above it.
2. At 300 ms it lands: an impact frame of white impact lines and the wok's
   outline on black, then the same in black on white, a shake, and white
   sparks off the rim. The burner under it lights.
3. Glowing code glyphs (`{ }`, `</>`, `=>`, `&&` and the like) toss up out
   of the wok. At 760 ms they flare as the flames roar up, and ジュワッ
   ("juwa", the sizzle of food hitting a hot pan) slams in.
4. COOKING lands under it, then the tick's line, `DONE TONIGHT`.
5. Its sounds are a whoosh for the drop, a clang and a boom for the landing,
   a hot-oil sizzle, a fire flare and a stamp for COOKING.

Once softdev is ticked, its Play button opens **Bug Fry** against the
Spaghetti Code, a knotted tangle of noodle-like code lines with angry eyes
(`components/BugFryScreen.tsx`, `effects/cook/`). There is no score or
timer.

1. Tap **COOK**. Bugs crawl out of the tangle, up to four at a time.
2. Tap a bug and the game lands a Light hit on it (see the impact kit
   below): everything freezes for 120 ms on two impact frames, the bug's
   white outline on black with white rays, then the negative, and the camera
   punches in. Then the bug arcs through the air into the flaming wok at the
   bottom. A tap that misses every bug shows a ring, flicks nothing and lands
   no hit.
3. The bug landing in the wok is a Heavy hit: a 320 ms freeze on four impact
   frames (the wok and a flame column in outline, then the scene itself in
   pure black and white), a bigger ジュワァッ ("juwaa", a loud sizzle), a
   column of flame shooting up out of the wok, a hard shake, white sparks and
   steam. Each bug fried pulls one of the tangle's twelve strands loose, and
   one of the twelve pips under the title lights.
4. The twelfth is the Finisher: a 720 ms freeze on eight impact frames, one
   of them the tangle in gold on black, then 1.5 seconds of slow motion in
   which the strands whip into straight, indented lines of code with a white
   flash, スパッ ("supa", a clean cut) and UNTANGLED. Bugs still crawling pop
   into white sparks and paper scraps. As chosen for every activity, there is
   no blood.
5. About 4 seconds later it knots up again and the bugs come back. Play
   as often as you like; ✕ goes back to tonight's list.

The numbers live in `effects/cook/rules.ts`, the wok, flames and bug
drawings (and their one-colour outlines for impact frames) in `art.ts`, and
the game in `fry.ts`.

### The impact kit

`effects/impact.ts` is the freeze and impact-frame code every reworked game
shares; Bug Fry was the first to use it, Craving Cutter, Résumé Shuriken,
Scrub Down, Hydro Hunk and Tag Team's Twin Wave use it too, Strike the
Slacker's punches are built on it, and Couch Escape's kick uses it for its
wind-up, contact and x-ray beats.

- **Two clocks.** Real time is the browser's animation clock. World time is
  what a game moves its bugs, fists and sparks by: it stops in a freeze and
  runs at a fraction of its speed in slow motion. `GameClock` turns one into
  the other. Impact frames, the camera punch and the shake run on real time,
  so they play through a freeze; words such as ジュワァッ do too, so they
  stay readable.
- **Impact frames held by time.** A frame is chosen by how long ago the hit
  landed, not by counting screen refreshes, so a 120 Hz iPhone shows each one
  as long as a 60 Hz screen does. Each frame has one of four looks: a black
  sheet with white rays from the hit point and the struck thing's white
  outline; its negative; the scene itself pushed to pure black and white
  (`inkMatrix` in `kit.ts`) with white rays; and a one-colour outline on
  black, for tier colours and x-rays.
- **Presets.**

  | Preset | Impact frames | Freeze | Then |
  | --- | --- | --- | --- |
  | Light | 2 of 60 ms | 120 ms | - |
  | Heavy | 4 of 80 ms | 320 ms | - |
  | Finisher | 8 of 90 ms | 720 ms | 1.5 s at 0.2 speed |

  A weaker hit that lands while a stronger one is still frozen or slowed is
  left out, so a stray tap never cuts a Finisher short. A game may also
  make its own preset: Hydro Hunk's knock on a bystander is one black frame
  of 80 ms in a 130 ms freeze, and each strong burst of its jet is two of
  80 ms in a 180 ms freeze. Hydro Hunk holds a knocked-back person's hit until
  no freeze is playing and no stronger hit is still slowed, so every one
  gets a freeze of their own.
- **Camera punch and shake.** Each hit zooms the scene toward the hit point,
  holds it through the freeze and eases back; the zoom's pull toward the
  middle never uncovers the screen's edge by itself. The shake starts at the preset's size
  and dies away; like the old whole-screen shake, it can show a few pixels at an edge.
- **Sound.** Each preset plays its own boom from `sound.ts`
  (`impact-light`, `impact-heavy`, `impact-finisher`): a deep boom under a
  sharp crack, heavier and longer each step up.
- **For tests**, the game's stage reports `data-hitstop` (1 in a freeze),
  `data-slowmo` (1 in slow motion), `data-impact` (the look showing, or
  empty), `data-impact-frames` (impact frames shown so far) and
  `data-impact-hit` (the last preset: light, heavy or finisher).

## Knife Rush and Kitchen Rush

Food prep's check-off and activity live in `web/src/effects/prep/`.

**Knife Rush** (`knife.ts`, about 2.1 seconds) plays when you tick food prep:

1. A carrot and an onion pop up on the food prep row over the dimmed screen.
2. From 130 ms a chef's knife blurs across the row in five cuts, each at its
   own slant and alternating direction, leaving white slashes and white
   sparks. トントン ("ton ton", a knife on a board) pops up with the second.
3. At 620 ms the vegetables burst into paper-thin slices (carrot discs and
   onion rings) that tumble up and fall into a meal box waiting under the row.
4. At 1.18 s the box's lid slams with a white ring and a shake, and PREPPED
   lands, then the tick's line from `tickLine()`: `1 / 2 THIS WEEK`,
   `QUOTA MET · 2 / 2 THIS WEEK` on the tick that meets the quota, or
   `OPTIONAL EXTRA · 3 / 2 THIS WEEK` past it.
5. Its sounds are a blade's ring and a chop for each cut, a paper rustle, the
   lid, a stamp, and a sting on QUOTA MET or OPTIONAL EXTRA.

**Kitchen Rush** opens from food prep's Play button (its slug is still
`prep-rhythm`, so the server and data are unchanged). It is a cute cooking
game with no enemy and no score.

1. Tap **COOK**. A bright kitchen: a little chef with a tall hat and rosy
   cheeks stands behind the counter beside an open meal box. Along the
   bottom, five ingredient characters sit in bowls, blinking and bobbing: a
   smiling rice ball, broccoli-and-carrot veggies, a round mince ball, a
   cheeky winking drumstick and a sleepy tofu cube that wobbles like jelly.
2. An order ticket drops in at the top naming CHICKEN MEAL (chicken, rice,
   veggies), MINCE MEAL (mince, rice, veggies) or TOFU MEAL (tofu), with a
   picture of each ingredient and a timer bar that turns yellow then red.
   Meals come shuffled, each once in every three tickets, never the same
   twice running.
3. Tap an ingredient the ticket needs, in any order: it squeaks, hops in an
   arc into the box with squash and stretch, peeks over the rim, and its
   picture on the ticket gets a green tick. A fresh one pops up in its bowl.
4. A wrong ingredient, or one already in, hops to the box's rim, bonks off
   with a puff and BONK!, and spins dizzily back home. It costs only time.
5. The last ingredient in: the lid slams, hearts and sparkles burst, the chef
   spins and cheers, DONE! stamps on, the box slides away and the next
   ticket drops in with a fresh box.
6. If the timer runs out the ticket wilts grey, the chef shrugs "too slow!",
   the box empties in a puff and the next ticket drops in. Nothing is
   counted against you.
7. The timer is 7 s for a three-ingredient meal and 4 s for the tofu meal.
   Each meal finished in a row takes 0.3 s off the next ticket, down to 4 s
   and 2.5 s; a timeout puts it back to the start. The last two seconds tick.
   Leave with the ✕.

`rules.ts` holds Kitchen Rush's recipes, timer and shuffle, `kitchen-art.ts`
its characters, chef, bowls and box, and `kitchen.ts` the game; `knife.ts`
and `draw.ts` are Knife Rush's. `components/KitchenRushScreen.tsx` is its
start screen. Its stage reports `data-state` (dealing, order, done or
timeout), `data-meal`, `data-needs`, `data-in`, `data-ticked`,
`data-time-ms`, `data-left-ms`, `data-streak`, `data-meals`,
`data-timeouts`, `data-bonks`, `data-orders`, `data-chef`, `data-box-shift`
(how far the finished box has slid off) and `data-bins`
(where each bowl's character sits) for the tests.

## Sound and vibration

- **Sound** is made in code with the Web Audio API (`sound.ts`): oscillators
  and filtered noise shaped into booms, stings, crackles and chimes. Nothing
  is recorded or copied. The Sound switch in the corner mutes it and is
  remembered on the phone. The page asks iOS to treat its audio as playback
  (`navigator.audioSession.type = "playback"`) where the browser offers that,
  which may let it play with the ringer switch on silent.
- **Vibration:** iPhone browsers ignore the web's vibrate command. The one
  thing that works is a real `<input type="checkbox" switch>`: when a finger
  toggles it, iOS gives a short haptic tick. That is why the check-in row,
  every checklist row, the sealed reward and the Sound control are real
  switches. A tick started
  by code, or a look-alike control, gets nothing.
- In the fight, the FIGHT and REMATCH buttons are such switches, so they
  tick. A punch is a drag, not a switch toggle, so iOS gives it no tick;
  punches have sound only.
- Résumé Shuriken's circling and throws are drags and flicks, not switch toggles, so they have
  sound only too. Iron Slam's LIFT is a switch; its reps and the slam have
  sound only.
- Hydro Hunk's TOSS button is a switch too; its flicks are touches on the
  canvas, so they have sound only, as do the jet's hiss and the crowd.
- Tag Team's TEAM UP is a switch; its high-fives and the held charge are
  touches on the canvas, so they have sound only: a clap, or a whiff on a
  miss, and a hum that rises as the ball fills (`hum()` in `sound.ts`, a
  loop like Hydro Hunk's jet hiss).
- Lights Out has no start switch; its swipes and slams are touches, not
  switch toggles, so they have sound only.
- Couch Escape's footfalls are taps on its stage, not switch toggles, so
  they have sound only.
- Scrub Down has no start button, so it has sound only: a squeak as you
  scrub, a clonk for each piece of junk, a spritz for each spray, the
  scream, a sagging deflate each time it shrinks, a wet slump, a fizz and a
  shine at the end.
- Craving Cutter's cuts are swipes, so they have sound only: a slice and an
  impact boom for each cut, a dizzy warble, a double drum hit under FINISH
  HIM, a long blade ring for the slice, a thud as each piece lands, a pop and
  a puff.
- Bug Fry's COOK button is a switch; flicks and fries have sound only.
- Kitchen Rush's COOK is a switch; its taps have sound only: a squeak as
  each ingredient hops, a boing off the rim, the lid, a cheer, and a droopy
  slide down when a ticket wilts.

## Add to Home Screen

`web/public/manifest.webmanifest` and the icons beside it tell the phone the
app's name, colours and icons, and `"display": "standalone"` makes it open
full screen without browser bars. On the iPhone: open the dashboard in
Chrome, tap Share, then Add to Home Screen. `web/scripts/make-icons.ts`
redraws the PNG icons from `web/scripts/icon.svg`.

## The data page

`/data` shows what the database holds, read-only. It opens on a Charts tab
of playful ways to view the ticks, then has one tab per table and view, with
its row count: `habits`, `checkins`, `weekly_progress` (marked
view) and `schema_migrations`, then any table a later migration adds. A tab
shows 100 rows a page, newest first, with Newer and Older to page through.
An empty value shows as a muted NULL. Rows from tonight, or this week in
`weekly_progress`, are shaded. Wide tables scroll sideways. There is nothing to
type in and no edit, delete or export button: the page reads through the
server's read-only routes (see `docs/how-it-works.md`). The server answers
every path with the same page, so `main.tsx` picks the data page when the
path is `/data`; it lives in `components/DataPage.tsx`.

### Charts

The Charts tab reads every habit and tick once (`GET /api/data/ticks`) and
counts on the phone, so every filter answers at once. Its filters apply to
every view: the last 7, 30 or 90 nights or all time; any source, taps or
chats; and which habits, picked one by one or as all, daily or weekly. An
archived habit shows only if it has ticks. The chosen view is kept in the
address (`/data?view=race`), so a reload or a shared link opens it again.

| View | What it shows |
| --- | --- |
| Bars | Ticks per habit, or how consistent each habit is |
| Pie | Each habit's share of the ticks; the biggest slice pops out |
| Race | The habits run a race through the range: each steps forward on every night (or week) it met its target, the most consistent breaks the tape, and the top three stand on a podium |
| Chonk | A little person per habit, who grows rounder with every tick, from Twig to Absolute unit |
| Jar | One gumball per tick, poured in oldest first |
| Clock | Each tick at the time of day it was made, one ring per habit, with each habit's usual time and the busiest hour |
| List | Every tick, newest first, by night, 60 at a time |

**Consistency** is the share of nights (daily habits) or weeks (weekly
habits) that met the target, counted from the night the habit was added, or
its first tick if earlier, to tonight, or to the night it was archived.
Tonight, or this week, counts only once it is met, so an evening still in
progress is never a miss. A week counts whole when any of its nights falls in
the range. The race ranks by consistency, then by ticks, then by the
checklist's order; a habit with nothing to count yet did not start. The rules
live in `web/src/charts.ts` and the views in `web/src/components/charts/`.

The habit colours are told apart by name as well as colour: every view labels
its habits, because some of the palette's pairs look alike to colour-blind
eyes. The bars, pie, race, chonks and jar animate once when their view
opens; the race, chonks and jar have a button to run it again. With Reduce
Motion on, each shows its final picture straight away.

## Tests

- `npm test` also runs `web/test/`: the Critical rate and effect lengths, and
  the fight's rules: drag to power and aim, tier damage, full head pulls
  K.O. in 6 at Spark and 4 at Transcend, the fist locked 2.5 s with a
  release ignored while locked, the combo window, round length and the
  best K.O. time, a water target above one glass on the checklist and in
  Tidal Burst's GLASS line, Résumé Shuriken's spin build and drain, tiers,
  curve, damage, one-throw-at-a-time and flick rules,
  Iron Slam's pace: fast taps get the bar overhead, one a second never does,
  Hydro Hunk's rules: a toss into his hands is caught and a wide or weak
  one lands in the sand, his drawing changes every third catch and the
  crowd grows one a catch from the third up to ten, the twelfth sets off the
  jet, and its sweep reaches each of ten bystanders once, one at a time,
  Tag Team's timing grades
  and how many high-fives fill the meter for one, three and five friends,
  the Twin Wave's charge by time held (full at 1.5 seconds), a short tap or
  an early release not firing, and its 10 impact frames over 1.2 seconds
  at 60 and 120 steps a second,
  Lights Out's rules: a
  tap flops and a held pillow slams, a quick swipe through a bubble sends it
  away while one beside it or a resting finger does not, and the third
  slam bursts the Doomscroller, Couch Escape's run:
  alternating thumbs are strides and one thumb stumbles, 5 taps a second
  kick after about 5 seconds at top speed, 3 a second keep the Wraith back
  but never kick, and standing still it catches you in 2 seconds; the
  runner leans further and the Wraith's eyes open wider with speed, a grab
  pulls back before it lunges and snaps back, and the x-ray breaks the
  backrest beam, the spine rail and the legs one every 0.35 seconds,
  Sparkle Sweep's gold and extra lines, Scrub Down's wiping: one pass leaves grime, back and forth polishes,
  which patches count as clean, the bottle at 70% and not 69%, and the spray reaction's seven stages over
  about 15 seconds, Craving Cutter's rules: a swipe cuts
  what its line passes through, a slow drag cuts nothing, the halves part
  sideways, a lob lands where it was aimed, FINISH HIM comes at the tenth cut
  and no earlier, a third cut within a second is Heavy, a swipe through the
  body slices it while one that misses or clips its rim does not, and the
  slice's line puts the two pieces on opposite sides, Bug Fry's rules: a tap catches the
  nearest bug within a finger's reach, a flicked bug lands in the wok, each
  fried bug loosens one strand and the twelfth straightens them all, the
  impact kit's clock: which impact frame shows at a given time for Light,
  Heavy and Finisher at 60 and 120 steps a second, world time standing still
  in a freeze and moving at 0.2 speed in the Finisher's slow motion,
  Kitchen Rush's rules: the three recipes in any order, a wrong or repeated
  ingredient refused, the timer's 7 s and 4 s starts, 0.3 s off per meal in
  a row down to 4 s and 2.5 s and its reset on a timeout, and meals dealt
  once in every three tickets, and the data page's chart
  rules: the range, source and habit filters, daily and weekly consistency,
  the race's standings and tie-breaks, and tick times in Sydney.
- `npm run test:e2e` builds the dashboard and runs `web/e2e/` in Playwright's
  WebKit, the engine every iPhone browser uses, at an iPhone 15 Pro's size
  with touch. Each test starts the real server on an in-memory database
  seeded with a streak (`web/e2e/habit-server.ts`) and sets the page's clock
  to the same instant, then pauses it and steps the effect frame by frame.
  They check every tier's layers, the flame at 5 PM, 7 PM, 9:05 PM and 1 AM,
  the tap check-in, the sealed reward, the milestone cutscene, a Critical,
  skipping, the Sound switch (remembered after a reload, and at an iPhone
  switch's size clear of the word Sound) and the home-screen manifest. `slacker.spec.ts`
  pulls and releases the fist by touch: a hit holds the Heavy freeze and its
  4 impact frames, the fist locks and a pull does nothing until it is ready
  2.5 s later, a full pull holds 6 frames in 500 ms, and full pulls to the
  head K.O. at Transcend in 4 (Finisher, slow motion, banner, best time kept
  after a reload, rematch).
  `data.spec.ts` follows the footer's Data link and checks the Charts tab
  comes first, each table's tab, the
  muted NULL, `weekly_progress`'s met and extras, and that nothing can be
  edited; its server keeps the database in a temporary file, because the
  data page's second connection cannot see an in-memory one.
  `charts.spec.ts` seeds a fortnight of ticks (`web/e2e/fortnight.ts`) and
  reads each chart's numbers: bars by ticks and consistency under each
  filter, the pie's shares, the race from its start to the podium, the
  chonks' sizes, the jar pouring and settling, the clock's busiest hour and
  the list's paging.
  `checklist.spec.ts` ticks every row, sees FULL CLEAR and an optional
  extra saved as an extra, takes ticks back with the switch and the minus,
  and ticks them again. `resume.spec.ts` ticks job applications to see
  SENT, WEEK CLEARED and EXTRA, then plays Résumé Shuriken by touch:
  circling spins it up through every colour to MAX, a MAX flick lands the
  Finisher's eight frames, FAST throws curve right and left into the
  Ghoster, and the shred, GHOSTED BACK and the Ghoster rising again.
  `iron.spec.ts` ticks gym to meet its quota and past
  it (Iron Drop's impact frame, squashed row, QUOTA MET and BONUS ROUND),
  then plays Iron Slam: taps lift the bar, it sinks when left, a swipe down
  crushes the Excuse under an impact frame, and it springs back.
  `water.spec.ts` ticks water and steps Tidal Burst through its wave, impact
  frame and splash, then plays Hydro Hunk with touch flicks: a tap tosses
  nothing, a wide toss lands in the sand, twelve catches change his drawing
  at 3, 6 and 9 and gather a crowd of ten, the twelfth sets off the Finisher
  and the jet, which knocks the ten back one at a time, each with its own
  freeze and impact frame, tears up the sand and lands six impact frames on
  its bursts; then HYDRATED, and it starts again.
  `friends.spec.ts` ticks friends to meet the week and past it (Squad Up's
  leap, clap, SQUAD UP, QUOTA MET and OPTIONAL EXTRA, and a tap to skip),
  then plays Tag Team by touch: a mistimed tap misses, on-time taps
  land PERFECT and bring the colour back, six fill the ENERGY meter for
  three friends and HOLD TO CHARGE shows, a short tap does not fire, a
  held finger (dispatched as touch pointer events) charges to LET GO!,
  letting go fires the Twin Wave and drives the shade back, the break
  through shows 10 impact frames, the shade blows apart into fragments
  over a crater, and it re-forms with the meter empty.
  `sleep.spec.ts` ticks sleep and steps Full Recharge through the dusk,
  the moon, the battery charging, the flash and FULLY RESTED, then ticks it
  again and taps to skip. It then plays Lights Out: it swipes each wave's
  bubbles away, sees a tap only flop the pillow, holds and lets go three
  times for three slams with impact frames, sees the Doomscroller burst
  into feathers and a new one start the first wave again. Playwright's
  touchscreen can only tap, so the swipes and holds are pointer drags, as
  in `resume.spec.ts`.
  `walk.spec.ts` ticks walking and steps Stride Dash through its dash, stamp,
  30 MIN and DONE TONIGHT, takes the tick back, ticks it again and skips it
  with a tap. Then it plays Couch Escape with touch taps: one thumb stumbles
  and trips the runner until the Wraith, its grabs lunging, catches you;
  alternating thumbs reach top speed and fill the kick meter; the wind-up
  runs in slow motion with the camera zoomed in; the leap's contact lands a
  Finisher of eight impact frames; the x-ray counts three breaks, each with
  its own impact frame in the freeze (eleven in all); then the Wraith bursts
  in colour into stuffing and comes back. At 4 AM the game closes, and an
  older read of the server answering late does not bring it back.
  `clean.spec.ts` ticks clean spaces to meet its quota and past it and
  steps Sparkle Sweep through its dust, two strokes, sparkles and
  SPOTLESS, then plays Scrub Down with touch strokes: a tap wipes nothing,
  a clean patch knocks junk off, back and forth until the bottle comes out
  at 70% and the grime stops; a tap sprays three spritzes (two Light hits
  and a Heavy one), the seven stages run in order over about 15 seconds
  with a tap mid-writhe doing nothing, and the Tyrant returns under fresh
  grime; ✕ leaves in the middle of the reaction.
  `diet.spec.ts` ticks eat within diet and steps Clean Plate through its
  spin, landing, white flash and gleam, takes the tick back, ticks again and
  skips it with a tap; then it plays Craving Cutter: burgers, fries and
  doughnuts fly, a swipe cuts one into two halves on two impact frames in a
  freeze, ten cuts bring FINISH HIM while it stops throwing, a swipe that
  misses changes nothing, the slice plays eight impact frames and a still
  beat, its two pieces fall either side of the swipe's line to the counter,
  and it puffs back up and throws again.
  `cook.spec.ts` ticks softdev and steps Let Him Cook through its drop,
  impact frame, toss, flare, COOKING and DONE TONIGHT, skips it with a tap,
  then plays Bug Fry with touch taps: a miss that lands no hit, a bug tap
  freezing on 2 impact frames before the flick, its landing in the wok
  freezing on 4 with the flame column, twelve fried until the Finisher's 8
  frames and slow motion snap the tangle straight, and it knotting up again.
  `prep.spec.ts` ticks food prep to meet its quota and past it (Knife Rush's five cuts,
  slices, PREPPED, QUOTA MET and OPTIONAL EXTRA, and a tap to skip), then
  plays Kitchen Rush by finger taps: a wrong ingredient bonks off, tickets
  are finished until a chicken meal comes, which goes in out of order with a
  repeated chicken bonking off, slams shut with the chef cheering, and the
  next ticket is 0.3 s quicker; that one times out, the chef shrugs, nothing
  is counted, and the ticket after has its full time back.
- The test server never listens on a port. `habit-server.ts` exports the
  `test` every spec uses, which routes the page's requests to 127.0.0.1 to
  the server's app in the test process, and specs ask the app directly
  (`server.app.request('/api/today')`). On the test PC an antivirus's
  network filter sometimes held every loopback socket call for 10 to 30 s,
  which stalled page loads; with no socket there is nothing for it to hold.
  `served.spec.ts` checks that no response the page reads, its first load
  or a check-in, came from a server it connected to.
- WebKit on Windows draws WebGL on the graphics card. Its driver (NVIDIA's,
  on the test PC) starts its worker threads at Idle priority, and WebGL waits
  on them: while other programs keep the processors busy, `getContext('webgl')`
  gives up after 15 s and PixiJS never starts. So on Windows the run's global
  setup (`web/e2e/global-setup.ts`) starts `web/e2e/raise-gpu-threads.ps1`,
  which raises those threads in the run's own WebKit GPU processes to Normal
  every 250 ms until the run ends. It needs no administrator rights.
- The e2e tests run one page at a time; more than one worker has not been
  tried with that watcher in place. A full run takes about 10 minutes.
- The test machine's WebKit has no Web Audio, so sound is checked by ear on
  the phone, not by the tests.

## Where things live

```
web/index.html                the page shell, home-screen tags
web/public/                   manifest and icons, copied as they are
web/src/App.tsx               loads data, handles taps, starts effects
web/src/api.ts                the calls to the server
web/src/clock.ts              6 PM and 9 PM rules for the flame
web/src/habits.ts             each habit's colour and icon, and the row rules
web/src/activities.ts         which activity each habit's Play opens
web/src/charts.ts             the data page's chart rules: filters, consistency, the race
web/src/components/charts/    the data page's Charts tab and its seven views
web/src/components/           the screen's parts
web/src/effects/plan.ts       which layers and how long
web/src/effects/stage.ts      the PixiJS drawing of every layer
web/src/effects/kit.ts        the shared PixiJS app, easing and text helpers
web/src/effects/impact.ts     the impact kit: freeze, slow motion, impact frames, camera punch, shake
web/src/effects/registry.ts   which effect each habit's tick plays
web/src/effects/overlay.ts    the timeline runner for the checklist's effects
web/src/effects/burst.ts      the colour burst and FULL CLEAR
web/src/effects/fight/        Strike the Slacker: rules, engine, thugs
web/src/effects/resume/       Résumé Strike and Résumé Shuriken
web/src/components/FightScreen.tsx  the fight's ready and result screens
web/src/components/ShurikenScreen.tsx  Résumé Shuriken's screen
web/src/effects/iron/         gym's Iron Drop and Iron Slam
web/src/components/IronSlamScreen.tsx  Iron Slam's start screen
web/src/effects/water/        Tidal Burst and Hydro Hunk: rules, drawings, game
web/src/components/HydroScreen.tsx  Hydro Hunk's start screen
web/src/effects/friends/      Squad Up and Tag Team
web/src/components/TagTeamScreen.tsx  Tag Team's start screen
web/src/effects/sleep/        Full Recharge and Lights Out: rules, moon, game
web/src/components/LightsOutScreen.tsx  Lights Out's screen
web/src/effects/walk/         Stride Dash and Couch Escape: rules, drawings, game
web/src/components/CouchScreen.tsx  Couch Escape's screen
web/src/effects/clean/        Sparkle Sweep and Scrub Down: rules, drawings, game
web/src/components/ScrubScreen.tsx  Scrub Down's screen
web/src/effects/diet/         Clean Plate and Craving Cutter: rules, drawings, game
web/src/components/CutterScreen.tsx  Craving Cutter's screen
web/src/effects/cook/         softdev's Let Him Cook and Bug Fry: rules, drawings, game
web/src/components/BugFryScreen.tsx  Bug Fry's start screen
web/src/effects/prep/         food prep's Knife Rush and Kitchen Rush
web/src/components/KitchenRushScreen.tsx  Kitchen Rush's start screen
web/src/effects/sound.ts      the synthesised sounds
web/src/styles.css            the look
web/e2e/                      the WebKit tests
web/test/                     the unit tests
```
