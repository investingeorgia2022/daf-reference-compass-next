import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { VoiceAssistantWorkspace } from "@/features/voiceAssistant/VoiceAssistantWorkspace";

const TITLE = "Smart Rabbi — Halakha & Torah Voice Assistant";
const DESC =
  "Calm, multilingual voice assistant for Halakha and Torah study powered by a resilient multi-provider AI fallback router.";

export const Route = createFileRoute("/voice-assistant")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
    ],
  }),
  component: VoiceAssistantRoute,
});

function LoadingFallback() {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#0B1220] text-amber-100"
      role="status"
    >
      <Loader2
        className="h-6 w-6 animate-spin motion-reduce:animate-none text-[#D9A84E]"
        aria-hidden="true"
      />
      <span className="text-xs text-amber-100/75">Loading Smart Rabbi…</span>
    </div>
  );
}

function VoiceAssistantRoute() {
  return (
    <ClientOnly fallback={<LoadingFallback />}>
      <VoiceAssistantWorkspace />
    </ClientOnly>
  );
}
