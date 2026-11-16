# CDC selection in crowded maps

Both maps allow zoom levels up to 18 and share `CdcMarkerCluster`. The Leaflet markercluster layer groups pins within a small screen-space radius (38 pixels). Distinct centers separate automatically as users zoom in. Coincident centers stay grouped and spread temporarily when activated, with lines indicating their original positions. Database coordinates are unchanged.

Individual private CDC icons retain the existing analysis colors and popups. Public CDCs retain blue location dots and public-only details. Neutral numbered cluster circles describe a count rather than an analysis status.

The public barangay list opens the chosen center's popup directly. The private list offers Show on map alongside existing center detail links. Selection uses `zoomToShowLayer` to reveal a pin even inside a cluster. The private action clears any status filter hiding the requested pin. Entries without usable coordinates cannot request a map location.

Marker coordinate arrays are memoized so opening a barangay panel cannot reset the temporary spread positions. Focus callbacks are cancelled when selection changes or the component unmounts. React Leaflet manages group and marker cleanup.

Run the focused checks from `frontend`:

```powershell
$env:CI = 'true'
npm test -- --watchAll=false --runInBand --runTestsByPath src/components/cdcClusters.test.js src/components/publicMapGestures.test.js src/pages/MapCenterSelection.test.jsx
npm run build
```

The engine tests use real Leaflet for cluster counts, separation at closer zoom, coincident-pin expansion/restoration, direct popup selection and filtered marker removal. Page tests check public list selection and private filter reset. Existing gesture tests exercise wheel and simulated touchpad gestures; they are not a physical laptop touchpad test.
