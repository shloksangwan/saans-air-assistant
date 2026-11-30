type Listener<T> = (state: T) => void;

/**
 * A minimal observable store. Views subscribe to a slice of state and re-render only
 * when one of the selected values changes (compared by reference), so unrelated updates
 * cost nothing.
 */
export class Store<T extends object> {
  private readonly listeners = new Set<Listener<T>>();

  constructor(private state: T) {}

  get(): T {
    return this.state;
  }

  /** Shallow-merges a patch (or the patch a function returns) and notifies subscribers. */
  update(patch: Partial<T> | ((state: T) => Partial<T>)): void {
    const changes = typeof patch === 'function' ? patch(this.state) : patch;
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener(this.state);
  }

  /**
   * Calls `render` now and whenever any value returned by `select` changes.
   * Returns a function that unsubscribes.
   */
  select<const S extends readonly unknown[]>(
    select: (state: T) => S,
    render: (...values: S) => void,
  ): () => void {
    let previous: S | null = null;
    const listener = (state: T) => {
      const next = select(state);
      const last = previous;
      if (last && next.every((value, i) => Object.is(value, last[i]))) return;
      previous = next;
      render(...next);
    };
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
