import { describe, expect, it, vi } from 'vitest';
import { EventBus } from './EventBus';

type E = { hit: { force: number }; ping: undefined };

describe('EventBus', () => {
  it('sender hendelser til lyttere', () => {
    const bus = new EventBus<E>();
    const fn = vi.fn();
    bus.on('hit', fn);
    bus.emit('hit', { force: 3 });
    expect(fn).toHaveBeenCalledWith({ force: 3 });
  });

  it('kan melde av en lytter', () => {
    const bus = new EventBus<E>();
    const fn = vi.fn();
    const off = bus.on('ping', fn);
    off();
    bus.emit('ping', undefined);
    expect(fn).not.toHaveBeenCalled();
  });

  it('tåler at en lytter melder seg av under sending', () => {
    const bus = new EventBus<E>();
    const second = vi.fn();
    const off = bus.on('ping', () => off());
    bus.on('ping', second);
    bus.emit('ping', undefined);
    expect(second).toHaveBeenCalledOnce();
  });
});
