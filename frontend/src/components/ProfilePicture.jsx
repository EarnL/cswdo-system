import React, { useEffect, useState } from 'react';
import api from '../api';

// Browser image tags cannot attach JWT headers. Load protected pictures through
// the same authenticated client as the rest of the app, then display a blob URL.
export default function ProfilePicture({ src, alt, className, fallback }) {
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(null);
  const preview = /^(data:image\/|blob:)/i.test(src || '');

  useEffect(() => {
    if (!src || preview) return undefined;
    let active = true;
    let objectUrl;
    let path;
    try {
      const url = new URL(src, window.location.origin);
      if (!url.pathname.startsWith('/media/profile_pictures/')) return undefined;
      path = `${url.pathname}${url.search}`;
    } catch { return undefined; }
    api.get(path, { baseURL: '', responseType: 'blob', cache: false }).then(({ data }) => {
      if (!active) return;
      if (!(data instanceof Blob) || !data.type.startsWith('image/')) return;
      objectUrl = URL.createObjectURL(data);
      setLoaded({ src, url: objectUrl });
    }).catch(() => { if (active) setFailed(src); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, preview]);

  const image = preview ? src : (src && loaded?.src === src ? loaded?.url : null);
  if (!image || (src && failed === src)) return <>{fallback}</>;
  return <img src={image} alt={alt} className={className} onError={() => setFailed(src)} />;
}
