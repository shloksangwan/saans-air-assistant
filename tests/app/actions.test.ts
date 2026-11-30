// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AirData, Place } from '../../src/domain/types.js';
import type * as GeolocationService from '../../src/services/geolocation.js';
import type * as OpenMeteo from '../../src/services/openMeteo.js';

const getAirData = vi.fn<(place: Place, options?: { refresh?: boolean }) => Promise<AirData>>();
const currentPosition = vi.fn();

vi.mock('../../src/services/openMeteo.js', async (importOriginal) => ({
  ...(await importOriginal<typeof OpenMeteo>()),
  getAirData: (place: Place, options?: { refresh?: boolean }) => getAirData(place, options),
}));
vi.mock('../../src/services/geolocation.js', async (importOriginal) => ({
  ...(await importOriginal<typeof GeolocationService>()),
  currentPosition: () => currentPosition(),
}));

const { createActions, errorMessage, placeAt } = await import('../../src/app/actions.js');
const { createInitialState } = await import('../../src/app/state.js');
const { Store } = await import('../../src/app/store.js');
const { DataError } = await import('../../src/services/openMeteo.js');
const { GeolocationError } = await import('../../src/services/geolocation.js');
const { syntheticAirData } = await import('../helpers.js');

const pune: Place = { name: 'Pune', latitude: 18.52, longitude: 73.86, source: 'search' };
const delhi: Place = { name: 'Delhi', latitude: 28.61, longitude: 77.21, source: 'search' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

function setup() {
  const store = new Store(createInitialState());
  return { store, actions: createActions(store) };
}

beforeEach(() => {
  getAirData.mockReset();
  currentPosition.mockReset();
});
afterEach(() => window.localStorage.clear());

describe('placeAt', () => {
  it('names a geolocated spot and keeps its coordinates as the region', () => {
    expect(placeAt({ latitude: 28.61, longitude: 77.21 }, 'geolocation')).toMatchObject({
      name: 'Your location',
      region: '28.61°N, 77.21°E',
      source: 'geolocation',
    });
  });

  it('labels a map click by its coordinates', () => {
    expect(placeAt({ latitude: -33.87, longitude: -70.6 }, 'map')).toMatchObject({
      name: '33.87°S, 70.60°W',
      region: 'Pinned on the map',
    });
  });
});

describe('errorMessage', () => {
  it('passes through messages written for users and hides the rest', () => {
    expect(errorMessage(new DataError('No data here.'))).toBe('No data here.');
    expect(errorMessage(new GeolocationError('Permission declined.'))).toBe('Permission declined.');
    expect(errorMessage(new TypeError('fetch failed'))).toMatch(/did not answer/);
  });
});

describe('createActions', () => {
  it('moves a slot through loading to ready and saves the place', async () => {
    const { store, actions } = setup();
    const data = syntheticAirData();
    getAirData.mockResolvedValue(data);
    const loading = actions.loadHome(pune);
    expect(store.get().home).toMatchObject({ status: 'loading', place: pune });
    await loading;
    expect(store.get().home).toMatchObject({ status: 'ready', data });
    expect(JSON.parse(window.localStorage.getItem('saans:place') ?? 'null')).toMatchObject({
      name: 'Pune',
    });
  });

  it('ignores a slow answer for a place the user has already left', async () => {
    const { store, actions } = setup();
    const slow = deferred<AirData>();
    const fresh = syntheticAirData({ pm25: 20 });
    getAirData.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(fresh);
    const first = actions.loadHome(delhi);
    await actions.loadHome(pune);
    slow.resolve(syntheticAirData({ pm25: 300 }));
    await first;
    expect(store.get().home.place).toEqual(pune);
    expect(store.get().home.data).toBe(fresh);
  });

  it('reports a failed load in the slot without throwing', async () => {
    const { store, actions } = setup();
    getAirData.mockRejectedValue(new DataError('No particulate data is available for this spot.'));
    await actions.loadOther(pune);
    expect(store.get().other).toMatchObject({
      status: 'error',
      error: 'No particulate data is available for this spot.',
    });
  });

  it('refreshes the current place, bypassing the cache', async () => {
    const { actions } = setup();
    getAirData.mockResolvedValue(syntheticAirData());
    actions.refresh();
    await Promise.resolve();
    expect(getAirData).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Delhi' }), {
      refresh: true,
    });
  });

  it('keeps the current reading when geolocation is declined', async () => {
    const { store, actions } = setup();
    getAirData.mockResolvedValue(syntheticAirData());
    await actions.loadHome(pune);
    currentPosition.mockRejectedValue(new GeolocationError('Location permission was declined.'));
    await actions.locateMe();
    expect(store.get().home).toMatchObject({
      status: 'ready',
      error: 'Location permission was declined.',
    });
  });

  it('saves scale and household choices', () => {
    const { store, actions } = setup();
    actions.setScale('us');
    actions.setHousehold({ ...store.get().household, children: 3 });
    expect(store.get().scale).toBe('us');
    expect(store.get().household.children).toBe(3);
    expect(window.localStorage.getItem('saans:scale')).toBe('"us"');
  });
});
