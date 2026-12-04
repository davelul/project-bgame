/**
 * Rigger ulven. Meshy-eksporten er bare et skall med tekstur: ingen bein og
 * ingen vekter. Dette skriptet setter inn et skjelett for et firbeint dyr
 * (rygg, nakke, hode, kjeve, ører, hale, skulderblad, albuer, håndledd,
 * knær, haser og poter), regner ut hvor mye hvert hjørne følger hvert bein,
 * og skriver en ferdig rigget .glb som spillet (og Blender) kan åpne.
 *
 * Vektene regnes gjennom figurens volum, ikke gjennom lufta: figuren fylles
 * med små terninger, og avstanden fra hvert bein måles langs veien innvendig.
 * Da kan ikke venstre lår dra i høyre lår, og halen drar ikke i hasene, selv
 * om de står tett. Hvor bred overgangen i et ledd blir, følger tykkelsen der:
 * smal i en pote, bred over ryggen.
 *
 * Verktøyene er ikke avhengigheter i spillet. Kjør i en egen mappe:
 *   npm i sharp
 *   node rig-wolf.mjs export_Meshy_AI.glb wolf.glb [teksturstørrelse=2048]
 */
import fs from 'node:fs';
import sharp from 'sharp';

const [src, out, size = '2048'] = process.argv.slice(2);
if (!src || !out) throw new Error('Bruk: node rig-wolf.mjs inn.glb ut.glb [teksturstørrelse]');

// --- Les eksporten -------------------------------------------------------------------
const file = fs.readFileSync(src);
const jsonLength = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'));
const bin = file.subarray(20 + jsonLength + 8);
function accessor(i) {
  const a = gltf.accessors[i];
  const view = gltf.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
  const start = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return new T(bin.buffer.slice(start, start + a.count * n * T.BYTES_PER_ELEMENT));
}
const prim = gltf.meshes[0].primitives[0];
const pos = accessor(prim.attributes.POSITION);
const nor = accessor(prim.attributes.NORMAL);
const uv = accessor(prim.attributes.TEXCOORD_0);
const idx = accessor(prim.indices);
const count = pos.length / 3;

// Eksporten står midt i en boks: flytt den så potene står på y = 0 og ryggraden ligger på x = 0
const MIDLINE = -0.039;
let low = Infinity;
for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
for (let i = 0; i < pos.length; i += 3) {
  pos[i] -= MIDLINE;
  pos[i + 1] -= low;
}

// --- Skjelettet ----------------------------------------------------------------------
// Rommet: +z er fram (snuten), +y er opp, +x er ulvens venstre side. Meter slik modellen er laget.
// [navn, forelder, ledd, ende]. Uten ende peker beinet mot det første barnet.
// `soft` er hvor bred overgangen til nabobeina er (i forhold til tykkelsen der), `far` holder
// beinet unna resten av kroppen (m), og `reach` er hvor langt fra beinet det får virke (m).
const BONES = [
  { name: 'Root', at: [0, 0, 0], end: [0, 0.2, 0], skin: false },
  // Hofta bærer baklåra og halen. Vekta dens ligger rundt hofteleddene.
  { name: 'Pelvis', parent: 'Root', at: [0, 0.955, -0.5], end: [0, 0.965, -0.36], seg: [[0, 0.95, -0.64], [0, 0.96, -0.44]], soft: 0.4 },
  { name: 'Spine1', parent: 'Pelvis', at: [0, 0.965, -0.36], soft: 0.5 },
  { name: 'Spine2', parent: 'Spine1', at: [0, 0.975, -0.12], soft: 0.5 },
  { name: 'Chest', parent: 'Spine2', at: [0, 0.99, 0.12], end: [0, 1.03, 0.4], soft: 0.45 },
  { name: 'Neck1', parent: 'Chest', at: [0, 1.04, 0.41], soft: 0.45 },
  { name: 'Neck2', parent: 'Neck1', at: [0, 1.17, 0.55], soft: 0.4 },
  { name: 'Head', parent: 'Neck2', at: [0, 1.3, 0.68], end: [0, 1.24, 0.97], soft: 0.3 },
  // Kjeven: hengslet sitter inni hodet, så vekta begynner et stykke ut og gjelder bare under munnviken
  { name: 'Jaw', parent: 'Head', at: [0, 1.25, 0.765], end: [0, 1.155, 0.905], seg: [[0, 1.2, 0.83], [0, 1.155, 0.905]], soft: 0.3, mask: jawMask },
  { name: 'Ear.L', parent: 'Head', at: [0.085, 1.45, 0.72], end: [0.108, 1.585, 0.745], soft: 0.25, far: 0.012, reach: 0.11 },
  { name: 'Ear.R', parent: 'Head', at: [-0.085, 1.45, 0.72], end: [-0.108, 1.585, 0.745], soft: 0.25, far: 0.012, reach: 0.11 },
  // Lenka i halsbåndet henger løst (vektene settes for hånd lenger ned)
  { name: 'Chain1', parent: 'Neck2', at: [-0.006, 1.05, 0.815], skin: 'chain' },
  { name: 'Chain2', parent: 'Chain1', at: [-0.008, 0.915, 0.79], end: [-0.01, 0.75, 0.765], skin: 'chain' },
  { name: 'Tail1', parent: 'Pelvis', at: [0, 0.95, -0.68], soft: 0.4, far: 0.02 },
  { name: 'Tail2', parent: 'Tail1', at: [0.006, 0.775, -0.775], soft: 0.4 },
  { name: 'Tail3', parent: 'Tail2', at: [0.012, 0.6, -0.825], soft: 0.4 },
  { name: 'Tail4', parent: 'Tail3', at: [0.02, 0.42, -0.88], end: [0.022, 0.19, -0.98], soft: 0.4 },
  ...limbs('L', 1),
  ...limbs('R', -1),
];
/** Beina i ett forbein og ett bakbein. `s` = 1 på venstre side, −1 på høyre. */
function limbs(side, s) {
  return [
    // Forbeinet: skulderbladet glir over brystkassa, så overarm, underarm, mellomhånd og pote
    { name: `Scapula.${side}`, parent: 'Chest', at: [s * 0.085, 1.12, 0.3], soft: 0.4, far: 0.035 },
    { name: `UpperArm.${side}`, parent: `Scapula.${side}`, at: [s * 0.14, 0.815, 0.5], soft: 0.35, far: 0.01 },
    { name: `Forearm.${side}`, parent: `UpperArm.${side}`, at: [s * 0.132, 0.6, 0.3], soft: 0.3 },
    { name: `Wrist.${side}`, parent: `Forearm.${side}`, at: [s * 0.102, 0.24, 0.348], soft: 0.3 },
    { name: `FrontPaw.${side}`, parent: `Wrist.${side}`, at: [s * 0.128, 0.085, 0.385], end: [s * 0.15, 0.03, 0.55], soft: 0.3 },
    // Bakbeinet: lår, legg, mellomfot (fra hasen) og pote
    { name: `Thigh.${side}`, parent: 'Pelvis', at: [s * 0.12, 0.9, -0.6], soft: 0.4, far: 0.03 },
    { name: `Shin.${side}`, parent: `Thigh.${side}`, at: [s * 0.18, 0.5, -0.47], soft: 0.3 },
    { name: `Hock.${side}`, parent: `Shin.${side}`, at: [s * 0.183, 0.3, -0.7], soft: 0.3 },
    { name: `HindPaw.${side}`, parent: `Hock.${side}`, at: [s * 0.235, 0.085, -0.62], end: [s * 0.255, 0.03, -0.47], soft: 0.3 },
  ];
}
const byName = new Map(BONES.map((b, i) => [b.name, i]));
for (const b of BONES) {
  b.parentIndex = b.parent ? byName.get(b.parent) : -1;
  b.end ??= BONES.find((c) => c.parent === b.name).at;
  b.seg ??= [b.at, b.end];
}

/** Munnen: 1 under linja mellom leppene (kjeven), 0 over (snuten). */
function jawMask(x, y, z) {
  const line = 1.222 - 0.2 * (z - 0.8);
  return smooth(line + 0.012, line - 0.012, y) * smooth(0.74, 0.8, z);
}
function smooth(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// --- Fyll figuren med terninger --------------------------------------------------------
const H = 0.0125;
const lo = [Infinity, Infinity, Infinity];
const hi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < pos.length; i += 3)
  for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], pos[i + k]);
    hi[k] = Math.max(hi[k], pos[i + k]);
  }
const origin = lo.map((v) => v - 2.5 * H);
const [nx, ny, nz] = hi.map((v, k) => Math.ceil((v - origin[k]) / H) + 3);
const cell = (v, k) => Math.floor((v - origin[k]) / H);
const at = (x, y, z) => x + nx * (y + ny * z);
const grid = new Uint8Array(nx * ny * nz); // 0 ukjent, 1 overflate, 2 luft
for (let t = 0; t < idx.length; t += 3) {
  const a = idx[t] * 3;
  const b = idx[t + 1] * 3;
  const c = idx[t + 2] * 3;
  const edge = (p, q) => Math.hypot(pos[q] - pos[p], pos[q + 1] - pos[p + 1], pos[q + 2] - pos[p + 2]);
  const steps = Math.max(1, Math.ceil(Math.max(edge(a, b), edge(a, c), edge(b, c)) / (H * 0.45)));
  for (let i = 0; i <= steps; i++)
    for (let j = 0; j <= steps - i; j++) {
      const u = i / steps;
      const v = j / steps;
      const w = 1 - u - v;
      grid[at(cell(pos[a] * w + pos[b] * u + pos[c] * v, 0), cell(pos[a + 1] * w + pos[b + 1] * u + pos[c + 1] * v, 1), cell(pos[a + 2] * w + pos[b + 2] * u + pos[c + 2] * v, 2))] = 1;
    }
}
// Alt som nås utenfra uten å krysse overflaten, er luft. Resten er ulv.
{
  const stack = [0];
  grid[0] = 2;
  const visit = (i) => {
    if (grid[i] === 0) {
      grid[i] = 2;
      stack.push(i);
    }
  };
  while (stack.length) {
    const i = stack.pop();
    const x = i % nx;
    const y = Math.floor(i / nx) % ny;
    const z = Math.floor(i / (nx * ny));
    if (x > 0) visit(i - 1);
    if (x < nx - 1) visit(i + 1);
    if (y > 0) visit(i - nx);
    if (y < ny - 1) visit(i + nx);
    if (z > 0) visit(i - nx * ny);
    if (z < nz - 1) visit(i + nx * ny);
  }
}
const solidId = new Int32Array(grid.length).fill(-1);
const solidCell = [];
for (let i = 0; i < grid.length; i++)
  if (grid[i] !== 2) {
    solidId[i] = solidCell.length;
    solidCell.push(i);
  }
console.log(`${nx} × ${ny} × ${nz} terninger, ${solidCell.length} av dem er ulv`);
// De 26 naboene til en terning: hvor de ligger i rutenettet, og hvor langt unna. (Figuren har luft rundt seg, så ingen nabo faller utenfor.)
const nearOffset = new Int32Array(26);
const nearLength = new Float32Array(26);
{
  let k = 0;
  for (let dz = -1; dz <= 1; dz++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if (dx || dy || dz) {
          nearOffset[k] = dx + nx * (dy + ny * dz);
          nearLength[k++] = H * Math.hypot(dx, dy, dz);
        }
}

/** Avstanden fra et bein til hver terning, målt langs veien inni figuren. */
function distances(bone) {
  // Hele presisjonen: avrundes avstanden, ser like lange veier kortere ut, og køen vokser uten ende
  const dist = new Float64Array(solidCell.length).fill(Infinity);
  // Haug med (avstand, terning)
  const heapD = [];
  const heapI = [];
  const push = (d, i) => {
    let k = heapD.length;
    heapD.push(d);
    heapI.push(i);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapD[p] <= d) break;
      heapD[k] = heapD[p];
      heapI[k] = heapI[p];
      k = p;
    }
    heapD[k] = d;
    heapI[k] = i;
  };
  const pop = () => {
    const top = heapI[0];
    const d = heapD.pop();
    const i = heapI.pop();
    const n = heapD.length;
    if (n) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && heapD[c + 1] < heapD[c]) c++;
        if (heapD[c] >= d) break;
        heapD[k] = heapD[c];
        heapI[k] = heapI[c];
        k = c;
      }
      heapD[k] = d;
      heapI[k] = i;
    }
    return top;
  };
  // Start i terningene beinet går gjennom (eller de nærmeste, om beinet stikker litt ut av figuren)
  const [a, b] = bone.seg;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(1, Math.ceil(length / (H * 0.5)));
  for (let s = 0; s <= n; s++) {
    const p = [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * s) / n);
    const c = [cell(p[0], 0), cell(p[1], 1), cell(p[2], 2)];
    let best = -1;
    let bestD = Infinity;
    for (let r = 0; r <= 6 && best < 0; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = c[0] + dx;
            const y = c[1] + dy;
            const z = c[2] + dz;
            if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
            const id = solidId[at(x, y, z)];
            if (id < 0) continue;
            const d = Math.hypot(origin[0] + (x + 0.5) * H - p[0], origin[1] + (y + 0.5) * H - p[1], origin[2] + (z + 0.5) * H - p[2]);
            if (d < bestD) {
              bestD = d;
              best = id;
            }
          }
    if (best >= 0 && bestD < dist[best]) {
      dist[best] = bestD;
      push(bestD, best);
    }
  }
  while (heapD.length) {
    const d = heapD[0];
    const i = pop();
    if (d > dist[i]) continue;
    const g = solidCell[i];
    for (let k = 0; k < 26; k++) {
      const j = solidId[g + nearOffset[k]];
      if (j < 0) continue;
      const nd = d + nearLength[k];
      if (nd < dist[j]) {
        dist[j] = nd;
        push(nd, j);
      }
    }
  }
  return dist;
}

// --- Vektene -------------------------------------------------------------------------
const skinned = BONES.map((b, i) => (b.skin === undefined ? i : -1)).filter((i) => i >= 0);
const B = BONES.length;
const weights = new Float32Array(count * B);
{
  const fields = skinned.map((i) => distances(BONES[i]));
  const d = new Float32Array(skinned.length);
  for (let v = 0; v < count; v++) {
    const x = pos[v * 3];
    const y = pos[v * 3 + 1];
    const z = pos[v * 3 + 2];
    const cx = cell(x, 0);
    const cy = cell(y, 1);
    const cz = cell(z, 2);
    d.fill(Infinity);
    // Hjørnet ligger i overflaten: les avstanden fra terningene rundt
    for (let dz = -1; dz <= 1; dz++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const id = solidId[at(cx + dx, cy + dy, cz + dz)];
          if (id < 0) continue;
          const step = Math.hypot(origin[0] + (cx + dx + 0.5) * H - x, origin[1] + (cy + dy + 0.5) * H - y, origin[2] + (cz + dz + 0.5) * H - z);
          for (let k = 0; k < skinned.length; k++) d[k] = Math.min(d[k], fields[k][id] + step);
        }
    let nearest = Infinity;
    for (let k = 0; k < skinned.length; k++) {
      d[k] += BONES[skinned[k]].far ?? 0;
      nearest = Math.min(nearest, d[k]);
    }
    for (let k = 0; k < skinned.length; k++) {
      const bone = BONES[skinned[k]];
      // Det nærmeste beinet bestemmer. De andre får være med der de er nesten like nær (i leddene).
      let w = Math.exp(-(d[k] - nearest) / ((bone.soft ?? 0.3) * nearest + 0.004));
      if (bone.reach) w *= 1 - smooth(bone.reach * 0.7, bone.reach, d[k]);
      if (bone.mask) w *= bone.mask(x, y, z);
      weights[v * B + skinned[k]] = w;
    }
  }
}

// Hjørner som deler plass (sømmene i teksturen) må få samme vekter
const welded = new Uint32Array(count);
let unique = 0;
{
  const seen = new Map();
  for (let v = 0; v < count; v++) {
    const key = `${Math.round(pos[v * 3] * 1e5)},${Math.round(pos[v * 3 + 1] * 1e5)},${Math.round(pos[v * 3 + 2] * 1e5)}`;
    let u = seen.get(key);
    if (u === undefined) {
      u = unique++;
      seen.set(key, u);
    }
    welded[v] = u;
  }
}
const neighbours = Array.from({ length: unique }, () => new Set());
for (let t = 0; t < idx.length; t += 3) {
  const a = welded[idx[t]];
  const b = welded[idx[t + 1]];
  const c = welded[idx[t + 2]];
  neighbours[a].add(b).add(c);
  neighbours[b].add(a).add(c);
  neighbours[c].add(a).add(b);
}
const normalize = (w, o) => {
  let sum = 0;
  for (let k = 0; k < B; k++) sum += w[o + k];
  for (let k = 0; k < B; k++) w[o + k] /= sum || 1;
};
// Glatt vektene langs overflaten, så trappetrinnene fra terningene forsvinner
let w = new Float32Array(unique * B);
for (let v = 0; v < count; v++) for (let k = 0; k < B; k++) w[welded[v] * B + k] = weights[v * B + k];
for (let u = 0; u < unique; u++) normalize(w, u * B);
for (let pass = 0; pass < 3; pass++) {
  const next = new Float32Array(w.length);
  for (let u = 0; u < unique; u++) {
    const n = neighbours[u];
    for (let k = 0; k < B; k++) {
      let sum = 0;
      for (const o of n) sum += w[o * B + k];
      next[u * B + k] = n.size ? w[u * B + k] * 0.5 + (sum / n.size) * 0.5 : w[u * B + k];
    }
  }
  w = next;
}

// Det som ikke er ulv: sverdet er stivt og følger hodet, lenka henger i sine egne to bein
const HEAD = byName.get('Head');
const CHAIN1 = byName.get('Chain1');
const CHAIN2 = byName.get('Chain2');
const point = new Float32Array(unique * 3);
for (let v = 0; v < count; v++) point.set(pos.subarray(v * 3, v * 3 + 3), welded[v] * 3);
for (let u = 0; u < unique; u++) {
  const x = point[u * 3];
  const y = point[u * 3 + 1];
  const z = point[u * 3 + 2];
  const o = u * B;
  const blend = (k, t) => {
    for (let b = 0; b < B; b++) w[o + b] *= 1 - t;
    w[o + k] += t;
  };
  // Sverdet: alt som stikker ut til sidene i munnhøyde
  if (y > 1.15 && y < 1.29 && z > 0.72 && z < 0.87) blend(HEAD, smooth(0.1, 0.15, Math.abs(x)));
  // Lenka: foran brystpelsen, under halsbåndet
  if (z > 0.745 && y < 1.07 && Math.abs(x) < 0.07) {
    const t = 1 - smooth(1.0, 1.06, y);
    const lower = 1 - smooth(0.89, 0.94, y);
    blend(CHAIN1, t * (1 - lower));
    blend(CHAIN2, t * lower);
  }
}

// Fire bein per hjørne
const joints = new Uint8Array(count * 4);
const skinWeights = new Float32Array(count * 4);
for (let v = 0; v < count; v++) {
  const o = welded[v] * B;
  const order = [...Array(B).keys()].sort((a, b) => w[o + b] - w[o + a]).slice(0, 4);
  let sum = 0;
  for (const k of order) sum += w[o + k];
  order.forEach((k, i) => {
    const value = w[o + k] / sum;
    joints[v * 4 + i] = value > 0 ? k : 0;
    skinWeights[v * 4 + i] = value;
  });
}

// --- Beinas hvilestilling -------------------------------------------------------------
// Hvert bein peker langs sin egen y-akse mot neste ledd, med x-aksen til siden. Da bøyer et ledd seg om beinets x.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Rotasjonen som kolonner [x, y, z]. */
function restBasis(bone) {
  const y = unit(sub(bone.end, bone.at));
  let x = [1, 0, 0];
  x = unit(sub(x, y.map((v) => v * dot(x, y))));
  return [x, y, cross(x, y)];
}
function toQuaternion([x, y, z]) {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
  const trace = m00 + m11 + m22;
  let q;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1);
    q = [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return q;
}
/** Forelderens rotasjon snudd, ganget med barnets (kolonnematriser). */
function relative(parent, child) {
  // R = Pᵀ · C
  return [0, 1, 2].map((c) => [0, 1, 2].map((r) => dot(parent[r], child[c])));
}
const basis = BONES.map(restBasis);
const nodes = [];
const inverseBind = new Float32Array(B * 16);
BONES.forEach((bone, i) => {
  const m = basis[i];
  const p = bone.parentIndex;
  const offset = p < 0 ? bone.at : sub(bone.at, BONES[p].at);
  const node = {
    name: bone.name,
    translation: p < 0 ? offset : basis[p].map((axis) => dot(axis, offset)),
    rotation: toQuaternion(p < 0 ? m : relative(basis[p], m)),
  };
  const children = BONES.map((c, k) => (c.parentIndex === i ? k : -1)).filter((k) => k >= 0);
  if (children.length) node.children = children;
  nodes.push(node);
  // Den omvendte av beinets plass i modellen: Rᵀ og −Rᵀ·p
  const o = i * 16;
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) inverseBind[o + c * 4 + r] = m[r][c];
  for (let r = 0; r < 3; r++) inverseBind[o + 12 + r] = -dot(m[r], bone.at);
  inverseBind[o + 15] = 1;
});

// --- Skriv fila ----------------------------------------------------------------------
// Bare fargeteksturen blir med (figuren males i tegnet stil, uten normalkart)
const image = gltf.images[gltf.textures[gltf.materials[0].pbrMetallicRoughness.baseColorTexture.index].source];
const imageView = gltf.bufferViews[image.bufferView];
const texture = await sharp(bin.subarray(imageView.byteOffset ?? 0, (imageView.byteOffset ?? 0) + imageView.byteLength))
  .resize(+size, +size)
  .jpeg({ quality: 86 })
  .toBuffer();

const chunks = [];
const bufferViews = [];
let offset = 0;
function view(data, target) {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const pad = (4 - (bytes.length % 4)) % 4;
  bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
  chunks.push(bytes, Buffer.alloc(pad));
  offset += bytes.length + pad;
  return bufferViews.length - 1;
}
const bounds = (data, n) => {
  const min = Array(n).fill(Infinity);
  const max = Array(n).fill(-Infinity);
  for (let i = 0; i < data.length; i++) {
    min[i % n] = Math.min(min[i % n], data[i]);
    max[i % n] = Math.max(max[i % n], data[i]);
  }
  return { min, max };
};
const indices = new Uint16Array(idx);
const accessors = [
  { bufferView: view(indices, 34963), componentType: 5123, count: indices.length, type: 'SCALAR' },
  { bufferView: view(pos, 34962), componentType: 5126, count, type: 'VEC3', ...bounds(pos, 3) },
  { bufferView: view(nor, 34962), componentType: 5126, count, type: 'VEC3' },
  { bufferView: view(uv, 34962), componentType: 5126, count, type: 'VEC2' },
  { bufferView: view(joints, 34962), componentType: 5121, count, type: 'VEC4' },
  { bufferView: view(skinWeights, 34962), componentType: 5126, count, type: 'VEC4' },
  { bufferView: view(inverseBind), componentType: 5126, count: B, type: 'MAT4' },
];
const imageIndex = view(texture);
const document = {
  asset: { version: '2.0', generator: 'project-bgame rig-wolf' },
  scene: 0,
  scenes: [{ name: 'wolf', nodes: [B + 1] }],
  nodes: [...nodes, { name: 'body', mesh: 0, skin: 0 }, { name: 'wolf', children: [0, B] }],
  meshes: [{ name: 'wolf', primitives: [{ attributes: { POSITION: 1, NORMAL: 2, TEXCOORD_0: 3, JOINTS_0: 4, WEIGHTS_0: 5 }, indices: 0, material: 0 }] }],
  skins: [{ name: 'wolf', joints: BONES.map((_, i) => i), inverseBindMatrices: 6, skeleton: 0 }],
  materials: [{ name: 'wolf', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: true }],
  textures: [{ sampler: 0, source: 0 }],
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  images: [{ mimeType: 'image/jpeg', bufferView: imageIndex }],
  accessors,
  bufferViews,
  buffers: [{ byteLength: offset }],
};
let json = Buffer.from(JSON.stringify(document), 'utf8');
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + offset, 8);
const jsonHead = Buffer.alloc(8);
jsonHead.writeUInt32LE(json.length, 0);
jsonHead.writeUInt32LE(0x4e4f534a, 4);
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(offset, 0);
binHead.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([header, jsonHead, json, binHead, ...chunks]));
console.log(`${out}: ${count} hjørner, ${idx.length / 3} trekanter, ${B} bein, ${((12 + 16 + json.length + offset) / 1e6).toFixed(2)} MB`);
