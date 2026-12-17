import React, { useEffect, useRef, useState } from "react";

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const textTypes = new Set(["text/plain", "text/csv"]);
const limits = {image: 8 * 1024 * 1024, text: 256 * 1024};

async function boundedBytes(response, limit, controller) {
  if (Number(response.headers.get("content-length")) > limit || !response.body) {
    throw new Error("This file is too large to preview here.");
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        controller.abort();
        throw new Error("This file is too large to preview here.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return chunks;
}

export default function BasicDrivePreview({ url, kind, title, onAccessDenied }) {
  const heading = useRef(null);
  const denied = useRef(onAccessDenied);
  denied.current = onAccessDenied;
  const [result, setResult] = useState(null);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let objectUrl;
    (async () => {
      try {
        const response = await fetch(url, {
          credentials: "include", cache: "no-store", redirect: "error",
          referrerPolicy: "no-referrer", signal: controller.signal,
        });
        if (response.status === 402) {
          const body = await response.json().catch(() => ({}));
          if (active) denied.current({ status: 402, details: body.details || body.error?.details });
          throw new Error("Access is required to preview this file.");
        }
        if (!response.ok) throw new Error("This preview is unavailable.");
        const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        const accepted = kind === "image" ? imageTypes : textTypes;
        if (!accepted.has(type)) throw new Error("This preview format is unavailable.");
        const chunks = await boundedBytes(response, limits[kind], controller);
        if (!active) return;
        const blob = new Blob(chunks, { type });
        if (kind === "image") {
          objectUrl = URL.createObjectURL(blob);
          setResult({ src: objectUrl });
        } else {
          const value = await blob.text();
          if (active) setResult({ value });
        }
      } catch (error) {
        if (active) setResult({ error: error.name === "AbortError" ? "This preview is unavailable." : error.message });
      }
    })();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, kind]);

  return (
    <section ref={heading} aria-label="File preview" className="bg-white rounded-xl border border-border-subtle p-4">
      {!result ? <p role="status">Loading preview…</p> : result.error ? (
        <p role="status">{result.error}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <button type="button" aria-label="Zoom out" disabled={zoom <= 75} onClick={() => setZoom(zoom - 25)}>−</button>
            <output aria-label="Zoom">{zoom}%</output>
            <button type="button" aria-label="Zoom in" disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}>+</button>
            {document.fullscreenEnabled ? (
              <button type="button" onClick={() => {
                const action = document.fullscreenElement ? document.exitFullscreen() : heading.current?.requestFullscreen();
                action?.catch(() => {});
              }}>Toggle fullscreen</button>
            ) : null}
          </div>
          <div className="overflow-auto max-h-[70vh]" tabIndex={0} aria-label="Preview content">
            {kind === "image" ? (
              <img src={result.src} alt={title} draggable={false} className="block max-w-none h-auto"
                style={{ width: zoom + "%" }}
                onError={() => setResult({ error: "This image cannot be displayed." })} />
            ) : (
              <pre className="whitespace-pre-wrap break-words" style={{fontSize: zoom + "%"}}>{result.value}</pre>
            )}
          </div>
        </>
      )}
    </section>
  );
}
