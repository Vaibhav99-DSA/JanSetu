import { LocateFixed } from 'lucide-react';
import { useState } from 'react';

interface LocationPickerMapProps {
  latitude?: number;
  longitude?: number;
  taluka: string;
  onChange: (location: { latitude?: number; longitude?: number }) => void;
}

export function LocationPickerMap({ latitude, longitude, taluka, onChange }: LocationPickerMapProps) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');

  const update = (key: 'latitude' | 'longitude', value: string) => {
    setError('');
    onChange({
      latitude: key === 'latitude' ? (value ? Number(value) : undefined) : latitude,
      longitude: key === 'longitude' ? (value ? Number(value) : undefined) : longitude,
    });
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError('Location access is not available in this browser.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        onChange({ latitude: coords.latitude, longitude: coords.longitude });
        setLocating(false);
      },
      () => {
        setError('Could not read your location. Check browser permission or enter coordinates below.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };

  return (
    <fieldset className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <legend className="text-xs font-semibold text-slate-800">Complaint location</legend>
          <p className="mt-0.5 text-[11px] text-slate-500">Optional coordinates for {taluka || 'your area'}.</p>
        </div>
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 px-2.5 py-1.5 text-[11px] font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-60"
        >
          <LocateFixed size={13} />
          {locating ? 'Finding location…' : 'Use my location'}
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-[10px] font-medium text-slate-600">
          Latitude
          <input
            type="number"
            min="-90"
            max="90"
            step="any"
            value={latitude ?? ''}
            onChange={(event) => update('latitude', event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-700"
            aria-label="Latitude"
          />
        </label>
        <label className="text-[10px] font-medium text-slate-600">
          Longitude
          <input
            type="number"
            min="-180"
            max="180"
            step="any"
            value={longitude ?? ''}
            onChange={(event) => update('longitude', event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-blue-700"
            aria-label="Longitude"
          />
        </label>
      </div>
      {error && <p className="mt-2 text-[10px] text-red-700" role="alert">{error}</p>}
    </fieldset>
  );
}
