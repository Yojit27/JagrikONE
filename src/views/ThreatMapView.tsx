import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { CommunityReport, NavTab, ThreatCluster } from '../lib/supabaseSchema';
import { THREAT_CLUSTERS } from '../data/seedData';
import { getAccumulatedCount, resolveDispatchStatus } from '../lib/dispatch';
import {
  DEFAULT_LOCALITY,
  DEMO_LOCALITIES,
  type DemoLocality,
  formatApproxDistance,
  haversineMeters,
  roundCoarseCoord,
} from '../lib/geo';
import { useLanguage } from '../i18n/LanguageContext';

export type RadiusScope = '500m' | 'all';

type GeoStatus = 'idle' | 'requesting' | 'granted' | 'denied' | 'error';

interface ThreatMapViewProps {
  scope: RadiusScope;
  onScopeChange: (scope: RadiusScope) => void;
  centerLocality: DemoLocality;
  onLocalityChange: (loc: DemoLocality) => void;
  communityReports?: CommunityReport[];
  gpsState: {
    status: GeoStatus;
    lat: number | null;
    lng: number | null;
    accuracy: number | null;
    errorMessage: string | null;
  };
  onRequestGps: () => void;
  onSelectTab: (tab: NavTab, preset?: string) => void;
  theme?: string;
}

interface ThemePalette {
  surface: string;
  card: string;
  elevated: string;
  outline: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  onAccent: string;
  danger: string;
  safe: string;
}

function readThemePalette(): ThemePalette {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      surface: '#19272D',
      card: '#1F3037',
      elevated: '#263B43',
      outline: '#36464C',
      text: '#FFFFFF',
      muted: '#ACB9BC',
      accent: '#E0FF91',
      accentText: '#E0FF91',
      onAccent: '#19272D',
      danger: '#E5442C',
      safe: '#2E9E6B',
    };
  }
  const s = window.getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    surface: v('--bg-surface', '#19272D'),
    card: v('--bg-card', '#1F3037'),
    elevated: v('--bg-elevated', '#263B43'),
    outline: v('--border-outline', '#36464C'),
    text: v('--text-main', '#FFFFFF'),
    muted: v('--text-muted', '#ACB9BC'),
    accent: v('--accent', '#E0FF91'),
    accentText: v('--accent-text', '#E0FF91'),
    onAccent: v('--on-accent', '#19272D'),
    danger: v('--danger', '#E5442C'),
    safe: v('--safe', '#2E9E6B'),
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type MapLayerMode = 'density' | 'velocity' | 'similarity';

const RADIUS_METERS = 500;
const DELHI_REF_LAT = 28.6304;
const DELHI_REF_LNG = 77.2177;

const LOCAL_OFFSET_IDS = new Set([
  'cl-delhi-elec',
  'cl-delhi-qr',
  'cl-delhi-kyc',
  'cl-delhi-mandi',
  'cl-delhi-karol',
  'cl-delhi-lajpat',
]);

export function ThreatMapView({
  scope,
  onScopeChange,
  centerLocality,
  onLocalityChange,
  communityReports = [],
  gpsState,
  onRequestGps,
  onSelectTab,
  theme,
}: ThreatMapViewProps) {
  const { t } = useLanguage();
  const [layer, setLayer] = useState<MapLayerMode>('density');
  const [useSvgFallback, setUseSvgFallback] = useState(false);
  const [tileErrorCount, setTileErrorCount] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [dismissedPrompt, setDismissedPrompt] = useState(false);
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  const [mobilePanelTab, setMobilePanelTab] = useState<'clusters' | 'selected'>('clusters');
  const [activeThemeName, setActiveThemeName] = useState<string>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.getAttribute('data-theme') || theme || 'dark';
    }
    return theme || 'dark';
  });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const radiusCircleRef = useRef<L.Circle | null>(null);
  const lastFitKeyRef = useRef<string>('');

  // Keep palette synchronized with explicit prop or live document data-theme switches
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => {
      setActiveThemeName(document.documentElement.getAttribute('data-theme') || theme || 'dark');
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, [theme]);

  const palette = useMemo(() => {
    // Re-read computed CSS vars whenever theme changes
    void activeThemeName;
    return readThemePalette();
  }, [activeThemeName]);

  const activeCenter = useMemo(() => {
    if (
      gpsState.status === 'granted' &&
      gpsState.lat !== null &&
      gpsState.lng !== null
    ) {
      return {
        lat: gpsState.lat,
        lng: gpsState.lng,
        label: 'Your approximate area (GPS)',
        pincode: gpsState.accuracy ? `±${Math.round(gpsState.accuracy)}m` : 'GPS',
      };
    }
    return centerLocality;
  }, [gpsState, centerLocality]);

  // Offset the 6 Delhi illustrative demo clusters relative to the user's real GPS
  // ONLY if the user's real GPS is > 20 km away from Central Delhi so they still see
  // clearly-labeled illustrative nearby examples inside & outside 500m!
  const shouldOffsetForGps = useMemo(() => {
    if (gpsState.status !== 'granted' || gpsState.lat === null || gpsState.lng === null) {
      return false;
    }
    const distFromDelhi = haversineMeters(
      gpsState.lat,
      gpsState.lng,
      DELHI_REF_LAT,
      DELHI_REF_LNG
    );
    return distFromDelhi > 20000;
  }, [gpsState]);

  const clustersWithDistance = useMemo(() => {
    const dLat = shouldOffsetForGps ? activeCenter.lat - DELHI_REF_LAT : 0;
    const dLng = shouldOffsetForGps ? activeCenter.lng - DELHI_REF_LNG : 0;

    const projectIndiaSvg = (lat: number, lng: number) => {
      // Approximate India bbox mapping into 260..780 x 65..565 SVG canvas
      const x = Math.max(260, Math.min(780, 260 + ((lng - 68) / (97 - 68)) * 520));
      const y = Math.max(65, Math.min(565, 65 + ((35 - lat) / (35 - 8)) * 500));
      return { svgX: Math.round(x), svgY: Math.round(y) };
    };

    const seedProjected = THREAT_CLUSTERS.map((c) => {
      const isOffset = shouldOffsetForGps && LOCAL_OFFSET_IDS.has(c.id);
      const lat = isOffset ? c.lat + dLat : c.lat;
      const lng = isOffset ? c.lng + dLng : c.lng;
      return {
        ...c,
        lat,
        lng,
        coarseArea: isOffset ? `Illustrative example near your area` : c.coarseArea,
        isRelativeDemo: isOffset,
        isUserReport: false,
        distanceMeters: haversineMeters(activeCenter.lat, activeCenter.lng, lat, lng),
      };
    });

    const userSubmittedClusters = communityReports
      .filter(
        (r) =>
          !r.isIllustrative &&
          typeof r.lat === 'number' &&
          typeof r.lng === 'number' &&
          Number.isFinite(r.lat) &&
          Number.isFinite(r.lng)
      )
      .map((r) => {
        const lat = roundCoarseCoord(r.lat!);
        const lng = roundCoarseCoord(r.lng!);
        const { svgX, svgY } = projectIndiaSvg(lat, lng);
        const areaDisplay =
          r.city && !r.coarseArea.toLowerCase().includes(r.city.toLowerCase())
            ? `${r.coarseArea}, ${r.city}`
            : r.coarseArea;
        const count = getAccumulatedCount(r);
        const ds = resolveDispatchStatus(r);
        return {
          id: `live-${r.id}`,
          label: `${r.scamType} (${areaDisplay})`,
          coarseArea: areaDisplay,
          pincode: r.pincode || '000000',
          lat,
          lng,
          svgX,
          svgY,
          category: r.scamType,
          independentReports: count,
          velocityWoW: ds === 'dispatched' ? 'Dispatched bundle' : 'Active 24h bundle',
          similarityScoreLabel: 'Emerging signal' as const,
          verification:
            ds === 'dispatched'
              ? ('Dispatched to authority' as const)
              : ('Accumulating 24h bundle' as const),
          summary:
            r.redactedSummary ||
            r.whatWasAsked ||
            `Anonymized community report logged in ${areaDisplay}.`,
          confidenceInputs: {
            independentReports: `${count} report${count === 1 ? '' : 's'} in 24h bundle`,
            descriptionSimilarity: 'Submitted via JagrikONE form',
            recency: r.createdAt || 'Today',
            supportingEvidence:
              (r.evidenceCount ?? 0) > 0
                ? `${r.evidenceCount} screenshot${r.evidenceCount === 1 ? '' : 's'} (hidden)`
                : 'None attached',
            authorityConfirmation: ds === 'dispatched' ? `Routed to ${r.targetAuthority}` : 'Pending 24h dispatch',
          },
          layers: ['density', 'velocity', 'similarity'] as Array<'density' | 'velocity' | 'similarity'>,
          isIllustrative: false,
          isRelativeDemo: false,
          isUserReport: true,
          distanceMeters: haversineMeters(activeCenter.lat, activeCenter.lng, lat, lng),
        };
      });

    return [...userSubmittedClusters, ...seedProjected].sort(
      (a, b) => a.distanceMeters - b.distanceMeters
    );
  }, [activeCenter, shouldOffsetForGps, communityReports]);

  const layerClusters = useMemo(
    () => clustersWithDistance.filter((c) => c.layers.includes(layer)),
    [clustersWithDistance, layer]
  );

  const within500Clusters = useMemo(
    () => layerClusters.filter((c) => c.distanceMeters <= RADIUS_METERS),
    [layerClusters]
  );

  const visibleClusters = scope === '500m' ? within500Clusters : layerClusters;
  const [selectedId, setSelectedId] = useState<string>(THREAT_CLUSTERS[0].id);

  const selected = useMemo(() => {
    const found = visibleClusters.find((c) => c.id === selectedId);
    return found || visibleClusters[0] || null;
  }, [visibleClusters, selectedId]);

  const colorForCluster = (c: ThreatCluster) => {
    if (layer === 'velocity') return palette.danger;
    if (layer === 'similarity') return palette.accent;
    return c.verification === 'Officially confirmed incident'
      ? palette.danger
      : c.verification === 'Accumulating 24h bundle'
      ? palette.accent
      : palette.safe;
  };

  const handleRetryLiveMap = () => {
    setTileErrorCount(0);
    setUseSvgFallback(false);
    setRetryKey((k) => k + 1);
    lastFitKeyRef.current = '';
  };

  const handleRecenter500m = () => {
    onScopeChange('500m');
    if (mapInstanceRef.current && !useSvgFallback) {
      const bounds = L.latLng(activeCenter.lat, activeCenter.lng).toBounds(RADIUS_METERS * 2);
      mapInstanceRef.current.fitBounds(bounds, {
        padding: [28, 28],
        maxZoom: 16,
      });
    } else {
      setZoom(1);
    }
  };

  // Effect 1: StrictMode-safe Leaflet map lifecycle + tile error tracking + ResizeObserver
  useEffect(() => {
    if (useSvgFallback) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        layerGroupRef.current = null;
        radiusCircleRef.current = null;
      }
      return;
    }

    const container = mapContainerRef.current;
    if (!container) return;

    // Clean up any existing instance (StrictMode double-mount or retry safety)
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
      radiusCircleRef.current = null;
    }
    const containerWithId = container as HTMLDivElement & { _leaflet_id?: number };
    if (containerWithId._leaflet_id) {
      delete containerWithId._leaflet_id;
    }

    let map: L.Map;
    try {
      map = L.map(container, {
        center: [activeCenter.lat, activeCenter.lng],
        zoom: 15,
        zoomControl: true,
        scrollWheelZoom: true,
      });
    } catch {
      setUseSvgFallback(true);
      return;
    }

    const failedTiles = new Set<string>();
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      minZoom: 4,
    });

    tiles.on('tileerror', (ev) => {
      const tileEl = ev.tile as HTMLImageElement | undefined;
      const srcKey = tileEl?.src || `${Math.random()}`;
      if (!failedTiles.has(srcKey)) {
        failedTiles.add(srcKey);
        setTileErrorCount(failedTiles.size);
        if (failedTiles.size >= 5) {
          console.info('[ThreatMap] Switching to SVG fallback', {
            tileErrors: failedTiles.size,
            width: Math.round(container.getBoundingClientRect().width),
            height: Math.round(container.getBoundingClientRect().height),
          });
          setUseSvgFallback(true);
        }
      }
    });

    tiles.on('tileload', (ev) => {
      const tileEl = ev.tile as HTMLImageElement | undefined;
      if (tileEl?.src && failedTiles.has(tileEl.src)) {
        failedTiles.delete(tileEl.src);
        setTileErrorCount(failedTiles.size);
      }
    });

    tiles.addTo(map);
    const group = L.layerGroup().addTo(map);
    layerGroupRef.current = group;
    mapInstanceRef.current = map;
    lastFitKeyRef.current = '';

    // Guarantee crisp tile layout after mount, CSS transitions, drawer close, and orientation changes
    const invalidate = () => {
      if (mapInstanceRef.current === map) {
        map.invalidateSize(true);
      }
    };
    const mountRect = container.getBoundingClientRect();
    console.info('[ThreatMap] mounted', {
      width: Math.round(mountRect.width),
      height: Math.round(mountRect.height),
      tileErrors: failedTiles.size,
    });
    invalidate();
    const rafId = window.requestAnimationFrame(invalidate);
    const t1 = window.setTimeout(invalidate, 100);
    const t2 = window.setTimeout(invalidate, 350);
    const t3 = window.setTimeout(invalidate, 700);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => invalidate());
      ro.observe(container);
    }

    const onWindowResize = () => invalidate();
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('orientationchange', onWindowResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      ro?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('orientationchange', onWindowResize);
      map.remove();
      if (mapInstanceRef.current === map) {
        mapInstanceRef.current = null;
        layerGroupRef.current = null;
        radiusCircleRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useSvgFallback, retryKey]);

  // Effect 2: Draw theme-aware 500m ring + custom L.divIcon markers (NO default PNG icons)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (useSvgFallback || !map || !group) return;

    group.clearLayers();
    radiusCircleRef.current = null;

    const ringStroke =
      activeThemeName === 'light' || activeThemeName === 'sand' ? palette.accentText : palette.accent;

    if (scope === '500m') {
      const circle = L.circle([activeCenter.lat, activeCenter.lng], {
        color: ringStroke,
        weight: 1.5,
        dashArray: '6 6',
        fillColor: ringStroke,
        fillOpacity: 0.08,
        radius: RADIUS_METERS,
      }).addTo(group);
      radiusCircleRef.current = circle;

      // Center user pin (custom divIcon)
      L.marker([activeCenter.lat, activeCenter.lng], {
        icon: L.divIcon({
          className: 'jagrik-marker-icon',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
          html: `<div style="width:18px;height:18px;border-radius:9999px;background:${palette.accent};border:3px solid ${palette.card};box-shadow:0 0 0 2px ${ringStroke},0 2px 8px rgba(0,0,0,0.4);"></div>`,
        }),
      })
        .bindTooltip(`Center: ${escapeHtml(activeCenter.label)}`, { direction: 'bottom', offset: [0, 8] })
        .addTo(group);

      const labelLat = activeCenter.lat + RADIUS_METERS / 111320;
      L.marker([labelLat, activeCenter.lng], {
        interactive: false,
        icon: L.divIcon({
          className: 'jagrik-marker-icon',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          html: `<div style="transform:translate(-50%,-50%);background:${palette.card};border:1px solid ${ringStroke};color:${ringStroke};font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;letter-spacing:0.06em;padding:2px 8px;border-radius:2px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.28);">500m RADIUS</div>`,
        }),
      }).addTo(group);
    }

    const markerPoints: Array<[number, number]> = [];
    visibleClusters.forEach((c) => {
      const col = colorForCluster(c);
      const isSelected = selected?.id === c.id;
      const circleRadius =
        scope === '500m'
          ? Math.max(42, Math.min(90, c.independentReports * 6))
          : Math.max(22000, c.independentReports * 6000);

      // Translucent coverage halo
      const halo = L.circle([c.lat, c.lng], {
        color: col,
        fillColor: col,
        fillOpacity: isSelected ? 0.28 : 0.14,
        weight: isSelected ? 2 : 1,
        radius: circleRadius,
        interactive: false,
      });
      halo.addTo(group);

      // Crisp custom L.divIcon badge marker (never broken Vite PNGs!)
      const size = isSelected ? 34 : 28;
      const useDarkText = col === palette.accent;
      const badgeTextColor = useDarkText ? palette.onAccent : '#FFFFFF';
      const marker = L.marker([c.lat, c.lng], {
        zIndexOffset: isSelected ? 500 : 100,
        icon: L.divIcon({
          className: 'jagrik-marker-icon',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${col};color:${badgeTextColor};border:${
            isSelected ? '3px' : '2px'
          } solid ${palette.card};box-shadow:${
            isSelected
              ? `0 0 0 2px ${ringStroke},0 4px 12px rgba(0,0,0,0.45)`
              : '0 2px 8px rgba(0,0,0,0.35)'
          };display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:${
            isSelected ? '12px' : '11px'
          };font-weight:700;cursor:pointer;">${c.independentReports}</div>`,
        }),
      });
      marker.on('click', () => {
        setSelectedId(c.id);
        setMobilePanelTab('selected');
      });
      marker.bindTooltip(
        `<strong>${escapeHtml(c.coarseArea)}</strong><br/>${c.independentReports} independent reports · ${escapeHtml(
          formatApproxDistance(c.distanceMeters)
        )}`,
        { direction: 'top', offset: [0, -Math.round(size / 2)] }
      );
      marker.addTo(group);
      markerPoints.push([c.lat, c.lng]);
    });

    // Camera fit runs ONLY when scope/center/layer/retry changes (not on marker click!)
    const fitKey = `${scope}|${layer}|${activeCenter.lat.toFixed(5)}|${activeCenter.lng.toFixed(5)}|${retryKey}`;
    if (lastFitKeyRef.current !== fitKey) {
      lastFitKeyRef.current = fitKey;
      if (scope === '500m') {
        const bounds = L.latLng(activeCenter.lat, activeCenter.lng).toBounds(RADIUS_METERS * 2);
        map.fitBounds(bounds, {
          padding: [28, 28],
          maxZoom: 16,
        });
      } else if (markerPoints.length > 1) {
        const bounds = L.latLngBounds(markerPoints);
        map.fitBounds(bounds, {
          padding: [36, 36],
          maxZoom: 15,
        });
      } else if (markerPoints.length === 1) {
        map.setView(markerPoints[0], 15);
      } else {
        map.setView([activeCenter.lat, activeCenter.lng], 15);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, scope, activeCenter, selected?.id, useSvgFallback, communityReports, palette, activeThemeName, retryKey]);

  const svgLocalCoords = (lat: number, lng: number) => {
    const metersPerLat = 111320;
    const metersPerLng = 111320 * Math.cos((activeCenter.lat * Math.PI) / 180);
    const dxMeters = (lng - activeCenter.lng) * metersPerLng;
    const dyMeters = (lat - activeCenter.lat) * metersPerLat;
    const scale = 126 / RADIUS_METERS;
    return {
      x: 300 + dxMeters * scale,
      y: 200 - dyMeters * scale,
    };
  };

  const showPermissionBanner =
    gpsState.status !== 'granted' && (!dismissedPrompt || gpsState.status === 'requesting');

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header */}
      <section className="p-3 sm:p-gutter-lg lg:p-gutter-xl flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-gutter-md">
        <div className="flex flex-col gap-1 sm:gap-gutter-xs max-w-2xl">
          <span className="font-mono text-[10px] sm:text-mono-sm text-primary uppercase">
            {t('map.eyebrow')}
          </span>
          <h1 className="font-headline text-[20px] leading-tight sm:text-headline-lg text-dark-on-surface">
            {t('map.title')}
          </h1>
          <p className="font-body text-[12.5px] sm:text-body-md text-dark-muted">
            Focused on a tight <strong className="text-primary">500m radius</strong> around your resolved location by default. Switch to <strong className="text-dark-on-surface">All cases</strong> anytime.
          </p>
          <span className="hidden sm:inline font-mono text-mono-sm text-dark-muted">
            Showing approximate area clusters (no exact addresses).
          </span>
          <p className="hidden sm:block font-label text-label-sm text-dark-on-surface/90 pt-0.5">
            <span className="font-mono text-mono-sm text-primary uppercase mr-2">
              {t('nearby.whyTitle')}
            </span>
            {t('nearby.whySummary')}
          </p>
        </div>

        {/* Location Status Pill + Vector Fallback Toggle */}
        <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
          <button
            type="button"
            onClick={() => {
              setDismissedPrompt(false);
              onRequestGps();
            }}
            className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 rounded-full border font-mono text-mono-sm transition-colors whitespace-nowrap ${
              gpsState.status === 'granted'
                ? 'bg-safe-surface border-safe text-on-safe-surface'
                : gpsState.status === 'requesting'
                ? 'bg-dark-elevated border-primary text-primary animate-pulse'
                : 'bg-dark-card border-primary/50 text-primary hover:bg-primary hover:text-on-primary'
            }`}
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {gpsState.status === 'granted' ? 'gps_fixed' : 'my_location'}
            </span>
            <span>
              {gpsState.status === 'granted' && gpsState.accuracy !== null
                ? `GPS LOCKED · ±${Math.round(gpsState.accuracy)}m`
                : gpsState.status === 'requesting'
                ? 'REQUESTING PRECISE GPS...'
                : 'Location'}
            </span>
          </button>

          {gpsState.status === 'granted' && (
            <button
              type="button"
              onClick={handleRecenter500m}
              className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-sm bg-dark-card border border-dark-outline font-mono text-mono-sm text-primary hover:border-primary whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                filter_center_focus
              </span>
              <span>{t('map.recenter')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (useSvgFallback) {
                handleRetryLiveMap();
              } else {
                setUseSvgFallback(true);
              }
            }}
            className="min-h-10 px-3.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-mono-sm text-dark-muted hover:border-primary hover:text-primary whitespace-nowrap"
          >
            {useSvgFallback ? t('map.retryLive') : t('map.vectorView')}
          </button>
        </div>
      </section>

      {/* Cordon-Style Real Precise Location Permission Banner */}
      {showPermissionBanner && (
        <section
          aria-live="polite"
          className="p-4 sm:p-gutter-lg bg-dark-elevated border-b border-primary/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-gutter-md"
        >
          <div className="flex flex-col gap-1 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  gpsState.status === 'requesting'
                    ? 'bg-primary animate-pulse'
                    : gpsState.status === 'denied' || gpsState.status === 'error'
                    ? 'bg-danger'
                    : 'bg-primary'
                }`}
                aria-hidden="true"
              />
              <span className="font-mono text-mono-sm text-primary uppercase">
                {gpsState.status === 'requesting'
                  ? 'REQUESTING PRECISE GPS...'
                  : gpsState.status === 'denied' || gpsState.status === 'error'
                  ? 'Precise location unavailable'
                  : 'Precise Location Permission'}
              </span>
            </div>

            <h2 className="font-title text-title-lg text-dark-on-elevated">
              Allow precise location to show nearby scam reports within 500m of you.
            </h2>

            <p className="font-body text-body-md text-dark-muted">
              Your exact GPS coordinates stay on your device only for the 500m map view. Any public community report is always rounded to an area/pincode level — never your exact address.
            </p>

            {(gpsState.status === 'denied' || gpsState.status === 'error') &&
              gpsState.errorMessage && (
                <p className="font-mono text-mono-sm text-on-danger-surface bg-danger-surface border border-danger px-3 py-1.5 rounded-sm w-fit mt-1">
                  {gpsState.errorMessage}
                </p>
              )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRequestGps}
              disabled={gpsState.status === 'requesting'}
              className="min-h-11 px-5 py-2.5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {gpsState.status === 'denied' || gpsState.status === 'error'
                ? 'Try again'
                : gpsState.status === 'requesting'
                ? 'Requesting...'
                : t('map.allowGps')}
            </button>

            <button
              type="button"
              onClick={() => {
                setDismissedPrompt(true);
                setShowAreaPicker(true);
              }}
              className="min-h-11 px-4 py-2.5 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-label-md hover:border-primary whitespace-nowrap"
            >
              {t('map.useArea')}
            </button>
          </div>
        </section>
      )}

      {/* Manual Area / Pincode Selector Fallback */}
      {showAreaPicker && (
        <section className="px-gutter-lg py-gutter-sm bg-dark-card flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-mono-sm text-dark-muted uppercase">
              Demo locality:
            </span>
            {DEMO_LOCALITIES.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => onLocalityChange(loc)}
                className={`px-3 py-1 rounded-full border font-mono text-mono-sm ${
                  centerLocality.id === loc.id && gpsState.status !== 'granted'
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-dark-surface border-dark-outline text-dark-on-surface hover:border-primary'
                }`}
              >
                {loc.label} ({loc.pincode})
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowAreaPicker(false)}
            className="font-mono text-mono-sm text-dark-muted hover:text-primary"
          >
            Hide
          </button>
        </section>
      )}

      {/* Top Control Bar: Architectural Radius Pill Toggle + 3 Intelligence Layers */}
      <section className="p-3 sm:p-4 md:p-5 lg:p-gutter-lg bg-dark-card flex flex-col gap-3 sm:gap-gutter-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div
              role="group"
              aria-label="Map radius scope"
              className="hidden lg:inline-flex items-center rounded-full bg-dark-surface border border-dark-outline p-1 w-fit"
            >
              <button
                type="button"
                onClick={() => onScopeChange('500m')}
                className={`px-4 py-1.5 rounded-full font-label text-label-md transition-all duration-200 whitespace-nowrap flex items-center gap-2 ${
                  scope === '500m'
                    ? 'bg-primary text-on-primary border border-primary font-semibold'
                    : 'bg-transparent text-dark-muted hover:text-dark-on-surface border border-transparent'
                }`}
              >
                <span>{t('map.within500')}</span>
                <span
                  className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-full tabular-nums ${
                    scope === '500m'
                      ? 'bg-dark-surface/20 text-on-primary'
                      : 'bg-dark-elevated text-primary'
                  }`}
                >
                  {within500Clusters.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onScopeChange('all')}
                className={`px-4 py-1.5 rounded-full font-label text-label-md transition-all duration-200 whitespace-nowrap flex items-center gap-2 ${
                  scope === 'all'
                    ? 'bg-primary text-on-primary border border-primary font-semibold'
                    : 'bg-transparent text-dark-muted hover:text-dark-on-surface border border-transparent'
                }`}
              >
                <span>{t('map.allCases')}</span>
                <span
                  className={`font-mono text-mono-sm px-1.5 py-0.5 rounded-full tabular-nums ${
                    scope === 'all'
                      ? 'bg-dark-surface/20 text-on-primary'
                      : 'bg-dark-elevated text-dark-on-elevated'
                  }`}
                >
                  {layerClusters.length}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('nearby', scope)}
              className="group inline-flex items-center gap-1.5 font-mono text-mono-sm text-primary hover:underline whitespace-nowrap"
            >
              <span>View Nearby Scams ({scope === '500m' ? '500m' : 'all'})</span>
              <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
                north_east
              </span>
            </button>
          </div>

          <div className="flex lg:flex-wrap gap-2 lg:gap-gutter-xs overflow-x-auto scrollbar-none pb-0.5 -mx-1 px-1">
            {(
              [
                ['density', t('map.layerDensity'), 'Where reports cluster'],
                ['velocity', t('map.layerVelocity'), 'Growing unusually fast'],
                ['similarity', t('map.layerSimilarity'), 'Clustered similar scripts'],
              ] as const
            ).map(([id, title, sub]) => {
              const active = layer === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLayer(id)}
                  className={`shrink-0 lg:shrink px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-sm border text-left transition-colors ${
                    active
                      ? 'bg-dark-elevated text-primary border-primary'
                      : 'bg-dark-surface text-dark-on-surface border-dark-outline hover:border-primary'
                  }`}
                >
                  <div className="font-label text-[12px] sm:text-label-md font-semibold whitespace-nowrap">{title}</div>
                  <div className="font-mono text-[9.5px] sm:text-[10px] text-dark-muted whitespace-nowrap">{sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Legend & Active Center */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-gutter-xs border-t border-dark-outline/70 font-mono text-mono-sm text-dark-muted">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-danger" /> Confirmed / Surge
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-primary" /> Corroborated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-safe" /> Emerging
            </span>
            {scope === '500m' && (
              <span className="inline-flex items-center gap-1.5 text-primary">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-primary inline-block" />{' '}
                500m RADIUS ring
              </span>
            )}
          </div>
          <span>
            Center: {activeCenter.label} ({activeCenter.pincode})
            {shouldOffsetForGps ? ' · Illustrative examples positioned relative to GPS' : ''}
          </span>
        </div>
      </section>

      {/* Edge-to-Edge Map + Side Inspector */}
      <div className="flex flex-col lg:flex-row divide-y lg:divide-y-0 lg:divide-x divide-dark-outline min-w-0">
        <div className="relative isolate z-0 flex-none lg:flex-1 w-full h-[320px] min-h-[320px] sm:h-[380px] sm:min-h-[380px] lg:h-[calc(100dvh-180px)] lg:min-h-[480px] bg-dark-surface overflow-hidden min-w-0">
          {/* Mobile-only floating control bar: Within 500m | All cases + GPS recenter */}
          <div className="lg:hidden absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
            <div
              role="group"
              aria-label="Mobile map radius scope"
              className="pointer-events-auto inline-flex items-center rounded-full bg-dark-surface/95 backdrop-blur border border-dark-outline p-0.5 shadow-lg"
            >
              <button
                type="button"
                onClick={() => onScopeChange('500m')}
                className={`px-3 py-1.5 rounded-full font-mono text-[11px] transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  scope === '500m'
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-dark-muted'
                }`}
              >
                <span>{t('map.within500')}</span>
                <span className="tabular-nums">({within500Clusters.length})</span>
              </button>
              <button
                type="button"
                onClick={() => onScopeChange('all')}
                className={`px-3 py-1.5 rounded-full font-mono text-[11px] transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                  scope === 'all'
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-dark-muted'
                }`}
              >
                <span>{t('map.allCases')}</span>
                <span className="tabular-nums">({layerClusters.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                if (gpsState.status === 'granted') {
                  handleRecenter500m();
                } else {
                  setDismissedPrompt(false);
                  onRequestGps();
                }
              }}
              aria-label={t('map.recenter')}
              className="pointer-events-auto w-9 h-9 rounded-full bg-dark-surface/95 backdrop-blur border border-primary/60 text-primary flex items-center justify-center shadow-lg shrink-0 active:scale-95 transition-transform"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {gpsState.status === 'granted' ? 'filter_center_focus' : 'my_location'}
              </span>
            </button>
          </div>

          {!useSvgFallback ? (
            <div className="relative isolate z-0 w-full h-[320px] min-h-[320px] sm:h-[380px] sm:min-h-[380px] lg:h-full lg:min-h-[480px]">
              <div
                ref={mapContainerRef}
                className="jagrik-leaflet w-full h-full"
                style={{ width: '100%', height: '100%', minHeight: '320px' }}
                aria-label="Interactive regional threat map"
              />
            </div>
          ) : (
            <div className="w-full h-[320px] min-h-[320px] sm:h-[380px] sm:min-h-[380px] lg:h-full relative bg-dark-surface flex items-center justify-center p-2 sm:p-4 overflow-hidden">
              <div className="absolute top-14 lg:top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.2).toFixed(1))))}
                    aria-label="Zoom in"
                    className="w-8 h-8 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card hover:border-primary"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(1))))}
                    aria-label="Zoom out"
                    className="w-8 h-8 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card hover:border-primary"
                  >
                    −
                  </button>
                  <span className="hidden sm:inline-block px-2 py-1 rounded-sm bg-dark-card border border-dark-outline font-mono text-[11px] text-primary">
                    {scope === '500m' ? 'VECTOR · 500m ZOOM' : 'VECTOR · ALL REGIONS'} ·{' '}
                    {Math.round(zoom * 100)}%
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRetryLiveMap}
                  className="pointer-events-auto inline-flex items-center gap-1.5 h-8 px-3 rounded-sm bg-primary text-on-primary font-mono text-[11px] font-semibold hover:bg-lime-soft transition-colors whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    refresh
                  </span>
                  <span>{t('map.retryLive')}</span>
                </button>
              </div>

              {tileErrorCount >= 5 && (
                <div className="absolute bottom-12 left-3 right-3 sm:right-auto z-20 px-2.5 py-1 rounded-sm bg-dark-card/95 border border-dark-outline font-mono text-[10.5px] text-dark-muted">
                  {t('map.fallbackNotice')}
                </div>
              )}

              <svg
                viewBox="0 0 600 400"
                className="w-full h-[320px] sm:h-[380px] lg:h-full transition-transform duration-300"
                style={{ transform: `scale(${zoom})` }}
                aria-label={
                  scope === '500m'
                    ? '500m local threat radius vector map'
                    : 'India coarse regional threat vector map'
                }
              >
                {Array.from({ length: 11 }).map((_, i) => (
                  <line
                    key={`vx-${i}`}
                    x1={i * 60}
                    y1={0}
                    x2={i * 60}
                    y2={400}
                    stroke={palette.outline}
                    strokeWidth="0.6"
                    strokeDasharray="3 6"
                  />
                ))}
                {Array.from({ length: 8 }).map((_, i) => (
                  <line
                    key={`hz-${i}`}
                    x1={0}
                    y1={i * 55}
                    x2={600}
                    y2={i * 55}
                    stroke={palette.outline}
                    strokeWidth="0.6"
                    strokeDasharray="3 6"
                  />
                ))}

                {scope === '500m' ? (
                  <>
                    <circle
                      cx={300}
                      cy={200}
                      r={63}
                      fill="none"
                      stroke={palette.outline}
                      strokeWidth="1"
                      strokeDasharray="3 5"
                    />
                    <text
                      x={300}
                      y={131}
                      textAnchor="middle"
                      fill={palette.muted}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      250m
                    </text>

                    <circle
                      cx={300}
                      cy={200}
                      r={126}
                      fill={palette.accent}
                      fillOpacity="0.08"
                      stroke={
                        activeThemeName === 'light' || activeThemeName === 'sand'
                          ? palette.accentText
                          : palette.accent
                      }
                      strokeWidth="2"
                      strokeDasharray="7 6"
                    />
                    <rect
                      x={250}
                      y={63}
                      width="100"
                      height="20"
                      rx="2"
                      fill={palette.card}
                      stroke={
                        activeThemeName === 'light' || activeThemeName === 'sand'
                          ? palette.accentText
                          : palette.accent
                      }
                      strokeWidth="1"
                    />
                    <text
                      x={300}
                      y={77}
                      textAnchor="middle"
                      fill={
                        activeThemeName === 'light' || activeThemeName === 'sand'
                          ? palette.accentText
                          : palette.accent
                      }
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      500m RADIUS
                    </text>

                    <circle
                      cx={300}
                      cy={200}
                      r={6}
                      fill={palette.accent}
                      stroke={palette.card}
                      strokeWidth="2"
                    />
                    <text
                      x={300}
                      y={220}
                      textAnchor="middle"
                      fill={palette.muted}
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {activeCenter.label}
                    </text>

                    {visibleClusters.map((c) => {
                      const pos = svgLocalCoords(c.lat, c.lng);
                      const col = colorForCluster(c);
                      const r = Math.max(14, Math.min(30, c.independentReports * 1.8));
                      const isSel = selected?.id === c.id;
                      return (
                        <g
                          key={c.id}
                          className="cursor-pointer"
                          onClick={() => {
                            setSelectedId(c.id);
                            setMobilePanelTab('selected');
                          }}
                        >
                          <circle
                            cx={pos.x}
                            cy={pos.y}
                            r={r + (isSel ? 8 : 2)}
                            fill={col}
                            fillOpacity={isSel ? 0.3 : 0.16}
                            stroke={col}
                            strokeWidth={isSel ? 2.5 : 1.4}
                            strokeDasharray={layer === 'similarity' ? '5 4' : undefined}
                          />
                          <circle cx={pos.x} cy={pos.y} r={4.5} fill={col} />
                          <text
                            x={pos.x}
                            y={pos.y - r - 6}
                            textAnchor="middle"
                            fill={palette.text}
                            fontSize="10"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {c.category.split(' ')[1] || c.category} ({c.independentReports})
                          </text>
                        </g>
                      );
                    })}
                  </>
                ) : (
                  <g transform="scale(0.6 0.645)">
                    <path
                      d="M445 65 L515 75 L545 125 L595 160 L660 205 L735 235 L780 265 L750 305 L685 320 L650 365 L580 420 L525 495 L465 565 L415 510 L355 430 L290 365 L260 295 L320 245 L365 185 L410 120 Z"
                      fill={palette.card}
                      stroke={palette.outline}
                      strokeWidth="2"
                    />
                    {visibleClusters.map((c) => {
                      const col = colorForCluster(c);
                      const r = Math.max(18, Math.min(38, c.independentReports * 2.1));
                      const isSel = selected?.id === c.id;
                      return (
                        <g
                          key={c.id}
                          className="cursor-pointer"
                          onClick={() => {
                            setSelectedId(c.id);
                            setMobilePanelTab('selected');
                          }}
                        >
                          <circle
                            cx={c.svgX}
                            cy={c.svgY}
                            r={r + (isSel ? 10 : 3)}
                            fill={col}
                            fillOpacity={isSel ? 0.28 : 0.14}
                            stroke={col}
                            strokeWidth={isSel ? 2.5 : 1.2}
                            strokeDasharray={layer === 'similarity' ? '5 4' : undefined}
                          />
                          <circle cx={c.svgX} cy={c.svgY} r={5} fill={col} />
                          <text
                            x={c.svgX}
                            y={c.svgY - r - 6}
                            textAnchor="middle"
                            fill={palette.text}
                            fontSize="14"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {c.coarseArea.split(',')[0]} ({c.independentReports})
                          </text>
                        </g>
                      );
                    })}
                  </g>
                )}
              </svg>
            </div>
          )}

          {/* Compact floating pill inside map frame */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 px-3 py-1.5 rounded-full bg-dark-surface/90 border border-dark-outline font-mono text-[11px] text-dark-on-surface flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                scope === '500m' ? 'bg-primary' : 'bg-safe'
              }`}
              aria-hidden="true"
            />
            <span>
              {scope === '500m'
                ? `Within 500m · ${visibleClusters.length} cluster${
                    visibleClusters.length === 1 ? '' : 's'
                  }`
                : `All cases · ${visibleClusters.length} cluster${
                    visibleClusters.length === 1 ? '' : 's'
                  }`}
            </span>
          </div>
        </div>

        {/* Crisp Architectural Side Inspector Panel + Filtered Cluster List */}
        <aside className="w-full lg:w-[380px] xl:w-[400px] shrink-0 p-4 sm:p-gutter-lg bg-dark-card flex flex-col justify-between gap-gutter-md min-w-0">
          {visibleClusters.length === 0 ? (
            <div className="my-auto p-gutter-lg rounded-sm bg-dark-surface border border-dark-outline flex flex-col items-start gap-gutter-md">
              <span className="px-2.5 py-1 rounded-sm bg-dark-elevated border border-dark-outline font-mono text-mono-sm text-primary uppercase">
                500m Radius · 0 reports
              </span>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                {t('nearby.empty500')}
              </h2>
              <p className="font-body text-body-md text-dark-muted">
                Expand to inspect city and regional patterns, or try the Central Delhi demo locality.
              </p>
              <button
                type="button"
                onClick={() => onScopeChange('all')}
                className="min-h-11 px-5 py-2.5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft transition-colors"
              >
                {t('nearby.showAll')} ({layerClusters.length})
              </button>
              <span className="font-mono text-mono-sm text-dark-muted">
                Showing approximate area clusters (no exact addresses).
              </span>
            </div>
          ) : (
            <>
              {/* Mobile-only Clusters | Selected toggle below map */}
              <div
                role="tablist"
                aria-label="Map panel view"
                className="lg:hidden grid grid-cols-2 gap-1 p-1 rounded-full bg-dark-surface border border-dark-outline"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobilePanelTab === 'clusters'}
                  onClick={() => setMobilePanelTab('clusters')}
                  className={`h-8 rounded-full font-mono text-[11px] font-medium transition-colors ${
                    mobilePanelTab === 'clusters'
                      ? 'bg-primary text-on-primary font-semibold'
                      : 'text-dark-muted hover:text-dark-on-surface'
                  }`}
                >
                  Clusters ({visibleClusters.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobilePanelTab === 'selected'}
                  onClick={() => setMobilePanelTab('selected')}
                  className={`h-8 rounded-full font-mono text-[11px] font-medium transition-colors ${
                    mobilePanelTab === 'selected'
                      ? 'bg-primary text-on-primary font-semibold'
                      : 'text-dark-muted hover:text-dark-on-surface'
                  }`}
                >
                  Selected
                </button>
              </div>

              <div
                className={`${
                  mobilePanelTab === 'clusters' ? 'flex' : 'hidden lg:flex'
                } flex-col gap-1.5`}
              >
                <div className="flex items-center justify-between font-mono text-mono-sm text-dark-muted uppercase">
                  <span>
                    {scope === '500m' ? 'Inside 500m radius' : 'All visible clusters'} (
                    {visibleClusters.length})
                  </span>
                  <span className="text-primary">Sorted by distance</span>
                </div>
                <div className="flex flex-col gap-1 max-h-44 overflow-y-auto pr-1">
                  {visibleClusters.map((c) => {
                    const isSel = selected?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(c.id);
                          setMobilePanelTab('selected');
                        }}
                        className={`p-2.5 rounded-sm border text-left flex items-center justify-between gap-2 transition-colors ${
                          isSel
                            ? 'bg-dark-elevated border-primary text-dark-on-elevated'
                            : 'bg-dark-surface border-dark-outline text-dark-muted hover:border-primary/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-label text-label-sm text-dark-on-surface truncate flex items-center gap-1.5">
                            {'isUserReport' in c && c.isUserReport && (
                              <span className="px-1.5 py-0.5 rounded-sm bg-primary/15 border border-primary/50 font-mono text-[9px] text-primary uppercase shrink-0">
                                NEW
                              </span>
                            )}
                            <span className="truncate">{c.coarseArea}</span>
                          </div>
                          <div className="font-mono text-[10px] text-dark-muted truncate">
                            {c.category} · {formatApproxDistance(c.distanceMeters)}
                          </div>
                        </div>
                        <span className="font-mono text-mono-sm text-primary shrink-0 tabular-nums">
                          {c.independentReports}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selected && (
                <div
                  className={`${
                    mobilePanelTab === 'selected' ? 'flex' : 'hidden lg:flex'
                  } flex-col gap-gutter-sm lg:pt-gutter-xs lg:border-t lg:border-dark-outline`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm ${
                        selected.verification === 'Officially confirmed incident'
                          ? 'bg-primary text-on-primary'
                          : selected.verification === 'Accumulating 24h bundle'
                          ? 'bg-safe text-on-safe'
                          : 'bg-dark-elevated border border-dark-outline text-dark-muted'
                      }`}
                    >
                      {selected.verification}
                    </span>
                    <span className="font-mono text-mono-sm text-primary tabular-nums">
                      {formatApproxDistance(selected.distanceMeters)}
                    </span>
                  </div>

                  <div>
                    <span className="font-mono text-mono-sm text-dark-muted">
                      {selected.coarseArea} · {selected.pincode}
                    </span>
                    <h2 className="font-headline text-headline-md text-dark-on-card mt-0.5">
                      {selected.label}
                    </h2>
                  </div>

                  <p className="font-body text-body-md text-dark-muted">{selected.summary}</p>

                  <div className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2">
                    <span className="font-mono text-mono-sm text-primary uppercase">
                      5-input confidence breakdown
                    </span>
                    <dl className="flex flex-col gap-1.5 font-label text-label-sm">
                      <div className="flex justify-between gap-2">
                        <dt className="text-dark-muted">1. Independent reports</dt>
                        <dd className="text-dark-on-surface text-right">
                          {selected.confidenceInputs.independentReports}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-dark-muted">2. Description similarity</dt>
                        <dd className="text-dark-on-surface text-right">
                          {selected.confidenceInputs.descriptionSimilarity}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-dark-muted">3. Recency</dt>
                        <dd className="text-dark-on-surface text-right">
                          {selected.confidenceInputs.recency}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-dark-muted">4. Supporting evidence</dt>
                        <dd className="text-dark-on-surface text-right">
                          {selected.confidenceInputs.supportingEvidence}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-dark-muted">5. Authority confirmation</dt>
                        <dd className="text-dark-on-surface text-right">
                          {selected.confidenceInputs.authorityConfirmation}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-dark-outline">
                <button
                  type="button"
                  onClick={() => onSelectTab('check')}
                  className="flex-1 min-h-11 px-4 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
                >
                  Check a similar message
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('report')}
                  className="flex-1 min-h-11 px-4 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-md hover:border-primary"
                >
                  Report incident
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export { DEFAULT_LOCALITY };
