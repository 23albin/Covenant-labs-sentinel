'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MapPin, Route, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { GEO_CATEGORIES, hasRolePermission } from '@/lib/validation';
import type {
  CaseRecord,
  GeoCategory,
  GeoMarkerRecord,
  GeoRouteRecord,
  OperatorRole,
} from '@/types/sentinel';
import LeafletMap from '@/components/LeafletMap';

interface GeospatialViewProps {
  operatorRole: OperatorRole;
}

export default function GeospatialView({ operatorRole }: GeospatialViewProps) {
  const canWrite = hasRolePermission(operatorRole, 'write');
  const canDelete = hasRolePermission(operatorRole, 'delete');

  const [markers, setMarkers] = useState<GeoMarkerRecord[]>([]);
  const [routes, setRoutes] = useState<GeoRouteRecord[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [caseFilter, setCaseFilter] = useState('');
  const [selectedMarker, setSelectedMarker] = useState<GeoMarkerRecord | null>(null);
  const [error, setError] = useState('');

  // Marker form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GeoCategory>('Incident Zone');
  const [lat, setLat] = useState('38.9072');
  const [lng, setLng] = useState('-77.0369');
  const [markerCaseId, setMarkerCaseId] = useState('');
  const [desc, setDesc] = useState('');

  // Route form
  const [routeName, setRouteName] = useState('');
  const [routeWaypointsText, setRouteWaypointsText] = useState('38.9072,-77.0369\n39.2904,-76.6122');

  const loadGeo = useCallback(async () => {
    setError('');
    try {
      const qs = caseFilter ? `?case_id=${encodeURIComponent(caseFilter)}` : '';
      const [geoRes, caseRes] = await Promise.all([
        apiFetch<{ markers: GeoMarkerRecord[]; routes: GeoRouteRecord[] }>(`/api/geo${qs}`),
        apiFetch<{ cases: CaseRecord[] }>('/api/cases'),
      ]);
      setMarkers(geoRes.markers);
      setRoutes(geoRes.routes);
      setCases(caseRes.cases);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load geospatial records.');
    }
  }, [caseFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadGeo();
    });
    return () => {
      active = false;
    };
  }, [loadGeo]);

  async function handleAddMarker(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/geo', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'marker',
          title,
          category,
          latitude: Number(lat),
          longitude: Number(lng),
          case_id: markerCaseId || caseFilter || null,
          description: desc,
        }),
      });
      setTitle('');
      setDesc('');
      await loadGeo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place marker.');
    }
  }

  async function handleAddRoute(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const waypoints = routeWaypointsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [a, b] = line.split(',').map(Number);
          return [a, b] as [number, number];
        });

      await apiFetch('/api/geo', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'route',
          name: routeName,
          case_id: caseFilter || null,
          description: 'User-provided planning route (approximate sector corridor).',
          waypoints,
        }),
      });
      setRouteName('');
      await loadGeo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create planning route.');
    }
  }

  async function handleDelete(id: string, kind: 'marker' | 'route') {
    try {
      await apiFetch(`/api/geo/${id}?kind=${kind}`, { method: 'DELETE' });
      if (selectedMarker?.id === id) setSelectedMarker(null);
      await loadGeo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Geospatial Intelligence
          </h2>
          <p className="text-xs text-slate-400">
            Approximate fictional sector mapping &amp; authorised planning routes · Coordinates are
            never presented as exact
          </p>
        </div>
        <select
          aria-label="Filter geospatial records by case"
          value={caseFilter}
          onChange={(e) => setCaseFilter(e.target.value)}
          className="rounded border border-cyan-500/25 bg-[#0E1621] px-3 py-1.5 text-xs text-slate-200"
        >
          <option value="">All Cases</option>
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.case_ref}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="rounded border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8 space-y-4">
          <LeafletMap
            markers={markers}
            routes={routes}
            heightClass="h-[460px]"
            onSelectMarker={setSelectedMarker}
            onMapClick={(clickedLat, clickedLng) => {
              setLat(String(clickedLat));
              setLng(String(clickedLng));
            }}
          />

          {selectedMarker && (
            <div className="rounded border border-cyan-500/30 bg-[#0E1621] p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-cyan-300">{selectedMarker.title}</div>
                <span className="font-mono text-[11px] text-amber-400">
                  {selectedMarker.precision_note}
                </span>
              </div>
              <p className="text-slate-300">{selectedMarker.description}</p>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
                <span>
                  Coords: {selectedMarker.latitude.toFixed(4)}, {selectedMarker.longitude.toFixed(4)}
                </span>
                <span>Logged: {selectedMarker.created_at.replace('T', ' ').slice(0, 16)}Z</span>
              </div>
              {selectedMarker.linked_events && selectedMarker.linked_events.length > 0 && (
                <div className="border-t border-cyan-500/20 pt-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                    Case Event Locations &amp; Timestamps ({selectedMarker.linked_events.length})
                  </div>
                  <ul className="mt-1 space-y-1">
                    {selectedMarker.linked_events.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between gap-2 rounded bg-[#080D14] px-2.5 py-1 font-mono text-[11px]"
                      >
                        <span className="truncate text-slate-200">{ev.title}</span>
                        <span className="text-cyan-300 shrink-0">
                          {ev.event_timestamp.replace('T', ' ').slice(0, 16)}Z
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="xl:col-span-4 space-y-4">
          {canWrite && (
            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <MapPin className="h-3.5 w-3.5" />
                <span>Add Approximate Marker</span>
              </h3>
              <p className="mt-1 text-[11px] text-slate-400">
                Click on the map to populate approximate coordinates.
              </p>
              <form onSubmit={handleAddMarker} className="mt-3 space-y-2.5">
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Sector / Incident Label (Approx)"
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as GeoCategory)}
                    className="rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1.5 text-xs text-slate-100"
                  >
                    {GEO_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <select
                    value={markerCaseId}
                    onChange={(e) => setMarkerCaseId(e.target.value)}
                    className="rounded border border-cyan-500/20 bg-[#080D14] px-2 py-1.5 text-xs text-slate-100"
                  >
                    <option value="">No Case</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.case_ref}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    aria-label="Latitude"
                    className="rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    aria-label="Longitude"
                    className="rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Location description and training context..."
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="submit"
                  className="w-full rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  Save Sector Marker
                </button>
              </form>
            </section>
          )}

          {canWrite && (
            <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5">
              <h3 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
                <Route className="h-3.5 w-3.5" />
                <span>Planning Route</span>
              </h3>
              <form onSubmit={handleAddRoute} className="mt-2.5 space-y-2.5">
                <input
                  type="text"
                  required
                  value={routeName}
                  onChange={(e) => setRouteName(e.target.value)}
                  placeholder="Route designation"
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 text-xs text-slate-100"
                />
                <textarea
                  rows={3}
                  required
                  value={routeWaypointsText}
                  onChange={(e) => setRouteWaypointsText(e.target.value)}
                  placeholder="lat,lng per line"
                  className="w-full rounded border border-cyan-500/20 bg-[#080D14] px-2.5 py-1.5 font-mono text-[11px] text-slate-100"
                />
                <button
                  type="submit"
                  className="w-full rounded border border-cyan-500/40 bg-[#080D14] px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/10"
                >
                  Plot Planning Route
                </button>
              </form>
            </section>
          )}

          <section className="rounded border border-cyan-500/25 bg-[#0E1621] p-3.5">
            <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Plotted Sectors ({markers.length})
            </h3>
            <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto text-xs">
              {markers.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between rounded bg-[#080D14] px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMarker(m)}
                    className="truncate text-left text-slate-200 hover:text-cyan-300"
                  >
                    {m.title}
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={`Delete marker ${m.title}`}
                      onClick={() => handleDelete(m.id, 'marker')}
                      className="text-rose-400 hover:text-rose-300 shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
