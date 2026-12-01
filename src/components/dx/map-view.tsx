/// <reference types="leaflet.markercluster" />
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import type * as Leaflet from "leaflet";
import { useEffect, useRef, useState } from "react";
import type { LatLon } from "@/lib/disaster/types";
import type { GeoFeatureCollection } from "@/lib/disaster/validation";

export interface MapPoint extends LatLon {
  id: string;
  layer: string;
  color: string;
  square?: boolean;
  title: string;
  lines: string[];
}
export interface MapLine {
  id: string;
  layer: string;
  color: string;
  dashed?: boolean;
  path: LatLon[];
  title: string;
}
export interface MapZone extends LatLon {
  id: string;
  layer: string;
  color: string;
  radiusM: number;
  title: string;
}

interface Props {
  points: MapPoint[];
  lines: MapLine[];
  zones: MapZone[];
  overlays: Array<{ id: string; data: GeoFeatureCollection }>;
  visible: Record<string, boolean>;
  /** Layers whose points are grouped into clusters when zoomed out. */
  clustered: string[];
  center: LatLon;
  onSelect?: (id: string) => void;
  onCursor?: (pos: LatLon | null) => void;
  height?: number;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Leaflet map on OpenStreetMap tiles. Leaflet touches `window`, so it loads in an effect. */
export function MapView({ points, lines, zones, overlays, visible, clustered, center, onSelect, onCursor, height = 560 }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ L: typeof Leaflet; map: Leaflet.Map; group: Leaflet.LayerGroup } | null>(null);
  const callbacks = useRef({ onSelect, onCursor });
  callbacks.current = { onSelect, onCursor };
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const fitted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let map: Leaflet.Map | null = null;
    let observer: ResizeObserver | null = null;
    (async () => {
      try {
        const L = (await import("leaflet")).default;
        (window as unknown as { L: typeof Leaflet }).L = L;
        await import("leaflet.markercluster");
        if (cancelled || !el.current) return;
        map = L.map(el.current, { center: [center.lat, center.lon], zoom: 14, scrollWheelZoom: true });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
        map.on("mousemove", (e) => callbacks.current.onCursor?.({ lat: e.latlng.lat, lon: e.latlng.lng }));
        map.on("mouseout", () => callbacks.current.onCursor?.(null));
        mapRef.current = { L, map, group: L.layerGroup().addTo(map) };
        const created = map;
        observer = new ResizeObserver(() => created.invalidateSize());
        observer.observe(el.current);
        setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      map?.remove();
      mapRef.current = null;
    };
    // The map is created once; later centre changes are handled by fitting to data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const ctx = mapRef.current;
    if (!ready || !ctx) return;
    const { L, map, group } = ctx;
    group.clearLayers();
    const bounds: Array<[number, number]> = [];

    for (const z of zones) {
      if (!visible[z.layer]) continue;
      L.circle([z.lat, z.lon], { radius: z.radiusM, color: z.color, weight: 1, fillColor: z.color, fillOpacity: 0.18 }).bindTooltip(z.title).addTo(group);
      bounds.push([z.lat, z.lon]);
    }
    for (const l of lines) {
      if (!visible[l.layer] || l.path.length < 2) continue;
      const opts: Leaflet.PolylineOptions = { color: l.color, weight: 4, opacity: 0.9 };
      if (l.dashed) opts.dashArray = "6 8";
      L.polyline(l.path.map((p) => [p.lat, p.lon] as [number, number]), opts).bindTooltip(l.title, { sticky: true }).addTo(group);
      l.path.forEach((p) => bounds.push([p.lat, p.lon]));
    }
    for (const o of overlays) {
      if (!visible["imports"]) continue;
      L.geoJSON(o.data as unknown as GeoJSON.GeoJsonObject, {
        style: { color: "#a5b4fc", weight: 2, fillOpacity: 0.15 },
        pointToLayer: (_f, latlng) => L.circleMarker(latlng, { radius: 5, color: "#a5b4fc", fillOpacity: 0.8 }),
        onEachFeature: (f, layer) => {
          const name = (f.properties as Record<string, unknown> | null)?.["name"];
          if (typeof name === "string") layer.bindTooltip(name.slice(0, 80));
        },
      }).addTo(group);
    }
    const cluster = L.markerClusterGroup({ maxClusterRadius: 36, showCoverageOnHover: false });
    for (const p of points) {
      if (!visible[p.layer]) continue;
      const size = p.square ? 16 : 12;
      const icon = L.divIcon({
        className: "",
        iconSize: [size, size],
        html: `<span class="dx-marker ${p.square ? "dx-marker-square" : ""}" style="display:block;width:${size}px;height:${size}px;background:${p.color}"></span>`,
      });
      const marker = L.marker([p.lat, p.lon], { icon, title: p.title, alt: p.title, keyboard: true });
      marker.bindPopup(`<strong>${escapeHtml(p.title)}</strong><br>${p.lines.map(escapeHtml).join("<br>")}`);
      marker.on("click", () => callbacks.current.onSelect?.(p.id));
      (clustered.includes(p.layer) ? cluster : group).addLayer(marker);
      bounds.push([p.lat, p.lon]);
    }
    group.addLayer(cluster);
    if (!fitted.current && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
      fitted.current = true;
    }
  }, [ready, points, lines, zones, overlays, visible, clustered]);

  return (
    <div className="relative overflow-hidden rounded-md border" style={{ height }}>
      <div ref={el} className="size-full" role="application" aria-label="Interactive map of the incident area" />
      {!ready ? (
        <div className="absolute inset-0 flex items-center justify-center bg-muted text-sm text-muted-foreground">
          {failed ? "The map could not be loaded. Check your connection and reload." : "Loading map…"}
        </div>
      ) : null}
    </div>
  );
}
