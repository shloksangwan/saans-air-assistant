import type { Place } from '../../domain/types.js';
import { describePlace, normalizeQuery, searchPlaces } from '../../services/geocoding.js';
import { el, replaceChildren } from '../dom.js';

export interface PlaceSearchOptions {
  id: string;
  label: string;
  placeholder: string;
  onSelect: (place: Place) => void;
  /** Injected for tests; defaults to the Open-Meteo geocoder. */
  search?: (query: string) => Promise<Place[]>;
}

export const SEARCH_DEBOUNCE_MS = 300;
const MAX_QUERY_CHARS = 80;

function resultsMessage(count: number, query: string): string {
  if (count === 0) return `No places match “${query}”. Try a nearby city or check the spelling.`;
  return `${count} ${count === 1 ? 'place' : 'places'} found. Use the arrow keys to choose.`;
}

/**
 * An accessible place search: a WAI-ARIA combobox with a listbox popup. Typing searches
 * after a short pause (stale answers are ignored), arrow keys move through results,
 * Enter picks one and Escape closes the list. A polite live region reports what happened.
 */
class PlaceSearch {
  readonly element: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly list: HTMLUListElement;
  private readonly status: HTMLElement;
  private readonly listId: string;
  private readonly search: (query: string) => Promise<Place[]>;
  private results: Place[] = [];
  private active = -1;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private latestRequest = 0;

  constructor(private readonly options: PlaceSearchOptions) {
    this.listId = `${options.id}-results`;
    this.search = options.search ?? searchPlaces;
    const statusId = `${options.id}-status`;
    this.input = el('input', {
      className: 'search__input',
      attrs: {
        id: options.id,
        type: 'search',
        role: 'combobox',
        autocomplete: 'off',
        spellcheck: 'false',
        'aria-autocomplete': 'list',
        'aria-expanded': 'false',
        'aria-controls': this.listId,
        'aria-describedby': statusId,
        placeholder: options.placeholder,
        maxlength: MAX_QUERY_CHARS,
        enterkeyhint: 'search',
      },
    });
    this.list = el('ul', {
      className: 'search__results',
      attrs: { id: this.listId, role: 'listbox', hidden: true },
    });
    this.status = el('p', {
      className: 'visually-hidden',
      attrs: { id: statusId, 'aria-live': 'polite' },
    });
    this.input.addEventListener('input', () => this.searchSoon());
    this.input.addEventListener('keydown', (event) => this.onKeydown(event));
    this.input.addEventListener('blur', () => this.close());
    this.element = el(
      'div',
      { className: 'search' },
      el('label', { className: 'search__label', text: options.label, attrs: { for: options.id } }),
      this.input,
      this.list,
      this.status,
    );
  }

  private get isOpen(): boolean {
    return !this.list.hidden && this.results.length > 0;
  }

  private searchSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.runSearch(this.input.value), SEARCH_DEBOUNCE_MS);
  }

  private async runSearch(raw: string): Promise<void> {
    const query = normalizeQuery(raw);
    const request = ++this.latestRequest;
    if (!query) {
      this.results = [];
      this.close();
      return;
    }
    try {
      const places = await this.search(query);
      if (request === this.latestRequest) this.show(places, query);
    } catch {
      if (request !== this.latestRequest) return;
      this.close();
      this.status.textContent =
        'Place search is not responding. Check your connection and try again.';
    }
  }

  private option(place: Place, index: number): HTMLLIElement {
    return el(
      'li',
      {
        className: 'search__option',
        attrs: { id: `${this.listId}-${index}`, role: 'option', 'aria-selected': 'false' },
        on: {
          // pointerdown keeps focus in the input; click completes the choice.
          pointerdown: (event) => event.preventDefault(),
          click: () => this.choose(index),
        },
      },
      el('span', { className: 'search__name', text: place.name }),
      el('span', {
        className: 'search__where',
        text: [place.region, place.country].filter(Boolean).join(', '),
      }),
    );
  }

  private show(places: Place[], query: string): void {
    this.results = places;
    this.active = -1;
    replaceChildren(this.list, ...places.map((place, i) => this.option(place, i)));
    this.list.hidden = places.length === 0;
    this.input.setAttribute('aria-expanded', String(places.length > 0));
    this.status.textContent = resultsMessage(places.length, query);
  }

  private highlight(index: number): void {
    this.active = index;
    [...this.list.children].forEach((option, i) =>
      option.setAttribute('aria-selected', String(i === index)),
    );
    this.input.setAttribute('aria-activedescendant', `${this.listId}-${index}`);
    this.list.children[index]?.scrollIntoView?.({ block: 'nearest' });
  }

  private choose(index: number): void {
    const place = this.results[index];
    if (!place) return;
    this.input.value = '';
    this.close();
    this.status.textContent = `Selected ${describePlace(place)}.`;
    this.options.onSelect(place);
  }

  private close(): void {
    this.list.hidden = true;
    this.active = -1;
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
  }

  private onKeydown(event: KeyboardEvent): void {
    const count = this.results.length;
    if (event.key === 'Escape') {
      this.close();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.isOpen) this.choose(Math.max(0, this.active));
      else void this.runSearch(this.input.value);
      return;
    }
    if (!this.isOpen || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    event.preventDefault();
    const down = event.key === 'ArrowDown';
    // From no highlight, Down goes to the first result and Up to the last; both wrap around.
    const next =
      this.active < 0 ? (down ? 0 : count - 1) : (this.active + (down ? 1 : -1) + count) % count;
    this.highlight(next);
  }
}

export function createPlaceSearch(options: PlaceSearchOptions): HTMLElement {
  return new PlaceSearch(options).element;
}
