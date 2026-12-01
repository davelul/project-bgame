/**
 * Ren matematikk for sikting i tredjeperson.
 *
 * I tredjeperson ligger kameraet noen meter bak magikeren (og litt ut til siden).
 * Hvis en nettvegg (edderkoppbossen) eller et monster befinner seg MELLOM
 * kameraet og magikeren, ville en siktestråle fra selve kameraet truffet baksiden
 * av veggen og fått skuddene til å fyres bakover.
 *
 * Ved å flytte startpunktet frem langs den eksakte samme siktelinjen til rett
 * foran spillerens plan, sikter strålen fortsatt nøyaktig gjennom siktet midt på
 * skjermen – samtidig som alt bak magikeren ignoreres.
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Returnerer hvor siktestrålen skal starte langs `(camPos, aimDir)`.
 * Står kameraet helt inne ved spillerens øye (trukket inn av en vegg), returneres `camPos` uendret.
 */
export function aimRayOrigin(
  camPos: Vec3Like,
  aimDir: Vec3Like,
  playerFeet: Vec3Like,
  eyeHeight: number,
  margin = 0.2,
): { x: number; y: number; z: number } {
  const dx = playerFeet.x - camPos.x;
  const dy = playerFeet.y + eyeHeight - camPos.y;
  const dz = playerFeet.z - camPos.z;
  const proj = dx * aimDir.x + dy * aimDir.y + dz * aimDir.z;
  // Vanligvis hopper vi forbi alt mellom kameraet og magikeren (proj ≈ 0 når kameraet er helt inne ved øyet)
  const skip = proj > 0.25 ? proj + margin : 0;
  return {
    x: camPos.x + aimDir.x * skip,
    y: camPos.y + aimDir.y * skip,
    z: camPos.z + aimDir.z * skip,
  };
}
