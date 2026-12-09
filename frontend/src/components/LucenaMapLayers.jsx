import React, { useMemo } from 'react';
import { Marker, Pane, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import lucenaBarangays from '../data/lucenaBarangays_simplified.json';
import { escapeHtml } from '../utils/htmlEscape';

export const normalizeBarangayName = (value = '') =>
  String(value)
    .toLowerCase()
    .replace(/\(pob\.\)/g, '')
    .replace(/\bpoblacion\b/g, '')
    .replace(/\bbrgy\.?\b/g, 'barangay')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function MapBasemapLayer({ mapStyle = 'street' }) {
  if (mapStyle === 'satellite') {
    return (
      <>
        <TileLayer
          key="esri-satellite"
          attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
        />
        <TileLayer
          key="esri-ref-labels"
          attribution=""
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
          opacity={0.78}
        />
      </>
    );
  }
  return (
    <TileLayer
      key="osm-street"
      attribution="&copy; OpenStreetMap contributors"
      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      maxZoom={19}
    />
  );
}

export function MapBasemapToggle({ mapStyle = 'street', onChange, className = '' }) {
  return (
    <div
      role="group"
      aria-label="Map layer style"
      className={`inline-flex items-center rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur ${className}`}
    >
      {[
        { key: 'street', label: 'Street Map' },
        { key: 'satellite', label: 'Satellite' },
      ].map((opt) => {
        const active = mapStyle === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange?.(opt.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-black transition ${
              active
                ? 'bg-[#0f4b94] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function computeGeometryCenter(geometry) {
  if (!geometry?.coordinates) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  const visit = (coords) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const lng = coords[0];
      const lat = coords[1];
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    } else {
      coords.forEach(visit);
    }
  };
  visit(geometry.coordinates);
  if (!Number.isFinite(minLat) || !Number.isFinite(minLng)) return null;
  return [(minLat + maxLat) / 2, (minLng + maxLng) / 2];
}

const PRECOMPUTED_BARANGAY_LABELS = (lucenaBarangays?.features || [])
  .map((feature) => {
    const name = feature?.properties?.brgy_name;
    if (!name) return null;
    const position = computeGeometryCenter(feature.geometry);
    if (!position) return null;
    return { name, norm: normalizeBarangayName(name), position };
  })
  .filter(Boolean);

export function BarangayNameLabelsLayer({
  selectedBarangayName = '',
  darkBasemap = false,
  compact = false,
}) {
  const normalizedSelected = normalizeBarangayName(selectedBarangayName);
  const labelPoints = useMemo(() => PRECOMPUTED_BARANGAY_LABELS, []);

  return (
    <Pane name="barangay-labels-pane" style={{ zIndex: 460, pointerEvents: 'none' }}>
      {labelPoints.map((item) => {
        const isSelected = Boolean(normalizedSelected && item.norm === normalizedSelected);
        const safeText = escapeHtml(item.name);
        const bg = isSelected
          ? '#0f4b94'
          : darkBasemap
            ? 'rgba(15, 23, 42, 0.82)'
            : 'rgba(255, 255, 255, 0.90)';
        const color = isSelected
          ? '#ffffff'
          : darkBasemap
            ? '#f8fafc'
            : '#0f172a';
        const border = isSelected
          ? '2px solid #ffffff'
          : darkBasemap
            ? '1px solid rgba(255,255,255,0.35)'
            : '1px solid rgba(15, 75, 148, 0.28)';
        const fontSize = isSelected ? '12px' : compact ? '10px' : '11px';
        const padding = isSelected ? '3px 8px' : '2px 6px';

        const icon = L.divIcon({
          className: 'barangay-name-label-marker',
          html: `<div style="display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;pointer-events:none;background:${bg};color:${color};border:${border};border-radius:999px;padding:${padding};font-size:${fontSize};font-weight:800;letter-spacing:0.01em;box-shadow:0 2px 6px rgba(15,23,42,0.22);line-height:1.15;">${safeText}</div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        return (
          <Marker
            key={`${item.name}-${isSelected ? 'sel' : 'base'}-${darkBasemap ? 'sat' : 'str'}`}
            position={item.position}
            icon={icon}
            interactive={false}
            keyboard={false}
          />
        );
      })}
    </Pane>
  );
}
