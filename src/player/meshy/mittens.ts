import * as THREE from 'three';

/**
 * Modellen fra Meshy har ingen fingerbein: hendene er stive og åpne. Her får
 * hver hånd tre ekstra bein (knokene, midt på fingrene og tommelen) og
 * vektene i hånden fordeles på dem, så de fire fingrene kan krumme seg
 * samlet («votter») og tommelen legge seg imot. Nok til å gripe om staven og
 * knytte neven.
 */
export interface Mittens {
  /** Krum fingrene: `base` ved knokene, `mid` midt på, `thumb` tommelen inn mot håndflaten (radianer). */
  curl(side: 'L' | 'R', base: number, mid: number, thumb: number): void;
  owns(bone: THREE.Bone): boolean;
  /** Hvor langt ut fra håndleddet (meter) noe som gripes bør ligge: rett innenfor knokene. */
  hold: Record<'L' | 'R', number>;
}

/** Fingrenes lengde fra knokene til tuppen, og hvor midtleddet sitter (meter). */
const FINGER = 0.073;
const MID = 0.036;
/** Hvor bredt overgangen mellom to bein smøres ut. */
const SOFT = 0.009;

const smooth = (a: number, b: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

interface Hand {
  knuckle: THREE.Bone;
  mid: THREE.Bone;
  thumb: THREE.Bone;
  rest: [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion];
  /** Hvilken vei tommelen dreier inn mot håndflaten. */
  turn: number;
}

const _q = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function addMittens(mesh: THREE.SkinnedMesh, hands: { L: THREE.Bone; R: THREE.Bone }): Mittens | null {
  const old = mesh.skeleton;
  // Geometrien deles med andre kopier av modellen: vektene endres i en egen kopi
  const geo = mesh.geometry.clone();
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const idx = geo.getAttribute('skinIndex') as THREE.BufferAttribute;
  const wgt = geo.getAttribute('skinWeight') as THREE.BufferAttribute;
  const bones = old.bones.slice();
  const inverses = old.boneInverses.map((m) => m.clone());
  const made: Partial<Record<'L' | 'R', Hand>> = {};
  const p = new THREE.Vector3();
  const hold = { L: 0.072, R: 0.072 };

  for (const side of ['L', 'R'] as const) {
    const hand = hands[side];
    const hi = old.bones.indexOf(hand);
    const fi = old.bones.indexOf(hand.parent as THREE.Bone);
    if (hi < 0 || fi < 0) return null;
    const handInv = old.boneInverses[hi]!;
    const handBind = handInv.clone().invert();
    const wrist = new THREE.Vector3().setFromMatrixPosition(handBind);
    const elbow = new THREE.Vector3().setFromMatrixPosition(old.boneInverses[fi]!.clone().invert());
    // Håndens egne retninger i T-posituren: U utover langs fingrene, V ned i håndflaten, T mot tommelen (fram)
    const U = wrist.clone().sub(elbow).setY(0).setZ(0).normalize();
    const V = new THREE.Vector3(0, -1, 0);
    const T = new THREE.Vector3(0, 0, 1);
    const W = new THREE.Vector3().crossVectors(U, V);
    const turn = -Math.sign(W.dot(T));

    // Hvor langt ut går hånden?
    const mine: number[] = [];
    let tip = 0;
    for (let i = 0; i < posAttr.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (idx.getComponent(i, k) === hi) w += wgt.getComponent(i, k);
      if (w <= 0) continue;
      mine.push(i);
      tip = Math.max(tip, p.fromBufferAttribute(posAttr, i).sub(wrist).dot(U));
    }
    if (mine.length < 20) return null;
    const knuckleU = tip - FINGER;
    const midU = knuckleU + MID;
    hold[side] = knuckleU - 0.032;

    // De nye beina, med aksene langs U, V og U×V (krumming = dreining om z)
    const scale = new THREE.Vector3().setFromMatrixScale(handBind).x;
    const frame = (u: number, v: number, t: number): THREE.Matrix4 => {
      const o = wrist.clone().addScaledVector(U, u).addScaledVector(V, v).addScaledVector(T, t);
      return new THREE.Matrix4().makeBasis(U.clone().multiplyScalar(scale), V.clone().multiplyScalar(scale), W.clone().multiplyScalar(scale)).setPosition(o);
    };
    const add = (name: string, parent: THREE.Bone, parentBind: THREE.Matrix4, bind: THREE.Matrix4): THREE.Bone => {
      const b = new THREE.Bone();
      b.name = `mitten${name}${side}`;
      const local = parentBind.clone().invert().multiply(bind);
      local.decompose(b.position, b.quaternion, b.scale);
      parent.add(b);
      bones.push(b);
      inverses.push(bind.clone().invert());
      return b;
    };
    const knuckleBind = frame(knuckleU, 0.008, 0);
    const midBind = frame(midU, 0.014, 0);
    const thumbBind = frame(0.03, 0.012, 0.022);
    const knuckle = add('Knuckle', hand, handBind, knuckleBind);
    const mid = add('Mid', knuckle, knuckleBind, midBind);
    const thumb = add('Thumb', hand, handBind, thumbBind);
    const ki = bones.indexOf(knuckle);
    const mi = bones.indexOf(mid);
    const ti = bones.indexOf(thumb);
    made[side] = { knuckle, mid, thumb, rest: [knuckle.quaternion.clone(), mid.quaternion.clone(), thumb.quaternion.clone()], turn };

    // Fordel håndens vekt på de nye beina
    for (const i of mine) {
      p.fromBufferAttribute(posAttr, i).sub(wrist);
      const u = p.dot(U);
      const v = p.dot(V);
      const t = p.dot(T);
      const a = smooth(knuckleU - SOFT, knuckleU + SOFT, u);
      const b = smooth(midU - SOFT, midU + SOFT, u);
      const th = (1 - a) * smooth(0.012, 0.03, u) * Math.max(smooth(0.024, 0.04, t), smooth(0.024, 0.04, v));
      const parts = new Map<number, number>();
      let handW = 0;
      for (let k = 0; k < 4; k++) {
        const bi = idx.getComponent(i, k);
        const w = wgt.getComponent(i, k);
        if (w <= 0) continue;
        if (bi === hi) handW += w;
        else parts.set(bi, (parts.get(bi) ?? 0) + w);
      }
      parts.set(hi, handW * (1 - a) * (1 - th));
      parts.set(ki, handW * a * (1 - b));
      parts.set(mi, handW * a * b);
      parts.set(ti, handW * th);
      const top = [...parts.entries()].filter(([, w]) => w > 1e-4).sort((x, y) => y[1] - x[1]).slice(0, 4);
      const sum = top.reduce((s, [, w]) => s + w, 0);
      for (let k = 0; k < 4; k++) {
        idx.setComponent(i, k, top[k]?.[0] ?? 0);
        wgt.setComponent(i, k, top[k] ? top[k][1] / sum : 0);
      }
    }
  }
  idx.needsUpdate = true;
  wgt.needsUpdate = true;
  mesh.geometry = geo;
  mesh.bind(new THREE.Skeleton(bones, inverses), mesh.bindMatrix);

  const extra = new Set<THREE.Bone>();
  for (const h of Object.values(made)) for (const b of [h.knuckle, h.mid, h.thumb]) extra.add(b);
  return {
    curl(side, base, mid, thumb) {
      const h = made[side]!;
      h.knuckle.quaternion.copy(h.rest[0]).multiply(_q.setFromAxisAngle(Z, base));
      h.mid.quaternion.copy(h.rest[1]).multiply(_q.setFromAxisAngle(Z, mid));
      // Tommelen dreier inn under håndflaten og bøyer seg litt mot fingrene
      h.thumb.quaternion.copy(h.rest[2]).multiply(_q.setFromAxisAngle(X, h.turn * thumb)).multiply(_q.setFromAxisAngle(Y, -h.turn * thumb * 0.35));
    },
    owns: (bone) => extra.has(bone),
    hold,
  };
}
