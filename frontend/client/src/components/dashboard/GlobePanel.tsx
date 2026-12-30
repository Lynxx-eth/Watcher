import { Panel } from "@watcher/ui";
import type { Profile } from "@watcher/shared/types";
import { MapTileView } from "../maps/MapTileView";

export function GlobePanel({ location }: { location: Profile["location"] }) {
  return (
    <Panel title="Global Geospatial View" code="GEO-04" flush>
      <MapTileView location={location} variant="compact" />
    </Panel>
  );
}
