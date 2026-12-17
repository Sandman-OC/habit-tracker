import { useState } from 'react';

/**
 * True when the page came from the public demo, whose server adds this tag to
 * the page's head; the VPS's page never has it, so there the bar never shows.
 */
export function isDemo(): boolean {
  return document.querySelector('meta[name="habit-demo"]') !== null;
}

/** The demo's strip: says the data is made up and offers a fresh copy of it. */
export function DemoBar({ busy, onReset }: { busy: boolean; onReset: () => Promise<void> }) {
  const [resetting, setResetting] = useState(false);
  const reset = async () => {
    setResetting(true);
    try {
      await onReset();
    } finally {
      setResetting(false);
    }
  };
  return (
    <div className="demo-bar" data-testid="demo-bar">
      <span>Demo, made-up data</span>
      <button type="button" className="demo-reset" disabled={busy || resetting} onClick={() => void reset()}>
        {resetting ? 'Resetting…' : 'Reset demo'}
      </button>
    </div>
  );
}
