import { FloatApp } from "./components/FloatApp";
import { LibraryApp } from "./components/LibraryApp";

/** 同一份 renderer 根据 hash 区分悬浮窗与单词本窗口。 */
export default function App() {
  const isLibrary = window.location.hash.startsWith("#/library");
  return isLibrary ? <LibraryApp /> : <FloatApp />;
}