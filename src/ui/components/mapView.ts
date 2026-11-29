import type * as Leaflet from 'leaflet';
import type { CircleMarker, LeafletMouseEvent, Map as LeafletMap } from 'leaflet';
import type { Coordinates, Place } from '../../domain/types.js';
import { el, replaceChildren } from '../dom.js';

export interface MapMarker {
  place: Place;
  color: string;
  label: string;
}

export interface MapView {
  update: (markers: MapMarker[]) => void;
}

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * Leaflet is ~150 kB, so it loads only when the map scrolls near the viewport.
 * Clicking the map (or the button, for keyboard users) checks the air at that spot.
 */
export function createMapView(
  root: HTMLElement,
  onPick: (coordinates: Coordinates) => void,
): MapView {
  const container = el('div', {
    className: 'map__canvas',
    attrs: { role: 'region', 'aria-label': 'Map. Click a spot to check its air.' },
  });
  const pickCentre = el('button', {
    className: 'button button--quiet',
    text: 'Check the air at the map centre',
    attrs: { type: 'button', disabled: true },
  });
  const status = el('p', {
    className: 'map__status muted',
    text: 'The map loads when you scroll to it.',
  });
  replaceChildren(root, container, el('div', { className: 'map__actions' }, pickCentre, status));

  let ready: { L: typeof Leaflet; map: LeafletMap } | null = null;
  let layers: CircleMarker[] = [];
  let pending: MapMarker[] = [];

  function draw(markers: MapMarker[]): void {
    pending = markers;
    if (!ready) return;
    const { L, map } = ready;
    layers.forEach((layer) => layer.remove());
    layers = markers.map(({ place, color, label }) =>
      L.circleMarker([place.latitude, place.longitude], {
        radius: 11,
        color: '#1b1b1b',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.9,
      })
        .bindTooltip(label)
        .addTo(map),
    );
    const first = markers[0];
    if (first)
      map.setView([first.place.latitude, first.place.longitude], Math.max(map.getZoom(), 9));
  }

  async function load(): Promise<void> {
    status.textContent = 'Loading map…';
    try {
      const [module] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
      const L = module.default ?? module;
      const map = L.map(container, { zoomControl: true, attributionControl: true }).setView(
        [22.5, 79],
        4,
      );
      L.tileLayer(TILE_URL, { maxZoom: 14, attribution: ATTRIBUTION }).addTo(map);
      map.on('click', (event: LeafletMouseEvent) =>
        onPick({ latitude: event.latlng.lat, longitude: event.latlng.lng }),
      );
      pickCentre.disabled = false;
      pickCentre.addEventListener('click', () => {
        const centre = map.getCenter();
        onPick({ latitude: centre.lat, longitude: centre.lng });
      });
      ready = { L, map };
      status.textContent = 'Click anywhere on the map to check the air there.';
      draw(pending);
    } catch {
      status.textContent = 'The map could not load. Search still works.';
    }
  }

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    },
    { rootMargin: '300px' },
  );
  observer.observe(root);

  return { update: draw };
}
