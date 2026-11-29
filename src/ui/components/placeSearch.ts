import type { Place } from '../../domain/types.js';
import { describePlace, normalizeQuery, searchPlaces } from '../../services/geocoding.js';
import { el, replaceChildren } from '../dom.js';

export interface PlaceSearchOptions {
  id: string;
  label: string;
  placeholder: string;
  onSelect: (place: Place) => void;
}

const DEBOUNCE_MS = 300;

/**
 * An accessible place search (WAI-ARIA combobox with a listbox popup).
 * Arrow keys move through results, Enter picks one, Escape closes the list.
 */
export function createPlaceSearch(options: PlaceSearchOptions): HTMLElement {
  const listId = `${options.id}-results`;
  const statusId = `${options.id}-status`;
  let results: Place[] = [];
  let active = -1;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let requestId = 0;

  const input = el('input', {
    className: 'search__input',
    attrs: {
      id: options.id,
      type: 'search',
      role: 'combobox',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-autocomplete': 'list',
      'aria-expanded': 'false',
      'aria-controls': listId,
      'aria-describedby': statusId,
      placeholder: options.placeholder,
      maxlength: 80,
      enterkeyhint: 'search',
    },
  });
  const list = el('ul', {
    className: 'search__results',
    attrs: { id: listId, role: 'listbox', hidden: true },
  });
  const status = el('p', {
    className: 'visually-hidden',
    attrs: { id: statusId, 'aria-live': 'polite' },
  });

  function close(): void {
    list.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function highlight(index: number): void {
    active = index;
    [...list.children].forEach((option, i) =>
      option.setAttribute('aria-selected', String(i === index)),
    );
    if (index >= 0) input.setAttribute('aria-activedescendant', `${listId}-${index}`);
    else input.removeAttribute('aria-activedescendant');
    list.children[index]?.scrollIntoView({ block: 'nearest' });
  }

  function choose(index: number): void {
    const place = results[index];
    if (!place) return;
    input.value = '';
    close();
    status.textContent = `Selected ${describePlace(place)}.`;
    options.onSelect(place);
  }

  function show(places: Place[], query: string): void {
    results = places;
    replaceChildren(
      list,
      ...places.map((place, i) =>
        el(
          'li',
          {
            className: 'search__option',
            attrs: { id: `${listId}-${i}`, role: 'option', 'aria-selected': 'false' },
            on: {
              // pointerdown keeps focus in the input; click completes the choice.
              pointerdown: (event) => event.preventDefault(),
              click: () => choose(i),
            },
          },
          el('span', { className: 'search__name', text: place.name }),
          el('span', {
            className: 'search__where',
            text: [place.region, place.country].filter(Boolean).join(', '),
          }),
        ),
      ),
    );
    list.hidden = places.length === 0;
    input.setAttribute('aria-expanded', String(places.length > 0));
    active = -1;
    status.textContent =
      places.length === 0
        ? `No places match “${query}”. Try a nearby city or check the spelling.`
        : `${places.length} ${places.length === 1 ? 'place' : 'places'} found. Use the arrow keys to choose.`;
  }

  async function search(raw: string): Promise<void> {
    const query = normalizeQuery(raw);
    const current = ++requestId;
    if (!query) {
      results = [];
      close();
      return;
    }
    try {
      const places = await searchPlaces(query);
      if (current === requestId) show(places, query);
    } catch {
      if (current === requestId) {
        close();
        status.textContent = 'Place search is not responding. Check your connection and try again.';
      }
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => void search(input.value), DEBOUNCE_MS);
  });

  input.addEventListener('keydown', (event) => {
    const open = !list.hidden && results.length > 0;
    if (event.key === 'ArrowDown' && open) {
      event.preventDefault();
      highlight((active + 1) % results.length);
    } else if (event.key === 'ArrowUp' && open) {
      event.preventDefault();
      highlight(active <= 0 ? results.length - 1 : active - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open) choose(active >= 0 ? active : 0);
      else void search(input.value);
    } else if (event.key === 'Escape') {
      close();
    }
  });

  input.addEventListener('blur', () => close());

  return el(
    'div',
    { className: 'search' },
    el('label', { className: 'search__label', text: options.label, attrs: { for: options.id } }),
    input,
    list,
    status,
  );
}
