// Intent: the owner asked to "make the high 5s charge your energy, once
// completed, me and a friend charge do a Kamehameha wave against the enemy.
// Very dramatic, many crazy impact frames". The approved second-round games plan (part 7)
// turns that into the Twin Wave: holding anywhere charges a ball of light that
// is full at 1.5 s, a short tap does not fire, and the beam breaks through with
// 10 impact frames over 1.2 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameClock } from '../src/effects/impact.ts';
import { chargeAt, firesOnRelease, TWIN_WAVE_HIT } from '../src/effects/friends/rules.ts';

test('holding charges the ball of light by time held: a third full at half a second, full at one and a half seconds and no fuller after', () => {
  assert.deepEqual([0, 0.5, 1.5, 3].map((s) => Math.round(chargeAt(s) * 100) / 100), [0, 0.33, 1, 1]);
});

test('a short tap does not fire the Twin Wave, nor does letting go before the charge is full; a full charge does', () => {
  assert.deepEqual([0.08, 0.3, 1.4, 1.5, 2.5].map(firesOnRelease), [false, false, false, true, true]);
});

test('the Twin Wave breaking through shows 10 impact frames over 1.2 seconds, the world frozen throughout, on a 60 Hz and a 120 Hz screen', () => {
  for (const rate of [60, 120]) {
    const clock = new GameClock();
    clock.advanceTo(0);
    clock.hit(TWIN_WAVE_HIT, 0);
    const seen = new Set<number>();
    let lastFrameAt = 0;
    for (let t = 0; t <= 2000; t += 1000 / rate) {
      clock.advanceTo(t);
      const f = clock.frame(t);
      if (f >= 0) {
        seen.add(f);
        lastFrameAt = t;
        assert.ok(clock.frozen(t), `frozen at ${t} ms`);
      }
    }
    assert.equal(seen.size, 10, `${rate} Hz`);
    assert.ok(lastFrameAt < 1200 && lastFrameAt >= 1200 - 1000 / rate - 1e-6, `${rate} Hz: the last frame shows until 1.2 s, at ${lastFrameAt} ms`);
  }
});
