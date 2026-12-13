import type { ChangeEvent, Ref } from 'react';
import { Switch } from './Switch.tsx';

interface TonightProps {
  done: boolean;
  busy: boolean;
  rowRef: Ref<HTMLLabelElement>;
  onCheck(e: ChangeEvent<HTMLInputElement>): void;
  onSlacker(): void;
}

export function Tonight({ done, busy, rowRef, onCheck, onSlacker }: TonightProps) {
  return (
    <section className="card tonight" aria-label="Tonight">
      <h2>TONIGHT</h2>
      {/* The whole row is the switch's label, so a tap anywhere on it toggles the real switch. */}
      <label className={`habit-row${done ? ' done' : ''}`} ref={rowRef} data-testid="checkin-row">
        <span className="habit-text">
          <span className="habit-name">Evening check-in</span>
          <span className="habit-hint">{done ? 'Checked in tonight' : 'Say “checking in”, or tap'}</span>
        </span>
        <Switch checked={done} disabled={done || busy} label="Evening check-in" onChange={onCheck} testId="checkin-switch" />
      </label>
      <button type="button" className={`slacker${done ? ' unlocked' : ''}`} disabled={!done} onClick={onSlacker} data-testid="slacker">
        <svg viewBox="0 0 24 24" className="slacker-icon" aria-hidden="true">
          {done ? (
            <path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M7 11V8a5 5 0 0 1 10 0v3h1v10H6V11h1zm2 0h6V8a3 3 0 0 0-6 0v3z" fill="currentColor" />
          )}
        </svg>
        <span className="slacker-text">
          <span className="slacker-name">Strike the Slacker</span>
          <span className="slacker-hint">{done ? 'Unlocked: fight him as often as you like tonight' : 'Locked until tonight’s check-in'}</span>
        </span>
      </button>
    </section>
  );
}
