import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import type { Profile } from "@watcher/shared/types";
import "./MapTileView.css";

type Location = Profile["location"];
interface Point { lat: number; lon: number }
interface View { center: Point; zoom: number }
interface MapSize { width: number; height: number }
interface Tile { key: string; x: number; y: number; left: number; top: number }

const TILE_SIZE = 256;
const MIN_ZOOM = 2;
const MAX_ZOOM = 18;
const MAX_LAT = 85.05112878;
const TILE_URL_TEMPLATE = import.meta.env.VITE_MAP_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function toWorld(point: Point, zoom: number) {
  const scale = TILE_SIZE * 2 ** zoom;
  const lat = clamp(point.lat, -MAX_LAT, MAX_LAT) * (Math.PI / 180);
  const sin = Math.sin(lat);
  return {
    x: ((point.lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function fromWorld(x: number, y: number, zoom: number): Point {
  const scale = TILE_SIZE * 2 ** zoom;
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat: clamp(lat, -MAX_LAT, MAX_LAT), lon: ((lon + 540) % 360) - 180 };
}

function formatCoordinate(value: number, positive: string, negative: string) {
  return `${Math.abs(value).toFixed(4)}°${value >= 0 ? positive : negative}`;
}

export function MapTileView({ location, variant = "default" }: { location: Location; variant?: "default" | "compact" }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerX: number; pointerY: number; origin: { x: number; y: number }; zoom: number } | null>(null);
  const geo = location?.geo ?? null;
  const [view, setView] = useState<View>(() => ({
    center: geo ? { lat: geo.lat, lon: geo.lon } : { lat: 16, lon: 8 },
    zoom: geo ? 9 : 2,
  }));
  const [size, setSize] = useState<MapSize>({ width: 900, height: 420 });
  const [failedTiles, setFailedTiles] = useState<Record<string, true>>({});
  const [mapStyle, setMapStyle] = useState<"night" | "street">("night");
  const place = [location?.city, location?.region, location?.country].filter(Boolean).join(", ");

  useEffect(() => {
    const element = mapRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) setSize({ width: rect.width, height: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (geo) setView({ center: { lat: geo.lat, lon: geo.lon }, zoom: 9 });
  }, [geo?.lat, geo?.lon]);

  const centerWorld = useMemo(() => toWorld(view.center, view.zoom), [view]);
  const tiles = useMemo(() => {
    const left = centerWorld.x - size.width / 2;
    const top = centerWorld.y - size.height / 2;
    const firstX = Math.floor(left / TILE_SIZE);
    const firstY = Math.floor(top / TILE_SIZE);
    const columns = Math.ceil(size.width / TILE_SIZE) + 2;
    const rows = Math.ceil(size.height / TILE_SIZE) + 2;
    const tileCount = 2 ** view.zoom;
    const result: Tile[] = [];

    for (let row = 0; row < rows; row += 1) {
      const rawY = firstY + row;
      if (rawY < 0 || rawY >= tileCount) continue;
      for (let column = 0; column < columns; column += 1) {
        const rawX = firstX + column;
        const x = ((rawX % tileCount) + tileCount) % tileCount;
        result.push({
          key: `${view.zoom}/${x}/${rawY}`,
          x,
          y: rawY,
          left: rawX * TILE_SIZE - left,
          top: rawY * TILE_SIZE - top,
        });
      }
    }
    return result;
  }, [centerWorld, size, view.zoom]);

  const marker = useMemo(() => {
    if (!geo) return null;
    const point = toWorld({ lat: geo.lat, lon: geo.lon }, view.zoom);
    const worldWidth = TILE_SIZE * 2 ** view.zoom;
    let dx = point.x - centerWorld.x;
    if (dx > worldWidth / 2) dx -= worldWidth;
    if (dx < -worldWidth / 2) dx += worldWidth;
    return { left: size.width / 2 + dx, top: size.height / 2 + point.y - centerWorld.y };
  }, [centerWorld, geo?.lat, geo?.lon, size, view.zoom]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("button, a")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      origin: toWorld(view.center, view.zoom),
      zoom: view.zoom,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const next = fromWorld(drag.origin.x - (event.clientX - drag.pointerX), drag.origin.y - (event.clientY - drag.pointerY), drag.zoom);
    setView((current) => ({ ...current, center: next }));
  }

  function endDrag() {
    dragRef.current = null;
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    setView((current) => ({ ...current, zoom: clamp(current.zoom + (event.deltaY < 0 ? 1 : -1), MIN_ZOOM, MAX_ZOOM) }));
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const pan = 96;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const dx = event.key === "ArrowLeft" ? -pan : event.key === "ArrowRight" ? pan : 0;
      const dy = event.key === "ArrowUp" ? -pan : event.key === "ArrowDown" ? pan : 0;
      setView((current) => {
        const center = toWorld(current.center, current.zoom);
        return { ...current, center: fromWorld(center.x + dx, center.y + dy, current.zoom) };
      });
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      setView((current) => ({ ...current, zoom: clamp(current.zoom + 1, MIN_ZOOM, MAX_ZOOM) }));
    } else if (event.key === "-") {
      event.preventDefault();
      setView((current) => ({ ...current, zoom: clamp(current.zoom - 1, MIN_ZOOM, MAX_ZOOM) }));
    }
  }

  function resetView() {
    setView({ center: geo ? { lat: geo.lat, lon: geo.lon } : { lat: 16, lon: 8 }, zoom: geo ? 9 : 2 });
  }

  const markerVisible = !!marker && marker.left > -30 && marker.left < size.width + 30 && marker.top > -30 && marker.top < size.height + 30;
  const tilesFailed = tiles.some((tile) => failedTiles[tile.key]);

  return (
    <div className={`geo-map${variant === "compact" ? " geo-map--compact" : ""}${mapStyle === "street" ? " geo-map--street" : ""}`}>
      <div
        ref={mapRef}
        className="geo-map__viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={onWheel}
        role="application"
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-label="Interactive geographic map. Drag or use arrow keys to pan; use plus and minus to zoom."
      >
        <div className="geo-map__tileplane" aria-hidden="true">
          {tiles.map((tile) => (
            <img
              key={tile.key}
              className="geo-map__tile"
              src={TILE_URL_TEMPLATE.replace("{z}", String(view.zoom)).replace("{x}", String(tile.x)).replace("{y}", String(tile.y))}
              alt=""
              draggable={false}
              onError={() => setFailedTiles((current) => ({ ...current, [tile.key]: true }))}
              onLoad={() => setFailedTiles((current) => {
                if (!current[tile.key]) return current;
                const next = { ...current };
                delete next[tile.key];
                return next;
              })}
              style={{ left: tile.left, top: tile.top }}
            />
          ))}
        </div>

        <div className="geo-map__grid" aria-hidden="true" />
        {markerVisible && marker && (
          <div className="geo-map__marker" style={{ left: marker.left, top: marker.top }} aria-label={`Profile location: ${place}`}>
            <span className="geo-map__marker-pulse" />
            <span className="geo-map__marker-core" />
            <span className="geo-map__marker-label">PROFILE LOCATION</span>
          </div>
        )}

        <div className="geo-map__topline">
          <span className="geo-map__eyebrow"><i /> GEOSPATIAL REFERENCE</span>
          <span className="geo-map__scale">WEB MERCATOR / Z{String(view.zoom).padStart(2, "0")}</span>
        </div>

        <div className="geo-map__style" aria-label="Map appearance">
          <button type="button" className={mapStyle === "night" ? "is-active" : ""} onClick={() => setMapStyle("night")} aria-pressed={mapStyle === "night"}>NIGHT</button>
          <button type="button" className={mapStyle === "street" ? "is-active" : ""} onClick={() => setMapStyle("street")} aria-pressed={mapStyle === "street"}>STREET</button>
        </div>

        <div className="geo-map__controls" aria-label="Map controls">
          <button type="button" onClick={() => setView((v) => ({ ...v, zoom: clamp(v.zoom + 1, MIN_ZOOM, MAX_ZOOM) }))} aria-label="Zoom in">+</button>
          <button type="button" onClick={() => setView((v) => ({ ...v, zoom: clamp(v.zoom - 1, MIN_ZOOM, MAX_ZOOM) }))} aria-label="Zoom out">−</button>
          <button type="button" onClick={resetView} aria-label="Recenter map">⌖</button>
        </div>

        <div className="geo-map__bottomline">
          <span>{geo ? `${formatCoordinate(geo.lat, "N", "S")}  /  ${formatCoordinate(geo.lon, "E", "W")}` : "COORDINATES NOT AVAILABLE"}</span>
          <span>{tilesFailed ? "MAP TILE CONNECTION INTERRUPTED" : geo ? "PIN: PROFILE-SUPPLIED LOCATION" : "GLOBAL REFERENCE VIEW"}</span>
        </div>
        {tilesFailed && <div className="geo-map__tile-error">Map tiles could not be loaded. Check the network connection.</div>}
      </div>

      <div className="geo-map__meta">
        <div className="geo-map__place">
          <span className="geo-map__meta-label">LOCATION ON RECORD</span>
          <strong>{place || "No location supplied"}</strong>
        </div>
        <span className="geo-map__hint">Drag to pan · Scroll or use controls to zoom</span>
        <div className="geo-map__credits">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
          <span>·</span>
          <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Report map issue</a>
        </div>
      </div>
    </div>
  );
}
