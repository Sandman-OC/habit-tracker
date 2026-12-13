# How the dashboard works

This guide explains the front end of the habit tracker: the one phone screen,
the check-in effects, sound and vibration, and how it is tested. Read
`how-it-works.md` first for the server side.

## The big picture

```
 iPhone, Chrome (WebKit)
 +--------------------------------------------+
 |  React screen (web/src/App.tsx)            |
 |    Hero: streak, tier, flame, countdown    |
 |    Tonight: check-in switch, minigame entry|
 |    Calendar: the last 26 weeks             |
 |                                            |
 |  Effect stage (web/src/effects/stage.ts)   |
 |    PixiJS canvas over the screen           |
 +--------------------------------------------+
          |  fetch /api/today, /api/history
          |  POST /api/checkins, /api/celebrations/:id/seen
          v
     the habit server (serves this page at / too)
```

- **React** draws the screen from data. Each part is a *component*, a function
  that takes data and returns what to show: `Hero`, `Tonight`, `Calendar` in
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
| Tonight | The Evening check-in switch and the Strike the Slacker entry, locked until tonight's check-in | `Tonight.tsx` |
| Calendar | 26 columns of weeks, Monday at the top; lit cells are nights you checked in | `Calendar.tsx` |
| Best and total | Your longest streak ever and every check-in so far | `App.tsx` |

A streak of 0 has nothing to lose, so its flame stays grey and it never shows
STREAK IN DANGER. The screen reads the server again every 30 seconds and
whenever you switch back to it, so a chat check-in appears without a reload.

## One check-in, step by step

1. **By tap:** you tap the Evening check-in row. The page sends
   `POST /api/checkins` with `{"source": "tap"}` and plays the effect at once.
2. **By chat:** you say "checking in" and the chat calls the server's
   `check_in` tool. Your phone is not involved, so it cannot play anything
   yet. The next time you open the dashboard, `/api/today` lists the check-in
   under `celebrations`, and the screen shows a sealed reward: "Tap to break
   the seal".
3. Either way, when the effect ends (or you tap to skip it) the page sends
   `POST /api/celebrations/:id/seen`, so the reward plays once.

The sealed reward is not only for show. iPhones allow sound and the haptic
tick only after a real finger tap, so the tap that breaks the seal is what
lets the reward play with sound.

## The effects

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
  the sealed reward and the Sound control are real switches. A tick started
  by code, or a look-alike control, gets nothing.

## Add to Home Screen

`web/public/manifest.webmanifest` and the icons beside it tell the phone the
app's name, colours and icons, and `"display": "standalone"` makes it open
full screen without browser bars. On the iPhone: open the dashboard in
Chrome, tap Share, then Add to Home Screen. `web/scripts/make-icons.ts`
redraws the PNG icons from `web/scripts/icon.svg`.

## Tests

- `npm test` also runs `web/test/`: the Critical rate and effect lengths.
- `npm run test:e2e` builds the dashboard and runs `web/e2e/` in Playwright's
  WebKit, the engine every iPhone browser uses, at an iPhone 15 Pro's size
  with touch. Each test starts the real server on an in-memory database
  seeded with a streak (`web/e2e/habit-server.ts`) and sets the page's clock
  to the same instant, then pauses it and steps the effect frame by frame.
  They check every tier's layers, the flame at 5 PM, 7 PM, 9:05 PM and 1 AM,
  the tap check-in, the sealed reward, the milestone cutscene, a Critical,
  skipping, the Sound switch and the home-screen manifest.
- The e2e tests run one page at a time: WebKit on Windows draws WebGL in
  software, and several pages drawing at once starve each other. A full run
  takes about 6 minutes.
- The test machine's WebKit has no Web Audio, so sound is checked by ear on
  the phone, not by the tests.

## Where things live

```
web/index.html                the page shell, home-screen tags
web/public/                   manifest and icons, copied as they are
web/src/App.tsx               loads data, handles taps, starts effects
web/src/api.ts                the calls to the server
web/src/clock.ts              6 PM and 9 PM rules for the flame
web/src/components/           the screen's parts
web/src/effects/plan.ts       which layers and how long
web/src/effects/stage.ts      the PixiJS drawing of every layer
web/src/effects/sound.ts      the synthesised sounds
web/src/styles.css            the look
web/e2e/                      the WebKit tests
web/test/                     the unit tests
```
