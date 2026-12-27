"use client";

import { useEffect } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const pin = L.divIcon({
  className: "",
  html: '<span style="display:block;width:18px;height:18px;border-radius:999px;background:#174C3C;border:3px solid white;box-shadow:0 2px 8px rgba(23,76,60,.35)"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function Recenter({ latitude, longitude }: { latitude: number; longitude: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([latitude, longitude], Math.max(map.getZoom(), 15));
  }, [latitude, longitude, map]);
  return null;
}

function ClickPin({ onPick }: { onPick: (latitude: number, longitude: number) => void }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export default function AddressMap({
  latitude, longitude, onPick,
}: {
  latitude: number;
  longitude: number;
  onPick: (latitude: number, longitude: number) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <MapContainer
        center={[latitude, longitude]}
        zoom={15}
        scrollWheelZoom
        className="h-56 w-full"
        attributionControl
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker
          position={[latitude, longitude]}
          icon={pin}
          draggable
          eventHandlers={{
            dragend(event) {
              const next = event.target.getLatLng();
              onPick(next.lat, next.lng);
            },
          }}
        />
        <ClickPin onPick={onPick} />
        <Recenter latitude={latitude} longitude={longitude} />
      </MapContainer>
    </div>
  );
}
