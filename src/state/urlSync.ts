import type { ConcertPreset } from '../types/concert';
import type { VenueDefinition } from '../types/venue';
import type { CameraViewMode } from '../engine/CameraController';
import type { ViewingPosture } from '../engine/OcclusionAnalyzer';
import type { FrontPersonMode } from '../engine/StandingEngine';
import type { AppState } from './store';
import type { VehicleMode } from '../transport/types';

export interface UrlParamsState {
  venueId?: string;
  presetId?: string;
  customVenue?: VenueDefinition;
  customConcert?: ConcertPreset;
  seatId?: string;
  standingZoneId?: string;
  entryNumber?: number;
  density?: number;
  heightCm?: number;
  heelCm?: number;
  posture?: ViewingPosture;
  frontPersonMode?: FrontPersonMode;
  frontDevicesRaised?: boolean;
  viewMode?: CameraViewMode;
  fovDeg?: number;
  transportMode?: VehicleMode;
  transportConfigId?: string;
  transportSeatCode?: string;
}

const VALID_POSTURES = new Set<ViewingPosture>([
  'seated',
  'seat-standing',
  'standing',
]);
const VALID_FRONT = new Set<FrontPersonMode>([
  'off',
  'average',
  'random',
  'worst',
]);
const VALID_MODES = new Set<CameraViewMode>([
  'overview',
  'section',
  'first-person',
  'plan-2d',
]);

function encodeBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(encoded: string): string {
  const norm = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  const bin = atob(norm + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function parseUrlState(): UrlParamsState {
  const params = new URLSearchParams(window.location.search);
  const out: UrlParamsState = {};

  const v = params.get('venue');
  if (v) out.venueId = v;

  const p = params.get('preset');
  if (p) out.presetId = p;

  const seat = params.get('seat');
  if (seat) out.seatId = seat;

  const zone = params.get('zone');
  if (zone) out.standingZoneId = zone;

  const entry = Number(params.get('entry'));
  if (Number.isFinite(entry) && entry >= 1) out.entryNumber = Math.round(entry);

  const dens = Number(params.get('dens'));
  if (Number.isFinite(dens) && dens >= 1.8 && dens <= 7.0) {
    out.density = Number(dens.toFixed(1));
  }

  const h = Number(params.get('h'));
  if (Number.isFinite(h) && h >= 145 && h <= 195) out.heightCm = Math.round(h);

  const heel = Number(params.get('heel'));
  if (Number.isFinite(heel) && heel >= 0 && heel <= 10) {
    out.heelCm = Math.round(heel);
  }

  const posture = params.get('posture') as ViewingPosture | null;
  if (posture && VALID_POSTURES.has(posture)) out.posture = posture;

  const front = params.get('front') as FrontPersonMode | null;
  if (front && VALID_FRONT.has(front)) out.frontPersonMode = front;

  const dev = params.get('dev');
  if (dev === '1' || dev === '0') out.frontDevicesRaised = dev === '1';

  const mode = params.get('mode') as CameraViewMode | null;
  if (mode && VALID_MODES.has(mode)) out.viewMode = mode;

  const fov = Number(params.get('fov'));
  if (Number.isFinite(fov) && fov >= 14 && fov <= 70) {
    out.fovDeg = Math.round(fov);
  }

  const t = params.get('t');
  if (t === 'rail' || t === 'bus' || t === 'air') {
    out.transportMode = t;
    const tc = params.get('tc');
    if (tc) out.transportConfigId = tc;
    const ts = params.get('ts');
    if (ts) out.transportSeatCode = ts;
  }

  // Decode zero-server shared custom venue/concert payload from URL hash (#s=... or legacy #c=...)
  if (window.location.hash.startsWith('#s=')) {
    try {
      const payload = decodeBase64Url(window.location.hash.slice(3));
      const parsed = JSON.parse(payload) as {
        v?: VenueDefinition;
        c?: ConcertPreset;
      };
      if (parsed.v && parsed.v.id && Array.isArray(parsed.v.tiers)) {
        out.customVenue = parsed.v;
        out.venueId = parsed.v.id;
      }
      if (parsed.c && parsed.c.mainStage && Array.isArray(parsed.c.standingZones)) {
        out.customConcert = parsed.c;
      }
    } catch {
      // Ignore malformed shared hash
    }
  } else if (window.location.hash.startsWith('#c=')) {
    try {
      const payload = decodeBase64Url(window.location.hash.slice(3));
      const parsed = JSON.parse(payload) as ConcertPreset;
      if (parsed && parsed.mainStage && Array.isArray(parsed.standingZones)) {
        out.customConcert = parsed;
      }
    } catch {
      // Ignore malformed shared hash
    }
  }

  return out;
}

export function syncStateToUrl(state: AppState): void {
  const params = new URLSearchParams();

  if (state.transportMode !== 'concert') {
    params.set('t', state.transportMode);
    if (state.transportConfigId) params.set('tc', state.transportConfigId);
    if (state.transportSeatCode) params.set('ts', state.transportSeatCode);
    params.set('h', String(Math.round(state.heightCm)));
    params.set('heel', String(Math.round(state.heelCm)));
    params.set('mode', state.viewMode === 'first-person' ? 'first-person' : 'overview');
    if (state.fovDeg !== 54) {
      params.set('fov', String(Math.round(state.fovDeg)));
    }
    const transportUrl = `${window.location.pathname}?${params.toString()}`;
    try {
      window.history.replaceState(null, '', transportUrl);
    } catch {
      // Ignore history restrictions in sandboxed environments
    }
    return;
  }

  params.set('venue', state.venueId);
  params.set('preset', state.presetId);

  if (state.selectedStandingZoneId) {
    params.set('zone', state.selectedStandingZoneId);
    params.set('entry', String(state.standingEntryNumber));
    params.set('dens', state.standingDensity.toFixed(1));
  } else if (state.selectedSeatId) {
    params.set('seat', state.selectedSeatId);
  }

  params.set('h', String(Math.round(state.heightCm)));
  params.set('heel', String(Math.round(state.heelCm)));
  params.set('posture', state.posture);
  params.set('front', state.frontPersonMode);
  params.set('dev', state.frontDevicesRaised ? '1' : '0');
  params.set('mode', state.viewMode);
  if (state.fovDeg !== 54) {
    params.set('fov', String(Math.round(state.fovDeg)));
  }

  let hash = '';
  const sharedBundle: { v?: VenueDefinition; c?: ConcertPreset } = {};
  if (state.venue.isCustom) sharedBundle.v = state.venue;
  if (state.customConcert) sharedBundle.c = state.customConcert;

  if (sharedBundle.v || sharedBundle.c) {
    try {
      const encoded = encodeBase64Url(JSON.stringify(sharedBundle));
      if (encoded.length < 28000) {
        hash = `#s=${encoded}`;
      }
    } catch {
      hash = '';
    }
  }

  const nextUrl = `${window.location.pathname}?${params.toString()}${hash}`;
  try {
    window.history.replaceState(null, '', nextUrl);
  } catch {
    // Ignore history restrictions in sandboxed environments
  }
}
