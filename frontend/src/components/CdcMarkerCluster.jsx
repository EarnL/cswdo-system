import React, { useEffect, useMemo, useRef } from 'react';
import { Marker } from 'react-leaflet';
import { createLayerComponent } from '@react-leaflet/core';
import { createCdcClusterGroup, revealCdc } from './cdcClusters';
import './CdcMarkerCluster.css';

const ClusterLayer = createLayerComponent((_props, context) => {
  const instance = createCdcClusterGroup();
  return { instance, context: { ...context, layerContainer: instance } };
});

export function CdcMapMarker({ lat, lng, children, ...props }) {
  // Keep the position reference stable during panel/selection updates. Leaflet
  // temporarily spreads coincident markers; resetting their position here
  // would collapse them while a user is choosing a center.
  const position = useMemo(() => [Number(lat), Number(lng)], [lat, lng]);
  return <Marker {...props} position={position}>{children}</Marker>;
}

export default function CdcMarkerCluster({ children, focusRequest }) {
  const group = useRef(null);
  useEffect(() => {
    if (focusRequest && group.current) return revealCdc(group.current, focusRequest.id);
  }, [focusRequest]);
  return <ClusterLayer ref={group}>{children}</ClusterLayer>;
}
