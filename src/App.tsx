import { HashRouter, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Background } from "./components/Background";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { useAppearance } from "./hooks/useAppearance";
import Overview from "./pages/Overview";
import Apps from "./pages/Apps";
import AppDetail from "./pages/AppDetail";
import Games from "./pages/Games";
import Sites from "./pages/Sites";
import Music from "./pages/Music";
import Reports from "./pages/Reports";
import Calendar from "./pages/Calendar";
import Wrapped from "./pages/Wrapped";
import { useDataEvents } from "./hooks/useData";
import Settings from "./pages/Settings";
import Placeholder from "./pages/Placeholder";

const PLACEHOLDERS: { path: string; page: string; stage: number }[] = [
  { path: "/goals", page: "goals", stage: 8 },
];

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
        transition={{ type: "spring", stiffness: 260, damping: 30, mass: 0.8 }}
      >
        <Routes location={location}>
          <Route path="/" element={<Overview />} />
          <Route path="/apps" element={<Apps />} />
          <Route path="/apps/:id" element={<AppDetail />} />
          <Route path="/games" element={<Games />} />
          <Route path="/sites" element={<Sites />} />
          <Route path="/music" element={<Music />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/wrapped/:year" element={<Wrapped />} />
          <Route path="/settings" element={<Settings />} />
          {PLACEHOLDERS.map((p) => (
            <Route key={p.path} path={p.path} element={<Placeholder page={p.page} stage={p.stage} />} />
          ))}
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  useAppearance();
  useDataEvents();
  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <Background />
        <div className="flex h-full flex-col">
          <TitleBar />
          <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4 [html:not(.tauri)_&]:pt-4">
            <Sidebar />
            <main className="scroll-area min-w-0 flex-1 pr-1">
              <div className="mx-auto max-w-[1280px] px-2 pb-6">
                <AnimatedRoutes />
              </div>
            </main>
          </div>
        </div>
      </HashRouter>
    </MotionConfig>
  );
}
