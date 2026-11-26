import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  Circle,
  MapControl,
  ControlPosition,
  useMap,
  useMapsLibrary,
  useApiLoadingStatus,
  APILoadingStatus,
  useAdvancedMarkerRef,
} from "@vis.gl/react-google-maps";
import { firebaseClient, Business } from "@/api/firebaseClient";
import { createPageUrl } from "@/utils";
import { useGeolocation } from "@/utils/useGeolocation";
import { useSystemSettings } from "@/utils/useSystemSettings";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  MapPin,
  Navigation,
  Star,
  ShieldCheck,
  Compass,
  Car,
  Bike,
  Footprints,
  X,
  Phone,
  MessageCircle,
  ArrowRight,
  Loader2,
  LocateFixed,
  Layers,
  AlertTriangle,
} from "lucide-react";

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";

type TravelModeOption = "DRIVING" | "WALKING" | "BICYCLING";

interface RouteSummary {
  distanceKm: number;
  walkingMin: number;
  bikingMin: number;
  drivingMin: number;
  isLiveRoute?: boolean;
  activeMode?: TravelModeOption;
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? err.message : String(err ?? "");
  const status = (err as { status?: number | string; code?: string })?.status;
  return (
    status === 429 ||
    status === "RESOURCE_EXHAUSTED" ||
    status === "OVER_QUERY_LIMIT" ||
    text.includes("RESOURCE_EXHAUSTED") ||
    text.includes("OVER_QUERY_LIMIT") ||
    text.includes("429")
  );
}

interface BusinessMarkerProps {
  business: Business;
  isSelected: boolean;
  showInfoWindow: boolean;
  distanceLabel: string;
  onSelect: (business: Business) => void;
  onCloseInfoWindow: () => void;
}

function BusinessMarker({
  business,
  isSelected,
  showInfoWindow,
  distanceLabel,
  onSelect,
  onCloseInfoWindow,
}: BusinessMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: business.coordinates.lat, lng: business.coordinates.lng }}
        title={business.name}
        zIndex={isSelected ? 50 : 10}
        onClick={() => onSelect(business)}
      >
        <Pin
          background={isSelected ? "#ea580c" : "#1e3a8a"}
          borderColor="#ffffff"
          glyphColor="#ffffff"
          scale={isSelected ? 1.2 : 1.0}
        />
      </AdvancedMarker>
      {showInfoWindow && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfoWindow} maxWidth={240}>
          <div className="p-1 space-y-1 text-slate-900">
            <p className="font-bold text-sm leading-tight">{business.name}</p>
            <p className="text-xs text-slate-500">{business.category}</p>
            <div className="flex items-center gap-2 text-xs pt-0.5">
              <span className="font-semibold text-amber-600">★ {business.rating}</span>
              {distanceLabel && (
                <span className="text-blue-800 font-semibold">• {distanceLabel}</span>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface MapViewportAndRouteControllerProps {
  deviceCenter: google.maps.LatLngLiteral;
  hasDeviceCoords: boolean;
  selectedBiz: Business | null;
  routeTarget: {
    origin: google.maps.LatLngLiteral;
    destination: google.maps.LatLngLiteral;
    travelMode: TravelModeOption;
    requestId: number;
  } | null;
  mapTypeId: "roadmap" | "hybrid";
  onRouteComputed: (distanceMeters: number, durationMillis: number, mode: TravelModeOption) => void;
  onRouteStatus: (loading: boolean, error: string | null) => void;
}

function MapViewportAndRouteController({
  deviceCenter,
  hasDeviceCoords,
  selectedBiz,
  routeTarget,
  mapTypeId,
  onRouteComputed,
  onRouteStatus,
}: MapViewportAndRouteControllerProps) {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastDeviceCenterRef = useRef<string>("");

  // Sync map type (roadmap vs hybrid satellite)
  useEffect(() => {
    if (map) {
      map.setMapTypeId(mapTypeId);
    }
  }, [map, mapTypeId]);

  // Center map smoothly when device GPS location updates
  useEffect(() => {
    if (!map || !hasDeviceCoords) return;
    const key = `${deviceCenter.lat.toFixed(5)},${deviceCenter.lng.toFixed(5)}`;
    if (lastDeviceCenterRef.current !== key) {
      lastDeviceCenterRef.current = key;
      map.panTo(deviceCenter);
      if ((map.getZoom() ?? 0) < 13) {
        map.setZoom(14);
      }
    }
  }, [map, deviceCenter, hasDeviceCoords]);

  // Pan to selected business when there is no active route calculation overriding viewport
  useEffect(() => {
    if (!map || !selectedBiz || routeTarget) return;
    map.panTo({ lat: selectedBiz.coordinates.lat, lng: selectedBiz.coordinates.lng });
  }, [map, selectedBiz, routeTarget]);

  // Compute route via Routes API JS SDK wrapper (Route.computeRoutes)
  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !routesLib || !routeTarget) return;

    let cancelled = false;
    onRouteStatus(true, null);

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin: routeTarget.origin,
      destination: routeTarget.destination,
      travelMode: routeTarget.travelMode,
      fields: ["path", "distanceMeters", "durationMillis", "viewport", "legs"],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        onRouteStatus(false, null);
        if (!routes || routes.length === 0) {
          onRouteStatus(false, "Não foi possível traçar rota terrestre entre estes pontos.");
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor:
              routeTarget.travelMode === "WALKING"
                ? "#0f766e"
                : routeTarget.travelMode === "BICYCLING"
                  ? "#ea580c"
                  : "#1e3a8a",
            strokeWeight: routeTarget.travelMode === "WALKING" ? 4 : 6,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onRouteComputed(
          primaryRoute.distanceMeters ?? 0,
          primaryRoute.durationMillis ?? 0,
          routeTarget.travelMode
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onRouteStatus(false, "Não foi possível calcular a rota para este destino.");
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
        }
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, routeTarget, onRouteComputed, onRouteStatus]);

  return null;
}

function MapsApiStatusOverlay({ onRetryGps }: { onRetryGps: () => void }) {
  const status = useApiLoadingStatus();

  if (status === APILoadingStatus.LOADING || status === APILoadingStatus.NOT_LOADED) {
    return (
      <div className="absolute inset-0 bg-slate-100/80 backdrop-blur-xs flex flex-col items-center justify-center z-20 gap-3 text-slate-700">
        <Loader2 className="w-8 h-8 animate-spin text-blue-900" />
        <p className="text-sm font-semibold">Carregando Google Maps...</p>
      </div>
    );
  }

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="absolute inset-0 bg-slate-100 flex flex-col items-center justify-center z-20 p-6 text-center gap-3">
        <AlertTriangle className="w-10 h-10 text-amber-600" />
        <h3 className="font-bold text-lg text-slate-900">Não foi possível carregar o Google Maps</h3>
        <p className="text-sm text-slate-600 max-w-md">
          Verifique a chave de API do Google Maps ou sua conexão com a internet. Você ainda pode consultar os negócios pela lista ao lado.
        </p>
        <Button variant="outline" size="sm" onClick={onRetryGps}>
          Atualizar localização do dispositivo
        </Button>
      </div>
    );
  }

  return null;
}

export default function MapPage() {
  const settings = useSystemSettings();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [selectedBiz, setSelectedBiz] = useState<Business | null>(null);
  const [openInfoBizId, setOpenInfoBizId] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(() => settings.default_search_radius_km);
  const [onlyWithinRadius, setOnlyWithinRadius] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [mapTypeId, setMapTypeId] = useState<"roadmap" | "hybrid">("roadmap");
  const [travelMode, setTravelMode] = useState<TravelModeOption>("DRIVING");
  const [routeTarget, setRouteTarget] = useState<{
    origin: google.maps.LatLngLiteral;
    destination: google.maps.LatLngLiteral;
    travelMode: TravelModeOption;
    requestId: number;
  } | null>(null);
  const [isComputingRoute, setIsComputingRoute] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);

  const {
    coords,
    locationName,
    isLoading: isLocating,
    error: locationError,
    requestLocation,
    calculateDistance,
    formatDistance,
  } = useGeolocation();

  const hasAutoRequestedRef = useRef(false);

  // Sync radius bounds when admin updates settings
  useEffect(() => {
    setRadiusKm((prev) => Math.min(Math.max(1, prev), settings.max_search_radius_km));
  }, [settings.max_search_radius_km]);

  // Capture/refresh device location automatically once on mount if enabled by admin
  useEffect(() => {
    if (settings.auto_capture_gps && !hasAutoRequestedRef.current) {
      hasAutoRequestedRef.current = true;
      requestLocation();
    }
  }, [requestLocation, settings.auto_capture_gps]);

  useEffect(() => {
    loadBusinesses();
  }, [selectedCategory]);

  const loadBusinesses = async () => {
    const list = await firebaseClient.businesses.list({
      category: selectedCategory === "all" ? undefined : selectedCategory,
    });
    setBusinesses(list);
    if (list.length > 0 && !selectedBiz) {
      handleSelectBusiness(list[0], false);
    }
  };

  const deviceCenter: google.maps.LatLngLiteral = useMemo(
    () =>
      coords
        ? { lat: coords.latitude, lng: coords.longitude }
        : { lat: settings.default_lat, lng: settings.default_lng },
    [coords, settings.default_lat, settings.default_lng]
  );

  const buildEstimatedRoute = useCallback(
    (b: Business): RouteSummary => {
      const realDist = coords
        ? calculateDistance(b.coordinates.lat, b.coordinates.lng)
        : null;
      const dist = realDist !== null ? Math.max(0.1, realDist) : 1.2;

      return {
        distanceKm: dist,
        walkingMin: Math.max(1, Math.round(dist * 12)),
        bikingMin: Math.max(1, Math.round(dist * 4)),
        drivingMin: Math.max(1, Math.round(dist * 3 + 2)),
        isLiveRoute: false,
      };
    },
    [coords, calculateDistance]
  );

  const handleSelectBusiness = useCallback(
    (b: Business, openPopup = true) => {
      setSelectedBiz(b);
      setOpenInfoBizId(openPopup ? b.id : null);
      setRouteTarget(null);
      setRouteError(null);
      setRouteSummary(buildEstimatedRoute(b));
    },
    [buildEstimatedRoute]
  );

  // Recalculate distance estimate when device GPS becomes available
  useEffect(() => {
    if (selectedBiz && !routeSummary?.isLiveRoute) {
      setRouteSummary(buildEstimatedRoute(selectedBiz));
    }
  }, [coords, selectedBiz, routeSummary?.isLiveRoute, buildEstimatedRoute]);

  const handleComputeLiveRoute = (mode: TravelModeOption = travelMode) => {
    if (!selectedBiz) return;
    if (!coords) {
      requestLocation();
      return;
    }
    setTravelMode(mode);
    setRouteError(null);
    setRouteTarget({
      origin: { lat: coords.latitude, lng: coords.longitude },
      destination: { lat: selectedBiz.coordinates.lat, lng: selectedBiz.coordinates.lng },
      travelMode: mode,
      requestId: Date.now(),
    });
  };

  const handleRouteComputed = useCallback(
    (distanceMeters: number, durationMillis: number, mode: TravelModeOption) => {
      const distanceKm = parseFloat((distanceMeters / 1000).toFixed(1));
      const durationMin = Math.max(1, Math.round(durationMillis / 60000));
      setRouteSummary((prev) => ({
        distanceKm,
        walkingMin: mode === "WALKING" ? durationMin : prev?.walkingMin ?? Math.max(1, Math.round(distanceKm * 12)),
        bikingMin: mode === "BICYCLING" ? durationMin : prev?.bikingMin ?? Math.max(1, Math.round(distanceKm * 4)),
        drivingMin: mode === "DRIVING" ? durationMin : prev?.drivingMin ?? Math.max(1, Math.round(distanceKm * 3 + 2)),
        isLiveRoute: true,
        activeMode: mode,
      }));
    },
    []
  );

  const handleRouteStatus = useCallback((loading: boolean, error: string | null) => {
    setIsComputingRoute(loading);
    setRouteError(error);
  }, []);

  const displayedBusinesses = useMemo(() => {
    const withDist = businesses.map((b) => ({
      business: b,
      dist: coords ? calculateDistance(b.coordinates.lat, b.coordinates.lng) : null,
    }));

    if (coords) {
      withDist.sort((a, b) => (a.dist ?? 99999) - (b.dist ?? 99999));
    }

    if (onlyWithinRadius && coords) {
      return withDist.filter((item) => item.dist !== null && item.dist <= radiusKm);
    }
    return withDist;
  }, [businesses, coords, calculateDistance, onlyWithinRadius, radiusKm]);

  const nearbyCount = useMemo(() => {
    if (!coords) return businesses.length;
    return businesses.filter((b) => {
      const d = calculateDistance(b.coordinates.lat, b.coordinates.lng);
      return d !== null && d <= radiusKm;
    }).length;
  }, [businesses, coords, calculateDistance, radiusKm]);

  return (
    <div className="h-[calc(100vh-5.25rem)] flex flex-col md:flex-row overflow-hidden bg-slate-100">
      {/* Sidebar with List and Filters */}
      <div className="w-full md:w-96 bg-white border-r border-slate-200 flex flex-col z-10 shrink-0 shadow-sm max-h-[45vh] md:max-h-none">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg text-slate-900 flex items-center gap-2">
              <Compass className="w-5 h-5 text-blue-900" />
              Explorador de Mapa
            </h2>
            <Badge variant={coords ? "success" : "secondary"}>
              {coords ? "GPS do Dispositivo" : "Local Padrão"}
            </Badge>
          </div>

          {/* Device location card */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700 flex items-center gap-1.5 truncate">
                <MapPin className="w-4 h-4 text-orange-500 shrink-0" />
                <span className="truncate">{locationName.split("(")[0].trim()}</span>
              </span>
              <button
                type="button"
                disabled={isLocating}
                onClick={() => {
                  setRouteTarget(null);
                  requestLocation();
                }}
                className="text-xs font-bold text-blue-800 hover:text-blue-900 flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {isLocating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5 text-orange-600" />
                )}
                <span>{coords ? "Atualizar GPS" : "Usar meu GPS"}</span>
              </button>
            </div>
            {coords && (
              <p className="text-xs text-slate-500">
                Lat: {coords.latitude.toFixed(5)}, Lng: {coords.longitude.toFixed(5)}
                {coords.accuracy ? ` (±${Math.round(coords.accuracy)} m)` : ""}
              </p>
            )}
            {locationError && (
              <p className="text-xs text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                {locationError}
              </p>
            )}
          </div>

          {/* Radius selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm text-slate-600 font-medium">
              <span>Raio ao redor do dispositivo</span>
              <span className="font-bold text-blue-900">{radiusKm} km</span>
            </div>
            <input
              type="range"
              min="1"
              max={settings.max_search_radius_km}
              value={Math.min(radiusKm, settings.max_search_radius_km)}
              onChange={(e) => setRadiusKm(parseInt(e.target.value, 10))}
              className="w-full accent-blue-900 cursor-pointer h-1.5 bg-slate-200 rounded-lg"
            />
            {coords && (
              <label className="flex items-center justify-between text-xs text-slate-600 pt-0.5 cursor-pointer select-none">
                <span>Mostrar apenas dentro do raio ({nearbyCount})</span>
                <input
                  type="checkbox"
                  checked={onlyWithinRadius}
                  onChange={(e) => setOnlyWithinRadius(e.target.checked)}
                  className="rounded border-slate-300 text-blue-900 focus:ring-blue-900 cursor-pointer"
                />
              </label>
            )}
          </div>

          {/* Category filter */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
            {["all", ...settings.business_categories].map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1.5 rounded-md whitespace-nowrap font-medium cursor-pointer transition-colors ${
                  selectedCategory === cat
                    ? "bg-blue-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {cat === "all" ? "Todos" : cat.split("&")[0].trim()}
              </button>
            ))}
          </div>
        </div>

        {/* Business list in range */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {displayedBusinesses.length === 0 ? (
            <div className="p-6 text-center space-y-2 text-sm text-slate-500">
              <p>Nenhum negócio encontrado dentro de {radiusKm} km da sua localização atual.</p>
              {onlyWithinRadius && (
                <Button variant="outline" size="sm" onClick={() => setOnlyWithinRadius(false)}>
                  Mostrar todos os negócios
                </Button>
              )}
            </div>
          ) : (
            displayedBusinesses.map(({ business: b, dist }) => {
              const isSelected = selectedBiz?.id === b.id;

              return (
                <div
                  key={b.id}
                  onClick={() => handleSelectBusiness(b)}
                  className={`p-4 transition-all cursor-pointer flex items-start gap-3 ${
                    isSelected
                      ? "bg-blue-50/70 border-l-4 border-blue-900"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected ? "bg-blue-900 text-white shadow-xs" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="font-bold text-sm text-slate-900 truncate">{b.name}</p>
                      {dist !== null && (
                        <span className="text-xs bg-orange-100 text-orange-800 font-bold px-1.5 py-0.5 rounded-sm shrink-0">
                          {formatDistance(dist)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {b.address}, {b.neighborhood}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-slate-600 font-medium">{b.category}</span>
                      <span className="text-xs text-amber-600 font-bold flex items-center gap-0.5">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 inline" /> {b.rating}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Main Real Google Maps Canvas */}
      <div className="flex-1 relative bg-slate-200 overflow-hidden min-h-[380px]">
        {!MAPS_API_KEY ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3 bg-slate-100">
            <AlertTriangle className="w-10 h-10 text-amber-600" />
            <h3 className="font-bold text-lg text-slate-900">Google Maps não configurado</h3>
            <p className="text-sm text-slate-600 max-w-md">
              A variável <code className="bg-slate-200 px-1.5 py-0.5 rounded">VITE_GOOGLE_MAPS_API_KEY</code> não foi encontrada no ambiente.
            </p>
          </div>
        ) : (
          <APIProvider
            apiKey={MAPS_API_KEY}
            libraries={["marker", "routes"]}
            language="pt-BR"
            region="BR"
          >
            <MapsApiStatusOverlay onRetryGps={requestLocation} />

            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={deviceCenter}
              defaultZoom={settings.default_map_zoom}
              gestureHandling="greedy"
              mapTypeControl={false}
              streetViewControl={false}
              fullscreenControl={true}
              internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
              style={{ width: "100%", height: "100%" }}
              onClick={() => setOpenInfoBizId(null)}
            >
              <MapViewportAndRouteController
                deviceCenter={deviceCenter}
                hasDeviceCoords={Boolean(coords)}
                selectedBiz={selectedBiz}
                routeTarget={routeTarget}
                mapTypeId={mapTypeId}
                onRouteComputed={handleRouteComputed}
                onRouteStatus={handleRouteStatus}
              />

              {/* Floating Map Controls: Re-center on Device + Satellite Toggle */}
              <MapControl position={ControlPosition.TOP_LEFT}>
                <div className="m-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRouteTarget(null);
                      requestLocation();
                    }}
                    disabled={isLocating}
                    className="bg-white hover:bg-slate-50 text-slate-900 font-semibold text-xs px-3.5 py-2 rounded-xl shadow-md border border-slate-200 flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isLocating ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
                    ) : (
                      <LocateFixed className="w-4 h-4 text-blue-700" />
                    )}
                    <span>{coords ? "Centralizar no meu dispositivo" : "Ativar GPS do dispositivo"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMapTypeId((prev) => (prev === "roadmap" ? "hybrid" : "roadmap"))
                    }
                    className="bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs px-3 py-2 rounded-xl shadow-md border border-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-slate-600" />
                    <span>{mapTypeId === "roadmap" ? "Satélite" : "Mapa"}</span>
                  </button>
                </div>
              </MapControl>

              {/* Search Radius Circle around Device Location */}
              <Circle
                center={deviceCenter}
                radius={radiusKm * 1000}
                strokeColor="#2563eb"
                strokeOpacity={0.55}
                strokeWeight={1.5}
                fillColor="#3b82f6"
                fillOpacity={0.08}
                clickable={false}
              />

              {/* Device Location Pulsing Marker */}
              <AdvancedMarker
                position={deviceCenter}
                title={coords ? "Localização atual do dispositivo" : "Centro padrão do mapa"}
                zIndex={100}
              >
                <div className="relative flex items-center justify-center">
                  <span className="absolute w-9 h-9 rounded-full bg-blue-500/30 animate-ping" />
                  <span className="relative w-5 h-5 rounded-full bg-blue-600 border-2 border-white shadow-lg flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </span>
                </div>
              </AdvancedMarker>

              {/* Business Markers */}
              {displayedBusinesses.map(({ business, dist }) => (
                <BusinessMarker
                  key={business.id}
                  business={business}
                  isSelected={selectedBiz?.id === business.id}
                  showInfoWindow={openInfoBizId === business.id}
                  distanceLabel={dist !== null ? formatDistance(dist) : ""}
                  onSelect={(b) => handleSelectBusiness(b, true)}
                  onCloseInfoWindow={() => setOpenInfoBizId(null)}
                />
              ))}
            </GoogleMap>
          </APIProvider>
        )}

        {/* Selected Business Floating Card */}
        {selectedBiz && (
          <div className="absolute bottom-5 right-5 left-5 md:left-auto md:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 z-10">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold bg-blue-100 text-blue-900 px-2 py-0.5 rounded-sm">
                    {selectedBiz.category}
                  </span>
                  {selectedBiz.is_verified && (
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  )}
                  {routeSummary?.distanceKm !== undefined && (
                    <span className="text-xs font-bold bg-orange-100 text-orange-800 px-2 py-0.5 rounded-sm">
                      {formatDistance(routeSummary.distanceKm)}
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-base text-slate-900 mt-1">{selectedBiz.name}</h3>
                <p className="text-xs text-slate-500">
                  {selectedBiz.address}, {selectedBiz.neighborhood}
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedBiz(null);
                  setOpenInfoBizId(null);
                  setRouteTarget(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                aria-label="Fechar detalhes"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Travel Time & Live Route Estimator */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Deslocamento ({routeSummary ? formatDistance(routeSummary.distanceKm) : "1.2 km"})
                </p>
                {routeSummary?.isLiveRoute && (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    Rota ativa
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <button
                  type="button"
                  onClick={() => handleComputeLiveRoute("WALKING")}
                  className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                    routeTarget?.travelMode === "WALKING"
                      ? "bg-teal-50 border-teal-500 text-teal-900"
                      : "bg-white border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Footprints className="w-4 h-4 mx-auto text-slate-600 mb-1" />
                  <span className="font-bold text-slate-900">{routeSummary?.walkingMin ?? 14} min</span>
                  <span className="block text-[11px] text-slate-500">A pé</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleComputeLiveRoute("BICYCLING")}
                  className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                    routeTarget?.travelMode === "BICYCLING"
                      ? "bg-orange-50 border-orange-500 text-orange-900"
                      : "bg-white border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Bike className="w-4 h-4 mx-auto text-slate-600 mb-1" />
                  <span className="font-bold text-slate-900">{routeSummary?.bikingMin ?? 5} min</span>
                  <span className="block text-[11px] text-slate-500">Bike</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleComputeLiveRoute("DRIVING")}
                  className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                    routeTarget?.travelMode === "DRIVING"
                      ? "bg-blue-50 border-blue-800 text-blue-950"
                      : "bg-white border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Car className="w-4 h-4 mx-auto text-slate-600 mb-1" />
                  <span className="font-bold text-slate-900">{routeSummary?.drivingMin ?? 4} min</span>
                  <span className="block text-[11px] text-slate-500">Carro</span>
                </button>
              </div>

              {isComputingRoute && (
                <p className="text-xs text-blue-800 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Calculando rota no mapa...
                </p>
              )}
              {routeError && (
                <p className="text-xs text-amber-800 bg-amber-50 p-1.5 rounded">
                  {routeError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {selectedBiz.whatsapp && (
                <a
                  href={`https://wa.me/55${selectedBiz.whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  title="WhatsApp"
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
              )}
              {selectedBiz.phone && (
                <a
                  href={`tel:${selectedBiz.phone}`}
                  className="p-2.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100"
                  title="Telefone"
                >
                  <Phone className="w-4 h-4" />
                </a>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleComputeLiveRoute(travelMode)}
                disabled={isComputingRoute}
                className="text-xs gap-1.5"
              >
                <Navigation className="w-3.5 h-3.5 text-orange-600" />
                Rota
              </Button>
              <Link to={createPageUrl("BusinessDetail", { id: selectedBiz.id })} className="flex-1">
                <Button variant="default" className="w-full text-xs gap-1.5">
                  Ver Perfil <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
