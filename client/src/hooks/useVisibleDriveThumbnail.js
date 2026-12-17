import { useEffect, useState } from "react";
import axiosClient from "../api/axiosClient";
import { useAuthContext } from "../context/AuthContext";
import { createThumbnailFlights } from "../utils/thumbnailFlights.mjs";

const request = createThumbnailFlights();
const MAX_IMAGE_BYTES = 512 * 1024;

export default function useVisibleDriveThumbnail(nodeId) {
  const { user, loading } = useAuthContext();
  const [element, setElement] = useState(null);
  const [visible, setVisible] = useState(false);
  const [image, setImage] = useState(null);

  useEffect(() => {
    if (!element || !nodeId || !user || loading || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(element);
    return () => {
      observer.disconnect();
      setVisible(false);
    };
  }, [element, nodeId, user, loading]);

  useEffect(() => {
    if (!visible || !nodeId || !user || loading || !element) return;
    let cancelled = false;
    let src = null;
    const path = "/drive/files/" + encodeURIComponent(nodeId) + "/thumbnail";
    request(user, path, () => axiosClient.get(path, {
      responseType: "blob", skipCache: true, timeout: 10000,
    })).then(({ data }) => {
      if (cancelled || !data || data.size > MAX_IMAGE_BYTES ||
          !/^image\/(?:png|jpeg|webp|gif|svg\+xml)$/.test(data.type)) return;
      src = URL.createObjectURL(data);
      setImage({ owner: user, nodeId, src });
    }).catch(() => { /* A declined, unavailable, or missing image stays a placeholder. */ });
    return () => {
      cancelled = true;
      if (src) URL.revokeObjectURL(src);
      setImage(null);
    };
  }, [element, loading, nodeId, user, visible]);

  return {
    ref: setElement,
    src: !loading && visible && image?.owner === user && image?.nodeId === nodeId ? image.src : null,
  };
}
