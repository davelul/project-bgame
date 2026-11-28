/**
 * Enkel, typesikker hendelsesbuss. Systemene (lyd, effekter, UI …) lytter på
 * hendelser i stedet for å kjenne hverandre direkte, så nye funksjoner kan
 * kobles på uten å endre gammel kode.
 */
export type Handler<T> = (payload: T) => void;

export class EventBus<Events extends Record<string, unknown>> {
  private handlers = new Map<keyof Events, Set<Handler<never>>>();

  on<K extends keyof Events>(type: K, handler: Handler<Events[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(type, handler);
  }

  off<K extends keyof Events>(type: K, handler: Handler<Events[K]>): void {
    this.handlers.get(type)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const handler of [...set]) (handler as Handler<Events[K]>)(payload);
  }
}

/** Hendelser i spillet. Utvides etter hvert som nye systemer kommer. */
export type GameEvents = {
  ready: { physicsBodies: number };
};
