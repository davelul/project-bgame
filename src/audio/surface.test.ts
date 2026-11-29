import { describe, expect, it } from 'vitest';
import { WORLD } from '../world/layout';
import { surfaceAt } from './surface';

const { pond } = WORLD;

describe('surfaceAt', () => {
  it('gress ute i lysningen', () => {
    expect(surfaceAt(-7, 7, 0, false)).toBe('grass');
  });
  it('stein når spilleren står på en stein', () => {
    expect(surfaceAt(-7, 7, 0, true)).toBe('stone');
  });
  it('gjørme langs dammen og vann ute i den', () => {
    expect(surfaceAt(pond.x + pond.radius + 0.5, pond.z, 0, false)).toBe('mud');
    expect(surfaceAt(pond.x, pond.z, pond.waterLevel - 0.5, false)).toBe('water');
  });
});
