import { useEffect, useState } from "react";
import type { User } from "@wordfloat/contracts";
import { DEFAULT_SETTINGS, type AppSettings } from "../../../shared/desktopApi";

/**
 * 桌面端共享的会话/设置状态：
 * 首次通过 bootstrap 拉取，之后由主进程广播事件保持同步。
 */
export function useAppSession() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    let active = true;
    void window.wordfloat.bootstrap().then((data) => {
      if (!active) return;
      setUser(data.user);
      setSettings(data.settings);
      setReady(true);
    });

    const offSession = window.wordfloat.onSessionChanged((nextUser) => setUser(nextUser));
    const offSettings = window.wordfloat.onSettingsChanged((nextSettings) =>
      setSettings(nextSettings),
    );

    return () => {
      active = false;
      offSession();
      offSettings();
    };
  }, []);

  return { ready, user, settings };
}