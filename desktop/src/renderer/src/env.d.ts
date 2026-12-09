import type { DesktopApi } from "../../shared/desktopApi";

declare global {
  interface Window {
    wordfloat: DesktopApi;
  }
}

export {};