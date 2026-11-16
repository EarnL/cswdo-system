import L from 'leaflet';
import { installPublicMapGestures } from './publicMapGestures';

jest.unmock('leaflet');
let map, container, cleanup, supports3d;
const wheel = (target, options = {}) => {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: 450, clientY: 300, ...options });
  target.dispatchEvent(event);
  jest.advanceTimersByTime(100);
  return event;
};
beforeEach(() => {
  jest.useFakeTimers();
  // jsdom has no CSS transform engine; modern laptop browsers support the
  // fractional zoom capability Leaflet enables through this feature flag.
  supports3d = L.Browser.any3d;
  L.Browser.any3d = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  Object.defineProperties(container, {
    clientWidth: { value: 900 }, clientHeight: { value: 600 },
    offsetWidth: { value: 900 }, offsetHeight: { value: 600 },
  });
  container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 600, right: 900, bottom: 600 });
  map = L.map(container, { zoomAnimation: false, zoomSnap: 0, minZoom: 10, maxZoom: 15, scrollWheelZoom: true, touchZoom: true }).setView([13.9411, 121.6177], 12);
  cleanup = installPublicMapGestures(map);
});
afterEach(() => { cleanup(); map.remove(); container.remove(); L.Browser.any3d = supports3d; jest.useRealTimers(); });

test('real Leaflet mouse-wheel zoom works in both directions and prevents page scrolling', () => {
  expect(wheel(container).defaultPrevented).toBe(true);
  const enlarged = map.getZoom();
  expect(enlarged).toBeGreaterThan(12);
  wheel(container, { deltaY: 120 });
  expect(map.getZoom()).toBeLessThan(enlarged);
});

test('small two-finger scroll deltas zoom through Leaflet', () => {
  wheel(container, { deltaY: -3 });
  expect(map.getZoom()).toBeGreaterThan(12);
});

test('precision-touchpad Ctrl+wheel pinches cancel browser zoom and zoom the map once', () => {
  const event = wheel(container, { ctrlKey: true, deltaY: -2 });
  expect(event.defaultPrevented).toBe(true);
  expect(map.getZoom()).toBeCloseTo(12.02);
  wheel(container, { ctrlKey: true, deltaY: 2 });
  expect(map.getZoom()).toBeCloseTo(12);
});

test('pinches are captured even when popup content would stop wheel bubbling', () => {
  const popup = document.createElement('div');
  popup.className = 'leaflet-popup';
  popup.addEventListener('wheel', (event) => event.stopPropagation());
  container.appendChild(popup);
  expect(wheel(popup, { ctrlKey: true, deltaY: -10 }).defaultPrevented).toBe(true);
  expect(map.getZoom()).toBeCloseTo(12.1);
  const normal = wheel(popup, { deltaY: 10 });
  expect(normal.defaultPrevented).toBe(false);
  expect(map.getZoom()).toBeCloseTo(12.1);
});

test('Safari gesture events zoom the map and suppress native page pinch zoom', () => {
  const gesture = (type, scale) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'scale', { value: scale });
    container.dispatchEvent(event);
    jest.advanceTimersByTime(20);
    expect(event.defaultPrevented).toBe(true);
  };
  gesture('gesturestart', 1);
  gesture('gesturechange', 2);
  gesture('gestureend', 2);
  expect(map.getZoom()).toBeCloseTo(13);
});

test('respects zoom limits and leaves events outside the map alone', () => {
  map.setZoom(15);
  expect(wheel(container, { ctrlKey: true }).defaultPrevented).toBe(true);
  expect(map.getZoom()).toBe(15);
  const outside = wheel(document.body, { ctrlKey: true });
  expect(outside.defaultPrevented).toBe(false);
});

test('removes gesture listeners and cancels pending zoom work on unmount', () => {
  container.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -5 }));
  cleanup();
  jest.advanceTimersByTime(100);
  expect(map.getZoom()).toBe(12);
  expect(wheel(container, { ctrlKey: true, deltaY: 0 }).defaultPrevented).toBe(true); // Leaflet's original listener remains.
});
