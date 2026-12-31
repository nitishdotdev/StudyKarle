import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import './index.css';
import { initializePaymentSetupLink } from './utils/paymentSetupLink.mjs';

initializePaymentSetupLink(window);

function application(initialLandingPage, initialYear) {
  return (
    <React.StrictMode>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <App initialLandingPage={initialLandingPage} initialYear={initialYear} />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
}

const root = document.getElementById("root");
const initialYear = Number(root.dataset.homepageYear);
if (window.location.pathname === "/" && Number.isInteger(initialYear) && initialYear > 2000) {
  // Keep the complete HTML visible while the landing chunk downloads.
  import("./pages/LandingPage").then(({ default: LandingPage }) => {
    ReactDOM.hydrateRoot(root, application(LandingPage, initialYear));
  }).catch((error) => {
    // The static document remains readable if initialization fails.
    console.error("StudyKarle homepage initialization failed", error);
  });
} else {
  // The static SPA fallback is not the homepage at other URLs.
  if (root.hasAttribute("data-homepage-year")) {
    root.replaceChildren();
    root.removeAttribute("data-homepage-year");
  }
  document.documentElement.removeAttribute("data-homepage-route-mismatch");
  ReactDOM.createRoot(root).render(application());
}
