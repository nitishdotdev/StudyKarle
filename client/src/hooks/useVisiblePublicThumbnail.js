import { useEffect, useState } from "react";
import { createPublicThumbnailQueue } from "../utils/publicThumbnailQueue.mjs";
const MAX_IMAGE_BYTES = 512 * 1024;
const request = createPublicThumbnailQueue(async (url, signal) => {
  // The approved public endpoint is same origin; do not send account cookies,
  // follow redirects or reuse a shared HTTP cache for these source rasters.
  const response = await fetch(url, { signal, credentials: "omit", redirect: "error", cache: "no-store" });
  if (response.status === 429 && response.headers.get("X-Studykarle-Thumbnail-Deferred") === "1") {
    return { deferred: true };
  }
  const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!response.ok || !/^image\/(webp|jpeg|png)$/.test(type)) return null;
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_IMAGE_BYTES) return null;
  const image = await response.blob();
  return image.size > 0 && image.size <= MAX_IMAGE_BYTES ? { image: image.slice(0, image.size, type) } : null;
});

export default function useVisiblePublicThumbnail(url) {
  const [element, setElement] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [image, setImage] = useState(null);
  const visible = ticket && ticket.element === element && ticket.url === url ? ticket : null;
  useEffect(() => {
    if (!element || !url) return;
    const token = { element, url };
    if (!window.IntersectionObserver) {
      setTicket(token);
      return () => setTicket(current => current === token ? null : current);
    }
    let active = true;
    const observer = new IntersectionObserver(entries => {
      const entry = entries.at(-1);
      if (!active || entry?.target !== element) return;
      const { width, height } = entry.intersectionRect;
      setTicket(entry.isIntersecting && width > 0 && height > 0 ? token : null);
    }, { threshold: [0, 0.01] });
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
      setTicket(current => current === token ? null : current);
    };
  }, [element, url]);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let reader = null;
    request(url, { signal: controller.signal }).then(blob => {
      if (!blob || controller.signal.aborted) return;
      // Only already-approved bounded raster bytes; data: is permitted by
      // both catalog CSP variants, so no policy relaxation is needed.
      reader = new FileReader();
      reader.onload = () => {
        const src = reader.result;
        if (!controller.signal.aborted && typeof src === "string" &&
            /^data:image\/(?:webp|jpeg|png);base64,/.test(src)) setImage({ ticket: visible, src });
      };
      reader.readAsDataURL(blob);
    }).catch(() => { /* No image when conversion fails. */ });
    return () => {
      controller.abort();
      if (reader?.readyState === FileReader.LOADING) reader.abort();
      setImage(current => current?.ticket === visible ? null : current);
    };
  }, [url, visible]);
  return { ref: setElement, src: visible && image?.ticket === visible ? image.src : null };
}
