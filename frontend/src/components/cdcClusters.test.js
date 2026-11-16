import L from 'leaflet';
import { createCdcClusterGroup, revealCdc } from './cdcClusters';

jest.unmock('leaflet');
let map, container, group, svg;
const position = [13.9411, 121.6177];
const marker = (id, latlng = position) => L.marker(latlng, {
  cdcId: id, icon: L.divIcon({ html: String(id) }),
}).bindPopup(`Center ${id}`);

beforeEach(() => {
  svg = L.Browser.svg;
  L.Browser.svg = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  Object.defineProperties(container, { clientWidth: { value: 900 }, clientHeight: { value: 600 } });
  map = L.map(container, { zoomAnimation: false, maxZoom: 18, preferCanvas: false }).setView(position, 15);
  group = createCdcClusterGroup().addTo(map);
});
afterEach(() => { map.remove(); container.remove(); L.Browser.svg = svg; });

test('overlapping CDCs form one numbered cluster, while a distant CDC stays separate', () => {
  const a = marker(1), b = marker(2), distant = marker(3, [13.95, 121.65]);
  group.addLayers([a, b, distant]);
  const parent = group.getVisibleParent(a);
  expect(parent).toBe(group.getVisibleParent(b));
  expect(parent.getChildCount()).toBe(2);
  expect(group.getVisibleParent(distant)).toBe(distant);
  expect(container.querySelector('.cdc-map-cluster')).toHaveTextContent('2');
});

test('zooming closer automatically separates nearby centers', () => {
  const a = marker(1), b = marker(2, [13.9411, 121.6182]);
  group.addLayers([a, b]);
  expect(group.getVisibleParent(a)).toBe(group.getVisibleParent(b));
  map.setZoom(18);
  expect(group.getVisibleParent(a)).toBe(a);
  expect(group.getVisibleParent(b)).toBe(b);
});

test('max-zoom cluster click spreads coincident pins and closing restores coordinates', () => {
  map.setZoom(18);
  const a = marker(1), b = marker(2);
  group.addLayers([a, b]);
  const parent = group.getVisibleParent(a);
  parent.fire('click', { originalEvent: { keyCode: 0 } }, true);
  expect(a.getLatLng().equals(b.getLatLng())).toBe(false);
  group.unspiderfy();
  expect(a.getLatLng().equals(L.latLng(position))).toBe(true);
  expect(b.getLatLng().equals(L.latLng(position))).toBe(true);
});

test('a list selection reveals a coincident CDC and directly opens its own popup', () => {
  map.setZoom(18);
  const a = marker(1), b = marker(2);
  group.addLayers([a, b]);
  revealCdc(group, 2);
  expect(b.isPopupOpen()).toBe(true);
  expect(a.isPopupOpen()).toBe(false);
  expect(b.getPopup().getContent()).toBe('Center 2');
});

test('a list selection reveals a CDC from a zoomed-out cluster', () => {
  const a = marker(1), b = marker(2, [13.9411, 121.6182]);
  group.addLayers([a, b]);
  revealCdc(group, 2);
  expect(map.getZoom()).toBeGreaterThan(15);
  expect(b.isPopupOpen()).toBe(true);
});

test('filtered markers cannot be opened and do not remain in clusters', () => {
  const a = marker(1), b = marker(2);
  group.addLayers([a, b]);
  group.removeLayer(b);
  revealCdc(group, 2);
  expect(b.isPopupOpen()).toBe(false);
  expect(group.getLayers()).toEqual([a]);
});
