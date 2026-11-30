import { describe, expect, it, vi } from 'vitest';
import { Store } from '../../src/app/store.js';

describe('Store', () => {
  it('renders immediately with the selected values', () => {
    const store = new Store({ a: 1, b: 'x' });
    const render = vi.fn<(value: number) => void>();
    store.select((state) => [state.a] as const, render);
    expect(render).toHaveBeenCalledWith(1);
  });

  it('re-renders only when a selected value changes', () => {
    const store = new Store({ a: 1, b: 'x' });
    const render = vi.fn<(value: number) => void>();
    store.select((state) => [state.a] as const, render);
    store.update({ b: 'y' });
    expect(render).toHaveBeenCalledTimes(1);
    store.update({ a: 2 });
    expect(render).toHaveBeenLastCalledWith(2);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('accepts a function that derives the patch from the current state', () => {
    const store = new Store({ count: 1 });
    store.update((state) => ({ count: state.count + 1 }));
    expect(store.get().count).toBe(2);
  });

  it('compares selected values by reference', () => {
    const store = new Store({ list: [1] });
    const render = vi.fn<(list: number[]) => void>();
    store.select((state) => [state.list] as const, render);
    store.update({ list: [1] });
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('stops notifying after unsubscribing', () => {
    const store = new Store({ a: 1 });
    const render = vi.fn<(value: number) => void>();
    const unsubscribe = store.select((state) => [state.a] as const, render);
    unsubscribe();
    store.update({ a: 5 });
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('lets a listener update the store without losing the latest state', () => {
    const store = new Store({ input: 1, doubled: 0 });
    store.select(
      (state) => [state.input] as const,
      (input) => store.update({ doubled: input * 2 }),
    );
    store.update({ input: 4 });
    expect(store.get()).toEqual({ input: 4, doubled: 8 });
  });
});
