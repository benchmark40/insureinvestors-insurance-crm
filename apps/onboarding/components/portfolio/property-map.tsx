"use client";

/**
 * Live OpenStreetMap map for the confirm-stage MapCard. Free: tiles come from
 * the OSM tile servers and the address is geocoded server-side via Nominatim
 * (see geocodeAddress). Leaflet touches `window`, so it is imported lazily
 * inside the effect rather than at module scope (keeps SSR happy).
 *
 * Renders nothing visible until the address resolves and tiles load; the
 * MapCard keeps its static illustration underneath as the loading/fallback
 * state, so a failed geocode simply leaves the illustration in place.
 */

import "leaflet/dist/leaflet.css";

import { useEffect, useRef, useState } from "react";

import { geocodeAddress } from "@/lib/actions/addresses";

const PIN_HTML = `<svg width="40" height="56" viewBox="-20 -8 40 64" aria-hidden="true">
  <path d="M0 56 C-18 32 -20 22 -20 12 A20 20 0 1 1 20 12 C20 22 18 32 0 56Z" fill="#07092d"/>
  <circle cx="0" cy="12" r="7" fill="#19c19e"/>
</svg>`;

export function PropertyMap({
  address,
  onReady,
}: {
  address: string;
  onReady?: (ready: boolean) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | null = null;
    let resizeObs: ResizeObserver | null = null;
    setReady(false);
    onReady?.(false);

    (async () => {
      const coords = await geocodeAddress(address).catch(() => null);
      if (cancelled || !coords || !el.current) return;

      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;

      map = L.map(el.current, {
        center: [coords.lat, coords.lon],
        zoom: 17,
        scrollWheelZoom: false,
        attributionControl: true,
      });
      map.attributionControl.setPrefix(false);

      const tiles = L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
        },
      ).addTo(map);

      L.marker([coords.lat, coords.lon], {
        icon: L.divIcon({
          className: "mappin mappin--live",
          html: PIN_HTML,
          iconSize: [40, 56],
          iconAnchor: [20, 56],
        }),
        keyboard: false,
        interactive: false,
      }).addTo(map);

      // The confirm stage animates in, so the container can be 0×0 when the
      // map is created — Leaflet then requests no tiles at all. Re-measure
      // whenever the box changes size, and only reveal the map once a real
      // tile has painted (not on "load", which fires immediately for 0 tiles).
      resizeObs = new ResizeObserver(() => map?.invalidateSize());
      resizeObs.observe(el.current);

      tiles.once("tileload", () => {
        if (cancelled) return;
        setReady(true);
        onReady?.(true);
      });
    })();

    return () => {
      cancelled = true;
      resizeObs?.disconnect();
      map?.remove();
    };
    // onReady is a notification callback; re-running on its identity would
    // tear down and rebuild the map on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  return (
    <div
      ref={el}
      className={"mapcard__live" + (ready ? " is-ready" : "")}
      aria-label={`Map of ${address}`}
      role="region"
    />
  );
}
