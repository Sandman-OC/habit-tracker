import type { Graphics } from 'pixi.js';

/**
 * A crescent moon, shared by Full Recharge and Lights Out's window, opening
 * to the upper right. It is drawn as one outline, the disc's outer arc and
 * then the bite's arc back, because PixiJS's cut() only punches holes that
 * lie wholly inside a shape: a bite reaching past the edge drew a dark wedge.
 */
export function crescent(g: Graphics, r: number, colour: number) {
  const dx = r * 0.42;
  const dy = -r * 0.18;
  const r2 = r * 0.86;
  const d = Math.hypot(dx, dy);
  const phi = Math.atan2(dy, dx);
  // Where the two circles cross, as an angle either side of phi on the moon's own circle.
  const a = (r * r - r2 * r2 + d * d) / (2 * d);
  const alpha = Math.acos(a / r);
  const steps = 40;
  const points: number[] = [];
  // The outer arc, the long way round, away from the bite.
  for (let i = 0; i <= steps; i++) {
    const t = phi + alpha + ((2 * Math.PI - 2 * alpha) * i) / steps;
    points.push(Math.cos(t) * r, Math.sin(t) * r);
  }
  // The bite's arc, from the second crossing back to the first, along the side facing the moon's centre.
  const start = Math.atan2(Math.sin(phi - alpha) * r - dy, Math.cos(phi - alpha) * r - dx);
  const end = Math.atan2(Math.sin(phi + alpha) * r - dy, Math.cos(phi + alpha) * r - dx);
  let back = end - start;
  while (back > 0) back -= 2 * Math.PI;
  const forward = back + 2 * Math.PI;
  // Of the two ways round the bite's circle, take the one whose middle faces the moon's centre (phi + pi).
  const facing = (sweep: number) => Math.cos(start + sweep / 2 - (phi + Math.PI));
  const sweep = facing(back) > facing(forward) ? back : forward;
  for (let i = 1; i < steps; i++) {
    const t = start + (sweep * i) / steps;
    points.push(dx + Math.cos(t) * r2, dy + Math.sin(t) * r2);
  }
  g.poly(points).fill(colour);
}
