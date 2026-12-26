import type { PropsWithChildren } from "react";
import "#app/globals.css";
import { QueryProvider } from "#src/uni2/react/queries/client";

const GOOGLE_TAG_SCRIPT = `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`;

const PATH_BOOTSTRAP_SCRIPT = `(function () {
  var path = window.location.pathname;
  var lower = path.toLowerCase();
  if (path !== lower && lower === "/eov/skillsim.html") {
    document.documentElement.setAttribute("data-not-found", "redirect");
    window.location.replace(lower + window.location.search);
    return;
  }
  document.documentElement.setAttribute(
    "data-not-found",
    path === "/uni2" || path.indexOf("/uni2/") === 0 ? "uni2" : "generic"
  );
})();`;

export default function RootLayout({
  children,
}: PropsWithChildren<unknown>) {
  return (
    <html lang="en">
      <head>
        <script
          async
          src="https://www.googletagmanager.com/gtm.js?id=G-5DCNHP22MP"
        />
        <script dangerouslySetInnerHTML={{ __html: GOOGLE_TAG_SCRIPT }} />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/eggcon.png" type="image/png" sizes="256x256" />
        <script dangerouslySetInnerHTML={{ __html: PATH_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
