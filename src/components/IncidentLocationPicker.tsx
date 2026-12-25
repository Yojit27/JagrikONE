import React, { useState } from 'react';
import { SlidingPillTabs } from './SlidingPillTabs';
import { roundCoarseCoord } from '../lib/geo';
import { useLanguage } from '../i18n/LanguageContext';

export interface IncidentLocationValue {
  mode: 'detect' | 'manual';
  area: string;
  city: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
}

interface IncidentLocationPickerProps {
  value: IncidentLocationValue;
  onChange: (next: IncidentLocationValue) => void;
  idPrefix: string;
}

type DetectStatus = 'idle' | 'detecting' | 'granted' | 'error';

export function IncidentLocationPicker({
  value,
  onChange,
  idPrefix,
}: IncidentLocationPickerProps) {
  const { t } = useLanguage();
  const [detectStatus, setDetectStatus] = useState<DetectStatus>(
    value.lat !== null && value.lng !== null ? 'granted' : 'idle'
  );
  const [detectError, setDetectError] = useState<string | null>(null);
  const [geocodeNote, setGeocodeNote] = useState<string | null>(null);

  const handleModeChange = (modeId: string) => {
    const nextMode = modeId === 'manual' ? 'manual' : 'detect';
    onChange({ ...value, mode: nextMode });
  };

  const handleDetectLocation = () => {
    setDetectError(null);
    setGeocodeNote(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setDetectStatus('error');
      setDetectError(
        'Location detection is not supported in this browser. Switch to Enter manually.'
      );
      return;
    }

    setDetectStatus('detecting');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const roundedLat = roundCoarseCoord(pos.coords.latitude);
        const roundedLng = roundCoarseCoord(pos.coords.longitude);
        const acc = pos.coords.accuracy;

        // First set rounded coordinates immediately so UI reflects lock even offline
        const baseNext: IncidentLocationValue = {
          ...value,
          mode: 'detect',
          lat: roundedLat,
          lng: roundedLng,
          accuracy: acc,
        };
        onChange(baseNext);
        setDetectStatus('granted');

        // Lightweight reverse-geocoding via OpenStreetMap Nominatim (8s AbortController timeout)
        let timeoutId: number | null = null;
        try {
          const controller = new AbortController();
          timeoutId = window.setTimeout(() => controller.abort(), 8000);
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
              roundedLat
            )}&lon=${encodeURIComponent(roundedLng)}&zoom=16&addressdetails=1`,
            {
              signal: controller.signal,
              headers: { Accept: 'application/json' },
            }
          );
          if (!resp.ok) {
            throw new Error('Reverse geocoding unavailable');
          }
          const data = await resp.json();
          const addr = data?.address || {};
          const detectedArea =
            addr.suburb ||
            addr.neighbourhood ||
            addr.quarter ||
            addr.city_district ||
            addr.town ||
            addr.village ||
            '';
          const detectedCity =
            addr.city ||
            addr.state_district ||
            addr.county ||
            addr.town ||
            addr.state ||
            '';
          const rawPin = typeof addr.postcode === 'string' ? addr.postcode : '';
          const detectedPin = rawPin.replace(/\D/g, '').slice(0, 6);

          onChange({
            ...baseNext,
            area: detectedArea || baseNext.area,
            city: detectedCity || baseNext.city,
            pincode: detectedPin || baseNext.pincode,
          });
          setGeocodeNote(
            detectedArea || detectedCity
              ? 'Pre-filled from OpenStreetMap — you can edit area, city, or pincode below.'
              : 'Coordinates captured. Enter your area / city label below.'
          );
        } catch {
          setGeocodeNote(
            'Could not auto-fill locality name (offline or blocked). Rounded coordinates are saved — enter your area label below.'
          );
        } finally {
          if (timeoutId !== null) window.clearTimeout(timeoutId);
        }
      },
      (err) => {
        setDetectStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setDetectError(
            'Location permission was denied or blocked inside this preview iframe. You can allow location in browser settings or switch to Enter manually.'
          );
        } else if (err.code === err.TIMEOUT) {
          setDetectError(
            'Location request timed out. Try again or switch to Enter manually.'
          );
        } else {
          setDetectError(
            'Unable to determine your device location right now. Switch to Enter manually.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  const pincodeValid = !value.pincode || /^\d{6}$/.test(value.pincode);

  return (
    <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-gutter-sm min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="material-symbols-outlined text-title-md text-primary shrink-0"
            aria-hidden="true"
          >
            location_on
          </span>
          <span className="font-title text-title-md text-dark-on-card">
            {t('loc.title')}
          </span>
        </div>

        <SlidingPillTabs
          size="sm"
          ariaLabel="Incident location mode"
          activeId={value.mode}
          onChange={handleModeChange}
          items={[
            { id: 'detect', label: t('loc.detectTab'), icon: 'my_location' },
            { id: 'manual', label: t('loc.manualTab'), icon: 'edit_location_alt' },
          ]}
        />
      </div>

      {value.mode === 'detect' && (
        <div className="flex flex-col gap-gutter-sm min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {detectStatus === 'detecting' ? (
              <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-sm bg-dark-elevated border border-primary/50 font-mono text-mono-sm text-primary animate-pulse">
                <span className="w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
                <span>{t('loc.detecting')}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={handleDetectLocation}
                className="inline-flex items-center gap-2 min-h-10 px-4 py-2 rounded-sm bg-dark-surface border border-primary text-primary font-label text-label-md hover:bg-primary hover:text-on-primary transition-colors whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  my_location
                </span>
                <span>
                  {detectStatus === 'granted' ? t('loc.redetectBtn') : t('loc.detectBtn')}
                </span>
              </button>
            )}

            {detectStatus === 'granted' && value.lat !== null && value.lng !== null && (
              <span className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-sm bg-safe-surface/50 border border-safe font-mono text-[11px] text-on-safe-surface tabular-nums">
                <span
                  className="material-symbols-outlined text-label-md text-safe"
                  aria-hidden="true"
                >
                  gps_fixed
                </span>
                <span>
                  {value.lat.toFixed(3)}, {value.lng.toFixed(3)}
                </span>
                {typeof value.accuracy === 'number' && (
                  <span className="text-safe">±{Math.round(value.accuracy)}m</span>
                )}
              </span>
            )}
          </div>

          {detectStatus === 'error' && detectError && (
            <div className="p-gutter-sm rounded-sm bg-danger-surface/55 border border-danger flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="font-label text-label-sm text-on-danger-surface">{detectError}</p>
              <button
                type="button"
                onClick={() => onChange({ ...value, mode: 'manual' })}
                className="min-h-9 px-3 rounded-sm bg-dark-card border border-dark-outline text-primary font-label text-label-sm hover:border-primary whitespace-nowrap shrink-0"
              >
                Enter manually
              </button>
            </div>
          )}

          {detectStatus === 'granted' && (
            <div className="flex flex-col gap-2 pt-1">
              {geocodeNote && (
                <span className="font-mono text-[11px] text-dark-muted">{geocodeNote}</span>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <div className="flex flex-col gap-1 min-w-0">
                  <label
                    htmlFor={`${idPrefix}-area-det`}
                    className="font-label text-label-sm text-dark-muted"
                  >
                    {t('loc.areaLabel')}
                  </label>
                  <input
                    id={`${idPrefix}-area-det`}
                    type="text"
                    value={value.area}
                    onChange={(e) => onChange({ ...value, area: e.target.value })}
                    placeholder="e.g. Connaught Place"
                    className="min-h-10 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none w-full"
                  />
                </div>
                <div className="flex flex-col gap-1 min-w-0">
                  <label
                    htmlFor={`${idPrefix}-city-det`}
                    className="font-label text-label-sm text-dark-muted"
                  >
                    {t('loc.cityLabel')}
                  </label>
                  <input
                    id={`${idPrefix}-city-det`}
                    type="text"
                    value={value.city}
                    onChange={(e) => onChange({ ...value, city: e.target.value })}
                    placeholder="e.g. New Delhi"
                    className="min-h-10 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none w-full"
                  />
                </div>
                <div className="flex flex-col gap-1 min-w-0">
                  <label
                    htmlFor={`${idPrefix}-pin-det`}
                    className="font-label text-label-sm text-dark-muted"
                  >
                    {t('loc.pincodeLabel')}
                  </label>
                  <input
                    id={`${idPrefix}-pin-det`}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={value.pincode}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                      })
                    }
                    placeholder="e.g. 110001"
                    className={`min-h-10 px-3 rounded-sm bg-dark-surface text-dark-on-surface border font-mono text-mono-sm focus:outline-none w-full ${
                      pincodeValid
                        ? 'border-dark-outline focus:border-primary'
                        : 'border-danger focus:border-danger'
                    }`}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {value.mode === 'manual' && (
        <div className="flex flex-col gap-2 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${idPrefix}-area-man`}
                className="font-label text-label-sm text-dark-muted"
              >
                Area / Locality <span className="text-primary">*</span>
              </label>
              <input
                id={`${idPrefix}-area-man`}
                type="text"
                value={value.area}
                onChange={(e) => onChange({ ...value, area: e.target.value })}
                placeholder="e.g. Connaught Place, Indiranagar"
                className="min-h-10 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none w-full"
              />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${idPrefix}-city-man`}
                className="font-label text-label-sm text-dark-muted"
              >
                City / District <span className="text-primary">*</span>
              </label>
              <input
                id={`${idPrefix}-city-man`}
                type="text"
                value={value.city}
                onChange={(e) => onChange({ ...value, city: e.target.value })}
                placeholder="e.g. New Delhi, Bengaluru"
                className="min-h-10 px-3 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none w-full"
              />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor={`${idPrefix}-pin-man`}
                className="font-label text-label-sm text-dark-muted"
              >
                Pincode (recommended)
              </label>
              <input
                id={`${idPrefix}-pin-man`}
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={value.pincode}
                onChange={(e) =>
                  onChange({
                    ...value,
                    pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                  })
                }
                placeholder="e.g. 110001"
                className={`min-h-10 px-3 rounded-sm bg-dark-surface text-dark-on-surface border font-mono text-mono-sm focus:outline-none w-full ${
                  pincodeValid
                    ? 'border-dark-outline focus:border-primary'
                    : 'border-danger focus:border-danger'
                }`}
              />
              {!pincodeValid && (
                <span className="font-mono text-[10px] text-danger">
                  Enter exactly 6 digits
                </span>
              )}
            </div>
          </div>
          <span className="font-label text-label-sm text-dark-muted">
            {t('loc.manualHelper')}
          </span>
        </div>
      )}

      {/* Privacy Rule Chip */}
      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm bg-dark-surface/80 border border-dark-outline font-mono text-[11px] text-dark-muted">
        <span
          className="material-symbols-outlined text-label-md text-primary shrink-0"
          aria-hidden="true"
        >
          shield_lock
        </span>
        <span>
          {t('loc.privacyChip')}
        </span>
      </div>
    </div>
  );
}
