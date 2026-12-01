import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { Apprentice } from './Apprentice';
import { BODY } from './ApprenticeModel';
import { backFootPath, blend, CLIPS, footPath, GAITS, gaitSpeed, STAND, type ClipName } from './poses';

// Å bygge modellen tar et par sekunder uten skjermkort, så testene får god tid
describe('lærlingen', { timeout: 20000 }, () => {
  it('står med føttene på bakken og er omtrent 1,75 m høy', () => {
    const who = new Apprentice();
    for (let i = 0; i < 30; i++) who.update(1 / 60);
    who.group.updateMatrixWorld(true);
    const head = who.model.joints.head.getWorldPosition(new THREE.Vector3());
    expect(head.y + BODY.headC * 2).toBeGreaterThan(1.65);
    expect(head.y + BODY.headC * 2).toBeLessThan(1.85);
    for (const foot of [who.model.joints.footL, who.model.joints.footR]) {
      const y = foot.getWorldPosition(new THREE.Vector3()).y;
      expect(y).toBeGreaterThan(0.06);
      expect(y).toBeLessThan(0.12);
    }
  });

  it('holder rundt staven med høyre hånd når han står', () => {
    const who = new Apprentice();
    for (let i = 0; i < 30; i++) who.update(1 / 60);
    who.group.updateMatrixWorld(true);
    const hand = who.model.joints.handR.getWorldPosition(new THREE.Vector3());
    const p = who.pose;
    const grip = new THREE.Vector3(...p.staffPos).addScaledVector(new THREE.Vector3(...p.staffDir), p.tR);
    expect(hand.distanceTo(grip)).toBeLessThan(0.12);
  });

  it('alle animasjonene gir gyldige positurer hele veien', () => {
    const who = new Apprentice();
    // Teller feil i stedet for én sjekk per tall, så testen ikke blir treg
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      let bad = 0;
      who.play(name);
      for (let i = 0; i < 150; i++) {
        who.update(1 / 60);
        const p = who.pose as unknown as Record<string, number | number[]>;
        for (const v of Object.values(p)) for (const n of typeof v === 'number' ? [v] : v) if (!Number.isFinite(n)) bad++;
        if (Math.abs(Math.hypot(...who.pose.staffDir) - 1) > 1e-4) bad++;
      }
      who.model.root.traverse((o) => {
        if (!Number.isFinite(o.quaternion.x + o.quaternion.w)) bad++;
      });
      expect(bad, name).toBe(0);
    }
  });

  it('sier fra når staven treffer bakken', () => {
    const who = new Apprentice();
    const events: string[] = [];
    who.onEvent = (e) => events.push(e);
    who.play('slam');
    for (let i = 0; i < 60; i++) who.update(1 / 60);
    expect(events).toEqual(['slam']);
    expect(who.pose.staffPos[1]).toBeLessThan(0.05);
  });

  it('foten står i ro mot bakken mens den bærer vekt', () => {
    for (const g of Object.values(GAITS)) {
      const a = footPath(g, g.stance * 0.3);
      const b = footPath(g, g.stance * 0.4);
      // Foten glir bakover like fort som bakken
      expect((b.z - a.z) / ((g.stance * 0.1) / g.freq)).toBeCloseTo(gaitSpeed(g), 5);
      expect(a.y).toBeCloseTo(0.09, 5);
    }
    expect(gaitSpeed(GAITS.sprint)).toBeGreaterThan(gaitSpeed(GAITS.run));
    expect(gaitSpeed(GAITS.run)).toBeGreaterThan(gaitSpeed(GAITS.walk));
  });

  it('blander positurer', () => {
    const hover = CLIPS.hover.pose(0, 0);
    const mid = blend(STAND, hover, 0.5);
    expect(mid.lift).toBeCloseTo(hover.lift / 2, 5);
    expect(mid.gripR).toBeCloseTo(0.5, 5);
  });

  it('backpedal-foten glir fremover mot bakken i standfasen', () => {
    const g = GAITS.backpedal;
    const a = backFootPath(g, g.stance * 0.35);
    const b = backFootPath(g, g.stance * 0.5);
    // Når kroppen beveger seg bakover (+Z), glir den plantede foten fremover (-Z) i samme fart
    expect((a.z - b.z) / ((g.stance * 0.15) / g.freq)).toBeCloseTo(gaitSpeed(g), 5);
    expect(a.y).toBeCloseTo(0.09, 5);
  });
});
