/**
 * Gjør en rigget Meshy-modell (Mixamo-skjelett) klar for spillet: beholder
 * bare fargeteksturen (figurene males i tegnet stil, så normal- og
 * metall/ruhet-kartene brukes ikke), krymper den til JPEG og fjerner
 * tangentene. Leshy gikk fra 51 MB til 2,4 MB.
 *
 * Verktøyene er ikke avhengigheter i spillet. Kjør i en egen mappe:
 *   npm i @gltf-transform/core @gltf-transform/functions sharp
 *   node optimize-meshy.mjs inn.glb ut.glb [teksturstørrelse=2048]
 */
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

const [src, out, size = '2048'] = process.argv.slice(2);
if (!src || !out) throw new Error('Bruk: node optimize-meshy.mjs inn.glb ut.glb [teksturstørrelse]');
const io = new NodeIO();
const doc = await io.read(src);
const root = doc.getRoot();
for (const m of root.listMaterials()) {
  m.setNormalTexture(null);
  m.setMetallicRoughnessTexture(null);
  m.setMetallicFactor(0);
  m.setRoughnessFactor(1);
}
for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) p.setAttribute('TANGENT', null);
await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [+size, +size], quality: 86 }));
await io.write(out, doc);
