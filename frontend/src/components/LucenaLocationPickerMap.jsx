import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleMarker, GeoJSON, MapContainer, Marker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import api from '../api';
import lucenaBarangays from '../data/lucenaBarangays_simplified.json';
import {
  BarangayNameLabelsLayer,
  MapBasemapLayer,
  MapBasemapToggle,
  normalizeBarangayName,
} from './LucenaMapLayers';

const DEFAULT_MAP_CENTER = [13.9411, 121.6177];
const LUCENA_BOUNDS = L.geoJSON(lucenaBarangays).getBounds();

const insideRing = (point, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i];
    const [a, b] = ring[j];
    const cross = (point[0] - x) * (b - y) - (point[1] - y) * (a - x);
    if (
      Math.abs(cross) < 1e-10
      && point[0] >= Math.min(x, a) && point[0] <= Math.max(x, a)
      && point[1] >= Math.min(y, b) && point[1] <= Math.max(y, b)
    ) {
      return true;
    }
    if ((y > point[1]) !== (b > point[1]) && point[0] < ((a - x) * (point[1] - y)) / (b - y) + x) {
      inside = !inside;
    }
  }
  return inside;
};

export const insideBarangayPolygon = (point, geometry) => {
  if (!geometry) return true;
  const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
  return polygons.some(
    (rings) => insideRing(point, rings[0]) && !rings.slice(1).some((ring) => insideRing(point, ring)),
  );
};

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function MapInteractionHandler({ onPick, searchTarget, selectedFeature }) {
  const map = useMap();

  useMapEvents({
    click(event) {
      onPick(event.latlng);
    },
  });

  useEffect(() => {
    if (!selectedFeature) return;
    try {
      const bounds = L.geoJSON(selectedFeature).getBounds();
      if (bounds?.isValid?.()) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 16 });
      }
    } catch {
      // ignore invalid bounds
    }
  }, [selectedFeature, map]);

  useEffect(() => {
    if (!searchTarget) return;
    map.flyTo(searchTarget, 17, { duration: 0.7 });
  }, [searchTarget, map]);

  return null;
}

export default function LucenaLocationPickerMap({
  barangayName = '',
  latitude = '',
  longitude = '',
  onChange,
  onAddressDetected = null,
  excludeCdcId = null,
  confirmed = false,
  onConfirmChange = null,
  error = '',
}) {
  const [mapStyle, setMapStyle] = useState('satellite');
  const [expanded, setExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const [searchTarget, setSearchTarget] = useState(null);
  const [searchStatus, setSearchStatus] = useState('');
  const [pinError, setPinError] = useState('');
  const [detectedPlace, setDetectedPlace] = useState('');
  const [existingCdcs, setExistingCdcs] = useState([]);

  const selectedFeature = useMemo(() => {
    const norm = normalizeBarangayName(barangayName);
    if (!norm) return null;
    return (lucenaBarangays?.features || []).find(
      (f) => normalizeBarangayName(f?.properties?.brgy_name) === norm,
    ) || null;
  }, [barangayName]);

  useEffect(() => {
    let alive = true;
    api.get('/public-map/', { silent: true })
      .then((res) => {
        if (!alive) return;
        const rows = Array.isArray(res.data) ? res.data : res.data?.barangays || [];
        const centers = [];
        rows.forEach((row) => {
          (row.centers || []).forEach((c) => {
            if (c.latitude != null && c.longitude != null && String(c.id) !== String(excludeCdcId || '')) {
              centers.push({
                id: c.id,
                name: c.name,
                barangay: row.barangay || row.name || '',
                lat: Number(c.latitude),
                lng: Number(c.longitude),
              });
            }
          });
        });
        setExistingCdcs(centers);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [excludeCdcId]);

  const parsedPosition = useMemo(() => {
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
      return [lat, lng];
    }
    return null;
  }, [latitude, longitude]);

  const nearbyCenter = useMemo(() => {
    if (!parsedPosition || !existingCdcs.length) return null;
    const [lat, lng] = parsedPosition;
    for (const cdc of existingCdcs) {
      const dist = haversineMeters(lat, lng, cdc.lat, cdc.lng);
      if (dist <= 35) return { ...cdc, distance: Math.round(dist) };
    }
    return null;
  }, [parsedPosition, existingCdcs]);

  const reverseGeocode = useCallback(async (lat, lng) => {
    setDetectedPlace('Checking street & nearby landmark...');
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { signal: controller.signal },
      );
      clearTimeout(timeout);
      if (!res.ok) throw new Error('reverse failed');
      const data = await res.json();
      const addr = data?.address || {};
      const parts = [
        addr.amenity || addr.building || addr.public_building || '',
        addr.road || addr.residential || addr.neighbourhood || '',
        addr.suburb || addr.village || barangayName || '',
        addr.city || 'Lucena City',
      ].filter(Boolean);
      const resolved = parts.join(', ') || data?.display_name || `Barangay ${barangayName}, Lucena City`;
      setDetectedPlace(resolved);
      onAddressDetected?.(resolved);
    } catch {
      const fallback = barangayName ? `Barangay ${barangayName}, Lucena City, Quezon` : 'Lucena City, Quezon';
      setDetectedPlace(fallback);
      onAddressDetected?.(fallback);
    }
  }, [barangayName, onAddressDetected]);

  const handlePick = useCallback((latlng, prefilledAddress = '') => {
    const lat = Number(latlng.lat.toFixed(6));
    const lng = Number(latlng.lng.toFixed(6));
    if (selectedFeature && !insideBarangayPolygon([lng, lat], selectedFeature.geometry)) {
      setPinError(`Location must be inside Barangay ${barangayName}. Click inside the highlighted boundary.`);
      return;
    }
    setPinError('');
    onChange?.({ latitude: String(lat), longitude: String(lng) });
    onConfirmChange?.(false);
    if (prefilledAddress) {
      setDetectedPlace(prefilledAddress);
      onAddressDetected?.(prefilledAddress);
    } else {
      reverseGeocode(lat, lng);
    }
  }, [selectedFeature, barangayName, onChange, onConfirmChange, onAddressDetected, reverseGeocode]);

  const selectSuggestion = useCallback((item) => {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const shortAddr = (item.display_name || '').split(',').slice(0, 4).join(', ').trim();
    setSearchTarget([lat, lng]);
    setSearchSuggestions([]);
    setSearchQuery(shortAddr);
    setSearchStatus(`Pinned & address filled: ${shortAddr}`);
    handlePick({ lat, lng }, shortAddr);
  }, [handlePick]);

  // Automatic debounced location search as the user types
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setSearchSuggestions([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchStatus('Searching Lucena City...');
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(`${q}, ${barangayName ? `${barangayName}, ` : ''}Lucena City, Quezon, Philippines`)}`,
          { signal: controller.signal },
        );
        const data = await res.json();
        if (Array.isArray(data) && data.length) {
          setSearchSuggestions(data);
          setSearchStatus(`${data.length} matching place(s) found — click one to auto-pin & fill address.`);
        } else {
          setSearchSuggestions([]);
          setSearchStatus('No landmark found. Switch to Satellite view and click directly on the CDC building.');
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setSearchSuggestions([]);
          setSearchStatus('Auto-search unavailable offline. Click directly on the map to pin the CDC building.');
        }
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, barangayName]);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    if (searchSuggestions.length > 0) {
      selectSuggestion(searchSuggestions[0]);
      return;
    }
    setSearchStatus('Searching Lucena City...');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(`${q}, ${barangayName ? `${barangayName}, ` : ''}Lucena City, Quezon, Philippines`)}`,
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length) {
        selectSuggestion(data[0]);
      } else {
        setSearchStatus('Landmark not found. Switch to Satellite view and click directly on the CDC building.');
      }
    } catch {
      setSearchStatus('Search unavailable offline. Click directly on the map to pin the CDC building.');
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-black uppercase tracking-wider text-[#0f4b94]">
            Interactive Lucena City CDC Location Picker
          </p>
          <p className="text-xs text-slate-600">
            Use <strong>Satellite</strong> view to locate the exact barangay hall or CDC roof, then click or drag the pin inside{' '}
            <strong>{barangayName ? `Barangay ${barangayName}` : 'your selected barangay'}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MapBasemapToggle mapStyle={mapStyle} onChange={setMapStyle} />
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            {expanded ? 'Compact Map' : 'Expand Map'}
          </button>
        </div>
      </div>

      {/* Auto-Search Bar with Live Suggestions */}
      <div className="relative">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearch();
              }
            }}
            placeholder="Type street, purok, barangay hall, or landmark (auto-searches)..."
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0f4b94] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSearch}
            className="rounded-xl bg-[#0f4b94] px-4 py-2 text-xs font-black text-white hover:bg-[#0b3b76]"
          >
            Find &amp; Pin
          </button>
        </div>
        {searchSuggestions.length > 0 ? (
          <div className="mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
            {searchSuggestions.map((item) => (
              <button
                key={`${item.place_id}-${item.lat}-${item.lon}`}
                type="button"
                onClick={() => selectSuggestion(item)}
                className="flex w-full items-start justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5 text-left text-xs transition last:border-b-0 hover:bg-sky-50"
              >
                <span className="font-semibold text-slate-800">{item.display_name}</span>
                <span className="shrink-0 rounded-md bg-sky-100 px-2 py-0.5 text-[10px] font-black text-[#0f4b94]">Auto-Pin</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {searchStatus ? <p className="text-xs font-medium text-slate-600">{searchStatus}</p> : null}
      {pinError || error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
          {pinError || error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-slate-300 shadow-inner">
        <MapContainer
          center={parsedPosition || DEFAULT_MAP_CENTER}
          zoom={14}
          maxZoom={19}
          bounds={LUCENA_BOUNDS}
          style={{ height: expanded ? '540px' : '420px', width: '100%' }}
        >
          <MapBasemapLayer mapStyle={mapStyle} />
          <GeoJSON
            key={`picker-geo-${barangayName}-${mapStyle}`}
            data={lucenaBarangays}
            style={(feature) => {
              const isSelected = Boolean(
                barangayName && normalizeBarangayName(feature?.properties?.brgy_name) === normalizeBarangayName(barangayName),
              );
              return {
                color: isSelected ? '#facc15' : mapStyle === 'satellite' ? '#93c5fd' : '#2563eb',
                weight: isSelected ? 3.5 : 1.2,
                fillColor: isSelected ? '#2563eb' : '#0f172a',
                fillOpacity: isSelected ? 0.14 : barangayName ? 0.22 : 0.04,
              };
            }}
          />
          <BarangayNameLabelsLayer
            selectedBarangayName={barangayName}
            darkBasemap={mapStyle === 'satellite'}
          />
          <MapInteractionHandler
            onPick={handlePick}
            searchTarget={searchTarget}
            selectedFeature={selectedFeature}
          />

          {/* Existing registered CDC reference markers */}
          {existingCdcs.map((cdc) => (
            <CircleMarker
              key={`existing-cdc-${cdc.id}`}
              center={[cdc.lat, cdc.lng]}
              radius={6}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#0284c7', fillOpacity: 0.9 }}
            >
              <Tooltip direction="top">Existing CDC: {cdc.name}</Tooltip>
            </CircleMarker>
          ))}

          {/* Active Selected Pin */}
          {parsedPosition ? (
            <Marker
              position={parsedPosition}
              draggable
              eventHandlers={{
                dragend(event) {
                  handlePick(event.target.getLatLng());
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -16]} permanent>
                Pinned CDC Building
              </Tooltip>
            </Marker>
          ) : null}
        </MapContainer>
      </div>

      {/* Live Feedback Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
        <div className="min-w-0">
          {parsedPosition ? (
            <>
              <p className="font-bold text-slate-900">
                Pinned Coordinates: <span className="font-mono text-[#0f4b94]">{parsedPosition[0].toFixed(5)}, {parsedPosition[1].toFixed(5)}</span>
              </p>
              {detectedPlace ? <p className="mt-0.5 text-slate-600">Detected landmark/street: <strong>{detectedPlace}</strong></p> : null}
            </>
          ) : (
            <p className="font-semibold text-amber-700">No pin placed yet — click on the CDC building inside the highlighted barangay.</p>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0284c7]" /> Existing CDCs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-[#facc15] bg-[#2563eb]" /> Allowed Boundary
          </span>
        </div>
      </div>

      {nearbyCenter ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
          ⚠ Warning: This pin is only <strong>{nearbyCenter.distance}m</strong> from existing CDC <strong>{nearbyCenter.name}</strong>. Make sure you are not pinning an already-registered center.
        </div>
      ) : null}

      {onConfirmChange && parsedPosition ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-semibold text-emerald-950">
          <input
            type="checkbox"
            checked={Boolean(confirmed)}
            onChange={(e) => onConfirmChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-emerald-600"
          />
          <span>
            I verified on Satellite / Street view that this pin marks the actual Child Development Center facility building (subject to CSWDO ocular inspection).
          </span>
        </label>
      ) : null}
    </div>
  );
}
