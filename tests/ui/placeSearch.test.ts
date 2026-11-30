// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Place } from '../../src/domain/types.js';
import { SEARCH_DEBOUNCE_MS, createPlaceSearch } from '../../src/ui/components/placeSearch.js';

const places: Place[] = [
  {
    name: 'Pune',
    region: 'Maharashtra',
    country: 'India',
    latitude: 18.5,
    longitude: 73.9,
    source: 'search',
  },
  { name: 'Punë', country: 'Albania', latitude: 41.2, longitude: 19.8, source: 'search' },
];

function mount(search = vi.fn().mockResolvedValue(places)) {
  const onSelect = vi.fn();
  const root = createPlaceSearch({
    id: 'city',
    label: 'City',
    placeholder: 'Search',
    onSelect,
    search,
  });
  document.body.replaceChildren(root);
  const input = root.querySelector('input') as HTMLInputElement;
  const list = root.querySelector('[role="listbox"]') as HTMLElement;
  const status = root.querySelector('[aria-live]') as HTMLElement;
  return { input, list, status, onSelect, search };
}

async function type(input: HTMLInputElement, text: string) {
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
}

const key = (input: HTMLInputElement, name: string) =>
  input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('place search combobox', () => {
  it('labels the input and links it to its listbox', () => {
    const { input, list } = mount();
    expect(document.querySelector('label')?.getAttribute('for')).toBe('city');
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-controls')).toBe(list.id);
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('searches after a pause and announces the results', async () => {
    const { input, list, status, search } = mount();
    await type(input, 'pun');
    expect(search).toHaveBeenCalledWith('pun');
    expect(list.hidden).toBe(false);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(2);
    expect(status.textContent).toMatch(/2 places found/);
  });

  it('moves through results with the arrow keys and wraps around', async () => {
    const { input } = mount();
    await type(input, 'pun');
    key(input, 'ArrowUp');
    expect(input.getAttribute('aria-activedescendant')).toBe('city-results-1');
    key(input, 'ArrowDown');
    expect(input.getAttribute('aria-activedescendant')).toBe('city-results-0');
    expect(document.getElementById('city-results-0')?.getAttribute('aria-selected')).toBe('true');
  });

  it('picks the highlighted place with Enter', async () => {
    const { input, list, status, onSelect } = mount();
    await type(input, 'pun');
    key(input, 'ArrowDown');
    key(input, 'Enter');
    expect(onSelect).toHaveBeenCalledWith(places[0]);
    expect(input.value).toBe('');
    expect(list.hidden).toBe(true);
    expect(status.textContent).toBe('Selected Pune, Maharashtra, India.');
  });

  it('closes with Escape', async () => {
    const { input, list } = mount();
    await type(input, 'pun');
    key(input, 'Escape');
    expect(list.hidden).toBe(true);
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('explains when nothing matches or the service is down', async () => {
    const { input, status } = mount(vi.fn().mockResolvedValue([]));
    await type(input, 'zzzz');
    expect(status.textContent).toMatch(/No places match “zzzz”/);

    const failing = mount(vi.fn().mockRejectedValue(new Error('offline')));
    await type(failing.input, 'pune');
    expect(failing.status.textContent).toMatch(/not responding/);
  });

  it('ignores an answer to an older query', async () => {
    let answerOld: (value: Place[]) => void = () => undefined;
    const search = vi
      .fn()
      .mockImplementationOnce(() => new Promise<Place[]>((done) => (answerOld = done)))
      .mockResolvedValueOnce([places[1]]);
    const { input, list } = mount(search);
    await type(input, 'pu');
    await type(input, 'punë');
    answerOld(places);
    await vi.runAllTimersAsync();
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(1);
  });
});
