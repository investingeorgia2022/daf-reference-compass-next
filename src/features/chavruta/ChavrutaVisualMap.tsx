import React, { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import type { VisualMapData, VisualMapPin } from './visualTypes';

export interface ChavrutaVisualMapProps {
  mapData: VisualMapData;
  selectedPinId?: string | null;
  onSelectPin?: (pinId: string | null) => void;
}

const MapViewportAndRoutes: React.FC<{ mapData: VisualMapData }> = ({ mapData }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    if (mapData.pins.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      for (const pin of mapData.pins) {
        bounds.extend({ lat: pin.lat, lng: pin.lng });
      }
      map.fitBounds(bounds, 56);
    } else if (mapData.pins[0]) {
      map.setCenter({ lat: mapData.pins[0].lat, lng: mapData.pins[0].lng });
      map.setZoom(Math.min(13, Math.max(8, mapData.zoom)));
    }
  }, [map, mapData]);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const polylines: google.maps.Polyline[] = [];
    for (const route of mapData.routes) {
      const path = route.pinIds
        .map((id) => mapData.pins.find((p) => p.id === id))
        .filter((p): p is VisualMapPin => Boolean(p))
        .map((p) => ({ lat: p.lat, lng: p.lng }));
      if (path.length < 2) continue;
      const line = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: route.color ?? '#f3cb77',
        strokeOpacity: 0.9,
        strokeWeight: 3,
        map,
      });
      polylines.push(line);
    }
    return () => {
      for (const line of polylines) line.setMap(null);
    };
  }, [map, mapData]);

  return null;
};

const FallbackCoordinatePlot: React.FC<{
  mapData: VisualMapData;
  selectedPinId: string | null;
  onSelectPin: (pinId: string | null) => void;
}> = ({ mapData, selectedPinId, onSelectPin }) => {
  const projected = useMemo(() => {
    const lats = mapData.pins.map((p) => p.lat);
    const lngs = mapData.pins.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.5, maxLat - minLat);
    const lngSpan = Math.max(0.5, maxLng - minLng);

    const coords: Record<string, { x: number; y: number }> = {};
    for (const pin of mapData.pins) {
      const nx = mapData.pins.length === 1 ? 0.5 : (pin.lng - minLng) / lngSpan;
      const ny = mapData.pins.length === 1 ? 0.5 : 1 - (pin.lat - minLat) / latSpan;
      coords[pin.id] = {
        x: 64 + nx * 472,
        y: 54 + ny * 252,
      };
    }
    return coords;
  }, [mapData.pins]);

  return (
    <div className="flex h-full min-h-[300px] w-full flex-col items-center justify-center rounded-xl border border-amber-200/20 bg-[#080f1f] p-3">
      <svg viewBox="0 0 600 360" className="h-full max-h-[52vh] w-full">
        <defs>
          <pattern id="chavruta-map-grid" width="36" height="36" patternUnits="userSpaceOnUse">
            <path d="M 36 0 L 0 0 0 36" fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="600" height="360" fill="url(#chavruta-map-grid)" />
        {mapData.routes.map((route) => {
          const pts = route.pinIds
            .map((id) => projected[id])
            .filter((p): p is { x: number; y: number } => Boolean(p))
            .map((p) => `${p.x},${p.y}`)
            .join(' ');
          if (!pts) return null;
          return (
            <polyline
              key={route.id}
              points={pts}
              fill="none"
              stroke={route.color ?? '#f3cb77'}
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
          );
        })}
        {mapData.pins.map((pin, idx) => {
          const pos = projected[pin.id];
          if (!pos) return null;
          const active = selectedPinId === pin.id;
          return (
            <g
              key={pin.id}
              onClick={() => onSelectPin(active ? null : pin.id)}
              className="cursor-pointer"
            >
              <circle
                cx={pos.x}
                cy={pos.y}
                r={active ? 10 : 7}
                fill={active ? '#ffe8a6' : '#f3cb77'}
                stroke="#080f1f"
                strokeWidth="2"
              />
              <text
                x={pos.x}
                y={pos.y - 14}
                textAnchor="middle"
                fill="#f5f0e3"
                fontSize="12"
                fontWeight="bold"
              >
                {idx + 1}. {pin.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-[11px] text-amber-100/60">
        სქემატური კოორდინატების ხედი (Google Maps გასაღების გარეშე).
      </p>
    </div>
  );
};

export const ChavrutaVisualMap: React.FC<ChavrutaVisualMapProps> = ({
  mapData,
  selectedPinId: controlledPinId,
  onSelectPin,
}) => {
  const [internalPinId, setInternalPinId] = useState<string | null>(mapData.pins[0]?.id ?? null);
  const selectedPinId = controlledPinId !== undefined ? controlledPinId : internalPinId;
  const setSelectedPinId = onSelectPin ?? setInternalPinId;

  useEffect(() => {
    setInternalPinId(mapData.pins[0]?.id ?? null);
  }, [mapData]);

  const apiKey = (import.meta.env?.['VITE_GOOGLE_MAPS_API_KEY'] as string | undefined)?.trim() ?? '';
  const activePin = mapData.pins.find((p) => p.id === selectedPinId) ?? null;

  if (!apiKey) {
    return (
      <FallbackCoordinatePlot
        mapData={mapData}
        selectedPinId={selectedPinId}
        onSelectPin={setSelectedPinId}
      />
    );
  }

  return (
    <div
      data-testid="chavruta-google-map"
      className="h-full min-h-[300px] w-full overflow-hidden rounded-xl border border-amber-200/20 bg-[#080f1f]"
    >
      <APIProvider apiKey={apiKey}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={mapData.center}
          defaultZoom={mapData.zoom}
          gestureHandling="greedy"
          disableDefaultUI={false}
          style={{ width: '100%', height: '100%', minHeight: '300px' }}
        >
          <MapViewportAndRoutes mapData={mapData} />
          {mapData.pins.map((pin) => {
            const isSelected = selectedPinId === pin.id;
            return (
              <AdvancedMarker
                key={pin.id}
                position={{ lat: pin.lat, lng: pin.lng }}
                title={pin.label}
                onClick={() => setSelectedPinId(pin.id)}
              >
                <Pin
                  background={isSelected ? '#ffe8a6' : '#d4a44a'}
                  borderColor="#0b1120"
                  glyphColor="#0b1120"
                />
              </AdvancedMarker>
            );
          })}
          {activePin && (
            <InfoWindow
              position={{ lat: activePin.lat, lng: activePin.lng }}
              onCloseClick={() => setSelectedPinId(null)}
            >
              <div className="max-w-[230px] space-y-1 p-1 text-slate-900">
                <div className="text-[13px] font-semibold">
                  {activePin.label}
                  {activePin.hebrewLabel ? ` · ${activePin.hebrewLabel}` : ''}
                </div>
                {activePin.era && <div className="text-[11px] text-slate-600">{activePin.era}</div>}
                <p className="text-[11.5px] leading-snug text-slate-700">{activePin.description}</p>
                {activePin.sourceRef && (
                  <div className="text-[10.5px] text-slate-500">{activePin.sourceRef}</div>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
};
