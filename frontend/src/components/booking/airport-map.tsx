"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Marker } from "leaflet";
import { Crosshair } from "lucide-react";
import { FREE_RADIUS_KM, SANDAKAN_AIRPORT, type GeoPoint } from "@/lib/airport-pickup";
import styles from "./airport-map.module.css";

type MapControls = {
  showPoint: (point?: GeoPoint) => void;
  selectCentre: () => void;
  showZone: () => void;
};

export function AirportMap({ value, onChange, label }: {
  label: string;
  value?: GeoPoint;
  onChange: (point: GeoPoint) => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const controls = useRef<MapControls | null>(null);
  const latest = useRef({ value, onChange });
  const instructions = useId();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [tilesMissing, setTilesMissing] = useState(false);

  useEffect(() => {
    const previous = latest.current.value;
    latest.current = { value, onChange };
    if (previous?.lat !== value?.lat || previous?.lng !== value?.lng) {
      controls.current?.showPoint(value);
    }
  }, [value, onChange]);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let disposed = false;
    let removeMap: (() => void) | undefined;
    let resizeMap: (() => void) | undefined;
    let started = false;

    async function initialise(element: HTMLDivElement) {
      const L = await import("leaflet");
      if (disposed) return;
      const map = L.map(element, { scrollWheelZoom: false, zoomSnap: 0.25, attributionControl: false });
      removeMap = () => map.remove();
      const zone = () => L.latLng(SANDAKAN_AIRPORT).toBounds(FREE_RADIUS_KM * 2000);
      const fitOptions = { padding: L.point(14, 14), animate: false };
      const bounds = zone();
      if (latest.current.value) bounds.extend(latest.current.value);
      map.fitBounds(bounds, fitOptions);

      let failedTile = false;
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 })
        .on("loading", () => { failedTile = false; })
        .on("tileerror", () => {
          failedTile = true;
          if (!disposed) setTilesMissing(true);
        })
        .on("load", () => { if (!disposed) setTilesMissing(failedTile); })
        .addTo(map);

      L.circle(SANDAKAN_AIRPORT, {
        radius: FREE_RADIUS_KM * 1000, color: "#176146", weight: 2, dashArray: "6 5",
        fillColor: "#66bd80", fillOpacity: 0.14, interactive: false,
      }).addTo(map);
      L.marker(SANDAKAN_AIRPORT, {
        title: "Sandakan Airport", interactive: false, keyboard: false,
        icon: L.divIcon({ className: styles.airport, html: "✈", iconSize: [30, 30] }),
      }).addTo(map);

      const select = ({ lat, lng }: GeoPoint) => latest.current.onChange({ lat, lng });
      map.on("click", event => select(event.latlng));
      let pin: Marker | undefined;
      function showPoint(point?: GeoPoint) {
        if (!point) {
          pin?.remove();
          pin = undefined;
          return;
        }
        if (pin) {
          pin.setLatLng(point);
        } else {
          pin = L.marker(point, {
            draggable: true, autoPan: true, keyboard: false, title: label + " location", zIndexOffset: 1000,
            icon: L.divIcon({ className: styles.pin, iconSize: [36, 44], iconAnchor: [18, 44] }),
          }).addTo(map);
          pin.getElement()?.setAttribute("role", "img");
          pin.getElement()?.setAttribute("aria-label", label + " location");
          pin.on("dragend", () => {
            if (!pin) return;
            const next = pin.getLatLng();
            // Keep the old pin until the parent accepts the new coordinates.
            if (latest.current.value) pin.setLatLng(latest.current.value);
            select(next);
          });
        }
        // Keep distant GPS or pasted coordinates in view with the airport.
        if (!map.getBounds().contains(point)) map.fitBounds(zone().extend(point), {
          paddingTopLeft: L.point(22, 46), paddingBottomRight: L.point(22, 30), animate: false,
        });
        map.panInside(point, { paddingTopLeft: [20, 48], paddingBottomRight: [20, 24], animate: false });
      }
      controls.current = {
        showPoint,
        selectCentre: () => select(map.getCenter()),
        showZone: () => map.fitBounds(zone(), fitOptions),
      };
      showPoint(latest.current.value);
      resizeMap = () => map.invalidateSize({ animate: false });
      setStatus("ready");
    }

    // A closed dialog has no usable bounds for fitting the airport circle.
    const observer = new ResizeObserver(() => {
      if (disposed || !node.clientWidth || !node.clientHeight) return;
      if (started) {
        resizeMap?.();
        return;
      }
      started = true;
      initialise(node).catch(() => {
        if (!disposed) setStatus("failed");
      });
    });
    observer.observe(node);

    return () => {
      disposed = true;
      observer.disconnect();
      controls.current = null;
      removeMap?.();
    };
  }, [label]);

  return (
    <div className={styles.frame} role="group" aria-label={label + " map"}>
      <div ref={canvas} className={styles.canvas} role="region" aria-label="Sandakan Airport"
        aria-describedby={instructions} />
      <span id={instructions} className="sr-only">
        Tap to place the pin or drag it to move it. Use the arrow keys to pan, then choose Use map centre.
      </span>
      {status === "ready" && <>
        <button type="button" className={styles.zone} onClick={() => controls.current?.showZone()}
          aria-label={`Show Sandakan Airport ${FREE_RADIUS_KM} km zone`}>
          {FREE_RADIUS_KM} km zone
        </button>
        <button type="button" className={styles.centre} onClick={() => controls.current?.selectCentre()}>
          <Crosshair size={16} aria-hidden="true" /> Use map centre
        </button>
        <span className={styles.target} aria-hidden="true" />
      </>}
      <a className={styles.credit} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
        © OpenStreetMap contributors
      </a>
      {status !== "ready" || tilesMissing ? (
        <div role="status" className={styles.notice}>
          {status === "loading" ? "Loading map…" : status === "failed"
            ? "Map unavailable. Choose a listed location or paste coordinates below."
            : "Some map details are unavailable. Check your connection or choose a listed location."}
        </div>
      ) : null}
    </div>
  );
}
