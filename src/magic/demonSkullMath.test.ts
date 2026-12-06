import { describe, expect, it } from 'vitest';
import { DemonSkull, type SkullBeat } from './DemonSkull';
import { ATTACK_LEN, attackPose, blastInterval, crowdedTarget, DEMON_SKULL, despawnPose, idlePose, nearRay, RITUAL_LEN, ritualLook, sacrificeTier, SKULL_T, summonPose, turnTo } from './demonSkullMath';

describe('Demon Skull: reglene', () => {
  it('lar størrelsen på offeret bestemme hvor sterk skallen blir', () => {
    expect(sacrificeTier('slimeling')).toBe('small');
    expect(sacrificeTier('spiderling')).toBe('small');
    expect(sacrificeTier('slime', false, 1)).toBe('small');
    expect(sacrificeTier('slime', false, 2)).toBe('medium');
    expect(sacrificeTier('beetle')).toBe('medium');
    expect(sacrificeTier('spider')).toBe('medium');
    expect(sacrificeTier('troll')).toBe('large');
    expect(sacrificeTier('leshy')).toBe('large');
    expect(sacrificeTier('glutton')).toBe('large');
    // En elite er alltid et stort offer
    expect(sacrificeTier('spider', true)).toBe('large');
    const { small, medium, large } = DEMON_SKULL;
    expect(small.target).toBeLessThan(medium.target);
    expect(medium.target).toBeLessThan(large.target);
    expect(small.splashRadius).toBeLessThan(large.splashRadius);
    for (const t of [small, medium, large]) expect(t.splash).toBeLessThan(t.target);
  });

  it('smeller hvert 10. sekund, og kort gjør pausen kortere ned til en grense', () => {
    expect(blastInterval(1)).toBe(DEMON_SKULL.interval);
    expect(DEMON_SKULL.interval).toBe(10);
    expect(blastInterval(0.8)).toBeCloseTo(8);
    expect(blastInterval(0.1)).toBe(DEMON_SKULL.minInterval);
  });

  it('velger monsteret med flest rundt seg', () => {
    // En klynge på tre rundt (10, 0), og ett alene som står nærmere skallen
    const pts = [1, 0, 0.4, 10, 0, 0.4, 11, 0, 0.4, 10, 1, 0.4];
    expect(crowdedTarget(pts, 4, 3, 0, 0)).toBe(1);
    // Står de likt, vinner det som er nærmest skallen
    expect(crowdedTarget([5, 0, 0.4, 2, 0, 0.4], 2, 1, 0, 0)).toBe(1);
    expect(crowdedTarget([], 0, 3, 0, 0)).toBe(-1);
  });

  it('finner hvor nær siktelinja et punkt ligger', () => {
    const out = { along: 0, off: 0 };
    expect(nearRay(0, 0, 0, 0, 0, 1, 30, 1, 0, 10, out)).toBe(true);
    expect(out.along).toBeCloseTo(10);
    expect(out.off).toBeCloseTo(1);
    // Bak deg, eller for langt unna
    expect(nearRay(0, 0, 0, 0, 0, 1, 30, 0, 0, -2, out)).toBe(false);
    expect(nearRay(0, 0, 0, 0, 0, 1, 30, 0, 0, 31, out)).toBe(false);
  });

  it('snur korteste vei', () => {
    expect(turnTo(0, 1)).toBeCloseTo(1);
    expect(turnTo(3, -3)).toBeCloseTo(Math.PI * 2 - 6);
    expect(turnTo(-3, 3)).toBeCloseTo(6 - Math.PI * 2);
  });
});

describe('Demon Skull: bevegelsene', () => {
  it('svever rolig, og klaprer med kjeven av og til', () => {
    let widest = 0;
    for (let t = 0; t < 10; t += 0.02) {
      const p = idlePose(t);
      expect(Math.abs(p.dy)).toBeLessThan(0.15);
      expect(p.on).toBe(1);
      widest = Math.max(widest, p.jaw);
    }
    expect(widest).toBeGreaterThan(0.25);
  });

  it('biter til i angrepet, og er tilbake i ro etterpå', () => {
    const before = attackPose(0.3, 2, 0.5);
    const bite = attackPose(SKULL_T.strike + 0.04, 2, 0.5);
    expect(before.dz).toBeLessThan(0);
    expect(bite.jaw).toBeGreaterThan(0.8);
    expect(bite.eye).toBeGreaterThan(1.5);
    expect(bite.roar).toBeGreaterThan(0);
    const end = attackPose(ATTACK_LEN, 2, 0.5);
    const idle = idlePose(2);
    expect(end.yaw).toBeCloseTo(idle.yaw, 5);
    expect(end.jaw).toBeCloseTo(idle.jaw, 5);
  });

  it('kommer ut av riften bakfra, og riften lukker seg', () => {
    expect(summonPose(0.2, 0).on).toBe(0);
    expect(summonPose(0.7, 0).dz).toBeLessThan(-2);
    expect(summonPose(1.2, 0).rift).toBeCloseTo(1);
    expect(summonPose(1.2, 0).clip).toBe(1);
    const out = summonPose(2.59, 0);
    expect(out.dz).toBeCloseTo(0, 1);
    expect(out.rift).toBe(0);
    expect(out.clip).toBe(0);
  });

  it('brenner helt bort i avskjeden', () => {
    expect(despawnPose(0.5, 0).dissolve).toBe(0);
    expect(despawnPose(2.1, 0).dissolve).toBe(1);
    expect(despawnPose(2.2, 0).on).toBe(0);
    expect(despawnPose(1.7, 0).ghost).toBeGreaterThan(0.9);
  });

  it('tapper fargene ut av verden under ofringen, og slipper dem tilbake etter brølet', () => {
    expect(ritualLook(0).drain).toBe(0);
    expect(ritualLook(0.6).drain).toBeGreaterThan(0.7);
    expect(ritualLook(SKULL_T.consume).slow).toBeLessThan(0.5);
    expect(ritualLook(RITUAL_LEN).drain).toBe(0);
    expect(ritualLook(RITUAL_LEN).slow).toBeCloseTo(1, 3);
  });
});

describe('Demon Skull: klokka', () => {
  const run = (s: DemonSkull, seconds: number, mul = 1, onSeek?: () => void): SkullBeat[] => {
    const all: SkullBeat[] = [];
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
      s.follow(1 / 60, 0, 0, 0, 0);
      for (const b of s.tick(1 / 60, 1 / 60, mul)) {
        all.push(b);
        if (b === 'seek') onSeek?.();
      }
    }
    return all;
  };

  it('ofrer, river opp riften, brøler, og svever så ved skulderen', () => {
    const s = new DemonSkull();
    expect(s.active).toBe(false);
    expect(s.sacrifice(4, 0, 9, 'medium', 0, 0)).toBe(true);
    // Midt i en ofring kan du ikke ofre på nytt
    expect(s.sacrifice(4, 0, 9, 'large', 0, 0)).toBe(false);
    const beats = run(s, RITUAL_LEN + 0.05);
    expect(beats).toEqual(['consume', 'tear', 'roar']);
    expect(s.phase).toBe('hover');
    expect(s.tier).toBe('medium');
    // Den kom ut over offeret, og er på vei til skulderen
    run(s, 2);
    expect(Math.hypot(s.home.x - -DEMON_SKULL.hoverSide, s.home.z - -DEMON_SKULL.hoverBack)).toBeLessThan(0.3);
    expect(s.home.y).toBeCloseTo(DEMON_SKULL.hoverUp, 0);
  });

  it('sprenger et mål med jevne mellomrom, og ser etter på nytt når det ikke er noe der', () => {
    const s = new DemonSkull();
    s.sacrifice(0, 0, 5, 'small', 0, 0);
    run(s, RITUAL_LEN + 0.01);
    // Ingen mål: den spør igjen og igjen
    const empty = run(s, DEMON_SKULL.firstBlast + 1.3);
    expect(empty.filter((b) => b === 'seek').length).toBeGreaterThanOrEqual(3);
    expect(empty).not.toContain('detonate');
    // Med mål: ett smell per pause
    let blasts = 0;
    const times: number[] = [];
    let clock = 0;
    for (let i = 0; i < 60 * 25; i++) {
      clock += 1 / 60;
      for (const b of s.tick(1 / 60, 1 / 60, 1)) {
        if (b === 'seek') expect(s.attack(3, 0.5, 6, 4)).toBe(true);
        if (b === 'detonate') {
          blasts++;
          times.push(clock);
        }
      }
    }
    expect(blasts).toBeGreaterThanOrEqual(2);
    expect(times[1]! - times[0]!).toBeCloseTo(DEMON_SKULL.interval, 0);
    expect(s.radius).toBe(4);
  });

  it('lar den gamle skallen brenne bort når du ofrer på nytt', () => {
    const s = new DemonSkull();
    s.sacrifice(0, 0, 5, 'small', 0, 0);
    run(s, RITUAL_LEN + 0.5);
    expect(s.sacrifice(2, 0, 7, 'large', 0, 0)).toBe(true);
    expect(s.old).toBe(0);
    // Den gamle brenner bort mens seglet brenner seg inn i det nye offeret
    expect(s.pose().on).toBe(1);
    const beats = run(s, RITUAL_LEN + 0.05);
    expect(beats).toContain('gone');
    expect(s.tier).toBe('large');
    expect(s.old).toBe(-1);
    s.reset();
    expect(s.active).toBe(false);
    expect(s.pose().on).toBe(0);
  });
});
