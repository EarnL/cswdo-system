// Keep browser zoom gestures inside the public map. Leaflet still handles
// ordinary mouse wheels, two-finger scrolling and touchscreen gestures.
export function installPublicMapGestures(map) {
  const container = map.getContainer();
  let frame = null;
  let pending = null;
  let gestureStartZoom = null;
  const point = (event) => {
    const size = map.getSize();
    if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      const cursor = map.mouseEventToContainerPoint(event);
      if (cursor.x >= 0 && cursor.y >= 0 && cursor.x <= size.x && cursor.y <= size.y) return cursor;
    }
    return size.divideBy(2);
  };
  const limit = (zoom) => Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom));
  const queueZoom = (zoom, event) => {
    pending = { zoom: limit(zoom), point: point(event) };
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const next = pending;
      pending = null;
      map.setZoomAround(next.point, next.zoom, { animate: false });
    });
  };
  const preventBrowserZoom = (event) => {
    if (event.cancelable) event.preventDefault();
  };
  const wheel = (event) => {
    if (event.ctrlKey || event.metaKey) {
      // Precision-touchpad pinches arrive as Ctrl + wheel in Chromium/Firefox.
      // Capture before popup/control listeners can stop the event bubbling.
      preventBrowserZoom(event);
      event.stopImmediatePropagation();
      if (gestureStartZoom !== null || !event.deltaY) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.getSize().y : 1;
      const delta = Math.max(-1, Math.min(1, -event.deltaY * unit / 100));
      queueZoom((pending?.zoom ?? map.getZoom()) + delta, event);
      return;
    }
    // Keep normal scrolling in popup/control content. On the canvas, Leaflet
    // performs the zoom while this listener prevents page scrolling.
    if (event.target?.closest?.('.leaflet-control, .leaflet-popup')) return;
    if (event.deltaY) preventBrowserZoom(event);
  };
  const gestureStart = (event) => {
    preventBrowserZoom(event);
    gestureStartZoom = pending?.zoom ?? map.getZoom();
  };
  const gestureChange = (event) => {
    preventBrowserZoom(event);
    if (gestureStartZoom !== null && Number.isFinite(event.scale) && event.scale > 0) {
      queueZoom(gestureStartZoom + Math.log2(event.scale), event);
    }
  };
  const gestureEnd = (event) => {
    preventBrowserZoom(event);
    gestureStartZoom = null;
  };
  const options = { capture: true, passive: false };
  container.addEventListener('wheel', wheel, options);
  // Safari exposes trackpad pinch through GestureEvent instead of Ctrl+wheel.
  container.addEventListener('gesturestart', gestureStart, options);
  container.addEventListener('gesturechange', gestureChange, options);
  container.addEventListener('gestureend', gestureEnd, options);
  return () => {
    container.removeEventListener('wheel', wheel, options);
    container.removeEventListener('gesturestart', gestureStart, options);
    container.removeEventListener('gesturechange', gestureChange, options);
    container.removeEventListener('gestureend', gestureEnd, options);
    if (frame !== null) cancelAnimationFrame(frame);
    pending = null;
  };
}
