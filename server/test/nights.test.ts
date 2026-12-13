// Intent (approved plan): a night runs 4:00 AM to 3:59 AM Sydney time, so a
// 1 AM check-in counts for the evening before, including on both
// daylight-saving Sundays. Every instant below is a real 2026 Sydney time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nightOf } from '@habit/shared';

const cases: Array<[label: string, utc: string, night: string]> = [
  // Summer time (AEDT, UTC+11).
  ['8:00 PM Sun 13 Dec is that evening', '2026-12-13T09:00:00Z', '2026-12-13'],
  ['1:00 AM Mon 14 Dec counts for Sunday', '2026-12-13T14:00:00Z', '2026-12-13'],
  ['3:59 AM Mon 14 Dec still counts for Sunday', '2026-12-13T16:59:00Z', '2026-12-13'],
  ['4:00 AM Mon 14 Dec starts Monday', '2026-12-13T17:00:00Z', '2026-12-14'],
  // Winter time (AEST, UTC+10).
  ['11:59 PM Wed 1 Jul is that evening', '2026-07-01T13:59:00Z', '2026-07-01'],
  ['3:59 AM Thu 2 Jul counts for Wednesday', '2026-07-01T17:59:00Z', '2026-07-01'],
  ['4:00 AM Thu 2 Jul starts Thursday', '2026-07-01T18:00:00Z', '2026-07-02'],
  // Summer time ends Sun 5 Apr 2026: 3:00 AM AEDT becomes 2:00 AM AEST, so 2-3 AM happens twice.
  ['1:00 AM AEDT Sun 5 Apr counts for Saturday', '2026-04-04T14:00:00Z', '2026-04-04'],
  ['2:30 AM AEDT, first pass', '2026-04-04T15:30:00Z', '2026-04-04'],
  ['2:30 AM AEST, second pass', '2026-04-04T16:30:00Z', '2026-04-04'],
  ['3:59 AM AEST still counts for Saturday', '2026-04-04T17:59:00Z', '2026-04-04'],
  ['4:00 AM AEST starts Sunday', '2026-04-04T18:00:00Z', '2026-04-05'],
  // Summer time starts Sun 4 Oct 2026: 2:00 AM AEST jumps to 3:00 AM AEDT.
  ['1:30 AM AEST Sun 4 Oct counts for Saturday', '2026-10-03T15:30:00Z', '2026-10-03'],
  ['3:30 AM AEDT, just after the jump, counts for Saturday', '2026-10-03T16:30:00Z', '2026-10-03'],
  // Stepping back four hours from the instant would land on 11 PM Saturday here; the wall clock says Sunday.
  ['4:00 AM AEDT starts Sunday', '2026-10-03T17:00:00Z', '2026-10-04'],
  // Year end.
  ['2:00 AM Fri 1 Jan 2027 counts for New Year’s Eve', '2026-12-31T15:00:00Z', '2026-12-31'],
];

for (const [label, utc, night] of cases) {
  test(`night: ${label}`, () => {
    assert.equal(nightOf(new Date(utc)), night);
  });
}
