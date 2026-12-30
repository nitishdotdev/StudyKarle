import { useEffect, useState } from "react";
import axiosClient from "../api/axiosClient";
import { useAuthContext } from "../context/AuthContext";
import { createThumbnailFlights } from "../utils/thumbnailFlights.mjs";

const request = createThumbnailFlights();
const MAX_IMAGE_BYTES = 512 * 1024;

export default function useVisibleDriveThumbnail(nodeId, { privateOnly = false } = {}) {
  const { user, loading } = useAuthContext();
  const [element, setElement] = useState(null);
  const [observed, setObserved] = useState(null);
  const [image, setImage] = useState(null);

  const visible = !loading && user && nodeId && element && observed &&
    observed.element === element && observed.nodeId === nodeId && observed.owner === user
    ? observed : null;

  useEffect(() => {
    if (!element || !nodeId || !user || loading || !window.IntersectionObserver) return;
    let active = true;
    const ticket = { owner: user, nodeId, element };
    const observer = new IntersectionObserver(([entry]) => {
      if (!active || entry?.target !== element) return;
      const { width, height } = entry.intersectionRect;
      setObserved(entry.isIntersecting && width > 0 && height > 0 ? ticket : null);
    }, { threshold: [0, 0.01] });
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
      setObserved(current => current === ticket ? null : current);
    };
  }, [element, nodeId, user, loading]);

  useEffect(() => {
    if (!visible || !nodeId || !user || loading || !element) return;
    let cancelled = false;
    let src = null;
    const pixels = element.clientWidth * (window.devicePixelRatio || 1);
    const width = pixels > 0 && pixels <= 160 ? 160 : 320;
    const path = "/drive/files/" + encodeURIComponent(nodeId) + "/thumbnail?width=" + width + (privateOnly ? "&source=private" : "");
    request(user, path, () => axiosClient.get(path, {
      responseType: "blob", skipCache: true, timeout: 10000,
    })).then(({ data }) => {
      if (cancelled || !data || !data.size || data.size > MAX_IMAGE_BYTES ||
          (privateOnly ? data.type !== "image/webp" : !/^image\/(?:png|jpeg|webp|gif)$/.test(data.type))) return;
      src = URL.createObjectURL(data);
      setImage({ ticket: visible, src });
    }).catch(() => { /* A declined, unavailable, or missing image stays a placeholder. */ });
    return () => {
      cancelled = true;
      if (src) URL.revokeObjectURL(src);
      setImage(null);
    };
  }, [element, loading, nodeId, privateOnly, user, visible]);

  return {
    ref: setElement,
    src: visible && image?.ticket === visible ? image.src : null,
  };
}
