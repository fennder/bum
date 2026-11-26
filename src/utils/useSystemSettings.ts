import { useEffect, useState } from "react";
import {
  DEFAULT_SYSTEM_SETTINGS,
  getCachedSystemSettings,
  subscribeSystemSettings,
  SystemSettings,
} from "@/api/firebaseClient";

export function useSystemSettings(): SystemSettings {
  const [settings, setSettings] = useState<SystemSettings>(() =>
    getCachedSystemSettings() || DEFAULT_SYSTEM_SETTINGS
  );

  useEffect(() => {
    const unsubscribe = subscribeSystemSettings((next) => {
      setSettings(next);
    });
    return unsubscribe;
  }, []);

  return settings;
}
