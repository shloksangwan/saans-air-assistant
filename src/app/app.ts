import type { AssistantBriefing, ScaleId } from '../../shared/assistant.js';
import { sanitizeHousehold, type Household } from '../../shared/household.js';
import { buildCommunityAdvisory } from '../domain/advisory.js';
import { toAssistantContext } from '../domain/assistant/context.js';
import { answerLocally } from '../domain/assistant/localAnswer.js';
import { atmosphereFor } from '../domain/atmosphere.js';
import { deriveInsights, type Insights } from '../domain/insights.js';
import { buildPlan } from '../domain/recommendations/engine.js';
import type { Plan } from '../domain/recommendations/types.js';
import type { AirData, Coordinates, Place } from '../domain/types.js';
import { askAssistant, requestBriefing } from '../services/assistantClient.js';
import { describePlace, shortPlaceName } from '../services/geocoding.js';
import { GeolocationError, currentPosition } from '../services/geolocation.js';
import { isAbortError } from '../services/http.js';
import { DataError, getAirData, isValidCoordinates } from '../services/openMeteo.js';
import { loadStored, saveStored } from '../services/storage.js';
import { applyAtmosphere } from '../ui/atmosphere/applyAtmosphere.js';
import { ParticleField } from '../ui/atmosphere/particles.js';
import { createSkyline } from '../ui/atmosphere/skyline.js';
import { renderAdvisory } from '../ui/components/advisory.js';
import { renderAirDetails } from '../ui/components/airDetails.js';
import { createAskBox } from '../ui/components/askBox.js';
import {
  DEFAULT_COMPARE_PLACE,
  createCompare,
  type CompareSide,
} from '../ui/components/compare.js';
import { renderForecast } from '../ui/components/forecastChart.js';
import { createHouseholdForm } from '../ui/components/householdForm.js';
import { createMapView } from '../ui/components/mapView.js';
import { createPlaceSearch } from '../ui/components/placeSearch.js';
import { renderPlan, type BriefingStatus } from '../ui/components/planView.js';
import { renderReading, type LoadStatus } from '../ui/components/reading.js';
import { announce, byId, prefersReducedMotion } from '../ui/dom.js';
import { Store } from './store.js';

interface AirSlot {
  status: LoadStatus;
  place: Place | null;
  data: AirData | null;
  error: string | null;
}

interface AppState {
  scale: ScaleId;
  household: Household;
  home: AirSlot;
  other: AirSlot;
  insights: Insights | null;
  otherInsights: Insights | null;
  plan: Plan | null;
  briefing: AssistantBriefing | null;
  briefingStatus: BriefingStatus;
  briefingModel: string | null;
}

const DEFAULT_PLACE: Place = {
  name: 'New Delhi',
  region: 'Delhi',
  country: 'India',
  countryCode: 'IN',
  latitude: 28.6139,
  longitude: 77.209,
  source: 'preset',
};

const emptySlot = (place: Place | null): AirSlot => ({
  status: 'idle',
  place,
  data: null,
  error: null,
});

function sanitizePlace(raw: unknown): Place | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { name, latitude, longitude, region, country, countryCode } = raw as Record<
    string,
    unknown
  >;
  if (typeof name !== 'string' || typeof latitude !== 'number' || typeof longitude !== 'number')
    return null;
  if (!isValidCoordinates({ latitude, longitude })) return null;
  const optional = (value: unknown) =>
    typeof value === 'string' && value.length <= 80 ? value : undefined;
  return {
    name: name.slice(0, 80),
    latitude,
    longitude,
    source: 'preset',
    ...(optional(region) ? { region: optional(region) } : {}),
    ...(optional(country) ? { country: optional(country) } : {}),
    ...(optional(countryCode) ? { countryCode: optional(countryCode) } : {}),
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof DataError || error instanceof GeolocationError) return error.message;
  return 'The air-quality service did not answer. Check your connection and try again.';
}

function coordinateLabel({ latitude, longitude }: Coordinates): string {
  const lat = `${Math.abs(latitude).toFixed(2)}°${latitude >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(longitude).toFixed(2)}°${longitude >= 0 ? 'E' : 'W'}`;
  return `${lat}, ${lon}`;
}

/** Wires state, data and views together. */
export function startApp(): void {
  const storedPlace = loadStored('place', sanitizePlace);
  const storedHousehold = loadStored('household', sanitizeHousehold);
  const storedScale = loadStored('scale', (raw) => (raw === 'us' || raw === 'in' ? raw : null));
  const initialPlace = storedPlace ?? DEFAULT_PLACE;

  const store = new Store<AppState>({
    scale: storedScale ?? (initialPlace.countryCode === 'IN' ? 'in' : 'us'),
    household: storedHousehold ?? sanitizeHousehold(null),
    home: emptySlot(initialPlace),
    other: emptySlot(loadStored('compare', sanitizePlace) ?? DEFAULT_COMPARE_PLACE),
    insights: null,
    otherInsights: null,
    plan: null,
    briefing: null,
    briefingStatus: 'idle',
    briefingModel: null,
  });

  // ---- Data loading -------------------------------------------------------
  let homeRequest = 0;
  let otherRequest = 0;
  let briefingTimer: ReturnType<typeof setTimeout> | undefined;
  let briefingAbort: AbortController | null = null;

  async function loadHome(place: Place, refresh = false): Promise<void> {
    const request = ++homeRequest;
    store.update({ home: { ...emptySlot(place), status: 'loading' } });
    saveStored('place', place);
    try {
      const data = await getAirData(place, { refresh });
      if (request !== homeRequest) return;
      store.update({ home: { status: 'ready', place, data, error: null } });
    } catch (error) {
      if (request !== homeRequest) return;
      store.update({ home: { status: 'error', place, data: null, error: errorMessage(error) } });
      announce(errorMessage(error));
    }
  }

  async function loadOther(place: Place): Promise<void> {
    const request = ++otherRequest;
    store.update({ other: { ...emptySlot(place), status: 'loading' } });
    saveStored('compare', place);
    try {
      const data = await getAirData(place);
      if (request === otherRequest)
        store.update({ other: { status: 'ready', place, data, error: null } });
    } catch (error) {
      if (request === otherRequest)
        store.update({ other: { status: 'error', place, data: null, error: errorMessage(error) } });
    }
  }

  function pickCoordinates(coordinates: Coordinates, source: Place['source']): void {
    void loadHome({
      name: source === 'geolocation' ? 'Your location' : coordinateLabel(coordinates),
      region: source === 'geolocation' ? coordinateLabel(coordinates) : 'Pinned on the map',
      ...coordinates,
      source,
    });
  }

  // ---- Derived state: insights → plan → briefing ---------------------------
  store.select(
    (s) => [s.home.data, s.scale] as const,
    (data, scale) => {
      const insights = data ? deriveInsights(data, scale) : null;
      if (data && !insights) {
        store.update((s) => ({
          home: {
            ...s.home,
            status: 'error',
            error: 'There is not enough recent data for this spot. Try a nearby city.',
          },
        }));
      }
      store.update({ insights });
    },
  );
  store.select(
    (s) => [s.other.data, s.scale] as const,
    (data, scale) => store.update({ otherInsights: data ? deriveInsights(data, scale) : null }),
  );
  store.select(
    (s) => [s.insights, s.household] as const,
    (insights, household) => {
      const place = store.get().home.place;
      const plan =
        insights && place
          ? buildPlan(insights, household, {
              name: place.name,
              ...(place.countryCode ? { countryCode: place.countryCode } : {}),
            })
          : null;
      store.update({ plan, briefing: null, briefingStatus: plan ? 'loading' : 'idle' });
      scheduleBriefing();
    },
  );

  function scheduleBriefing(): void {
    clearTimeout(briefingTimer);
    briefingAbort?.abort();
    // Wait for the household form to settle before spending a model call.
    briefingTimer = setTimeout(() => void fetchBriefing(), 900);
  }

  async function fetchBriefing(): Promise<void> {
    const { insights, plan, household, home } = store.get();
    if (!insights || !plan || !home.place) return;
    briefingAbort = new AbortController();
    try {
      const context = toAssistantContext(insights, plan, household, shortPlaceName(home.place));
      const result = await requestBriefing(context, briefingAbort.signal);
      if (store.get().plan !== plan) return;
      store.update(
        result
          ? { briefing: result.briefing, briefingModel: result.model, briefingStatus: 'ready' }
          : { briefing: null, briefingStatus: 'unavailable' },
      );
    } catch (error) {
      if (!isAbortError(error)) store.update({ briefingStatus: 'unavailable' });
    }
  }

  async function answer(question: string) {
    const { insights, plan, household, home } = store.get();
    if (!insights || !plan || !home.place) {
      return { text: 'Choose a place first, so the answer can use its air.', source: '' };
    }
    const context = toAssistantContext(insights, plan, household, shortPlaceName(home.place));
    const remote = await askAssistant(context, question);
    if (remote)
      return {
        text: remote.answer,
        source: `Answered by Gemini (${remote.model}) from today’s data.`,
      };
    return {
      text: answerLocally(question, insights, plan, household).text,
      source: 'Answered by Saans’s rule engine from today’s data.',
    };
  }

  // ---- Views ---------------------------------------------------------------
  const body = document.body;
  const sky = byId('sky');
  sky.appendChild(createSkyline());
  const particles = new ParticleField(
    byId<HTMLCanvasElement>('sky-particles'),
    prefersReducedMotion,
  );

  const homeSearch = createPlaceSearch({
    id: 'place-search',
    label: 'Search for a city',
    placeholder: 'Delhi, Lahore, Beijing…',
    onSelect: (place) => void loadHome(place),
  });
  byId('search-slot').appendChild(homeSearch);

  const locate = byId<HTMLButtonElement>('locate-me');
  locate.addEventListener('click', async () => {
    locate.disabled = true;
    locate.textContent = 'Finding you…';
    try {
      pickCoordinates(await currentPosition(), 'geolocation');
    } catch (error) {
      store.update((s) => ({
        home: {
          ...s.home,
          status: s.home.data ? s.home.status : 'error',
          error: errorMessage(error),
        },
      }));
      announce(errorMessage(error));
    } finally {
      locate.disabled = false;
      locate.textContent = 'Use my location';
    }
  });

  const readingRoot = byId('reading');
  const readingCallbacks = {
    onScaleChange: (scale: ScaleId) => {
      saveStored('scale', scale);
      store.update({ scale });
    },
    onRefresh: () => {
      const place = store.get().home.place;
      if (place) void loadHome(place, true);
    },
  };

  store.select(
    (s) => [s.home, s.insights, s.scale] as const,
    (home, insights, scale) => {
      renderReading(
        readingRoot,
        {
          status: home.status,
          place: home.place,
          insights,
          scale,
          error: home.error,
          fetchedAt: home.data?.fetchedAt ?? null,
        },
        readingCallbacks,
      );
      if (insights) {
        const state = atmosphereFor(insights.reading.category.level, insights.severity);
        applyAtmosphere(body, state);
        particles.update({
          density: state.particleDensity,
          speed: state.particleSpeed,
          color: state.palette.particle,
        });
        document.title = `${insights.reading.aqi} ${insights.reading.category.label} in ${home.place?.name ?? 'your city'} · Saans`;
        announce(
          `Air quality in ${home.place ? describePlace(home.place) : 'your city'}: ${insights.reading.aqi}, ${insights.reading.category.label}.`,
        );
      }
    },
  );

  // Keep "fetched n min ago" honest without refetching.
  setInterval(() => {
    const { home, insights, scale } = store.get();
    if (
      home.status === 'ready' &&
      document.visibilityState === 'visible' &&
      !readingRoot.contains(document.activeElement)
    ) {
      renderReading(
        readingRoot,
        {
          status: home.status,
          place: home.place,
          insights,
          scale,
          error: home.error,
          fetchedAt: home.data?.fetchedAt ?? null,
        },
        readingCallbacks,
      );
    }
  }, 60_000);

  const form = createHouseholdForm(store.get().household, (household) => {
    saveStored('household', household);
    store.update({ household });
  });
  byId('household-slot').appendChild(form);

  const planRoot = byId('plan-root');
  store.select(
    (s) => [s.plan, s.briefing, s.briefingStatus, s.briefingModel] as const,
    (plan, briefing, briefingStatus, model) =>
      renderPlan(planRoot, { plan, briefing, briefingStatus, model }),
  );

  const airRoot = byId('air-root');
  store.select(
    (s) => [s.insights] as const,
    (insights) => renderAirDetails(airRoot, insights),
  );

  const forecastRoot = byId('forecast-root');
  store.select(
    (s) => [s.insights] as const,
    (insights) => renderForecast(forecastRoot, insights),
  );

  const map = createMapView(byId('map-root'), (coordinates) => pickCoordinates(coordinates, 'map'));
  store.select(
    (s) => [s.home.place, s.insights, s.other.place, s.otherInsights] as const,
    (homePlace, insights, otherPlace, otherInsights) => {
      const markers = [];
      if (homePlace)
        markers.push({
          place: homePlace,
          color: insights?.reading.category.color ?? '#888888',
          label: `${homePlace.name}: ${insights ? `${insights.reading.aqi} ${insights.reading.category.label}` : 'loading'}`,
        });
      if (otherPlace)
        markers.push({
          place: otherPlace,
          color: otherInsights?.reading.category.color ?? '#888888',
          label: `${otherPlace.name}: ${otherInsights ? `${otherInsights.reading.aqi} ${otherInsights.reading.category.label}` : 'loading'}`,
        });
      map.update(markers);
    },
  );

  const comparePicker = createPlaceSearch({
    id: 'compare-search',
    label: 'Compare with any city',
    placeholder: 'Search a city',
    onSelect: (place) => void loadOther(place),
  });
  const compare = createCompare(
    byId('compare-root'),
    comparePicker,
    (place) => void loadOther(place),
  );
  store.select(
    (s) => [s.home, s.insights, s.other, s.otherInsights] as const,
    (home, insights, other, otherInsights) => {
      const toSide = (slot: AirSlot, slotInsights: Insights | null): CompareSide => ({
        place: slot.place,
        insights: slotInsights,
        status: slot.status,
        error: slot.error,
      });
      compare.render(toSide(home, insights), toSide(other, otherInsights));
    },
  );

  byId('ask-root').appendChild(createAskBox(answer));

  const advisoryRoot = byId('advisory-root');
  store.select(
    (s) => [s.insights, s.home.place] as const,
    (insights, place) =>
      renderAdvisory(
        advisoryRoot,
        insights && place ? buildCommunityAdvisory(insights, place.name) : null,
      ),
  );

  void loadHome(initialPlace);
  void loadOther(store.get().other.place ?? DEFAULT_COMPARE_PLACE);
}
