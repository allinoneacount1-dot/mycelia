import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  inferOpeningGround,
  isValidLatitude,
  isValidLongitude,
  type GeoPoint,
} from '../lib/geo';

/**
 * The active ground.
 *
 * State lives in the URL first, so a reading is shareable and survives a
 * reload: `/?lat=51.4&lon=-0.3&name=Kew`. localStorage remembers the last
 * ground for a return visit. When neither exists, the opening location is
 * inferred from the browser's time zone with no network call and no permission
 * prompt — and the interface says that is where it came from.
 */

interface LocationContextValue {
  ground: GeoPoint;
  setGround: (next: GeoPoint) => void;
  /** True until a person has actually chosen a location themselves. */
  isDefault: boolean;
}

const LocationContext = createContext<LocationContextValue | null>(null);
const STORAGE_KEY = 'mycelia:ground';

function readUrl(): GeoPoint | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const latitude = Number(params.get('lat'));
    const longitude = Number(params.get('lon'));
    if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) return null;
    return {
      latitude,
      longitude,
      label: params.get('name'),
      detail: params.get('region'),
      origin: 'url',
    };
  } catch {
    return null;
  }
}

function readStorage(): GeoPoint | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeoPoint;
    if (!isValidLatitude(parsed?.latitude) || !isValidLongitude(parsed?.longitude)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function LocationProvider({ children }: { children: ReactNode }) {
  const initial = useRef<{ point: GeoPoint; chosen: boolean }>(undefined as never);
  if (initial.current === undefined) {
    const fromUrl = readUrl();
    const fromStorage = fromUrl ? null : readStorage();
    initial.current = {
      point: fromUrl ?? fromStorage ?? inferOpeningGround(),
      chosen: Boolean(fromUrl ?? fromStorage),
    };
  }

  const [ground, setGroundState] = useState<GeoPoint>(initial.current.point);
  const [isDefault, setIsDefault] = useState(!initial.current.chosen);

  const setGround = useCallback((next: GeoPoint) => {
    setGroundState(next);
    setIsDefault(false);
  }, []);

  // Mirror the ground into the URL without adding a history entry per change —
  // the back button should undo navigation, not location tweaks.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      params.set('lat', String(ground.latitude));
      params.set('lon', String(ground.longitude));
      if (ground.label) params.set('name', ground.label);
      else params.delete('name');
      if (ground.detail) params.set('region', ground.detail);
      else params.delete('region');
      const next = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', next);
    } catch {
      /* URL mirroring is a convenience, never a requirement */
    }

    if (isDefault) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ground));
    } catch {
      /* storage unavailable; the ground still applies for this visit */
    }
  }, [ground, isDefault]);

  const value = useMemo<LocationContextValue>(
    () => ({ ground, setGround, isDefault }),
    [ground, setGround, isDefault],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useGround(): LocationContextValue {
  const context = useContext(LocationContext);
  if (!context) throw new Error('useGround must be used inside <LocationProvider>');
  return context;
}
