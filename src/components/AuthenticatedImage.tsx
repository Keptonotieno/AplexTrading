import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { getDownloadURL, ref } from 'firebase/storage';
import { auth, storage } from '../lib/firebase';
import { sanitizeSafeImageSrc } from '../lib/firestore-helpers';
import { extractFirebaseStorageObjectPath, isFirebaseStorageUrl } from '../services/storageService';

interface Props {
  src: string;
  alt: string;
  className?: string;
}

export const AuthenticatedImage: React.FC<Props> = ({ src, alt, className = '' }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const retriedStorageRef = useRef(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    retriedStorageRef.current = false;
    setFailed(false);
    setBlobUrl(null);

    async function load() {
      const safeSrc = sanitizeSafeImageSrc(src);
      if (!safeSrc) {
        setFailed(true);
        return;
      }
      if (!safeSrc.startsWith('/api/screenshots/')) {
        setBlobUrl(safeSrc);
        return;
      }

      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          if (active) setFailed(true);
          return;
        }
        const res = await fetch(safeSrc, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          if (active) setFailed(true);
          return;
        }
        const blob = await res.blob();
        createdUrl = URL.createObjectURL(blob);
        if (active) {
          setBlobUrl(createdUrl);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      }
    }

    void load();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  const handleImageError = async () => {
    if (!retriedStorageRef.current && isFirebaseStorageUrl(src) && auth.currentUser) {
      retriedStorageRef.current = true;
      try {
        const objectPath = extractFirebaseStorageObjectPath(src);
        const freshUrl = await getDownloadURL(objectPath ? ref(storage, objectPath) : ref(storage, src));
        const safeFresh = sanitizeSafeImageSrc(freshUrl);
        if (safeFresh) {
          setBlobUrl(safeFresh);
          setFailed(false);
          return;
        }
      } catch {
        // Fall through to unavailable placeholder
      }
    }
    setFailed(true);
  };

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-zinc-100 dark:bg-[#0B0D10] border border-zinc-200 dark:border-zinc-800 text-zinc-500 p-4 ${className}`}
      >
        <ImageIcon className="w-6 h-6 mb-1.5 opacity-60" />
        <span className="text-xs font-medium text-center">{alt || 'Chart preview unavailable'}</span>
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div
        className={`animate-pulse bg-zinc-200 dark:bg-zinc-800/70 ${className}`}
        aria-label="Loading chart image"
      />
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => void handleImageError()}
    />
  );
};
