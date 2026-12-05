import { isSpectatorPath } from './bootstrap';

// A shared link can be the first launch on a scorer's device. Defer private
// storage maintenance and offline precaching until they actually enter the app.
const deferred = new Set();

export function onAccountEntry(task) {
  if (isSpectatorPath(globalThis.location?.pathname)) deferred.add(task);
  else task();
}

export const hasDeferredStartup = () => deferred.size > 0;

export function finishAccountStartup() {
  for (const task of deferred) {
    deferred.delete(task);
    task();
  }
}
