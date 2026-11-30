import { buildCommunityAdvisory } from '../domain/advisory.js';
import { atmosphereFor } from '../domain/atmosphere.js';
import type { Insights } from '../domain/insights.js';
import type { Place } from '../domain/types.js';
import { describePlace } from '../services/geocoding.js';
import { applyAtmosphere } from '../ui/atmosphere/applyAtmosphere.js';
import { ParticleField } from '../ui/atmosphere/particles.js';
import { createSkyline } from '../ui/atmosphere/skyline.js';
import { renderAdvisory } from '../ui/components/advisory.js';
import { renderAirDetails } from '../ui/components/airDetails.js';
import { createAskBox } from '../ui/components/askBox.js';
import { createCompare, type CompareSide } from '../ui/components/compare.js';
import { renderForecast } from '../ui/components/forecastChart.js';
import { createHouseholdForm } from '../ui/components/householdForm.js';
import { createMapView, type MapMarker } from '../ui/components/mapView.js';
import { createPlaceSearch } from '../ui/components/placeSearch.js';
import { renderPlan } from '../ui/components/planView.js';
import { renderReading, type ReadingProps } from '../ui/components/reading.js';
import { announce, byId, prefersReducedMotion } from '../ui/dom.js';
import type { AppActions } from './actions.js';
import { answerQuestion } from './assistant.js';
import type { AirSlot, AppState } from './state.js';
import type { Store } from './store.js';

type AppStore = Store<AppState>;

/** How often "fetched n min ago" is refreshed, without refetching. */
const AGE_REFRESH_MS = 60_000;
const PENDING_MARKER_COLOR = '#888888';

export function readingProps(
  home: AirSlot,
  insights: Insights | null,
  scale: AppState['scale'],
): ReadingProps {
  return {
    status: home.status,
    place: home.place,
    insights,
    scale,
    error: home.error,
    fetchedAt: home.data?.fetchedAt ?? null,
  };
}

export function markerFor(place: Place | null, insights: Insights | null): MapMarker | null {
  if (!place) return null;
  const reading = insights?.reading;
  return {
    place,
    color: reading?.category.color ?? PENDING_MARKER_COLOR,
    label: `${place.name}: ${reading ? `${reading.aqi} ${reading.category.label}` : 'loading'}`,
  };
}

function sideOf(slot: AirSlot, insights: Insights | null): CompareSide {
  return { place: slot.place, insights, status: slot.status, error: slot.error };
}

/** The sky, haze, particles and page title follow the air; screen readers hear the reading. */
function mountAtmosphere(store: AppStore): void {
  byId('sky').appendChild(createSkyline());
  const particles = new ParticleField(
    byId<HTMLCanvasElement>('sky-particles'),
    prefersReducedMotion,
  );
  store.select(
    (state) => [state.insights] as const,
    (insights) => {
      if (!insights) return;
      const atmosphere = atmosphereFor(insights.reading.category.level, insights.severity);
      applyAtmosphere(document.body, atmosphere);
      particles.update({
        density: atmosphere.particleDensity,
        speed: atmosphere.particleSpeed,
        color: atmosphere.palette.particle,
      });
      const place = store.get().home.place;
      const { aqi, category } = insights.reading;
      document.title = `${aqi} ${category.label} in ${place?.name ?? 'your city'} · Saans`;
      announce(
        `Air quality in ${place ? describePlace(place) : 'your city'}: ${aqi}, ${category.label}.`,
      );
    },
  );
}

function mountReading(store: AppStore, actions: AppActions): void {
  const root = byId('reading');
  const callbacks = { onScaleChange: actions.setScale, onRefresh: actions.refresh };
  const render = (home: AirSlot, insights: Insights | null, scale: AppState['scale']) =>
    renderReading(root, readingProps(home, insights, scale), callbacks);
  store.select((state) => [state.home, state.insights, state.scale] as const, render);
  setInterval(() => {
    const { home, insights, scale } = store.get();
    const visible = document.visibilityState === 'visible';
    // Never re-render under the user's focus (for example on the scale switch).
    const focusedInside = root.contains(document.activeElement);
    if (home.status === 'ready' && visible && !focusedInside) render(home, insights, scale);
  }, AGE_REFRESH_MS);
}

function mountLocationControls(actions: AppActions): void {
  const search = createPlaceSearch({
    id: 'place-search',
    label: 'Search for a city',
    placeholder: 'Delhi, Lahore, Beijing…',
    onSelect: (place) => void actions.loadHome(place),
  });
  byId('search-slot').appendChild(search);

  const locate = byId<HTMLButtonElement>('locate-me');
  locate.addEventListener('click', async () => {
    locate.disabled = true;
    locate.textContent = 'Finding you…';
    await actions.locateMe();
    locate.disabled = false;
    locate.textContent = 'Use my location';
  });
}

function mountPlanSection(store: AppStore, actions: AppActions): void {
  byId('household-slot').appendChild(
    createHouseholdForm(store.get().household, actions.setHousehold),
  );
  const root = byId('plan-root');
  store.select(
    (state) => [state.plan, state.briefing, state.briefingStatus, state.briefingModel] as const,
    (plan, briefing, briefingStatus, model) =>
      renderPlan(root, { plan, briefing, briefingStatus, model }),
  );
}

function mountAirSections(store: AppStore, actions: AppActions): void {
  const airRoot = byId('air-root');
  const forecastRoot = byId('forecast-root');
  store.select(
    (state) => [state.insights] as const,
    (insights) => {
      renderAirDetails(airRoot, insights);
      renderForecast(forecastRoot, insights);
    },
  );

  const map = createMapView(byId('map-root'), actions.pickOnMap);
  store.select(
    (state) => [state.home.place, state.insights, state.other.place, state.otherInsights] as const,
    (homePlace, insights, otherPlace, otherInsights) =>
      map.update(
        [markerFor(homePlace, insights), markerFor(otherPlace, otherInsights)].filter(
          (marker): marker is MapMarker => marker !== null,
        ),
      ),
  );
}

function mountCompare(store: AppStore, actions: AppActions): void {
  const picker = createPlaceSearch({
    id: 'compare-search',
    label: 'Compare with any city',
    placeholder: 'Search a city',
    onSelect: (place) => void actions.loadOther(place),
  });
  const compare = createCompare(
    byId('compare-root'),
    picker,
    (place) => void actions.loadOther(place),
  );
  store.select(
    (state) => [state.home, state.insights, state.other, state.otherInsights] as const,
    (home, insights, other, otherInsights) =>
      compare.render(sideOf(home, insights), sideOf(other, otherInsights)),
  );
}

function mountCommunity(store: AppStore): void {
  byId('ask-root').appendChild(createAskBox((question) => answerQuestion(store.get(), question)));
  const advisoryRoot = byId('advisory-root');
  store.select(
    (state) => [state.insights, state.home.place] as const,
    (insights, place) =>
      renderAdvisory(
        advisoryRoot,
        insights && place ? buildCommunityAdvisory(insights, place.name) : null,
      ),
  );
}

/** Mounts every view. Each re-renders only when the slice of state it reads changes. */
export function mountViews(store: AppStore, actions: AppActions): void {
  mountAtmosphere(store);
  mountReading(store, actions);
  mountLocationControls(actions);
  mountPlanSection(store, actions);
  mountAirSections(store, actions);
  mountCompare(store, actions);
  mountCommunity(store);
}
