import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { nextMilestone, type NextMilestone } from '@habit/shared';
import { api, type Celebration, type History, type Today } from './api.ts';
import { flameState } from './clock.ts';
import { Calendar } from './components/Calendar.tsx';
import { FightScreen } from './components/FightScreen.tsx';
import { Hero } from './components/Hero.tsx';
import { SealedReward } from './components/SealedReward.tsx';
import { Tonight } from './components/Tonight.tsx';
import { planEffect, type CelebrationInput } from './effects/plan.ts';
import { Sound } from './effects/sound.ts';

// PixiJS is most of the download; the screen draws first and the effects
// arrive right behind it, long before a tap can need them.
const loadStage = () => import('./effects/stage.ts');
import { css, tierColour } from './theme.ts';

/** The server is read again this often, so a chat check-in shows up without a reload. */
const REFRESH_MS = 30_000;
const TOAST_MS = 3500;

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
  const [fighting, setFighting] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLLabelElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [t, h] = await Promise.all([api.today(), api.history()]);
      setToday(t);
      setHistory(h);
      setNow(new Date());
      setError(null);
    } catch (err) {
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

  const celebrate = useCallback(
    async (input: CelebrationInput, next: NextMilestone, seenIds: number[], sealBroken: boolean) => {
      setPlaying(true);
      try {
        const rect = rowRef.current?.getBoundingClientRect();
        const target = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 };
        const nextLine = `NEXT: ${next.name.toUpperCase()} IN ${next.remaining} ${next.remaining === 1 ? 'NIGHT' : 'NIGHTS'}`;
        const { playEffect } = await loadStage();
        const playingNow = await playEffect({ plan: planEffect(input), root: mainRef.current!, target, sound, nextLine, sealBroken });
        await playingNow.done;
      } catch (err) {
        // A broken effect must never cost the reward its "seen" mark or block the screen.
        console.error(err);
      } finally {
        await Promise.all(seenIds.map((id) => api.markSeen(id).catch(() => undefined)));
        setPlaying(false);
        await refresh();
      }
    },
    [refresh, sound],
  );

  useEffect(() => {
    // The page background glows in the tier's colour too, outside the dashboard element.
    document.documentElement.style.setProperty('--tier', css(tierColour(today?.tier?.level)));
  }, [today?.tier?.level]);

  // Until the checklist screen lands, this screen plays only the evening
  // check-in's reward; other habits' ticks wait, unseen, for their own effects.
  const checkInRewards = (today?.celebrations ?? []).filter(
    (c): c is Celebration & { nightNumber: number } => c.habitId === 'check-in' && c.nightNumber !== null,
  );
  const pending = checkInRewards.at(-1);

  const breakSeal = () => {
    if (!today || !pending) return;
    sound.unlock();
    void celebrate(
      { checkinId: pending.id, nightNumber: pending.nightNumber, tier: pending.tier, milestone: pending.milestone },
      nextMilestone(pending.nightNumber),
      checkInRewards.map((c) => c.id),
      true,
    );
  };

  const onCheck = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.checked || !today) return;
    // Unlock sound inside the tap itself; after the await below the tap no longer counts.
    sound.unlock();
    setBusy(true);
    try {
      const r = await api.checkIn();
      const unseen = new Set([r.checkin.id, ...checkInRewards.map((c) => c.id)]);
      if (r.alreadyCheckedIn && r.checkin.celebratedAt) {
        await refresh();
        return;
      }
      setToday({ ...today, streak: { ...today.streak, doneTonight: true } });
      if (r.nightNumber === null || r.next === null) throw new Error('The server answered without the check-in’s night number.');
      await celebrate({ checkinId: r.checkin.id, nightNumber: r.nightNumber, tier: r.tier, milestone: r.milestone }, r.next, [...unseen], false);
    } catch (err) {
      setToast((err as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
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

  return (
    <>
      <main className="dashboard" ref={mainRef} data-testid="dashboard">
        {error ? <div className="banner">{error}</div> : null}
        <Hero
          current={today.streak.current}
          tier={today.tier}
          next={today.next}
          flame={flameState(now, today.streak.current, done)}
          soundOn={soundOn}
          onSound={onSound}
        />
        <Tonight done={done} busy={busy || playing} rowRef={rowRef} onCheck={onCheck} onSlacker={() => setFighting(true)} />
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
      {fighting && done ? <FightScreen tier={today.tier} sound={sound} onClose={() => setFighting(false)} /> : null}
      {pending && !playing ? <SealedReward celebration={pending} onBreak={breakSeal} /> : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </>
  );
}
