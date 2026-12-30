import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import App from "./App";
import { SmartKacunaAgent } from "./components/SmartKacunaAgent";
import "./talmud.css";

export default function TalmudEntry() {
  useEffect(() => {
    if ("serviceWorker" in navigator && !import.meta.env.DEV && !window.location.hostname.includes("preview")) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
  }, []);

  // Route the existing in-app Kacuna button to the new 3D genie assistant.
  // Capture before the legacy React handler so the old mini-chat does not open.
  useEffect(() => {
    const handleExistingKacunaClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const trigger = target.closest('[data-kacuna-toggle="true"]');
      if (!trigger) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      // Open the mounted genie directly. No hidden or duplicate trigger button.
      window.dispatchEvent(new Event("smart-kacuna:open"));
    };

    document.addEventListener("click", handleExistingKacunaClick, true);
    return () => document.removeEventListener("click", handleExistingKacunaClick, true);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <App />
      <SmartKacunaAgent />
    </MotionConfig>
  );
}
