import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { installSessionBridge } from "@/lib/lifeos/keep-session";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { I18nProvider } from "@/components/life/i18n-provider";
import appCss from "../styles.css?url";

installSessionBridge();

const SESSION_BRIDGE = `(function(){try{var K="grok-auth.bearer-token";if(window.__lifeosSessionBridge)return;window.__lifeosSessionBridge=1;var orig=window.fetch.bind(window);function tokenFrom(d){if(!d||typeof d!=="object")return"";if(typeof d.token==="string"&&d.token)return d.token;if(d.session&&typeof d.session.token==="string"&&d.session.token)return d.session.token;return""}window.fetch=function(input,init){return orig(input,init).then(function(res){try{var url=typeof input==="string"?input:input instanceof URL?input.href:(input&&input.url)||"";if(url.indexOf("/api/auth/")===-1)return res;var header="";try{header=res.headers.get("set-auth-token")||""}catch(e){}if(header&&header.indexOf(".")===-1){sessionStorage.setItem(K,header);return res}return res.clone().json().then(function(data){var token=tokenFrom(data)||header;if(token)sessionStorage.setItem(K,token);return res}).catch(function(){if(header)sessionStorage.setItem(K,header);return res})}catch(e){return res}})}}catch(e){}})();`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "LifeOS" },
      { name: "description", content: "LifeOS is a personal operating system for your day, memory, money, and plans." },
      { name: "theme-color", content: "#14181f" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,560;9..144,640&family=Noto+Sans+Bengali:wght@400;500;600&family=Noto+Sans+Devanagari:wght@400;500;600&family=Noto+Sans+Gujarati:wght@400;500;600&family=Noto+Sans+Gurmukhi:wght@400;500;600&family=Noto+Sans+Kannada:wght@400;500;600&family=Noto+Sans+Malayalam:wght@400;500;600&family=Noto+Sans+Tamil:wght@400;500;600&family=Noto+Sans+Telugu:wght@400;500;600&family=Outfit:wght@400;500;600&display=swap",
      },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  component: Root,
});

function Root() {
  return (
    <html lang="en" className="antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SESSION_BRIDGE }} />
        <HeadContent />
      </head>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("lifeos-theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark");}catch(e){}})();`,
          }}
        />
        <PreviewHostBridge />
        <AuthProvider>
          <I18nProvider>
            <Outlet />
          </I18nProvider>
        </AuthProvider>
        <ToastHost />
        <Scripts />
      </body>
    </html>
  );
}

function ToastHost() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const sync = () => setDark(document.documentElement.classList.contains("dark"));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return <Toaster theme={dark ? "dark" : "light"} position="top-center" />;
}
