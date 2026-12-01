import React from "react";
import useNetworkStatus from "../../hooks/useNetworkStatus";

// Compact, non-blocking notice. It is fixed to the top edge so it never shifts
// page content, ignores pointer input, and unmounts as soon as connectivity
// returns (useNetworkStatus listens for the browser online/offline events).
export default function OfflineBanner() {
  const { offline } = useNetworkStatus();

  if (!offline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-4"
    >
      <p className="rounded-full bg-on-surface px-3 py-1.5 text-body-sm font-medium text-white shadow-md">
        You're offline
      </p>
    </div>
  );
}
