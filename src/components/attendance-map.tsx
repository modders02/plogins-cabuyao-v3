import { useEffect, useRef } from "react";
import type { Coordinates } from "@/lib/attendance";
export default function AttendanceMap({
  pin,
  position,
  editable,
  onPin,
}: {
  pin: Coordinates | null;
  position: Coordinates | null;
  editable: boolean;
  onPin: (pin: Coordinates) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const pinLatitude = pin?.latitude;
  const pinLongitude = pin?.longitude;
  const positionLatitude = position?.latitude;
  const positionLongitude = position?.longitude;

  useEffect(() => {
    let disposed = false;
    let map: import("leaflet").Map | undefined;
    void import("leaflet").then((L) => {
      if (disposed || !element.current) return;
      const mapPin =
        pinLatitude === undefined || pinLongitude === undefined
          ? null
          : { latitude: pinLatitude, longitude: pinLongitude };
      const currentPosition =
        positionLatitude === undefined || positionLongitude === undefined
          ? null
          : { latitude: positionLatitude, longitude: positionLongitude };
      const center = mapPin ?? currentPosition;
      map = L.map(element.current).setView(
        center ? [center.latitude, center.longitude] : [12.8797, 121.774],
        center ? 18 : 5,
      );
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
        maxZoom: 19,
      }).addTo(map);
      if (mapPin) {
        L.circle([mapPin.latitude, mapPin.longitude], {
          radius: 50,
          color: "#22836b",
          fillOpacity: 0.14,
          weight: 2,
        }).addTo(map);
        L.circleMarker([mapPin.latitude, mapPin.longitude], {
          radius: 8,
          color: "white",
          fillColor: "#22836b",
          fillOpacity: 1,
          weight: 3,
        })
          .addTo(map)
          .bindTooltip("Office pin");
      }
      if (currentPosition)
        L.circleMarker([currentPosition.latitude, currentPosition.longitude], {
          radius: 7,
          color: "white",
          fillColor: "#3677db",
          fillOpacity: 1,
          weight: 3,
        })
          .addTo(map)
          .bindTooltip("Your location");
      if (editable)
        map.on("click", (event: import("leaflet").LeafletMouseEvent) =>
          onPin({ latitude: event.latlng.lat, longitude: event.latlng.lng }),
        );
      const observer = new ResizeObserver(() => map?.invalidateSize());
      observer.observe(element.current);
      map.on("unload", () => observer.disconnect());
    });
    return () => {
      disposed = true;
      map?.remove();
    };
  }, [pinLatitude, pinLongitude, positionLatitude, positionLongitude, editable, onPin]);
  return <div ref={element} className="attendance-map" aria-label="Office location map" />;
}
