import type { ConcertPreset } from '../types/concert';
import type { VenueDefinition } from '../types/venue';
import {
  createDefaultConcertForVenue,
  validateVenueDefinition,
} from './venueValidator';

const CUSTOM_VENUES_STORAGE_KEY = 'seatview3d.customVenues.v1';

const BUILTIN_VENUE_ORDER = [
  'kspo-dome',
  'gocheok-dome',
  'jamsil-arena',
  'inspire-arena',
  'bluesquare',
  'charlotte',
  'sac-concert-hall',
];

// Auto-discover all venue JSONs dropped into src/data/venues/*.json
const venueModules = import.meta.glob<VenueDefinition>('./venues/*.json', {
  eager: true,
  import: 'default',
});

// Auto-discover all concert preset JSONs dropped into src/data/concerts/*.json
const concertModules = import.meta.glob<ConcertPreset>('./concerts/*.json', {
  eager: true,
  import: 'default',
});

const builtInVenues: VenueDefinition[] = [];
for (const [path, raw] of Object.entries(venueModules)) {
  const check = validateVenueDefinition(raw);
  if (!check.valid) {
    console.warn(`[SEATVIEW 3D] Invalid venue skipped (${path}):`, check.errors);
    continue;
  }
  builtInVenues.push({ ...raw, isCustom: false });
}

builtInVenues.sort((a, b) => {
  const ia = BUILTIN_VENUE_ORDER.indexOf(a.id);
  const ib = BUILTIN_VENUE_ORDER.indexOf(b.id);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.name.localeCompare(b.name, 'ko');
});

const builtInConcerts: ConcertPreset[] = Object.values(concertModules).filter(
  (c): c is ConcertPreset => Boolean(c && c.id && c.venueId && c.mainStage),
);

function loadCustomVenuesFromStorage(): VenueDefinition[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_VENUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const validList: VenueDefinition[] = [];
    for (const item of parsed) {
      if (validateVenueDefinition(item).valid) {
        validList.push({ ...(item as VenueDefinition), isCustom: true });
      }
    }
    return validList;
  } catch {
    return [];
  }
}

function saveCustomVenuesToStorage(list: VenueDefinition[]): void {
  try {
    window.localStorage.setItem(
      CUSTOM_VENUES_STORAGE_KEY,
      JSON.stringify(list),
    );
  } catch {
    // Ignore storage quota / privacy errors
  }
}

let customVenues: VenueDefinition[] = loadCustomVenuesFromStorage();

export function getAllVenues(): VenueDefinition[] {
  const map = new Map<string, VenueDefinition>();
  for (const v of builtInVenues) map.set(v.id, v);
  for (const v of customVenues) map.set(v.id, v);
  return Array.from(map.values());
}

export function getCustomVenues(): VenueDefinition[] {
  return [...customVenues];
}

export function registerCustomVenue(
  candidate: VenueDefinition,
): { ok: boolean; errors: string[]; venue?: VenueDefinition } {
  const check = validateVenueDefinition(candidate);
  if (!check.valid) {
    return { ok: false, errors: check.errors };
  }
  const normalized: VenueDefinition = {
    ...candidate,
    isCustom: true,
    dataUpdatedAt: new Date().toISOString().slice(0, 7),
  };
  customVenues = customVenues.filter((v) => v.id !== normalized.id);
  customVenues.push(normalized);
  saveCustomVenuesToStorage(customVenues);
  return { ok: true, errors: [], venue: normalized };
}

export function removeCustomVenue(venueId: string): boolean {
  const before = customVenues.length;
  customVenues = customVenues.filter((v) => v.id !== venueId);
  if (customVenues.length !== before) {
    saveCustomVenuesToStorage(customVenues);
    return true;
  }
  return false;
}

export function getVenueById(venueId: string): VenueDefinition {
  const all = getAllVenues();
  return all.find((v) => v.id === venueId) ?? all[0];
}

export function getPresetsForVenue(venueId: string): ConcertPreset[] {
  const matched = builtInConcerts.filter((p) => p.venueId === venueId);
  if (matched.length > 0) return matched;
  const venue = getVenueById(venueId);
  return [createDefaultConcertForVenue(venue)];
}

export function getPresetById(
  presetId: string,
  venueId: string,
): ConcertPreset {
  const list = getPresetsForVenue(venueId);
  const exact = list.find((p) => p.id === presetId);
  return exact ?? list[0];
}
