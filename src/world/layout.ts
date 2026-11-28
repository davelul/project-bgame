/**
 * Den håndlagde planen for kartet: hvor lysningen, dammen og skogen ligger.
 * Alle andre verdens-filer leser herfra, så det er ett sted å justere kartet.
 */
export const WORLD = {
  seed: 1337,
  /** Kartets bredde og dybde i meter. */
  size: 160,
  /** Antall ruter i terrenget langs hver side. */
  segments: 96,
  clearing: { x: 0, z: 0, radius: 17 },
  pond: { x: 9, z: -7, radius: 5.5, depth: 1.6, waterLevel: -0.3 },
  /** Sone der de store trærne rundt lysningen står. */
  innerForest: { min: 19, max: 32 },
  /** Bakgrunnsskog. */
  outerForest: { min: 32, max: 72 },
} as const;
