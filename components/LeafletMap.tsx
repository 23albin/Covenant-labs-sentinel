'use client';

import React, { useEffect, useRef } from 'react';
import type { GeoMarkerRecord, GeoRouteRecord } from '@/types/sentinel';

interface LeafletMapProps {
  markers: GeoMarkerRecord[];
  routes?: GeoRouteRecord[];
  heightClass?: string;
  showGridOverlay?: boolean;
  onSelectMarker?: (marker: GeoMarkerRecord) => void;
  onMapClick?: (lat: number, lng: number) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  'Incident Zone': '#f43f5e',
  'Logistics Hub': '#22d3ee',
  Infrastructure: '#f59e0b',
  'Field Office': '#34d399',
  'Planning Waypoint': '#38bdf8',
};

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export default function LeafletMap({
  markers,
  routes = [],
  heightClass = 'h-[400px]',
  showGridOverlay = true,
  onSelectMarker,
  onMapClick,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const layerGroupRef = useRef<import('leaflet').LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectMarker);
  const onClickRef = useRef(onMapClick);

  useEffect(() => {
    onSelectRef.current = onSelectMarker;
    onClickRef.current = onMapClick;
  }, [onSelectMarker, onMapClick]);

  useEffect(() => {
    let active = true;
    let mapInstance: import('leaflet').Map | null = null;

    async function init() {
      const L = (await import('leaflet')).default;
      if (!active || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      mapInstance = L.map(containerRef.current, {
        center: [38.9, -76.5],
        zoom: 6,
        zoomControl: true,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap · Approximate Training Sectors',
        maxZoom: 18,
      }).addTo(mapInstance);

      const group = L.layerGroup().addTo(mapInstance);
      mapRef.current = mapInstance;
      layerGroupRef.current = group;

      mapInstance.on('click', (ev: import('leaflet').LeafletMouseEvent) => {
        onClickRef.current?.(
          Number(ev.latlng.lat.toFixed(4)),
          Number(ev.latlng.lng.toFixed(4))
        );
      });
    }

    init();

    return () => {
      active = false;
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function syncLayers() {
      if (!mapRef.current || !layerGroupRef.current) return;
      const L = (await import('leaflet')).default;
      if (cancelled || !layerGroupRef.current || !mapRef.current) return;

      layerGroupRef.current.clearLayers();
      const boundsPoints: [number, number][] = [];

      for (const m of markers) {
        const color = CATEGORY_COLORS[m.category] || '#22d3ee';
        L.circle([m.latitude, m.longitude], {
          radius: 5000,
          color,
          weight: 1,
          opacity: 0.55,
          fillColor: color,
          fillOpacity: 0.14,
        }).addTo(layerGroupRef.current);

        const dot = L.circleMarker([m.latitude, m.longitude], {
          radius: 6,
          color: '#04070b',
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.95,
        }).addTo(layerGroupRef.current);

        const eventsHtml =
          m.linked_events && m.linked_events.length > 0
            ? `<div style="margin-top:5px;padding-top:4px;border-top:1px solid rgba(34,211,238,0.2);color:#94a3b8;font-size:10px;">
                <div style="color:#22d3ee;font-weight:600;margin-bottom:2px;">Event Timestamps:</div>
                ${m.linked_events
                  .slice(0, 3)
                  .map(
                    (ev) =>
                      `<div>${escapeHtml(ev.event_timestamp.replace('T', ' ').slice(0, 16))}Z · ${escapeHtml(
                        ev.title
                      )}</div>`
                  )
                  .join('')}
               </div>`
            : `<div style="margin-top:4px;color:#94a3b8;font-size:10px;">Logged: ${escapeHtml(
                m.created_at.replace('T', ' ').slice(0, 16)
              )}Z</div>`;

        dot.bindPopup(
          `<div style="min-width:220px;font-size:11px;font-family:monospace;">
            <div style="font-weight:700;color:#22d3ee;margin-bottom:2px;">${escapeHtml(m.title)}</div>
            <div style="color:#94a3b8;font-size:10px;margin-bottom:4px;">${escapeHtml(m.category)}${
              m.case_ref ? ` · ${escapeHtml(m.case_ref)}` : ''
            }</div>
            <div style="color:#cbd5e1;margin-bottom:4px;font-family:sans-serif;">${escapeHtml(
              m.description
            )}</div>
            <div style="color:#f59e0b;font-size:10px;">${escapeHtml(m.precision_note)}</div>
            ${eventsHtml}
          </div>`
        );
        dot.on('click', () => onSelectRef.current?.(m));
        boundsPoints.push([m.latitude, m.longitude]);
      }

      for (const r of routes) {
        if (r.waypoints && r.waypoints.length >= 2) {
          const line = L.polyline(r.waypoints, {
            color: '#2dd4bf',
            weight: 2,
            dashArray: '5, 5',
            opacity: 0.85,
          }).addTo(layerGroupRef.current);
          line.bindPopup(
            `<div style="font-size:11px;"><strong style="color:#22d3ee;">${escapeHtml(
              r.name
            )}</strong><br/><span>${escapeHtml(r.description)}</span></div>`
          );
          for (const wp of r.waypoints) boundsPoints.push(wp);
        }
      }

      if (boundsPoints.length > 0) {
        mapRef.current.fitBounds(boundsPoints, { padding: [32, 32], maxZoom: 9 });
      }
    }

    const timer = setTimeout(syncLayers, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [markers, routes]);

  return (
    <div className="relative w-full overflow-hidden rounded-[2px] border border-cyan-500/30 bg-[#04070B]">
      <div ref={containerRef} className={`w-full ${heightClass}`} data-testid="leaflet-map" />
      {showGridOverlay && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[400] opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(rgba(34,211,238,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.18) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cyan-500/25 bg-[#080E16] px-2.5 py-1 text-[10px] font-mono text-slate-400">
        <span>Precision: Approximate / Fictional Training Sectors (±5 km)</span>
        <div className="flex flex-wrap items-center gap-2.5">
          {Object.entries(CATEGORY_COLORS).map(([label, hex]) => (
            <span key={label} className="inline-flex items-center gap-1">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: hex }}
              />
              <span>{label}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
