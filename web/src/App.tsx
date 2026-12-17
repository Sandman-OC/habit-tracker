import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { nextMilestone } from '@habit/shared';
import { activityOf } from './activities.ts';
import { api, type Celebration, type Checkin, type HabitToday, type History, type Today } from './api.ts';
import { flameState } from './clock.ts';
import { Calendar } from './components/Calendar.tsx';
import { Checklist } from './components/Checklist.tsx';
import { DemoBar, isDemo } from './components/DemoBar.tsx';
import { Hero } from './components/Hero.tsx';
import { SealedReward } from './components/SealedReward.tsx';
import { loadTickEffect, type TickEffectOptions } from './effects/registry.ts';
import { Sound } from './effects/sound.ts';
import { allDailyMet, lookOf, rowState, tickLine } from './habits.ts';
import { css, tierColour } from './theme.ts';

// PixiJS is most of the download; the screen draws first and the effects
// arrive right behind it, long before a tap can need them. The renderer
// takes only the draw pipes registered before it starts, so the seal slam's
// module, which pulls in the drawing parts the effects share, loads first.
const loadStage = () => import('./effects/stage.ts');

/** The server is read again this often, so a chat check-in shows up without a reload. */
const REFRESH_MS = 30_000;
const TOAST_MS = 3500;

/** The streak facts the seal slam draws; only an evening check-in has them. */
function streakOf(c: Celebration): TickEffectOptions['streak'] {
  if (c.nightNumber === null) return null;
  return { nightNumber: c.nightNumber, tier: c.tier, milestone: c.milestone, next: nextMilestone(c.nightNumber) };
}

export function App() {
  const sound = useMemo(() => new Sound(), []);
  const [today, setToday] = useState<Today | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(!sound.muted);
  const [activityHabit, setActivityHabit] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const demo = useMemo(isDemo, []);

  const refreshes = useRef(0);
  const refresh = useCallback(async () => {
    // Refreshes overlap (the timer, coming back to the tab, a slow network); only the newest one's answer
    // is shown, so an older answer arriving late cannot bring back a night that has ended.
    const mine = ++refreshes.current;
    try {
      const [t, h] = await Promise.all([api.today(), api.history()]);
      if (mine !== refreshes.current) return;
      setToday(t);
      setHistory(h);
      setNow(new Date());
      setError(null);
    } catch (err) {
      if (mine !== refreshes.current) return;
      setError(err instanceof TypeError ? 'Cannot reach the habit server. Is Tailscale connected?' : (err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadStage().then((m) => m.prepareStage());
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    const tick = setInterval(() => setNow(new Date()), 15_000);
    const onVisible = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    // The page background glows in the tier's colour too, outside the dashboard element.
    document.documentElement.style.setProperty('--tier', css(tierColour(today?.tier?.level)));
  }, [today?.tier?.level]);

  /**
   * Plays one habit's reward: its own effect, or the colour burst until that
   * effect is built, then FULL CLEAR when asked. Every id in seenIds is
   * marked seen afterwards, even if an effect throws.
   */
  const celebrate = useCallback(
    async (p: {
      habit: HabitToday;
      checkin: Checkin;
      count: number;
      streak: TickEffectOptions['streak'];
      seenIds: number[];
      sealBroken: boolean;
      /** The habits after this tick, when it completed every daily habit. */
      fullClear: HabitToday[] | null;
    }) => {
      setPlaying(true);
      try {
        const row = mainRef.current?.querySelector(`[data-testid="row-${p.habit.id}"]`);
        const rect = row?.getBoundingClientRect();
        const target = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 };
        const play = await loadTickEffect(p.habit.effect);
        const playing = await play({
          habit: p.habit,
          checkin: p.checkin,
          count: p.count,
          line: tickLine(p.checkin),
          colour: lookOf(p.habit.id).colour,
          root: mainRef.current!,
          target,
          sound,
          sealBroken: p.sealBroken,
          streak: p.streak,
        });
        await playing.done;
        if (p.fullClear) {
          const { playFullClear } = await import('./effects/burst.ts');
          const colours = p.fullClear.filter((h) => h.period === 'day').map((h) => lookOf(h.id).colour);
          await (await playFullClear({ root: mainRef.current!, sound, colours })).done;
        }
      } catch (err) {
        // A broken effect must never cost the reward its "seen" mark or block the screen.
        console.error(err);
      } finally {
        await Promise.all(p.seenIds.map((id) => api.markSeen(id).catch(() => undefined)));
        setPlaying(false);
        await refresh();
      }
    },
    [refresh, sound],
  );

  // Unseen ticks, grouped by habit in checklist order: one seal per habit, one after another.
  const celebrations = today?.celebrations ?? [];
  const unseenOf = (habitId: string) => celebrations.filter((c) => c.habitId === habitId);
  const seal = (today?.habits ?? []).map((habit) => ({ habit, ticks: unseenOf(habit.id) })).find((s) => s.ticks.length > 0);

  const breakSeal = () => {
    if (!seal) return;
    sound.unlock();
    const last = seal.ticks.at(-1)!;
    void celebrate({
      habit: seal.habit,
      checkin: last,
      count: seal.ticks.length,
      streak: streakOf(last),
      seenIds: seal.ticks.map((c) => c.id),
      sealBroken: true,
      fullClear: null,
    });
  };

  const tick = async (h: HabitToday) => {
    if (!today) return;
    setBusy(true);
    try {
      const r = await api.tick(h.id);
      if (r.alreadyCheckedIn) {
        await refresh();
        return;
      }
      const habits = today.habits.map((x) => (x.id === h.id ? r.habit : x));
      setToday({ ...today, habits });
      await celebrate({
        habit: r.habit,
        checkin: r.checkin,
        count: 1,
        streak: r.nightNumber !== null && r.next ? { nightNumber: r.nightNumber, tier: r.tier, milestone: r.milestone, next: r.next } : null,
        // A tap plays this habit's reward now, so its waiting chat ticks are seen too.
        seenIds: [...new Set([r.checkin.id, ...unseenOf(h.id).map((c) => c.id)])],
        sealBroken: false,
        fullClear: !allDailyMet(today.habits) && allDailyMet(habits) ? habits : null,
      });
    } catch (err) {
      setToast((err as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const takeBack = async (h: HabitToday) => {
    if (!today || h.lastTickId === null) return;
    setBusy(true);
    try {
      const r = await api.takeBack(h.lastTickId);
      setToday({ ...today, habits: today.habits.map((x) => (x.id === h.id ? r.habit : x)) });
      await refresh();
    } catch (err) {
      setToast((err as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onToggle = (h: HabitToday) => {
    // Unlock sound inside the tap itself; after an await the tap no longer counts.
    sound.unlock();
    if (busy || playing) return;
    void (rowState(h).tap === 'take-back' ? takeBack(h) : tick(h));
  };

  const resetDemo = async () => {
    try {
      await api.resetDemo();
      setActivityHabit(null);
    } catch (err) {
      setToast((err as Error).message);
    }
    await refresh();
  };

  const onSound = (on: boolean) => {
    sound.setMuted(!on);
    setSoundOn(on);
    if (on) sound.unlock();
  };

  if (!today || !history) {
    return (
      <main className="dashboard loading" ref={mainRef}>
        <p>{error ?? 'Loading your streak…'}</p>
      </main>
    );
  }

  const done = today.streak.doneTonight;
  const nights = new Set(history.checkins.map((c) => c.night));
  if (done) nights.add(today.night);

  // An activity stays open only while its habit is ticked tonight: past 4 AM it closes.
  const openHabit = today.habits.find((h) => h.id === activityHabit && h.unlocked);
  const activity = openHabit ? activityOf(openHabit) : null;

  return (
    <>
      <main className="dashboard" ref={mainRef} data-testid="dashboard">
        {demo ? <DemoBar busy={busy || playing} onReset={resetDemo} /> : null}
        {error ? <div className="banner">{error}</div> : null}
        <Hero
          current={today.streak.current}
          tier={today.tier}
          next={today.next}
          flame={flameState(now, today.streak.current, done)}
          soundOn={soundOn}
          onSound={onSound}
        />
        <Checklist
          habits={today.habits}
          busy={busy || playing}
          onToggle={onToggle}
          onMinus={(h) => void takeBack(h)}
          onPlay={(h) => setActivityHabit(h.id)}
        />
        <Calendar tonight={today.night} nights={nights} doneTonight={done} />
        <footer className="dashboard-footer">
          <p className="totals" data-testid="totals">
            Best <strong>{today.streak.best}</strong> · Total <strong>{history.total}</strong>
          </p>
          <a className="data-link" href="/data" data-testid="data-link">
            Data
          </a>
        </footer>
      </main>
      {openHabit && activity ? (
        <activity.Screen habit={openHabit} tier={today.tier} sound={sound} onClose={() => setActivityHabit(null)} />
      ) : null}
      {seal && !playing ? (
        <SealedReward
          celebration={seal.ticks.at(-1)!}
          habitName={seal.habit.name}
          count={seal.ticks.length}
          colour={lookOf(seal.habit.id).colour}
          line={tickLine(seal.ticks.at(-1)!)}
          onBreak={breakSeal}
        />
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </>
  );
}
