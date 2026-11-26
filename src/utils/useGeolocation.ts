import { useState, useEffect, useCallback } from "react";

export interface UserCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface GeolocationState {
  coords: UserCoordinates | null;
  locationName: string;
  isLoading: boolean;
  error: string | null;
  requestLocation: () => Promise<void>;
  calculateDistance: (targetLat: number, targetLng: number) => number | null;
  formatDistance: (distanceKm: number | null) => string;
}

// Calculate distance between two coordinates in kilometers (Haversine formula)
export function getDistanceBetweenCoordinates(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(1));
}

export function formatDistanceString(km: number | null): string {
  if (km === null || isNaN(km)) return "";
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export function useGeolocation(): GeolocationState {
  const [coords, setCoords] = useState<UserCoordinates | null>(() => {
    try {
      const saved = localStorage.getItem("bam_user_location");
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return null;
  });

  const [locationName, setLocationName] = useState<string>(() => {
    return localStorage.getItem("bam_user_location_name") || "Localização Padrão (São Paulo, SP)";
  });

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAddressFromCoords = async (lat: number, lon: number): Promise<string> => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=16&addressdetails=1`,
        {
          signal: controller.signal,
          headers: {
            "Accept-Language": "pt-BR,pt,en",
          },
        }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const suburb =
          data.address?.suburb ||
          data.address?.neighbourhood ||
          data.address?.city_district ||
          data.address?.road;
        const city = data.address?.city || data.address?.town || data.address?.municipality || "Região Metropolitana";
        const state = data.address?.state_code || data.address?.state || "";

        if (suburb) {
          return `${suburb}, ${city}${state ? ` - ${state}` : ""}`;
        }
        return `${city}${state ? ` - ${state}` : ""}`;
      }
    } catch (e) {
      console.log("Could not reverse geocode address, falling back to coordinates", e);
    }

    return `Coord: ${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  };

  const requestLocation = useCallback(async (): Promise<void> => {
    if (!navigator.geolocation) {
      setError("Geolocalização não é suportada pelo seu navegador.");
      return;
    }

    setIsLoading(true);
    setError(null);

    return new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const userCoords: UserCoordinates = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };

          setCoords(userCoords);
          localStorage.setItem("bam_user_location", JSON.stringify(userCoords));

          // Obtain readable place name
          const name = await fetchAddressFromCoords(userCoords.latitude, userCoords.longitude);
          const fullLocationName = `${name} (GPS Ativo)`;
          setLocationName(fullLocationName);
          localStorage.setItem("bam_user_location_name", fullLocationName);

          setIsLoading(false);
          resolve();
        },
        (geoError) => {
          console.warn("Geolocation permission error or timeout:", geoError);
          let message = "Não foi possível obter a sua localização exata.";
          if (geoError.code === geoError.PERMISSION_DENIED) {
            message = "Permissão de localização negada pelo navegador.";
          } else if (geoError.code === geoError.TIMEOUT) {
            message = "Tempo limite para obter localização excedido.";
          }
          setError(message);
          setIsLoading(false);
          resolve();
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 60000,
        }
      );
    });
  }, []);

  const calculateDistance = useCallback(
    (targetLat: number, targetLng: number): number | null => {
      if (!coords) return null;
      return getDistanceBetweenCoordinates(coords.latitude, coords.longitude, targetLat, targetLng);
    },
    [coords]
  );

  return {
    coords,
    locationName,
    isLoading,
    error,
    requestLocation,
    calculateDistance,
    formatDistance: formatDistanceString,
  };
}
