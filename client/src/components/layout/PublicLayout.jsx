import React, { useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import PublicHeader from "./PublicHeader";
import Footer from "./Footer";
import Seo from "../seo/Seo";
import OfflineBanner from "../common/OfflineBanner";
import { useLocation } from "react-router-dom";

export default function PublicLayout({ initialYear } = {}) {
  // The static render cannot know browser connectivity.
  const [mounted, setMounted] = useState(initialYear == null);
  useEffect(() => { setMounted(true); }, []);
  const location = useLocation();
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const isSensitiveShareRoute = path.startsWith("/drive/share/");

  return (
    <>
      <Seo path={path} noindex={isSensitiveShareRoute} />
      {mounted && <OfflineBanner />}
      <PublicHeader />
      <Outlet />
      <Footer initialYear={initialYear} />
    </>
  );
}
