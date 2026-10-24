import { useEffect, useState } from 'react';

export const DEFAULT_LOGO_URL = `${import.meta.env.BASE_URL}hive-video-wall-4k.png`;

/** Preload replacements offscreen, retaining the previous good image until they decode. */
export function StableImage({ src, alt }: { src?: string; alt: string }) {
  const [ready, setReady] = useState(DEFAULT_LOGO_URL);
  useEffect(() => {
    const target = src || DEFAULT_LOGO_URL;
    let disposed = false;
    const image = new Image();
    image.onload = () => {
      const reveal = () => { if (!disposed) setReady(target); };
      if (image.decode) void image.decode().then(reveal, reveal);
      else reveal();
    };
    image.onerror = () => { /* Keep the previous good image or supplied HIVE art. */ };
    image.src = target;
    return () => { disposed = true; image.onload = null; image.onerror = null; };
  }, [src]);
  return <img className="logo-art" src={ready} alt={ready === DEFAULT_LOGO_URL ? 'Purdue HIVE, Hub for Innovation, Ventures and Entrepreneurship' : alt}
    width={3840} height={2160} style={{ objectFit: 'contain', background: '#000' }}
    onError={() => { if (ready !== DEFAULT_LOGO_URL) setReady(DEFAULT_LOGO_URL); }} />;
}
