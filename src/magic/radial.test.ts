import { describe, expect, it } from 'vitest';
import { RADIAL, RadialPicker, slotAngle, slotAt } from './radial';

describe('hjulet for trylleformler', () => {
  it('rett opp er plass 0, med klokka videre', () => {
    expect(slotAt(0, 7)).toBe(0);
    expect(slotAt(slotAngle(1, 7), 7)).toBe(1);
    expect(slotAt(slotAngle(6, 7), 7)).toBe(6);
    expect(slotAt(-0.1, 7)).toBe(0);
  });

  it('ingenting markert før musa er dratt litt ut', () => {
    const p = new RadialPicker(7);
    expect(p.hovered).toBeNull();
    p.move(0, -RADIAL.reach * 0.1);
    expect(p.hovered).toBeNull();
    p.move(0, -RADIAL.reach);
    expect(p.hovered).toBe(0);
  });

  it('dra mot høyre markerer plass til høyre, og pekeren holdes i sirkelen', () => {
    const p = new RadialPicker(7);
    p.move(1000, 0);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(1);
    expect(p.hovered).toBe(slotAt(Math.PI / 2, 7));
    // Snu raskt til venstre
    p.move(-2000, 0);
    expect(p.hovered).toBe(slotAt(-Math.PI / 2, 7));
  });
});
