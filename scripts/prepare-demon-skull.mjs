/**
 * Gjør demonskallen fra Meshy klar for spillet. Meshy gir ett sammenhengende
 * stykke på nesten en million trekanter med kjeven støpt fast i kjeveleddene.
 * Her blir det til to deler (hode og kjeve) som spillet kan bevege hver for seg:
 *
 *  1. Kjeven skjæres løs i de to kjeveleddene, og hullene tettes.
 *  2. Begge delene forenkles til noen titusen trekanter.
 *  3. Normalene jevnes ut (konturen tegnes med skallen vrengt og litt større,
 *     og den sprekker opp hvis hjørner på samme sted peker hver sin vei).
 *  4. Fargekartet får fargene trukket ut over kantene på bitene sine, så det
 *     ikke kommer mørke sømmer når skallen er liten på skjermen, og krympes
 *     til JPEG.
 *  5. Skallen skaleres til samme størrelse som resten av formelen regner med,
 *     og kjeven legges rundt hengslet sitt.
 *
 * Originalen fra Meshy (35 MB) ligger ikke i repoet. Verktøyene er ikke
 * avhengigheter i spillet. Kjør i en egen mappe:
 *   npm i @gltf-transform/core @gltf-transform/functions meshoptimizer sharp
 *   node prepare-demon-skull.mjs inn.glb ut.glb [trekanter=42000] [tekstur=2048]
 */
import { Document, NodeIO } from '@gltf-transform/core';
import { dedup, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out, wantTris = '42000', texSize = '2048'] = process.argv.slice(2);
if (!src || !out) throw new Error('Bruk: node prepare-demon-skull.mjs inn.glb ut.glb [trekanter] [tekstur]');

/** Skallen skaleres med dette, så den fyller det samme som den midlertidige gjorde. */
const SCALE = 1.7;
/** Kjeveleddene (i Meshys egne mål): snittet går vannrett her, inne i en boks rundt hver stolpe. */
const CUT_Y = -0.245;
const POST = { xMin: 0.2, xMax: 0.38, zMin: -0.1, zMax: 0.1 };
/** Hengslet kjeven svinger rundt (i Meshys egne mål). */
const HINGE = [0, -0.245, 0];

const io = new NodeIO();
const doc = await io.read(src);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const pos = prim.getAttribute('POSITION').getArray();
const uv = prim.getAttribute('TEXCOORD_0').getArray();
const idx = prim.getIndices().getArray();
const nv = pos.length / 3;
const nt = idx.length / 3;

// --- 1. Skjær kjeven løs -------------------------------------------------------
// Hjørner på samme sted regnes som ett (fargekartet deler dem opp langs sømmene)
const slot = new Map();
const same = new Uint32Array(nv);
for (let i = 0; i < nv; i++) {
  const k = `${Math.round(pos[i * 3] * 20000)},${Math.round(pos[i * 3 + 1] * 20000)},${Math.round(pos[i * 3 + 2] * 20000)}`;
  let s = slot.get(k);
  if (s === undefined) slot.set(k, (s = slot.size));
  same[i] = s;
}
const par = new Uint32Array(slot.size).map((_, i) => i);
const find = (a) => {
  while (par[a] !== a) a = par[a] = par[par[a]];
  return a;
};
/** Trekanter rett over snittet er sperren: alt under henger ikke lenger sammen med hodet. */
const barrier = new Uint8Array(nt);
let seed = -1;
for (let t = 0; t < nt; t++) {
  const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
  const cx = Math.abs(pos[a] + pos[b] + pos[c]) / 3, cy = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, cz = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
  if (cx > POST.xMin && cx < POST.xMax && cz > POST.zMin && cz < POST.zMax && cy >= CUT_Y && cy < CUT_Y + 0.03) barrier[t] = 1;
  else {
    const ra = find(same[idx[t * 3]]);
    par[find(same[idx[t * 3 + 1]])] = ra;
    par[find(same[idx[t * 3 + 2]])] = ra;
  }
  if (seed < 0 && cy < -0.7) seed = t;
}
const jawRoot = find(same[idx[seed * 3]]);
const isJaw = new Uint8Array(nt);
let jawTris = 0, jawTop = -9;
for (let t = 0; t < nt; t++) {
  if (barrier[t] || find(same[idx[t * 3]]) !== jawRoot) continue;
  isJaw[t] = 1;
  jawTris++;
  for (let k = 0; k < 3; k++) jawTop = Math.max(jawTop, pos[idx[t * 3 + k] * 3 + 1]);
}
console.log(`kjeven: ${jawTris} av ${nt} trekanter, toppen på y=${jawTop.toFixed(3)} (snittet på ${CUT_Y})`);
if (jawTop > CUT_Y + 0.02 || jawTris < nt * 0.05) throw new Error('Kjeven lot seg ikke skjære løs i kjeveleddene');

/** Én del: egne hjørner, og hullene etter snittet tettet med en flat vifte i beinfarge. */
function part(jaw) {
  const map = new Int32Array(nv).fill(-1);
  const p = [], u = [], ix = [];
  const edges = new Map();
  for (let t = 0; t < nt; t++) {
    if (isJaw[t] !== jaw) continue;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      if (map[v] < 0) {
        map[v] = p.length / 3;
        p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
        u.push(uv[v * 2], uv[v * 2 + 1]);
      }
      ix.push(map[v]);
      // Kanter som bare én trekant bruker ligger langs snittet
      const a = same[v], b = same[idx[t * 3 + ((k + 1) % 3)]];
      const back = `${b},${a}`;
      if (edges.has(back)) edges.delete(back);
      else edges.set(`${a},${b}`, [v, idx[t * 3 + ((k + 1) % 3)]]);
    }
  }
  // Kantene lenkes til ringer, og hver ring tettes rundt midten sin
  const next = new Map();
  for (const [a, b] of edges.values()) next.set(same[a], [a, b]);
  let holes = 0;
  while (next.size) {
    const ring = [];
    let [k] = next.keys();
    while (next.has(k)) {
      const [a, b] = next.get(k);
      next.delete(k);
      ring.push(a);
      k = same[b];
    }
    if (ring.length < 3) continue;
    holes++;
    const c = [0, 0, 0];
    for (const v of ring) for (let j = 0; j < 3; j++) c[j] += pos[v * 3 + j] / ring.length;
    // Hele lokket får fargen til ett punkt på kanten (ellers smøres kartet utover)
    const tu = uv[ring[0] * 2], tv = uv[ring[0] * 2 + 1];
    const first = p.length / 3;
    for (const v of ring) {
      p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
      u.push(tu, tv);
    }
    p.push(...c);
    u.push(tu, tv);
    const mid = first + ring.length;
    // Kanten går samme vei som trekanten den hørte til, så lokket må gå motsatt
    for (let i = 0; i < ring.length; i++) ix.push(first + ((i + 1) % ring.length), first + i, mid);
  }
  console.log(`  ${jaw ? 'kjeve' : 'hode'}: ${ix.length / 3} trekanter, ${holes} hull tettet`);
  return { p: new Float32Array(p), u: new Float32Array(u), ix: new Uint32Array(ix) };
}
const parts = { head: part(0), jaw: part(1) };

// --- 4. Fargekartet --------------------------------------------------------------
const image = doc.getRoot().listTextures()[0].getImage();
const S = (await sharp(image).metadata()).width;
const px = await sharp(image).removeAlpha().raw().toBuffer();
// Hvilke punkter i kartet brukes av en trekant?
const used = new Uint8Array(S * S);
for (let t = 0; t < nt; t++) {
  const ax = uv[idx[t * 3] * 2] * S, ay = uv[idx[t * 3] * 2 + 1] * S;
  const bx = uv[idx[t * 3 + 1] * 2] * S, by = uv[idx[t * 3 + 1] * 2 + 1] * S;
  const cx = uv[idx[t * 3 + 2] * 2] * S, cy = uv[idx[t * 3 + 2] * 2 + 1] * S;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, cx) + 0.5));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by, cy) + 0.5));
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const dir = Math.sign(area || 1);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5, qy = y + 0.5;
      const w0 = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) * dir;
      const w1 = ((cx - bx) * (qy - by) - (cy - by) * (qx - bx)) * dir;
      const w2 = ((ax - cx) * (qy - cy) - (ay - cy) * (qx - cx)) * dir;
      // Litt romslig, så punkter langs kanten av trekanten også regnes med
      if (w0 >= -0.75 && w1 >= -0.75 && w2 >= -0.75) used[y * S + x] = 1;
    }
}
// Fargene trekkes ut over kantene, ett punkt om gangen
let frontier = used;
for (let pass = 0; pass < 24; pass++) {
  const grown = frontier.slice();
  const add = [];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (frontier[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= S || yy >= S) continue;
          const j = yy * S + xx;
          if (!frontier[j]) continue;
          r += px[j * 3];
          g += px[j * 3 + 1];
          b += px[j * 3 + 2];
          n++;
        }
      if (n) add.push(i, r / n, g / n, b / n);
    }
  for (let k = 0; k < add.length; k += 4) {
    const i = add[k];
    px[i * 3] = add[k + 1];
    px[i * 3 + 1] = add[k + 2];
    px[i * 3 + 2] = add[k + 3];
    grown[i] = 1;
  }
  frontier = grown;
}
// Resten (langt fra alt) får en nøytral beinfarge, så JPEG slipper skarpe svarte kanter
for (let i = 0; i < S * S; i++)
  if (!frontier[i]) {
    px[i * 3] = 120;
    px[i * 3 + 1] = 105;
    px[i * 3 + 2] = 90;
  }
const jpeg = await sharp(px, { raw: { width: S, height: S, channels: 3 } }).resize(+texSize, +texSize).jpeg({ quality: 84, chromaSubsampling: '4:4:4' }).toBuffer();
console.log(`fargekart: ${(image.byteLength / 1e6).toFixed(1)} MB PNG -> ${(jpeg.byteLength / 1e6).toFixed(2)} MB JPEG`);

// --- 2. Ny fil med to deler, forenklet ----------------------------------------------
const made = new Document();
const buffer = made.createBuffer();
const tex = made.createTexture('demon-skull').setImage(jpeg).setMimeType('image/jpeg');
const mat = made.createMaterial('demon-skull').setBaseColorTexture(tex).setRoughnessFactor(1).setMetallicFactor(0);
const scene = made.createScene('demon-skull');
for (const [name, g] of Object.entries(parts)) {
  const off = name === 'jaw' ? HINGE : [0, 0, 0];
  for (let i = 0; i < g.p.length; i += 3) for (let k = 0; k < 3; k++) g.p[i + k] = (g.p[i + k] - off[k]) * SCALE;
  const pr = made
    .createPrimitive()
    .setAttribute('POSITION', made.createAccessor().setType('VEC3').setArray(g.p).setBuffer(buffer))
    .setAttribute('TEXCOORD_0', made.createAccessor().setType('VEC2').setArray(g.u).setBuffer(buffer))
    .setIndices(made.createAccessor().setType('SCALAR').setArray(g.ix).setBuffer(buffer))
    .setMaterial(mat);
  const node = made.createNode(name).setMesh(made.createMesh(name).addPrimitive(pr)).setTranslation(off.map((v) => v * SCALE));
  scene.addChild(node);
}
await MeshoptSimplifier.ready;
const total = (parts.head.ix.length + parts.jaw.ix.length) / 3;
await made.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: +wantTris / total, error: 0.004, lockBorder: false }), prune(), dedup());

// --- 3. Jevne normaler ---------------------------------------------------------------
for (const mesh of made.getRoot().listMeshes()) {
  const pr = mesh.listPrimitives()[0];
  const p = pr.getAttribute('POSITION').getArray();
  const ix = pr.getIndices().getArray();
  const n = p.length / 3;
  const at = new Map();
  const of = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(p[i * 3] * 8000)},${Math.round(p[i * 3 + 1] * 8000)},${Math.round(p[i * 3 + 2] * 8000)}`;
    let s = at.get(k);
    if (s === undefined) at.set(k, (s = at.size));
    of[i] = s;
  }
  const sum = new Float64Array(at.size * 3);
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    // Kryssproduktet er så langt som trekanten er stor: store flater teller mest
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [ix[t], ix[t + 1], ix[t + 2]]) {
      sum[of[v] * 3] += nx;
      sum[of[v] * 3 + 1] += ny;
      sum[of[v] * 3 + 2] += nz;
    }
  }
  const normal = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = of[i] * 3;
    const len = Math.hypot(sum[s], sum[s + 1], sum[s + 2]) || 1;
    normal[i * 3] = sum[s] / len;
    normal[i * 3 + 1] = sum[s + 1] / len;
    normal[i * 3 + 2] = sum[s + 2] / len;
  }
  pr.setAttribute('NORMAL', made.createAccessor().setType('VEC3').setArray(normal).setBuffer(buffer));
  console.log(`${mesh.getName()}: ${ix.length / 3} trekanter, ${n} hjørner`);
}
await io.write(out, made);
