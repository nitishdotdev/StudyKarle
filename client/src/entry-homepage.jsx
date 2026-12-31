import React from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import PublicHeader from "./components/layout/PublicHeader";
import Footer from "./components/layout/Footer";
import LandingPage from "./pages/LandingPage";
import { ToastProvider } from "./context/ToastContext";

// Match the initial public route DOM; browser-only SEO, session and offline
// effects are activated by the existing application after hydration.
export function renderHomepage(year) {
  return renderToString(
    <StaticRouter location="/">
      <ToastProvider>
        <PublicHeader />
        <LandingPage />
        <Footer initialYear={year} />
      </ToastProvider>
    </StaticRouter>
  );
}
