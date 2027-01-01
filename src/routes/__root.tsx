import "@/talmud/utils/pdfPolyfills";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Button } from "../components/ui/button";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">გვერდი ვერ მოიძებნა</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          ეს გვერდი არ არსებობს ან მისი მისამართი შეიცვალა.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            დაფზე დაბრუნება
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          გვერდი ვერ ჩაიტვირთა
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">სცადეთ ხელახლა ან დაბრუნდით დაფზე.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            ხელახლა ცდა
          </Button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            დაფზე დაბრუნება
          </a>
        </div>
      </div>
    </div>
  );
}

const DEV_ENTRY_RELOAD_KEY = "talmud_client_entry_reload_ts";

const CLIENT_ENTRY_RECOVERY_SCRIPT = `(function(){try{var K=${JSON.stringify(DEV_ENTRY_RELOAD_KEY)};function recover(msg){if(!msg||(!msg.includes("Failed to fetch dynamically imported module")&&!msg.includes("Importing a module script failed")&&!msg.includes("Loading chunk")))return;var now=Date.now();var last=Number(sessionStorage.getItem(K)||"0");if(now-last<15000)return;sessionStorage.setItem(K,String(now));window.location.reload();}window.addEventListener("vite:preloadError",function(e){e.preventDefault();recover("Failed to fetch dynamically imported module");});window.addEventListener("unhandledrejection",function(e){var r=e&&e.reason;var m=typeof r==="string"?r:(r&&r.message)||"";if(m&&(m.includes("Failed to fetch dynamically imported module")||m.includes("Importing a module script failed"))){e.preventDefault();recover(m);}});window.addEventListener("error",function(e){var m=(e&&e.message)||"";if(m&&(m.includes("Failed to fetch dynamically imported module")||m.includes("Importing a module script failed"))){recover(m);}});}catch(_){}})();`;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover",
      },
      { name: "theme-color", content: "#13151A" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=David+Libre:wght@400;500;700&family=Frank+Ruhl+Libre:wght@400;500;700;900&family=Heebo:wght@400;500;600;700&family=Noto+Rashi+Hebrew:wght@400;600;700&family=Noto+Sans+Georgian:wght@400;500;600;700&family=Noto+Serif+Georgian:wght@400;600;700&family=Noto+Serif+Hebrew:wght@400;500;600;700&display=swap",
      },
    ],
    scripts: [
      {
        children: CLIENT_ENTRY_RECOVERY_SCRIPT,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ka">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    try {
      window.sessionStorage.removeItem(DEV_ENTRY_RELOAD_KEY);
    } catch {
      // ignore
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
