import { describe, expect, it } from 'vitest';
import { demoTour } from './demoTour';
import { DEMO_LISTINGS } from './demoListings';
import { entryYaw, layoutTour, turnTo, type TourRoom } from './tourMap';

const rooms = (n: number) => layoutTour(Array.from({ length: n }, (_, i): TourRoom => ({ id: `r${i}`, name: `${i}`, kind: 'pano', width: 2, height: 1 })));

describe('layoutTour', () => {
  it('links every room to its neighbours only', () =>
    expect(rooms(3).map((r) => r.links.map((l) => l.to))).toEqual([['r1'], ['r0', 'r2'], ['r1']]));
  it('puts linked rooms next to each other, with no two rooms on one cell', () => {
    const t = rooms(12);
    expect(new Set(t.map((r) => `${r.pos.x},${r.pos.y}`)).size).toBe(12);
    for (const r of t) for (const l of r.links) {
      const o = t.find((x) => x.id === l.to)!;
      expect(Math.abs(o.pos.x - r.pos.x) + Math.abs(o.pos.y - r.pos.y)).toBe(1);
    }
  });
  it('gives the two doorways of a room different directions, also where the row turns', () => {
    for (const r of rooms(12)) if (r.links.length === 2) expect(Math.abs(turnTo(r.links[0].yaw, r.links[1].yaw))).toBeGreaterThan(0.2);
  });
  it('enters a room facing away from the door it came from', () => {
    const t = rooms(3);
    expect(entryYaw(t[1], 'r0')).toBeCloseTo(t[1].links[1].yaw);
    expect(entryYaw(t[0])).toBe(t[0].links[0].yaw);
  });
});

describe('sample tours', () => {
  it('match the room count on the sample listings and have no broken doorways', () => {
    for (const l of DEMO_LISTINGS) {
      const t = demoTour(l.id);
      expect(t.length).toBe(l.tour_rooms);
      for (const r of t) for (const link of r.links) expect(t.some((x) => x.id === link.to)).toBe(true);
    }
  });
});
