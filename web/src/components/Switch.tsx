import type { ChangeEvent } from 'react';

interface SwitchProps {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange(e: ChangeEvent<HTMLInputElement>): void;
  testId?: string;
  className?: string;
}

/**
 * A real <input type="checkbox" switch>. On an iPhone, WebKit gives a short
 * haptic tick when a finger toggles one of these, the only vibration a web
 * page can get there. It must stay a real input toggled by a real tap: a
 * look-alike, or a toggle started from script, gets no tick.
 */
export function Switch({ checked, disabled, label, onChange, testId, className }: SwitchProps) {
  return (
    <input
      type="checkbox"
      {...{ switch: '' }}
      role="switch"
      className={className}
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={onChange}
      data-testid={testId}
    />
  );
}
