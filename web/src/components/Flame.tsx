import type { FlameState } from '../clock.ts';

export function Flame({ state, colour }: { state: FlameState; colour: string }) {
  return (
    <svg className={`flame flame-${state}`} viewBox="0 0 64 80" aria-hidden="true" data-testid="flame" data-state={state}>
      <defs>
        <radialGradient id="flame-core" cx="50%" cy="72%" r="60%">
          <stop offset="0%" stopColor="#fff6d0" />
          <stop offset="45%" stopColor={colour} />
          <stop offset="100%" stopColor="#ff2a00" stopOpacity="0.85" />
        </radialGradient>
      </defs>
      <g className="flame-body">
        <path
          d="M32 2 C40 18 58 28 56 50 C55 68 44 78 32 78 C20 78 8 68 8 50 C8 36 18 30 22 18 C26 28 30 30 32 34 C34 24 30 12 32 2 Z"
          fill="url(#flame-core)"
        />
        <path
          className="flame-inner"
          d="M32 40 C38 48 44 54 42 64 C41 72 37 76 32 76 C27 76 22 72 22 64 C22 56 28 52 32 40 Z"
          fill="#fff3c4"
          opacity="0.85"
        />
      </g>
    </svg>
  );
}
