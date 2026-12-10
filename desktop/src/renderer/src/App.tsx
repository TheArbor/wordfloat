import { FloatApp } from "./components/FloatApp";
import { LibraryApp } from "./components/LibraryApp";
import { StudyApp } from "./components/StudyApp";

/** 同一份 renderer 根据 hash 区分悬浮窗、单词本与学习窗口。 */
export default function App() {
  if (window.location.hash.startsWith("#/study")) return <StudyApp />;
  const isLibrary = window.location.hash.startsWith("#/library");
  return isLibrary ? <LibraryApp /> : <FloatApp />;
}