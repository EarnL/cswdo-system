import React, { useMemo, useState } from 'react';
import { Marker, Pane, TileLayer, useMap, useMapEvents } from 'react-leaflet';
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

export function formatShortBarangayLabel(name = '') {
  const cleaned = String(name).trim();
  const pobMatch = cleaned.match(/^Barangay\s+(\d+)\s*\(Pob\.?\)$/i);
  if (pobMatch) return `Brgy. ${pobMatch[1]}`;
  return cleaned.replace(/\s*\(Pob\.?\)$/i, '');
}

export function getRecognitionBadgeInfo(cdc = {}) {
  const level = String(cdc?.recognition_level || '').trim();
  const status = String(cdc?.accreditation_status || '').trim();
  if (cdc?.is_accredited || status === 'accredited') {
    if (level.includes('3')) {
      return {
        label: 'ECCD Recognized · Level 3',
        shortLabel: 'Level 3',
        pillClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        dotColor: '#059669',
      };
    }
    if (level.includes('2')) {
      return {
        label: 'ECCD Recognized · Level 2',
        shortLabel: 'Level 2',
        pillClass: 'bg-blue-100 text-blue-800 border-blue-200',
        dotColor: '#1d4ed8',
      };
    }
    if (level.includes('1')) {
      return {
        label: 'ECCD Recognized · Level 1',
        shortLabel: 'Level 1',
        pillClass: 'bg-teal-100 text-teal-800 border-teal-200',
        dotColor: '#0d9488',
      };
    }
    return {
      label: 'ECCD Recognized',
      shortLabel: 'Recognized',
      pillClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      dotColor: '#059669',
    };
  }
  return {
    label: status === 'under_review' ? 'Registered · Under Evaluation' : 'Registered · Pending Recognition',
    shortLabel: status === 'under_review' ? 'Under Evaluation' : 'Pending Recognition',
    pillClass: 'bg-amber-100 text-amber-800 border-amber-200',
    dotColor: '#d97706',
  };
}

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

function computeGeometryMetrics(geometry) {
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
  const latSpan = maxLat - minLat;
  const lngSpan = maxLng - minLng;
  return {
    position: [(minLat + maxLat) / 2, (minLng + maxLng) / 2],
    bboxArea: latSpan * lngSpan,
  };
}

const PRECOMPUTED_BARANGAY_LABELS = (lucenaBarangays?.features || [])
  .map((feature) => {
    const name = feature?.properties?.brgy_name;
    if (!name) return null;
    const metrics = computeGeometryMetrics(feature.geometry);
    if (!metrics) return null;
    const isPobNumbered = /^Barangay\s+\d+/i.test(name);
    // Large outer barangays remain crisp and non-overlapping at city zoom; tiny Poblacion polygons appear on zoom >= 13.7
    const minZoom = isPobNumbered || metrics.bboxArea < 0.00012 ? 13.7 : 11.5;
    return {
      name,
      shortName: formatShortBarangayLabel(name),
      norm: normalizeBarangayName(name),
      position: metrics.position,
      minZoom,
    };
  })
  .filter(Boolean);

function ZoomTracker({ onZoom }) {
  const map = useMap();
  useMapEvents?.({
    zoomend() {
      if (map?.getZoom) onZoom(map.getZoom());
    },
  });
  return null;
}

export function BarangayNameLabelsLayer({
  selectedBarangayName = '',
  darkBasemap = false,
  compact = false,
}) {
  const map = useMap?.();
  const initialZoom = typeof map?.getZoom === 'function' ? map.getZoom() : 12.5;
  const [zoom, setZoom] = useState(initialZoom);
  const normalizedSelected = normalizeBarangayName(selectedBarangayName);

  const visibleLabels = useMemo(
    () =>
      PRECOMPUTED_BARANGAY_LABELS.filter((item) => {
        const isSelected = Boolean(normalizedSelected && item.norm === normalizedSelected);
        if (isSelected) return true;
        return zoom >= item.minZoom;
      }),
    [zoom, normalizedSelected],
  );

  return (
    <>
      {typeof useMapEvents === 'function' ? <ZoomTracker onZoom={setZoom} /> : null}
      <Pane name="barangay-labels-pane" style={{ zIndex: 455, pointerEvents: 'none' }}>
        {visibleLabels.map((item) => {
          const isSelected = Boolean(normalizedSelected && item.norm === normalizedSelected);
          const safeText = escapeHtml(isSelected ? item.name : item.shortName);

          const html = isSelected
            ? `<div style="display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;pointer-events:none;background:#0f4b94;color:#ffffff;border:1.5px solid #ffffff;border-radius:999px;padding:3px 9px;font-size:11.5px;font-weight:800;letter-spacing:0.01em;box-shadow:0 2px 8px rgba(15,23,42,0.32);line-height:1.15;">${safeText}</div>`
            : `<div style="display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;pointer-events:none;color:${darkBasemap ? '#f8fafc' : '#0f172a'};font-size:${compact ? '10.5px' : '11px'};font-weight:800;letter-spacing:0.02em;text-shadow:${darkBasemap ? '0 1px 3px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.85)' : '-1px -1px 0 rgba(255,255,255,0.95), 1px -1px 0 rgba(255,255,255,0.95), -1px 1px 0 rgba(255,255,255,0.95), 1px 1px 0 rgba(255,255,255,0.95), 0 1px 3px rgba(255,255,255,0.9)'};line-height:1.1;">${safeText}</div>`;

          const icon = L.divIcon({
            className: 'barangay-name-label-marker',
            html,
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
    </>
  );
}
