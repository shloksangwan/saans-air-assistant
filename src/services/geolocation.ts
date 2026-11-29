import type { Coordinates } from '../domain/types.js';

export class GeolocationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeolocationError';
  }
}

const UNAVAILABLE = 'Your device could not find its location. Search for your city instead.';
const MESSAGES: Record<number, string> = {
  1: 'Location permission was declined. Search for your city instead.',
  2: UNAVAILABLE,
  3: 'Finding your location took too long. Try again, or search for your city.',
};

/** Asks the browser for the user's position. Only called after the user presses the button. */
export function currentPosition(timeoutMs = 10_000): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(
        new GeolocationError(
          'This browser cannot share its location. Search for your city instead.',
        ),
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => reject(new GeolocationError(MESSAGES[error.code] ?? UNAVAILABLE)),
      // City-level accuracy is enough for a ~10 km air-quality grid, and kinder to privacy.
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10 * 60 * 1000 },
    );
  });
}
