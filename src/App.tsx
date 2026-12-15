import { useLayoutEffect, useMemo, useState } from "react";
import { HashRouter, Route, Routes, useLocation } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { Background } from "./components/Background";
import { SlotProvider, TopBar } from "./components/Shell";
import { Dock } from "./components/Dock";
import { useAppearance } from "./hooks/useAppearance";
import Overview from "./pages/Overview";
import Apps from "./pages/Apps";
import AppDetail from "./pages/AppDetail";
import Games from "./pages/Games";
import Sites from "./pages/Sites";
import Music from "./pages/Music";
import MusicArtist from "./pages/MusicArtist";
import Reports from "./pages/Reports";
import Calendar from "./pages/Calendar";
import Wrapped from "./pages/Wrapped";
import Goals from "./pages/Goals";
import { useDataEvents } from "./hooks/useData";
import { useCategoryNames } from "./hooks/useCategoryNames";
import Settings from "./pages/Settings";

/** Screens replace each other at once; a new one starts from its top. */
function Screens() {
  const location = useLocation();
  useLayoutEffect(() => {
    document.querySelector("main")?.scrollTo(0, 0);
  }, [location.pathname]);
  return (
    <div key={location.pathname} className="screen">
        <Routes location={location}>
          <Route path="/" element={<Overview />} />
          <Route path="/apps" element={<Apps />} />
          <Route path="/apps/:id" element={<AppDetail />} />
          <Route path="/games" element={<Games />} />
          <Route path="/sites" element={<Sites />} />
          <Route path="/music" element={<Music />} />
          <Route path="/music/artist/:name" element={<MusicArtist />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/wrapped/:year" element={<Wrapped />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
    </div>
  );
}

export default function App() {
  useAppearance();
  useDataEvents();
  useCategoryNames();
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [controls, setControls] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ title, controls }), [title, controls]);
  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <SlotProvider value={slots}>
          <Background />
          <div className="flex h-full flex-col">
            <TopBar onTitle={setTitle} onControls={setControls} />
            <main className="scroll-area min-h-0 flex-1">
              <div className="mx-auto max-w-[calc(1480px+2*var(--gutter))] px-[var(--gutter)] pt-[var(--section-gap)] pb-[104px]">
                <Screens />
              </div>
            </main>
          </div>
          <Dock />
        </SlotProvider>
      </HashRouter>
    </MotionConfig>
  );
}
