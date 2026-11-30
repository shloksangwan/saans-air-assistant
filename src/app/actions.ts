import type { ScaleId } from '../../shared/assistant.js';
import type { Household } from '../../shared/household.js';
import { formatCoordinates } from '../domain/format.js';
import type { Coordinates, Place } from '../domain/types.js';
import { GeolocationError, currentPosition } from '../services/geolocation.js';
import { DataError, getAirData } from '../services/openMeteo.js';
import { saveStored } from '../services/storage.js';
import { announce } from '../ui/dom.js';
import { STORAGE_KEYS, emptySlot, type AirSlot, type AppState, type SlotKey } from './state.js';
import type { Store } from './store.js';

/** Everything the user can do that changes state. Views call these; nothing else writes state. */
export interface AppActions {
  loadHome: (place: Place, options?: { refresh?: boolean }) => Promise<void>;
  loadOther: (place: Place) => Promise<void>;
  pickOnMap: (coordinates: Coordinates) => void;
  /** Asks the browser for the user's position, then loads the air there. */
  locateMe: () => Promise<void>;
  refresh: () => void;
  setScale: (scale: ScaleId) => void;
  setHousehold: (household: Household) => void;
}

const SLOT_STORAGE_KEY: Readonly<Record<SlotKey, string>> = {
  home: STORAGE_KEYS.place,
  other: STORAGE_KEYS.compare,
};

const OFFLINE_MESSAGE =
  'The air-quality service did not answer. Check your connection and try again.';

/** A message the user can act on; unexpected errors get a generic one. */
export function errorMessage(error: unknown): string {
  return error instanceof DataError || error instanceof GeolocationError
    ? error.message
    : OFFLINE_MESSAGE;
}

/** A place for coordinates that have no name: the user's position or a map click. */
export function placeAt(coordinates: Coordinates, source: 'geolocation' | 'map'): Place {
  const label = formatCoordinates(coordinates);
  return source === 'geolocation'
    ? { name: 'Your location', region: label, ...coordinates, source }
    : { name: label, region: 'Pinned on the map', ...coordinates, source };
}

function setSlot(store: Store<AppState>, slot: SlotKey, value: AirSlot): void {
  store.update(slot === 'home' ? { home: value } : { other: value });
}

export function createActions(store: Store<AppState>): AppActions {
  // Only the newest request for a slot may write it, so a slow old response never wins.
  const latest: Record<SlotKey, number> = { home: 0, other: 0 };

  async function load(slot: SlotKey, place: Place, refresh = false): Promise<void> {
    const request = ++latest[slot];
    setSlot(store, slot, { ...emptySlot(place), status: 'loading' });
    saveStored(SLOT_STORAGE_KEY[slot], place);
    try {
      const data = await getAirData(place, { refresh });
      if (request === latest[slot])
        setSlot(store, slot, { status: 'ready', place, data, error: null });
    } catch (error) {
      if (request !== latest[slot]) return;
      const message = errorMessage(error);
      setSlot(store, slot, { status: 'error', place, data: null, error: message });
      if (slot === 'home') announce(message);
    }
  }

  async function locateMe(): Promise<void> {
    try {
      void load('home', placeAt(await currentPosition(), 'geolocation'));
    } catch (error) {
      const message = errorMessage(error);
      // Keep showing the current place if there is one; only report the problem.
      store.update((state) => ({
        home: {
          ...state.home,
          status: state.home.data ? state.home.status : 'error',
          error: message,
        },
      }));
      announce(message);
    }
  }

  return {
    loadHome: (place, options) => load('home', place, options?.refresh ?? false),
    loadOther: (place) => load('other', place),
    pickOnMap: (coordinates) => void load('home', placeAt(coordinates, 'map')),
    locateMe,
    refresh: () => {
      const { place } = store.get().home;
      if (place) void load('home', place, true);
    },
    setScale: (scale) => {
      saveStored(STORAGE_KEYS.scale, scale);
      store.update({ scale });
    },
    setHousehold: (household) => {
      saveStored(STORAGE_KEYS.household, household);
      store.update({ household });
    },
  };
}
