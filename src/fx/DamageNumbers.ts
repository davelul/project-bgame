/**
 * Skadetall over monstrene du treffer. Hvert treff får sitt eget tall (de slås
 * ikke sammen), med fargen til elementet. Tallene spretter opp, flyr i en
 * liten bue og blekner.
 *
 * Sifrene tegnes én gang på et lerret (tykke, skrå bokstaver med mørk kant og
 * blank topp), og alle tallene på skjermen tegnes med én InstancedMesh. Hvert
 * siffer vipper og hopper litt for seg selv, så tallene ser litt morsomme ut.
 * Tallene er like store på skjermen uansett hvor langt unna monsteret er, og
 * tegnes oppå alt annet, så de alltid er lette å lese.
 *
 * Små, jevne skader (brann) samles litt og vises omtrent to ganger i sekundet,
 * ellers ville det blitt et tall per frame.
 */
import * as THREE from 'three';
import { DAMAGE_NUMBERS, damageScale, damageText, ELEMENT_COLORS, fade, popScale, type DamageElement } from './damageMath';

const CELL_W = 80;
const CELL_H = 112;
const MAX_DIGITS = 2048;

interface DamageNumber {
  x: number;
  y: number;
  z: number;
  /** Hvor på skjermen det starter (til siden, i tallhøyder) og hvilken vei det driver. */
  sx: number;
  dir: number;
  t: number;
  text: string;
  color: THREE.Color;
  scale: number;
  seed: number;
}

interface Dot {
  x: number;
  y: number;
  z: number;
  sum: number;
  t: number;
  element: DamageElement;
  spread: number;
}

/** Tegner sifrene 0–9 på et lerret: lys fyllfarge (gråtone = glans) og mørk kant. */
function digitAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = CELL_W * 10;
  c.height = CELL_H;
  const g = c.getContext('2d')!;
  g.font = 'italic 900 88px "Segoe UI Black", "Arial Black", "Arial Rounded MT Bold", Impact, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (let d = 0; d < 10; d++) {
    const x = CELL_W * d + CELL_W / 2;
    const y = CELL_H / 2 + 4;
    // Tykk, mørk kant
    g.lineWidth = 14;
    g.strokeStyle = '#000';
    g.strokeText(String(d), x, y);
    // Fyll: lys øverst, litt mørkere nederst (fargen ganges på i shaderen)
    const grad = g.createLinearGradient(0, y - 40, 0, y + 40);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, '#f2f2f2');
    grad.addColorStop(0.5, '#c8c8c8');
    grad.addColorStop(1, '#b4b4b4');
    g.fillStyle = grad;
    g.fillText(String(d), x, y);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

const vertex = /* glsl */ `
  attribute vec3 iPos;
  attribute float iDigit;
  attribute float iOffset;
  attribute vec3 iColor;
  attribute float iScale;
  attribute float iAlpha;
  attribute float iSeed;
  attribute vec2 iShift;
  uniform float uHeight;
  uniform float uAspect;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    // Samme størrelse på skjermen uansett avstand
    float base = uHeight * 2.0 * max(0.5, -mv.z) / projectionMatrix[1][1];
    float size = base * iScale;
    // Hvert siffer vipper og hopper litt for seg selv
    float wob = sin(iOffset * 2.3 + iSeed * 6.28);
    float rot = wob * 0.14;
    vec2 p = vec2(position.x * uAspect, position.y);
    p = vec2(p.x * cos(rot) - p.y * sin(rot), p.x * sin(rot) + p.y * cos(rot));
    p.x += iOffset * uAspect * 0.74;
    p.y += wob * 0.06;
    mv.xy += p * size + iShift * base;
    gl_Position = projectionMatrix * mv;
    vUv = vec2((iDigit + uv.x) / 10.0, uv.y);
    vColor = iColor;
    vAlpha = iAlpha;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    float a = t.a * vAlpha;
    if (a < 0.01) discard;
    float lum = t.r;
    // Kanten: en mørk utgave av fargen. Fyllet: fargen, med hvit glans øverst.
    vec3 edge = vColor * 0.16 + 0.03;
    vec3 body = vColor * (0.75 + lum * 0.3);
    vec3 col = mix(edge, body, smoothstep(0.05, 0.6, lum));
    col = mix(col, vec3(1.0), smoothstep(0.85, 1.0, lum) * 0.4);
    gl_FragColor = vec4(col, a);
  }
`;

export class DamageNumbers {
  readonly mesh: THREE.Mesh;
  /** Av/på (innstillingene). */
  enabled = true;
  private readonly list: DamageNumber[] = [];
  private readonly dots = new Map<unknown, Dot>();
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly a: {
    pos: THREE.InstancedBufferAttribute;
    digit: THREE.InstancedBufferAttribute;
    offset: THREE.InstancedBufferAttribute;
    color: THREE.InstancedBufferAttribute;
    scale: THREE.InstancedBufferAttribute;
    alpha: THREE.InstancedBufferAttribute;
    seed: THREE.InstancedBufferAttribute;
    shift: THREE.InstancedBufferAttribute;
  };
  /** Annenhver vei, så tallene fordeler seg på begge sider. */
  private side = 1;
  private readonly colors = new Map<DamageElement, THREE.Color>();

  constructor() {
    const plane = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = plane.index;
    this.geo.setAttribute('position', plane.getAttribute('position'));
    this.geo.setAttribute('uv', plane.getAttribute('uv'));
    const attr = (n: number) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DIGITS * n), n);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.a = { pos: attr(3), digit: attr(1), offset: attr(1), color: attr(3), scale: attr(1), alpha: attr(1), seed: attr(1), shift: attr(2) };
    this.geo.setAttribute('iPos', this.a.pos);
    this.geo.setAttribute('iDigit', this.a.digit);
    this.geo.setAttribute('iOffset', this.a.offset);
    this.geo.setAttribute('iColor', this.a.color);
    this.geo.setAttribute('iScale', this.a.scale);
    this.geo.setAttribute('iAlpha', this.a.alpha);
    this.geo.setAttribute('iSeed', this.a.seed);
    this.geo.setAttribute('iShift', this.a.shift);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uMap: { value: digitAtlas() }, uHeight: { value: DAMAGE_NUMBERS.height }, uAspect: { value: CELL_W / CELL_H } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.mesh.name = 'damage-numbers';
    for (const [k, v] of Object.entries(ELEMENT_COLORS)) this.colors.set(k as DamageElement, new THREE.Color(v));
  }

  /** Et treff: tallet dukker opp rundt (x, y, z), spredt utover `spread` m (store monstre får mer plass). */
  add(x: number, y: number, z: number, amount: number, element: DamageElement, spread = 0.4): void {
    if (!this.enabled || amount < DAMAGE_NUMBERS.min) return;
    if (this.list.length >= DAMAGE_NUMBERS.max) this.list.shift();
    const a = Math.random() * Math.PI * 2;
    // Spredt rundt treffet, og annenhver til venstre og høyre på skjermen,
    // så mange treff på samme monster ikke havner oppå hverandre
    this.side = -this.side;
    this.list.push({
      x: x + Math.cos(a) * spread * Math.random(),
      y: y + Math.random() * spread * 0.6,
      z: z + Math.sin(a) * spread * Math.random(),
      sx: this.side * (0.3 + Math.random() * 1.4),
      dir: this.side * (0.6 + Math.random() * 0.8),
      t: 0,
      text: damageText(amount),
      color: this.colors.get(element) ?? this.colors.get('physical')!,
      scale: damageScale(amount) * (element === 'crit' ? 1.32 : 1),
      seed: Math.random(),
    });
  }

  /** Jevn skade (brann) på `key`: samles opp og vises som ett tall av og til. */
  addDot(key: unknown, x: number, y: number, z: number, amount: number, element: DamageElement, spread = 0.4): void {
    if (!this.enabled) return;
    const d = this.dots.get(key);
    if (d) {
      d.sum += amount;
      d.x = x;
      d.y = y;
      d.z = z;
    } else this.dots.set(key, { x, y, z, sum: amount, t: 0, element, spread });
  }

  update(dt: number): void {
    // Samlet brannskade ut som tall
    for (const [k, d] of this.dots) {
      d.t += dt;
      if (d.t >= DAMAGE_NUMBERS.dotEvery) {
        this.add(d.x, d.y, d.z, d.sum, d.element, d.spread);
        this.dots.delete(k);
      }
    }
    let n = 0;
    const { pos, digit, offset, color, scale, alpha, seed, shift } = this.a;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const q = this.list[i]!;
      q.t += dt;
      if (q.t >= DAMAGE_NUMBERS.life) {
        this.list.splice(i, 1);
        continue;
      }
      // Spretter opp og driver til siden på skjermen (målt i tallhøyder)
      const t = q.t;
      const shx = q.sx + q.dir * DAMAGE_NUMBERS.side * t;
      const shy = 0.3 + DAMAGE_NUMBERS.up * t - DAMAGE_NUMBERS.gravity * t * t;
      const sc = q.scale * popScale(q.t);
      const al = fade(q.t);
      const len = q.text.length;
      for (let k = 0; k < len && n < MAX_DIGITS; k++, n++) {
        pos.setXYZ(n, q.x, q.y, q.z);
        digit.setX(n, q.text.charCodeAt(k) - 48);
        offset.setX(n, k - (len - 1) / 2);
        color.setXYZ(n, q.color.r, q.color.g, q.color.b);
        scale.setX(n, sc);
        alpha.setX(n, al);
        seed.setX(n, q.seed);
        shift.setXY(n, shx, shy);
      }
    }
    this.geo.instanceCount = n;
    if (n > 0) for (const b of Object.values(this.a)) b.needsUpdate = true;
  }

  clear(): void {
    this.list.length = 0;
    this.dots.clear();
    this.geo.instanceCount = 0;
  }
}
