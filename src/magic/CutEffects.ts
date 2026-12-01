import * as THREE from 'three';
import { CHUNK, Strokes } from '../enemies/spiderBoss/strokes';
import { glowTexture, starTexture } from '../player/apprentice/textures';
import { CUT, CUT_T } from './cutMath';
import { Glints, tailGeometry } from './paintFx';

/**
 * Det som synes av Dimensjonskuttet i verden.
 *
 * Kuttet er en vifte fra øyet mellom to retninger. Riften tegnes som bånd
 * som står i lufta på tvers av vifta i ulike avstander: sett fra den som
 * kutter ligger de oppå hverandre som én strek (hvit kjerne innerst, så
 * cyan, blått og fiolett utover), og sett fra siden står de etter hverandre
 * innover i skogen.
 *
 * 1. `mark`: en tynn, skjelvende strek mens kuttet merkes av.
 * 2. `lock`: riften står dødsstille, sylskarp og hvit med mørk kant, med
 *    stjerneglimt, mens gnister suges inn mot den.
 * 3. `detonate`: den sprenges opp til en tjukk korridor av lys med lyn
 *    langs kantene, skår av knust lys, vindbånd ut til sidene, og en
 *    glødende, svidd fuge der den rispet bakken.
 * 4. Etterpå smalner den til en flakkende fiolett rift som lukker seg.
 */
const WHITE = new THREE.Color('#ffffff');
const CYAN = new THREE.Color('#5ef2ff');
const BLUE = new THREE.Color('#248bff');
const VIOLET = new THREE.Color('#8c4dff');
const INDIGO = new THREE.Color('#0d0a1f');
const EMBER = new THREE.Color('#ff8c38');
const LEAF = [new THREE.Color('#5d9a3c'), new THREE.Color('#3f7a34'), new THREE.Color('#8fb84a')];
const LEAF_EDGE = new THREE.Color('#2c5527');
const EARTH = new THREE.Color('#6b4a30');
const EARTH_EDGE = new THREE.Color('#3a2619');
const SHARD_COLORS = [WHITE, WHITE, CYAN, CYAN, VIOLET, BLUE];
const SPARKS = [WHITE, CYAN, CYAN, VIOLET];

const SEG = 56;
const SHARDS = 72;
const WINDS = 10;
const SCARS = 3;
const SCAR_PTS = 48;
/** Så lenge gløder fugen i bakken, og så lenge ligger det svidde sporet (s). */
const SCAR_GLOW = 4.5;
const SCAR_LIFE = 26;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Et bånd på tvers av vifta: farge, hvor langt ute det står (andel av rekkevidden), og bredden i de ulike fasene. */
interface Band {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  depth: number;
  /** Bredde mens riften står stille (andel av avstanden, så streken er like tynn på skjermen). */
  still: number;
  /** Andel av full bredde når kuttet er tjukt. */
  thick: number;
  /** Henger igjen i ettergløden? */
  linger: number;
  teeth: number;
}

const BAND_VERT = /* glsl */ `
attribute float aSide;
attribute float aS;
uniform vec3 uN;
uniform float uWidth;
uniform float uJag;
uniform float uTime;
uniform float uOpen;
varying vec2 vUv;
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vUv = vec2(aS, aSide);
  // Spiss i begge ender, og lukker seg fra endene og innover
  float e = abs(aS * 2.0 - 1.0);
  float taper = pow(max(0.0, 1.0 - e), 0.4) * smoothstep(0.0, 0.12, uOpen - e);
  // Lyn: hele streken hopper til siden i rykk
  float cell = floor(aS * 22.0);
  float tick = floor(uTime * 22.0);
  float j = mix(hash(cell + tick * 7.3), hash(cell + 1.0 + tick * 7.3), fract(aS * 22.0)) - 0.5;
  vec3 p = position + uN * (aSide * uWidth * taper + j * uJag * taper);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const BAND_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
uniform float uTeeth;
varying vec2 vUv;
float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
void main() {
  // Kanten er takkete som knust glass, og takkene vandrer
  float side = sign(vUv.y);
  // Ujevne takker: noen brede og lave, noen smale og dype, og et lag småtakker oppå
  float x = vUv.x * uTeeth + 1.7 * sin(vUv.x * uTeeth * 0.41 + side * 2.0) + uTime * 2.2 * side;
  float h1 = hash(floor(x) + 3.0 + side);
  float tooth = pow(abs(fract(x) - 0.5) * 2.0, 0.6 + 1.6 * h1);
  float x2 = vUv.x * uTeeth * 2.7 - uTime * 4.0 * side;
  float small = abs(fract(x2) - 0.5) * 2.0 * hash(floor(x2) + 11.0);
  float edge = 1.0 - (h1 * h1 * 0.62 * tooth + 0.1 * small + 0.06) * step(0.5, uTeeth);
  if (abs(vUv.y) > edge) discard;
  gl_FragColor = vec4(uColor, uAlpha);
  #include <colorspace_fragment>
}`;

function bandGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const side: number[] = [];
  const s: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    side.push(-1, 1);
    s.push(i / SEG, i / SEG);
    if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const pos = new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pos);
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
  g.setIndex(idx);
  return g;
}

function bandMaterial(color: THREE.Color, teeth: number, additive: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uN: { value: new THREE.Vector3(0, 1, 0) }, uWidth: { value: 0 }, uJag: { value: 0 }, uTime: { value: 0 }, uOpen: { value: 1 }, uAlpha: { value: 1 }, uTeeth: { value: teeth }, uColor: { value: color.clone() } },
    vertexShader: BAND_VERT,
    fragmentShader: BAND_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
}

/** Et vindbånd: en myk, lys stripe med fine linjer på langs, som tynnes ut bakover. */
function windMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        float c = abs(vUv.y - 0.5) * 2.0;
        float lines = 0.55 + 0.45 * step(0.5, fract(vUv.y * 5.0 + vUv.x * 0.7));
        float a = (1.0 - c * c) * (1.0 - vUv.x) * smoothstep(0.0, 0.08, vUv.x) * lines * uAlpha;
        gl_FragColor = vec4(mix(vec3(0.37, 0.95, 1.0), vec3(1.0), 1.0 - c) * a, 0.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
  });
}

/** Den svidde fugen i bakken: mørk og sprukket, med glør i midten som dør ut. */
function scarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uHeat: { value: 1 }, uFade: { value: 1 }, uSeed: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHeat;
      uniform float uFade;
      uniform float uSeed;
      varying vec2 vUv;
      float hash(float n) { return fract(sin(n * 91.7 + uSeed) * 43758.5453); }
      float wob(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float v = abs(vUv.y - 0.5) * 2.0;
        float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        // Ujevn kant, og en smal sprekk i midten som slynger seg
        float edge = (0.55 + 0.45 * wob(vUv.x * 46.0)) * ends;
        if (v > edge) discard;
        float crack = abs(vUv.y - 0.5 - (wob(vUv.x * 31.0 + 7.0) - 0.5) * 0.22) * 2.0;
        vec3 col = mix(vec3(0.055, 0.04, 0.035), vec3(0.29, 0.18, 0.12), smoothstep(0.35, 0.95, v / edge));
        float hot = (1.0 - smoothstep(0.0, 0.2 * uHeat + 0.02, crack)) * uHeat;
        col = mix(col, vec3(1.0, 0.55, 0.22), hot);
        col = mix(col, vec3(1.0, 0.93, 0.7), hot * hot * step(crack, 0.05 * uHeat));
        gl_FragColor = vec4(col, uFade * (0.9 - 0.25 * smoothstep(0.6, 1.0, v / edge)));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    toneMapped: false,
  });
}

interface Shard {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  angle: number;
  spin: number;
  size: number;
  life: number;
  age: number;
}

interface Wind {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  len: number;
}

interface Scar {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  live: boolean;
  /** Punktene langs fugen (til glør). */
  pts: THREE.Vector3[];
  count: number;
}

export type CutPhase = 'idle' | 'still' | 'thick' | 'closing';

export class CutEffects {
  readonly group = new THREE.Group();
  phase: CutPhase = 'idle';
  private readonly bands: Band[] = [];
  private readonly bolts: Band[] = [];
  private readonly markBands: Band[] = [];
  private readonly fan: THREE.Mesh;
  private readonly fanMat: THREE.ShaderMaterial;
  private readonly stars: THREE.Sprite[] = [];
  private readonly flare: THREE.Sprite | null = null;
  private readonly glints = new Glints(900, glowTexture());
  private readonly bits = new Strokes(260);
  private readonly shards: Shard[] = [];
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly winds: Wind[] = [];
  private readonly scars: Scar[] = [];
  // Lyset står rett i scenen, så LightPool henter det inn (se render/LightPool)
  private readonly light = new THREE.PointLight('#9fd8ff', 0, 60, 1.2);
  private readonly eye = new THREE.Vector3();
  private readonly dirA = new THREE.Vector3();
  private readonly dirB = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private reach: number = CUT.reach;
  private near = 6;
  private t = 0;
  private time = 0;
  private marking = false;
  private inhaleT = 0;
  private emberT = 0;

  /** `groundAt` gir høyden på bakken (for den svidde fugen). */
  constructor(private readonly groundAt: (x: number, z: number) => number) {
    this.group.name = 'cut-effects';
    const mk = (color: THREE.Color, teeth: number, additive: boolean, depth: number, still: number, thick: number, linger: number, order: number): Band => {
      const mat = bandMaterial(color, teeth, additive);
      const mesh = new THREE.Mesh(bandGeometry(), mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      return { mesh, mat, depth, still, thick, linger, teeth };
    };
    // Ytterst (nærmest) til innerst (lengst unna): det nærmeste ser bredest ut og tegnes først
    this.bands.push(
      mk(INDIGO, 19, false, 0.2, 0.0085, 0, 0, 20),
      mk(VIOLET, 19, false, 0.2, 0, 1, 1, 21),
      mk(BLUE, 23, false, 0.2, 0, 0.8, 0, 22),
      mk(CYAN, 29, false, 0.2, 0.0045, 0.6, 0.6, 23),
      mk(WHITE, 37, false, 0.2, 0.0022, 0.4, 0.25, 24),
      // De samme lagene en gang til lenger inne: sett fra siden står riften innover i skogen
      mk(CYAN, 31, false, 0.55, 0, 1.0, 0, 23),
      mk(WHITE, 41, false, 0.55, 0, 0.7, 0, 24),
      mk(WHITE, 43, false, 0.9, 0, 1.0, 0, 24),
    );
    // Lyn som knitrer langs kantene
    this.bolts.push(mk(WHITE, 0, true, 0.26, 0, 0, 1, 25), mk(CYAN, 0, true, 0.4, 0, 0, 1, 25), mk(WHITE, 0, true, 0.6, 0, 0, 0, 25));
    // Streken mens kuttet merkes av
    this.markBands.push(mk(VIOLET, 0, true, 0.3, 0.004, 0, 0, 20), mk(CYAN, 0, true, 0.3, 0.0022, 0, 0, 21), mk(WHITE, 0, false, 0.3, 0.0009, 0, 0, 22));

    // Selve kuttflaten: synes fra siden som et slør av lys innover i skogen
    const fg = new THREE.BufferGeometry();
    const fpos = new THREE.BufferAttribute(new Float32Array((SEG + 2) * 3), 3);
    fpos.setUsage(THREE.DynamicDrawUsage);
    const fuv: number[] = [0.5, 0];
    const fidx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      fuv.push(i / SEG, 1);
      if (i < SEG) fidx.push(0, i + 1, i + 2);
    }
    fg.setAttribute('position', fpos);
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
    fg.setIndex(fidx);
    this.fanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uA: { value: CYAN.clone() }, uB: { value: VIOLET.clone() } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uA;
        uniform vec3 uB;
        varying vec2 vUv;
        float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
        void main() {
          // Striper av lys som stråler utover fra den som kuttet
          float lane = floor(vUv.x * 90.0);
          float streak = step(0.62, hash(lane)) * step(fract(vUv.y * (1.5 + hash(lane + 5.0) * 2.0) - uTime * (1.0 + hash(lane + 9.0) * 2.5)), 0.35);
          float a = (0.16 + 0.6 * streak) * uAlpha * smoothstep(0.02, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
          gl_FragColor = vec4(mix(uB, uA, streak) * a, 0.0);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    this.fan = new THREE.Mesh(fg, this.fanMat);
    this.fan.frustumCulled = false;
    this.fan.visible = false;
    this.fan.renderOrder = 19;
    this.group.add(this.fan);

    const star = starTexture();
    if (star) {
      for (let i = 0; i < 5; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, color: i % 2 ? '#d9c8ff' : '#e6fdff', blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0, toneMapped: false }));
        s.renderOrder = 26;
        s.visible = false;
        this.group.add(s);
        this.stars.push(s);
      }
      this.flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, color: '#ffffff', blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0, toneMapped: false }));
      this.flare.renderOrder = 27;
      this.flare.visible = false;
      this.group.add(this.flare);
    }

    // Skår av knust lys: flate, kantete krystallflak
    const sg = new THREE.OctahedronGeometry(1, 0).scale(0.55, 1, 0.12).toNonIndexed();
    {
      const n = sg.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let f = 0; f < n / 3; f++) {
        const k = [1, 0.72, 0.9, 0.6, 0.82, 1, 0.66, 0.9][f % 8]!;
        for (let v = 0; v < 3; v++) col.fill(k, (f * 3 + v) * 3, (f * 3 + v) * 3 + 3);
      }
      sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    this.shardMesh = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), SHARDS);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.count = 0;
    for (let i = 0; i < SHARDS; i++) this.shardMesh.setColorAt(i, SHARD_COLORS[i % SHARD_COLORS.length]!);
    this.group.add(this.shardMesh);

    // Vindbånd som feier ut til sidene
    const wg = tailGeometry(2, 16, 0.5);
    for (let i = 0; i < WINDS; i++) {
      const mat = windMaterial();
      const mesh = new THREE.Mesh(wg, mat);
      mesh.visible = false;
      mesh.renderOrder = 18;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.winds.push({ mesh, mat, vel: new THREE.Vector3(), age: 1, life: 1, len: 1 });
    }

    for (let i = 0; i < SCARS; i++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(SCAR_PTS * 6), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      const uv = new Float32Array(SCAR_PTS * 4);
      const idx: number[] = [];
      for (let k = 0; k < SCAR_PTS - 1; k++) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
      g.setAttribute('position', pos);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      const mat = scarMaterial();
      mat.uniforms.uSeed!.value = i * 3.7;
      const mesh = new THREE.Mesh(g, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);
      this.scars.push({ mesh, mat, age: 0, live: false, pts: Array.from({ length: SCAR_PTS }, () => new THREE.Vector3()), count: 0 });
    }
    this.group.add(this.light, this.bits.mesh, this.glints.mesh);
  }

  /** Retningen et stykke `s` (0–1) på vei fra A til B. */
  private dirAt(s: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.dirA).lerp(this.dirB, s).normalize();
  }

  private place(eye: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, reach: number, near: number): boolean {
    this.eye.copy(eye);
    this.dirA.copy(a).normalize();
    this.dirB.copy(b).normalize();
    this.normal.crossVectors(this.dirA, this.dirB);
    if (this.normal.lengthSq() < 1e-8) return false;
    this.normal.normalize();
    this.reach = reach;
    this.near = near;
    return true;
  }

  /** Legger et bånd på tvers av vifta i sin avstand. */
  private lay(band: Band): number {
    const d = this.near + (this.reach - this.near) * band.depth;
    const pos = band.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= SEG; i++) {
      this.dirAt(i / SEG, _a).multiplyScalar(d).add(this.eye);
      pos.setXYZ(i * 2, _a.x, _a.y, _a.z);
      pos.setXYZ(i * 2 + 1, _a.x, _a.y, _a.z);
    }
    pos.needsUpdate = true;
    (band.mat.uniforms.uN!.value as THREE.Vector3).copy(this.normal);
    return d;
  }

  /**
   * Mens kuttet merkes av: en tynn, skjelvende strek fra der du begynte
   * til der du sikter nå. `on` = false tar den bort.
   */
  mark(on: boolean, eye?: THREE.Vector3, a?: THREE.Vector3, b?: THREE.Vector3, near = 6): void {
    this.marking = on && !!eye && !!a && !!b && this.phase === 'idle' && this.place(eye, a, b, CUT.reach, near);
    for (const m of this.markBands) {
      m.mesh.visible = this.marking;
      if (!this.marking) continue;
      const d = this.lay(m);
      m.mat.uniforms.uWidth!.value = m.still * d * (0.8 + 0.2 * Math.sin(this.time * 31));
      m.mat.uniforms.uJag!.value = m === this.markBands[2] ? 0 : 0.012 * d;
      m.mat.uniforms.uAlpha!.value = m === this.markBands[0] ? 0.55 : 1;
    }
    if (this.marking && Math.random() < 0.5) {
      // Små glimt av knust lys langs streken
      const d = this.near + (this.reach - this.near) * 0.3;
      this.dirAt(Math.random(), _a).multiplyScalar(d).add(this.eye);
      this.glints.spawn({ x: _a.x, y: _a.y, z: _a.z, vx: rnd(-0.6, 0.6), vy: rnd(-0.6, 0.6), vz: rnd(-0.6, 0.6), life: rnd(0.2, 0.4), size: rnd(0.05, 0.11), color: SPARKS[Math.floor(Math.random() * SPARKS.length)]! });
    }
  }

  /** Staven har skåret gjennom: riften låses i verden og står stille. */
  lock(eye: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, reach: number, near = 6): boolean {
    this.mark(false);
    if (!this.place(eye, a, b, reach, near)) return false;
    this.phase = 'still';
    this.t = CUT_T.rift;
    this.inhaleT = 0;
    for (const band of [...this.bands, ...this.bolts]) {
      this.lay(band);
      band.mesh.visible = false;
    }
    this.dirAt(0.5, this.mid).multiplyScalar(this.near + (this.reach - this.near) * 0.35).add(this.eye);
    const fp = this.fan.geometry.getAttribute('position') as THREE.BufferAttribute;
    fp.setXYZ(0, eye.x, eye.y, eye.z);
    for (let i = 0; i <= SEG; i++) {
      this.dirAt(i / SEG, _a).multiplyScalar(reach).add(eye);
      fp.setXYZ(i + 1, _a.x, _a.y, _a.z);
    }
    fp.needsUpdate = true;
    this.stars.forEach((s, i) => {
      const d = this.near + (this.reach - this.near) * [0.5, 0.78, 0.5, 0.78, 0.5][i]!;
      s.position.copy(this.dirAt([0.03, 0.3, 0.55, 0.8, 0.97][i]!, _a).multiplyScalar(d).add(this.eye));
      s.visible = true;
    });
    return true;
  }

  /**
   * Smellet: riften sprenges opp til det tjukke kuttet. `points` er der
   * noe ble kløyvd (skår, løv og gnister spruter derfra).
   */
  detonate(points: THREE.Vector3[] = []): void {
    if (this.phase !== 'still') return;
    this.phase = 'thick';
    this.t = CUT_T.impact;
    const n = this.normal;
    // Skår av knust lys til begge sider av kuttet
    this.shards.length = 0;
    for (let i = 0; i < SHARDS; i++) {
      const side = i % 2 ? 1 : -1;
      const d = this.near + (this.reach - this.near) * Math.pow(Math.random(), 1.6) * 0.8;
      const pos = this.dirAt(Math.random(), new THREE.Vector3()).multiplyScalar(d).add(this.eye);
      const along = this.dirAt(Math.random(), _a);
      const vel = new THREE.Vector3().copy(n).multiplyScalar(side * rnd(4, 15)).addScaledVector(along, rnd(-2, 7));
      vel.x += rnd(-2.5, 2.5);
      vel.y += rnd(0.5, 5);
      vel.z += rnd(-2.5, 2.5);
      this.shards.push({ pos, vel, axis: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), angle: rnd(0, 6), spin: rnd(6, 20) * (Math.random() < 0.5 ? -1 : 1), size: rnd(0.1, 0.34) * (0.6 + d / 22), life: rnd(0.5, 1.1), age: 0 });
    }
    // Vindbånd som feier vinkelrett ut
    this.winds.forEach((w, i) => {
      const side = i % 2 ? 1 : -1;
      const d = this.near + (this.reach - this.near) * rnd(0.08, 0.6);
      this.dirAt(rnd(0.1, 0.9), _a);
      w.mesh.position.copy(_a).multiplyScalar(d).add(this.eye).addScaledVector(n, side * 0.6);
      w.vel.copy(n).multiplyScalar(side * rnd(16, 26)).addScaledVector(_a, rnd(2, 8));
      w.vel.y += rnd(-1, 3);
      w.age = -rnd(0, 0.05);
      w.life = rnd(0.34, 0.5);
      w.len = rnd(3.5, 6.5) * (0.7 + d / 30);
      w.mesh.visible = false;
    });
    // Lysstriper som skyter ut langs hele kuttet
    for (let i = 0; i < 90; i++) {
      const side = i % 2 ? 1 : -1;
      const d = this.near + (this.reach - this.near) * Math.random() * 0.9;
      this.dirAt(Math.random(), _a);
      _b.copy(_a).multiplyScalar(d).add(this.eye);
      _c.copy(n).multiplyScalar(side * rnd(6, 26)).addScaledVector(_a, rnd(-3, 10));
      this.glints.spawn({ x: _b.x, y: _b.y, z: _b.z, vx: _c.x, vy: _c.y + rnd(-2, 4), vz: _c.z, drag: 4, life: rnd(0.2, 0.55), size: rnd(0.07, 0.16) * (0.6 + d / 20), color: SPARKS[Math.floor(Math.random() * SPARKS.length)]!, streak: rnd(6, 12) });
    }
    // Der noe ble kløyvd: løv og flis
    const step = Math.max(1, Math.floor(points.length / 60));
    for (let i = 0; i < points.length; i += step) {
      const p = points[i]!;
      for (let k = 0; k < 2; k++) {
        const side = Math.random() < 0.5 ? 1 : -1;
        this.bits.spawn({ x: p.x, y: p.y, z: p.z, vx: n.x * side * rnd(2, 7) + rnd(-2, 2), vy: rnd(1, 6), vz: n.z * side * rnd(2, 7) + rnd(-2, 2), gravity: rnd(3, 7), drag: 1.4, life: rnd(1, 2.2), size: rnd(0.08, 0.16), color: LEAF[Math.floor(Math.random() * 3)]!, edge: LEAF_EDGE, shape: CHUNK, rot: rnd(0, 6), spin: rnd(-9, 9) });
      }
    }
    this.scar();
    if (this.flare) {
      this.flare.position.copy(this.mid);
      this.flare.visible = true;
    }
  }

  /** Den svidde fugen: der kuttflaten skjærer bakken innenfor vifta. */
  private scar(): void {
    let sc = this.scars.find((q) => !q.live);
    if (!sc) sc = this.scars.reduce((x, y) => (x.age > y.age ? x : y));
    const over = (s: number, d: number) => {
      this.dirAt(s, _a).multiplyScalar(d).add(this.eye);
      return _a.y - this.groundAt(_a.x, _a.z);
    };
    let count = 0;
    const from = Math.max(2.5, this.near * 0.5);
    for (let k = 0; k < SCAR_PTS; k++) {
      const d = from + ((this.reach - from) * k) / (SCAR_PTS - 1);
      let lo = 0;
      let hi = 1;
      const f0 = over(0, d);
      const f1 = over(1, d);
      if (f0 > 0 === f1 > 0) {
        if (count > 1) break;
        count = 0;
        continue;
      }
      for (let it = 0; it < 14; it++) {
        const m = (lo + hi) / 2;
        if (over(m, d) > 0 === f0 > 0) lo = m;
        else hi = m;
      }
      over((lo + hi) / 2, d);
      sc.pts[count]!.set(_a.x, this.groundAt(_a.x, _a.z) + 0.04, _a.z);
      count++;
    }
    sc.count = count;
    if (count < 3) {
      sc.live = false;
      sc.mesh.visible = false;
      return;
    }
    const pos = sc.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const uv = sc.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < SCAR_PTS; k++) {
      const i = Math.min(k, count - 1);
      const p = sc.pts[i]!;
      const q = sc.pts[Math.min(count - 1, i + 1)]!;
      const o = sc.pts[Math.max(0, i - 1)]!;
      // På tvers av fugen, langs bakken
      _b.set(q.z - o.z, 0, -(q.x - o.x)).normalize().multiplyScalar(0.42);
      const l = _a.set(p.x - _b.x, 0, p.z - _b.z);
      pos.setXYZ(k * 2, l.x, this.groundAt(l.x, l.z) + 0.05, l.z);
      const r = _a.set(p.x + _b.x, 0, p.z + _b.z);
      pos.setXYZ(k * 2 + 1, r.x, this.groundAt(r.x, r.z) + 0.05, r.z);
      uv.setXY(k * 2, i / (count - 1), 0);
      uv.setXY(k * 2 + 1, i / (count - 1), 1);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    sc.live = true;
    sc.age = 0;
    sc.mesh.visible = true;
    // Jord og løv spruter opp langs fugen
    for (let i = 0; i < count; i++) {
      const p = sc.pts[i]!;
      for (let k = 0; k < 3; k++) {
        const side = Math.random() < 0.5 ? 1 : -1;
        const leaf = k === 0;
        this.bits.spawn({ x: p.x, y: p.y + 0.1, z: p.z, vx: this.normal.x * side * rnd(1, 5) + rnd(-1, 1), vy: rnd(2.5, 7.5), vz: this.normal.z * side * rnd(1, 5) + rnd(-1, 1), gravity: leaf ? 4 : 13, drag: leaf ? 1.6 : 0.5, life: leaf ? rnd(1.2, 2.4) : rnd(0.6, 1.1), size: leaf ? rnd(0.08, 0.15) : rnd(0.07, 0.2), color: leaf ? LEAF[Math.floor(Math.random() * 3)]! : EARTH, edge: leaf ? LEAF_EDGE : EARTH_EDGE, shape: CHUNK, rot: rnd(0, 6), spin: rnd(-10, 10) });
      }
    }
  }

  /** Er det noe å se (så spillet vet at kuttet ikke er ferdig)? */
  get busy(): boolean {
    return this.phase !== 'idle';
  }

  update(dt: number): void {
    this.time += dt;
    const time = this.time;
    for (const b of [...this.bands, ...this.bolts, ...this.markBands]) b.mat.uniforms.uTime!.value = time;
    this.fanMat.uniforms.uTime!.value = time;
    let glow = 0;

    if (this.phase !== 'idle') {
      this.t += dt;
      const t = this.t;
      // Bredden på det tjukke kuttet (m): smeller ut på 0,05 s, står, og klapper sammen igjen
      const since = t - CUT_T.impact;
      const peak = 2.1;
      let wide = 0;
      if (this.phase !== 'still') {
        if (since < 0.05) wide = peak * (since / 0.05);
        else if (t < CUT_T.thick) wide = peak * (1 - 0.45 * Math.pow((since - 0.05) / (CUT_T.thick - CUT_T.impact - 0.05), 2)) * (0.93 + 0.07 * Math.sin(time * 70));
        else wide = peak * 0.55 * Math.max(0, 1 - (t - CUT_T.thick) / 0.12);
      }
      const closing = t >= CUT_T.thick;
      if (closing && this.phase === 'thick') this.phase = 'closing';
      // Ettergløden: en tynn rift som flakker og lukker seg fra endene
      const after = closing ? Math.max(0, 1 - (t - CUT_T.thick) / (CUT_T.end - CUT_T.thick)) : 1;
      const flick = 0.6 + 0.4 * Math.sin(time * 43) * Math.sin(time * 17);
      for (const b of this.bands) {
        const d = this.near + (this.reach - this.near) * b.depth;
        let w = 0;
        if (this.phase === 'still') w = b.still * d;
        else w = wide * b.thick * (0.55 + d / 40) + (closing ? b.linger * 0.006 * d * flick * after : 0);
        // Den mørke kanten blinker bare til i smellet
        if (b.thick === 0 && this.phase !== 'still') w = !closing ? wide * 1.07 * (0.55 + d / 40) + 0.05 : 0;
        b.mesh.visible = w > 0.0005;
        b.mat.uniforms.uWidth!.value = w;
        b.mat.uniforms.uOpen!.value = this.phase === 'still' ? 1.2 : closing ? 0.15 + 1.05 * after : 1.2;
        b.mat.uniforms.uJag!.value = this.phase === 'still' ? 0 : closing ? 0.01 * d * after : wide * 0.05;
        b.mat.uniforms.uAlpha!.value = 1;
        b.mat.uniforms.uTeeth!.value = this.phase === 'still' || closing ? 0 : b.teeth;
      }
      // Lyn langs kantene av det tjukke kuttet, og noen siste i ettergløden
      this.bolts.forEach((b, i) => {
        const d = this.near + (this.reach - this.near) * b.depth;
        const on = this.phase !== 'still' && (!closing || (b.linger > 0 && Math.sin(time * 23 + i * 2) > 0.2 && after > 0.15));
        b.mesh.visible = on;
        b.mat.uniforms.uWidth!.value = (closing ? 0.0035 : 0.006) * d;
        b.mat.uniforms.uJag!.value = closing ? 0.05 * d * after : wide * (0.9 + i * 0.5) * (0.55 + d / 40);
        b.mat.uniforms.uOpen!.value = closing ? 0.15 + 1.05 * after : 1.2;
      });
      this.fan.visible = this.phase !== 'still';
      this.fanMat.uniforms.uAlpha!.value = closing ? 0.35 * after : Math.min(1, since / 0.05);

      // Stjerneglimt langs den stille riften, og ett stort i smellet
      this.stars.forEach((s, i) => {
        const k = this.phase === 'still' ? (t - CUT_T.rift) / (CUT_T.impact - CUT_T.rift) : 1 + since / 0.12;
        const pop = k < 1 ? Math.sin(Math.min(1, k * 1.6 + 0.15 - i * 0.12) * Math.PI) : Math.max(0, 2 - k);
        s.visible = pop > 0.01;
        const d = s.position.distanceTo(this.eye);
        s.scale.setScalar(Math.max(0.001, pop) * d * (i % 2 ? 0.09 : 0.14));
        s.material.opacity = Math.max(0, pop);
        s.material.rotation = time * (i % 2 ? 1.5 : -1.1);
      });
      if (this.flare) {
        const k = since / 0.22;
        this.flare.visible = this.phase !== 'still' && k < 1;
        if (this.flare.visible) {
          this.flare.scale.setScalar((1.5 + 9 * (1 - Math.pow(1 - k, 3))) * (this.near / 6));
          this.flare.material.opacity = 1 - k * k;
          this.flare.material.rotation = 0.4 + k * 0.6;
        }
      }

      if (this.phase === 'still') {
        // Vakuum: gnister suges inn mot riften
        this.inhaleT -= dt;
        if (this.inhaleT <= 0) {
          this.inhaleT = 0.012;
          for (let i = 0; i < 3; i++) {
            const d = this.near + (this.reach - this.near) * rnd(0.05, 0.6);
            this.dirAt(Math.random(), _a).multiplyScalar(d).add(this.eye);
            const side = Math.random() < 0.5 ? 1 : -1;
            const off = rnd(1.2, 3.2) * (0.5 + d / 25);
            const sp = off / 0.13;
            this.glints.spawn({ x: _a.x + this.normal.x * side * off, y: _a.y + this.normal.y * side * off, z: _a.z + this.normal.z * side * off, vx: -this.normal.x * side * sp, vy: -this.normal.y * side * sp, vz: -this.normal.z * side * sp, life: 0.125, size: rnd(0.04, 0.09) * (0.6 + d / 20), color: SPARKS[Math.floor(Math.random() * SPARKS.length)]!, streak: 7 });
          }
        }
        glow = 6;
      } else if (!closing) glow = since < 0.06 ? 220 : 60 * (1 - (t - CUT_T.impact) / (CUT_T.thick - CUT_T.impact)) + 8;
      else glow = 8 * after * flick;

      if (t >= CUT_T.end) {
        this.phase = 'idle';
        for (const b of [...this.bands, ...this.bolts]) b.mesh.visible = false;
        this.fan.visible = false;
        for (const s of this.stars) s.visible = false;
      }
    }
    this.light.intensity = glow;
    if (glow > 0) this.light.position.copy(this.mid);

    // Skårene snurrer og faller
    let n = 0;
    for (const s of this.shards) {
      s.age += dt;
      if (s.age >= s.life) continue;
      s.vel.multiplyScalar(Math.max(0, 1 - 2.2 * dt));
      s.vel.y -= 9 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.angle += s.spin * dt;
      const k = s.age / s.life;
      _q.setFromAxisAngle(s.axis, s.angle);
      _s.setScalar(s.size * (k < 0.08 ? k / 0.08 : 1 - Math.pow(k, 3)));
      this.shardMesh.setMatrixAt(n, _m.compose(s.pos, _q, _s));
      this.shardMesh.setColorAt(n, SHARD_COLORS[n % SHARD_COLORS.length]!);
      n++;
    }
    this.shardMesh.count = n;
    if (n > 0) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
      if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    }

    for (const w of this.winds) {
      if (w.age >= w.life) {
        w.mesh.visible = false;
        continue;
      }
      w.age += dt;
      if (w.age < 0) continue;
      const k = Math.min(1, w.age / w.life);
      w.mesh.visible = k < 1;
      w.vel.multiplyScalar(Math.max(0, 1 - 3.2 * dt));
      w.mesh.position.addScaledVector(w.vel, dt);
      w.mesh.lookAt(_a.copy(w.mesh.position).add(w.vel));
      const wd = 0.5 + 0.9 * Math.sin(Math.PI * Math.min(1, k * 1.3));
      w.mesh.scale.set(wd * 1.6, wd * 1.6, w.len * Math.min(1, k * 4));
      w.mat.uniforms.uTime!.value = time;
      w.mat.uniforms.uAlpha!.value = (1 - k * k) * 0.55;
    }

    // Fugen gløder, slipper noen glør, og blekner til slutt
    this.emberT -= dt;
    const drop = this.emberT <= 0;
    if (drop) this.emberT = 0.05;
    for (const sc of this.scars) {
      if (!sc.live) continue;
      sc.age += dt;
      const heat = Math.max(0, 1 - sc.age / SCAR_GLOW);
      sc.mat.uniforms.uHeat!.value = heat * heat;
      sc.mat.uniforms.uFade!.value = Math.min(1, (SCAR_LIFE - sc.age) / 6);
      if (drop && heat > 0.1 && Math.random() < heat) {
        const p = sc.pts[Math.floor(Math.random() * sc.count)]!;
        this.glints.spawn({ x: p.x + rnd(-0.15, 0.15), y: p.y + 0.05, z: p.z + rnd(-0.15, 0.15), vx: rnd(-0.3, 0.3), vy: rnd(0.6, 1.8), vz: rnd(-0.3, 0.3), gravity: -0.3, drag: 0.8, life: rnd(0.6, 1.3), size: rnd(0.04, 0.08), color: EMBER });
      }
      if (sc.age >= SCAR_LIFE) {
        sc.live = false;
        sc.mesh.visible = false;
      }
    }
    this.bits.update(dt);
    this.glints.update(dt);
  }

  /** Midt i kuttet (for lyd og lys). */
  get centre(): THREE.Vector3 {
    return this.mid;
  }

  /** Normalen til kuttflaten. */
  get planeNormal(): THREE.Vector3 {
    return this.normal;
  }
}
