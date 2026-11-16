import L from 'leaflet';
import 'leaflet.markercluster';

export function createCdcClusterGroup() {
  return L.markerClusterGroup({
    // Group only nearby pins; distant centers remain individually selectable.
    maxClusterRadius: 38,
    showCoverageOnHover: false,
    zoomToBoundsOnClick: true,
    spiderfyOnMaxZoom: true,
    spiderfyDistanceMultiplier: 1.8,
    animate: false,
    spiderLegPolylineOptions: { weight: 1.5, color: '#64748b', opacity: 0.8 },
    iconCreateFunction: (cluster) => {
      const count = cluster.getChildCount();
      return L.divIcon({
        className: 'cdc-map-cluster',
        html: `<span aria-label="${count} nearby CDCs. Activate to expand.">${count}</span>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      });
    },
  });
}

// The plugin reveals an individual marker by zooming or spreading coincident
// pins, then opens the existing popup without requiring another click.
export function revealCdc(group, id) {
  const marker = group.getLayers().find(layer => String(layer.options.cdcId) === String(id));
  if (!marker) return;
  let active = true;
  group.zoomToShowLayer(marker, () => {
    if (active && group.hasLayer(marker)) marker.openPopup();
  });
  return () => { active = false; };
}
