/**
 * Gjør storeteren (Monster-rigg.glb, rigget for hånd i Blender) klar for
 * spillet: fjerner testanimasjonen, det ubrukte ekstra skjelettet og nodene
 * fra mykkropp-simuleringen, beholder bare fargeteksturen som JPEG og pakker
 * normaler, uv og vekter tettere. Posisjonene står urørt, så konturens
 * tykkelse fortsatt er i meter. 52 MB ble til 1,8 MB.
 *
 * Verktøyene er ikke avhengigheter i spillet. Kjør i en egen mappe:
 *   npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
 *   node optimize-glutton.mjs Monster-rigg.glb glutton.glb [teksturstørrelse=2048]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

const [src, out, size = '2048'] = process.argv.slice(2);
if (!src || !out) throw new Error('Bruk: node optimize-glutton.mjs inn.glb ut.glb [teksturstørrelse]');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();

// Fila har bare en testanimasjon: bevegelsene lages i kode
for (const a of root.listAnimations()) a.dispose();
// Behold skjelettet figuren faktisk bruker
const keepSkin = root.listNodes().find((n) => n.getMesh())?.getSkin();
for (const s of root.listSkins()) {
  if (s !== keepSkin) s.dispose();
  else s.setName('glutton');
}
// Alt i scenen som ikke fører til en figur (simulering, hjelpere) fjernes
for (const n of root.listScenes()[0].listChildren()) {
  const all = [];
  n.traverse((c) => all.push(c));
  if (!all.some((c) => c.getMesh())) for (const c of all) c.dispose();
}
for (const m of root.listMaterials()) {
  m.setNormalTexture(null);
  m.setMetallicRoughnessTexture(null);
  m.setOcclusionTexture(null);
  m.setMetallicFactor(0);
  m.setRoughnessFactor(0.9);
  m.setName('glutton');
}
for (const n of root.listNodes()) n.setName(n.getName().replace('Monster · KONTROLLER', 'glutton').replace('Monster · original mesh', 'body'));
for (const m of root.listMeshes()) m.setName('glutton');

await doc.transform(
  prune(),
  dedup(),
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [+size, +size], quality: 86 }),
  quantize({ pattern: /^(?!POSITION)/, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }),
);
await io.write(out, doc);
