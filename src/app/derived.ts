import type { ScaleId } from '../../shared/assistant.js';
import type { Household } from '../../shared/household.js';
import { deriveInsights, type Insights } from '../domain/insights.js';
import { buildPlan } from '../domain/recommendations/engine.js';
import type { Plan } from '../domain/recommendations/types.js';
import type { AirData, Place } from '../domain/types.js';
import type { BriefingScheduler } from './assistant.js';
import type { AppState } from './state.js';
import type { Store } from './store.js';

const NOT_ENOUGH_DATA = 'There is not enough recent data for this spot. Try a nearby city.';

export function planFor(
  place: Place | null,
  insights: Insights | null,
  household: Household,
): Plan | null {
  if (!place || !insights) return null;
  return buildPlan(insights, household, {
    name: place.name,
    ...(place.countryCode ? { countryCode: place.countryCode } : {}),
  });
}

function updateHomeInsights(store: Store<AppState>, data: AirData | null, scale: ScaleId): void {
  const insights = data ? deriveInsights(data, scale) : null;
  if (data && !insights) {
    store.update((state) => ({ home: { ...state.home, status: 'error', error: NOT_ENOUGH_DATA } }));
  }
  store.update({ insights });
}

/**
 * Keeps computed state in step with its inputs: air data and scale → insights,
 * insights and household → plan → a fresh briefing request.
 */
export function connectDerivedState(store: Store<AppState>, briefing: BriefingScheduler): void {
  store.select(
    (state) => [state.home.data, state.scale] as const,
    (data, scale) => updateHomeInsights(store, data, scale),
  );
  store.select(
    (state) => [state.other.data, state.scale] as const,
    (data, scale) => store.update({ otherInsights: data ? deriveInsights(data, scale) : null }),
  );
  store.select(
    (state) => [state.insights, state.household] as const,
    (insights, household) => {
      const plan = planFor(store.get().home.place, insights, household);
      store.update({ plan, briefing: null, briefingStatus: plan ? 'loading' : 'idle' });
      briefing.schedule();
    },
  );
}
