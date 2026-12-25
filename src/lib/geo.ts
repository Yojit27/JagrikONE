/**
 * Haversine distance between two WGS84 lat/lng coordinates in meters.
 * Used for coarse radius filtering (e.g., <= 500m approximate area clusters).
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatApproxDistance(meters: number): string {
  if (meters < 1000) {
    return `~${Math.max(50, Math.round(meters / 10) * 10)}m away`;
  }
  return `~${(meters / 1000).toFixed(1)} km away`;
}

export interface DemoLocality {
  id: string;
  label: string;
  pincode: string;
  lat: number;
  lng: number;
}

export const DEMO_LOCALITIES: DemoLocality[] = [
  {
    id: 'central-delhi',
    label: 'Central Delhi',
    pincode: '110001',
    lat: 28.6304,
    lng: 77.2177,
  },
  {
    id: 'quiet-sector-demo',
    label: 'Dwarka Sector 14 (0 nearby demo)',
    pincode: '110078',
    lat: 28.602,
    lng: 77.028,
  },
];

export const DEFAULT_LOCALITY = DEMO_LOCALITIES[0];

/**
 * Rounds GPS coordinates to 3 decimals (~110m grid) before saving to public
 * community reports or displaying on the Threat Map.
 */
export function roundCoarseCoord(coord: number): number {
  return Math.round(coord * 1000) / 1000;
}

const KNOWN_AREA_COORDS: Array<{ keywords: string[]; pincodes?: string[]; lat: number; lng: number }> = [
  { keywords: ['connaught place', 'central delhi', 'janpath', 'mandi house', 'barakhamba'], pincodes: ['110001'], lat: 28.6304, lng: 77.2177 },
  { keywords: ['dwarka'], pincodes: ['110075', '110077', '110078'], lat: 28.602, lng: 77.028 },
  { keywords: ['karol bagh'], pincodes: ['110005'], lat: 28.6514, lng: 77.1907 },
  { keywords: ['lajpat nagar'], pincodes: ['110024'], lat: 28.5677, lng: 77.2433 },
  { keywords: ['delhi', 'new delhi'], lat: 28.6139, lng: 77.209 },
  { keywords: ['indiranagar', 'koramangala', 'bengaluru', 'bangalore'], pincodes: ['560038', '560034', '560001'], lat: 12.9719, lng: 77.6412 },
  { keywords: ['mumbai', 'andheri', 'bandra', 'dadar'], pincodes: ['400001', '400050', '400053'], lat: 19.076, lng: 72.8777 },
  { keywords: ['hyderabad', 'banjara', 'madhapur', 'hitech'], pincodes: ['500001', '500034', '500081'], lat: 17.385, lng: 78.4867 },
  { keywords: ['chennai', 'adyar', 't nagar'], pincodes: ['600001', '600017', '600020'], lat: 13.0827, lng: 80.2707 },
  { keywords: ['kolkata', 'salt lake', 'park street'], pincodes: ['700001', '700016', '700091'], lat: 22.5726, lng: 88.3639 },
  { keywords: ['pune', 'kothrud', 'hinjewadi'], pincodes: ['411001', '411038', '411057'], lat: 18.5204, lng: 73.8567 },
  { keywords: ['jaipur', 'malviya nagar'], pincodes: ['302001', '302017'], lat: 26.9124, lng: 75.7873 },
  { keywords: ['ahmedabad', 'navrangpura'], pincodes: ['380001', '380009'], lat: 23.0225, lng: 72.5714 },
  { keywords: ['lucknow', 'gomti nagar'], pincodes: ['226001', '226010'], lat: 26.8467, lng: 80.9462 },
  { keywords: ['noida', 'sector 62', 'sector 18'], pincodes: ['201301', '201309'], lat: 28.5355, lng: 77.391 },
  { keywords: ['gurugram', 'gurgaon', 'cyber city'], pincodes: ['122001', '122002'], lat: 28.4595, lng: 77.0266 },
];

/**
 * Resolves coarse rounded coordinates for a manually entered locality/city/pincode.
 * Uses detected GPS coordinates first when present.
 */
export function resolveCoarseCoords(params: {
  lat: number | null;
  lng: number | null;
  area: string;
  city: string;
  pincode: string;
  fallbackCenter: { lat: number; lng: number };
}): { lat: number; lng: number } {
  if (typeof params.lat === 'number' && typeof params.lng === 'number' && Number.isFinite(params.lat) && Number.isFinite(params.lng)) {
    return {
      lat: roundCoarseCoord(params.lat),
      lng: roundCoarseCoord(params.lng),
    };
  }

  const hay = `${params.area} ${params.city}`.toLowerCase();
  const pin = params.pincode.trim();

  if (pin) {
    const pinHit = KNOWN_AREA_COORDS.find((entry) => entry.pincodes?.includes(pin));
    if (pinHit) {
      return { lat: roundCoarseCoord(pinHit.lat), lng: roundCoarseCoord(pinHit.lng) };
    }
  }

  const areaHit = KNOWN_AREA_COORDS.find((entry) =>
    entry.keywords.some((kw) => hay.includes(kw))
  );
  if (areaHit) {
    return { lat: roundCoarseCoord(areaHit.lat), lng: roundCoarseCoord(areaHit.lng) };
  }

  return {
    lat: roundCoarseCoord(params.fallbackCenter.lat),
    lng: roundCoarseCoord(params.fallbackCenter.lng),
  };
}

