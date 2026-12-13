import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { TierStatus } from '@habit/shared';
import type { FightResult } from '../effects/fight/engine.ts';
import { formatSeconds, readBest, recordKo, tierMultiplier } from '../effects/fight/rules.ts';
import { SLACKER } from '../effects/fight/slacker.ts';
import type { Sound } from '../effects/sound.ts';
import { css, tierColour } from '../theme.ts';
import { Switch } from './Switch.tsx';

type Step = 'ready' | 'fighting' | 'result';

interface FightScreenProps {
  tier: TierStatus | null;
  sound: Sound;
  onClose(): void;
}

/**
 * Strike the Slacker: the start screen, the fight itself and the result.
 * Fight and Rematch are real switches inside their labels, like the
 * check-in, so the tap that starts a round gives the iPhone's haptic tick
 * and unlocks sound.
 */
export function FightScreen({ tier, sound, onClose }: FightScreenProps) {
  const [step, setStep] = useState<Step>('ready');
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<FightResult | null>(null);
  const [newRecord, setNewRecord] = useState(false);
  const [best, setBest] = useState(() => readBest(localStorage));
  const hostRef = useRef<HTMLDivElement>(null);
  const level = tier?.level ?? 1;
  const tierName = tier?.name ?? 'Spark';
  const colour = css(tierColour(level));

  useEffect(() => {
    // Each round, from FIGHT or REMATCH, gets a fresh engine on a fresh stage element.
    // The result screen leaves the engine's last frame standing behind it.
    if (round === 0 || !hostRef.current) return;
    const host = hostRef.current;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void import('../effects/fight/engine.ts').then(async ({ startFight }) => {
      const fight = await startFight({
        host,
        fighter: SLACKER,
        tierLevel: level,
        tierName,
        sound,
        onEnd: (r) => {
          setResult(r);
          if (r.outcome === 'ko') {
            setNewRecord(recordKo(localStorage, r.ms));
            setBest(readBest(localStorage));
          } else {
            setNewRecord(false);
          }
          setStep('result');
        },
      });
      if (cancelled) fight.stop();
      else stop = fight.stop;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [round, level, tierName, sound]);

  const fight = () => {
    // Unlock sound inside the tap itself.
    sound.unlock();
    setResult(null);
    setStep('fighting');
    setRound((r) => r + 1);
  };

  return (
    <div className="fight" data-testid="fight" data-step={step} style={{ '--tier': colour } as CSSProperties}>
      {step !== 'ready' ? <div className="fight-stage" ref={hostRef} data-testid="fight-stage" key={round} /> : null}

      {step === 'ready' ? (
        <div className="fight-panel">
          <p className="fight-kicker">TONIGHT’S REWARD</p>
          <h2 className="fight-title">STRIKE THE SLACKER</h2>
          <p className="fight-blurb">He’s the urge to skip. Drag back from your fist, aim, and let go. A longer pull hits harder.</p>
          <p className="fight-power" data-testid="fight-power">
            {tierName.toUpperCase()} POWER ×{tierMultiplier(level).toFixed(2)}
          </p>
          <p className="fight-best" data-testid="fight-best">
            {best === null ? 'No K.O. yet' : `Best K.O. ${formatSeconds(best)}`}
          </p>
          <label className="fight-go" data-testid="fight-start">
            FIGHT
            <Switch className="hidden-switch" checked={false} label="Fight" onChange={fight} testId="fight-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      ) : null}

      {step === 'fighting' ? (
        <button type="button" className="fight-quit" onClick={onClose} aria-label="Leave the fight">
          ✕
        </button>
      ) : null}

      {step === 'result' && result ? (
        <div className="fight-panel fight-result" data-testid="fight-result" data-outcome={result.outcome}>
          {result.outcome === 'ko' ? (
            <>
              <p className="fight-kicker">{newRecord ? 'NEW BEST!' : 'K.O.'}</p>
              <h2 className="fight-title" data-testid="ko-time">
                K.O. in {formatSeconds(result.ms)}
              </h2>
              <p className="fight-best" data-testid="fight-best">
                Best K.O. {formatSeconds(best ?? result.ms)}
              </p>
            </>
          ) : (
            <>
              <p className="fight-kicker">TIME!</p>
              <h2 className="fight-title">HE GOT AWAY</h2>
              <p className="fight-best" data-testid="fight-best">
                {best === null ? 'No K.O. yet' : `Best K.O. ${formatSeconds(best)}`}
              </p>
            </>
          )}
          <p className="fight-stats">
            {result.hits} hits · best combo {result.maxCombo}
          </p>
          <label className="fight-go" data-testid="fight-rematch">
            REMATCH
            <Switch className="hidden-switch" checked={false} label="Rematch" onChange={fight} testId="rematch-switch" />
          </label>
          <button type="button" className="fight-back" onClick={onClose}>
            Back to tonight
          </button>
        </div>
      ) : null}
    </div>
  );
}
