# GeoLang Logistics MVP

A self-hosted delivery workflow prototype. The delivery panel can optimize a
multi-stop order by road time and draw the roads between the stops. The fleet panel shows an
empty state and nothing else, since no vehicle feed exists. Geofences are
created locally and read by one Space-Time analysis.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   viewtopia (Frontend)                    │
│  FleetPanel · DeliveryPanel · GeofencePanel · Routing    │
│  TrafficPanel · HeatmapPanel · MeasurementPanel          │
└────────────────────┬──────────────────┬─────────────────┘
                     │                  │
            ┌────────▼──────┐  ┌────────▼────┐
            │  itinera       │  │  geokode    │
            │  Routing +     │  │  Address    │
            │  VRP/TSP       │  │  lookup     │
            │  Isochrones    │  └─────────────┘
            └────────────────┘
```

## Quick Start

The panels call `/api/geocode/forward` and `/api/delivery/optimize`
same-origin, and only the platform stack's nginx on 5174 routes those to
geokode and itinera. So bring up the stack on the region you deliver in, from
the `viewtopia/` checkout:

```bash
bash scripts/platform-up.sh https://download.geofabrik.de/europe/monaco-260101.osm.pbf
```

Open http://localhost:5174, or run `pnpm run dev` for the dev server on 5173,
which proxies to the stack. The plugin has one setting, `maxStops`.

## Features

### Fleet Tracking (FleetPanel)
- The panel draws one empty state and nothing else. It says no vehicle-position
  service is connected and opens no socket
- The platform ships no vehicle feed, and there is no setting that would point
  the panel at one

### Delivery Management (DeliveryPanel)
- **Create delivery routes** with multiple stops
- **Address geocoding**: type address, auto-resolve coordinates
- **Route optimization**: itinera orders the stops by travel time on the road. The first stop stays first
- **Progress tracking**: check off completed deliveries
- **Distance & time estimates** after optimization
- Click any stop to fly to it on map

### Route Optimization (itinera)
- `POST /api/delivery/optimize` returns a visit order, and the kilometres,
  minutes and line of the roads between the stops. The minutes are for a car
  without live traffic. The order is not proven to be the fastest one
- A stop that no road joins with the others is refused by its number
- `maxStops` limits the stops of a route, 50 by default and at most 100

### Geofencing (GeofencePanel)
- The Geofences panel has no UI entry point in the current viewer.
- A circle fence needs a latitude, longitude and radius. A polygon fence takes
  the last polygon drawn with the Draw tool.
- Crossings are found by the Geofence Crossings analysis in the Space-Time
  panel, over imported tracks. There is no alerting and no live event stream
- No renderer draws a fence

### Additional Tools (existing)
- **RoutingPanel**: a route line with distance and duration, from itinera or the public OSRM demo. An itinera route lists its turn-by-turn steps with the distance of each. An OSRM route has no steps
- **TrafficPanel**: traffic overlay from your own provider tiles (TomTom/HERE key), or a zero-config demo mode coloring OSM roads by synthetic congestion
- **HeatmapPanel**: delivery density visualization
- **Travel Time**: service area bands from itinera, 5, 10 and 15 minutes by default

## Comparison with Alternatives

GeoLang's self-hosted prototype sequences stops and visualizes planned
deliveries. ArcGIS Field Maps offers location sharing with supported ArcGIS
Enterprise deployments. ArcGIS Network Analyst supports publishing routing
services, including a vehicle routing problem service in supported
configurations.
[Field Maps location sharing](https://doc.esri.com/en/arcgis-field-maps/latest/get-started/faq.html) ·
[ArcGIS routing services](https://doc.esri.com/en/arcgis-pro/latest/help/analysis/networks/publish-standard-routing-services.html)

## License

AGPL-3.0-or-later
