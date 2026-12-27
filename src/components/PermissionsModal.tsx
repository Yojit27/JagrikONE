import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export const PERMS_PROMPTED_KEY = 'jagrikone_perms_prompted';

export type PermStatus = 'granted' | 'denied' | 'prompt' | 'unavailable';

export interface PermissionsSnapshot {
  location: PermStatus;
  camera: PermStatus;
  microphone: PermStatus;
}

export async function queryDevicePermissions(): Promise<PermissionsSnapshot> {
  const hasGeo = typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
  const hasMedia =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  const queryOne = async (
    name: PermissionName,
    supported: boolean
  ): Promise<PermStatus> => {
    if (!supported) return 'unavailable';
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'prompt';
    }
    try {
      const res = await navigator.permissions.query({ name });
      if (res.state === 'granted') return 'granted';
      if (res.state === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'prompt';
    }
  };

  const [location, camera, microphone] = await Promise.all([
    queryOne('geolocation' as PermissionName, hasGeo),
    queryOne('camera' as PermissionName, hasMedia),
    queryOne('microphone' as PermissionName, hasMedia),
  ]);

  return { location, camera, microphone };
}

interface PermissionsModalProps {
  open: boolean;
  onClose: (markPrompted?: boolean) => void;
  onLocationGranted: (coords: { lat: number; lng: number; accuracy: number | null }) => void;
  onCompleteToast?: (msg: string) => void;
}

export function PermissionsModal({
  open,
  onClose,
  onLocationGranted,
  onCompleteToast,
}: PermissionsModalProps) {
  const { t } = useLanguage();
  const [statuses, setStatuses] = useState<PermissionsSnapshot>({
    location: 'prompt',
    camera: 'prompt',
    microphone: 'prompt',
  });
  const [hints, setHints] = useState<{ location?: string; camera?: string; microphone?: string }>(
    {}
  );
  const [busyKey, setBusyKey] = useState<'all' | 'location' | 'camera' | 'microphone' | null>(null);

  const refreshStatuses = useCallback(async () => {
    const snap = await queryDevicePermissions();
    setStatuses(snap);
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshStatuses();
  }, [open, refreshStatuses]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const requestLocation = useCallback((): Promise<PermStatus> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setStatuses((prev) => ({ ...prev, location: 'unavailable' }));
        setHints((prev) => ({ ...prev, location: t('perm.unavailableHint') }));
        resolve('unavailable');
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setStatuses((prev) => ({ ...prev, location: 'granted' }));
          setHints((prev) => ({ ...prev, location: undefined }));
          onLocationGranted({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? null,
          });
          resolve('granted');
        },
        (err) => {
          if (err.code === 1) {
            setStatuses((prev) => ({ ...prev, location: 'denied' }));
            setHints((prev) => ({ ...prev, location: t('perm.blockedHint') }));
            resolve('denied');
          } else {
            setStatuses((prev) => ({ ...prev, location: 'prompt' }));
            setHints((prev) => ({ ...prev, location: t('perm.retryHint') }));
            resolve('prompt');
          }
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
      );
    });
  }, [onLocationGranted, t]);

  const requestCamera = useCallback(async (): Promise<PermStatus> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setStatuses((prev) => ({ ...prev, camera: 'unavailable' }));
      setHints((prev) => ({ ...prev, camera: t('perm.unavailableHint') }));
      return 'unavailable';
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      // Immediately release camera hardware so the light turns off right away
      stream.getTracks().forEach((track) => track.stop());
      setStatuses((prev) => ({ ...prev, camera: 'granted' }));
      setHints((prev) => ({ ...prev, camera: undefined }));
      return 'granted';
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        setStatuses((prev) => ({ ...prev, camera: 'denied' }));
        setHints((prev) => ({ ...prev, camera: t('perm.blockedHint') }));
        return 'denied';
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setStatuses((prev) => ({ ...prev, camera: 'unavailable' }));
        setHints((prev) => ({ ...prev, camera: t('perm.unavailableHint') }));
        return 'unavailable';
      }
      setStatuses((prev) => ({ ...prev, camera: 'prompt' }));
      setHints((prev) => ({ ...prev, camera: t('perm.retryHint') }));
      return 'prompt';
    }
  }, [t]);

  const requestMicrophone = useCallback(async (): Promise<PermStatus> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setStatuses((prev) => ({ ...prev, microphone: 'unavailable' }));
      setHints((prev) => ({ ...prev, microphone: t('perm.unavailableHint') }));
      return 'unavailable';
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      // Immediately release microphone hardware so the indicator turns off right away
      stream.getTracks().forEach((track) => track.stop());
      setStatuses((prev) => ({ ...prev, microphone: 'granted' }));
      setHints((prev) => ({ ...prev, microphone: undefined }));
      return 'granted';
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        setStatuses((prev) => ({ ...prev, microphone: 'denied' }));
        setHints((prev) => ({ ...prev, microphone: t('perm.blockedHint') }));
        return 'denied';
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setStatuses((prev) => ({ ...prev, microphone: 'unavailable' }));
        setHints((prev) => ({ ...prev, microphone: t('perm.unavailableHint') }));
        return 'unavailable';
      }
      setStatuses((prev) => ({ ...prev, microphone: 'prompt' }));
      setHints((prev) => ({ ...prev, microphone: t('perm.retryHint') }));
      return 'prompt';
    }
  }, [t]);

  const handleEnableAll = async () => {
    setBusyKey('all');
    try {
      // Request sequentially inside the user's click gesture so browsers do not silently block prompts
      const locRes = await requestLocation();
      const camRes = await requestCamera();
      const micRes = await requestMicrophone();

      try {
        localStorage.setItem(PERMS_PROMPTED_KEY, '1');
      } catch {
        // ignore storage errors
      }

      if (locRes === 'granted' && camRes === 'granted' && micRes === 'granted') {
        onCompleteToast?.(t('perm.allEnabledToast'));
        onClose(true);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSingle = async (key: 'location' | 'camera' | 'microphone') => {
    setBusyKey(key);
    try {
      if (key === 'location') await requestLocation();
      if (key === 'camera') await requestCamera();
      if (key === 'microphone') await requestMicrophone();
    } finally {
      setBusyKey(null);
    }
  };

  if (!open) return null;

  const badgeClasses = (status: PermStatus) => {
    if (status === 'granted') {
      return 'bg-safe-surface border-safe text-on-safe-surface';
    }
    if (status === 'denied') {
      return 'bg-danger-surface border-danger text-on-danger-surface';
    }
    if (status === 'unavailable') {
      return 'bg-dark-surface border-dark-outline text-dark-muted';
    }
    return 'bg-dark-elevated border-dark-outline text-dark-muted';
  };

  const badgeLabel = (status: PermStatus) => {
    if (status === 'granted') return t('perm.statusAllowed');
    if (status === 'denied') return t('perm.statusBlocked');
    if (status === 'unavailable') return t('perm.statusUnavailable');
    return t('perm.statusNotSet');
  };

  const rows: Array<{
    key: 'location' | 'camera' | 'microphone';
    icon: string;
    title: string;
    desc: string;
    status: PermStatus;
    hint?: string;
  }> = [
    {
      key: 'location',
      icon: 'my_location',
      title: t('perm.locTitle'),
      desc: t('perm.locDesc'),
      status: statuses.location,
      hint: hints.location,
    },
    {
      key: 'camera',
      icon: 'photo_camera',
      title: t('perm.camTitle'),
      desc: t('perm.camDesc'),
      status: statuses.camera,
      hint: hints.camera,
    },
    {
      key: 'microphone',
      icon: 'mic',
      title: t('perm.micTitle'),
      desc: t('perm.micDesc'),
      status: statuses.microphone,
      hint: hints.microphone,
    },
  ];

  const allGranted =
    statuses.location === 'granted' &&
    statuses.camera === 'granted' &&
    statuses.microphone === 'granted';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('perm.title')}
      onClick={() => onClose(true)}
      className="backdrop-enter fixed inset-0 z-50 bg-dark-surface/90 flex items-center justify-center p-3 sm:p-gutter-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-sm bg-dark-card border border-dark-outline p-4 sm:p-6 flex flex-col gap-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="font-mono text-[10.5px] sm:text-mono-sm text-primary uppercase tracking-wider">
              {t('perm.eyebrow')}
            </span>
            <h2 className="font-headline text-[19px] sm:text-headline-md text-dark-on-card leading-tight">
              {t('perm.title')}
            </h2>
            <p className="font-body text-[12.5px] sm:text-body-md text-dark-muted leading-snug">
              {t('perm.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose(true)}
            aria-label={t('common.close')}
            className="w-9 h-9 shrink-0 rounded-full bg-dark-elevated border border-dark-outline text-dark-on-elevated flex items-center justify-center hover:border-primary transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* 3 Permission Rows */}
        <div className="flex flex-col divide-y divide-dark-outline border border-dark-outline rounded-sm bg-dark-surface overflow-hidden">
          {rows.map((row) => {
            const isBusy = busyKey === row.key || busyKey === 'all';
            const canAllow = row.status !== 'granted' && row.status !== 'unavailable';
            return (
              <div key={row.key} className="p-3 sm:p-3.5 flex flex-col gap-1.5">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`w-8 h-8 rounded-sm border shrink-0 flex items-center justify-center ${
                        row.status === 'granted'
                          ? 'bg-safe-surface border-safe text-on-safe-surface'
                          : row.status === 'denied'
                          ? 'bg-danger-surface border-danger text-on-danger-surface'
                          : 'bg-dark-card border-dark-outline text-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        {row.icon}
                      </span>
                    </span>
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-title text-[13.5px] sm:text-title-md text-dark-on-surface leading-tight">
                          {row.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-sm border font-mono text-[9.5px] uppercase tracking-wide whitespace-nowrap ${badgeClasses(
                            row.status
                          )}`}
                        >
                          {badgeLabel(row.status)}
                        </span>
                      </div>
                      <p className="font-label text-[11.5px] sm:text-label-sm text-dark-muted leading-snug">
                        {row.desc}
                      </p>
                    </div>
                  </div>

                  {canAllow && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSingle(row.key)}
                      className="shrink-0 min-h-8 px-2.5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[10.5px] uppercase text-primary hover:border-primary disabled:opacity-50 whitespace-nowrap"
                    >
                      {busyKey === row.key ? '...' : t('perm.allowOne')}
                    </button>
                  )}
                </div>

                {row.hint && (
                  <p className="font-mono text-[10.5px] text-on-danger-surface bg-danger-surface/80 border border-danger/60 px-2.5 py-1 rounded-sm leading-snug">
                    {row.hint}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => onClose(true)}
            className="min-h-10 sm:min-h-11 px-4 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-md hover:border-primary disabled:opacity-60 whitespace-nowrap"
          >
            {allGranted ? t('common.done') : t('perm.skipNow')}
          </button>

          <button
            type="button"
            disabled={busyKey !== null || allGranted}
            onClick={() => void handleEnableAll()}
            className="min-h-11 px-5 rounded-sm bg-primary text-on-primary font-label text-label-md font-semibold hover:bg-lime-soft transition-colors disabled:opacity-60 flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {allGranted ? 'check_circle' : 'verified_user'}
            </span>
            <span>
              {busyKey === 'all'
                ? t('perm.enablingAll')
                : allGranted
                ? t('perm.allEnabled')
                : t('perm.enableAll')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
