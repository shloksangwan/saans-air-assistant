import { createActions } from './actions.js';
import { BriefingScheduler } from './assistant.js';
import { connectDerivedState } from './derived.js';
import { createInitialState } from './state.js';
import { Store } from './store.js';
import { mountViews } from './views.js';

/**
 * Composition root. Data flows one way: actions write the store, derived listeners turn
 * air data into insights and a plan, and each view re-renders when its slice changes.
 */
export function startApp(): void {
  const store = new Store(createInitialState());
  const actions = createActions(store);
  connectDerivedState(store, new BriefingScheduler(store));
  mountViews(store, actions);

  const { home, other } = store.get();
  if (home.place) void actions.loadHome(home.place);
  if (other.place) void actions.loadOther(other.place);
}
