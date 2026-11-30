"use client";

import { useState } from "react";

interface UserAvatarProps {
  src: string | null | undefined;
  name: string;
  sizeClassName?: string;
  borderClassName?: string;
  textClassName?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function UserAvatar({
  src,
  name,
  sizeClassName = "h-11 w-11",
  borderClassName = "border-white/15 bg-zinc-800",
  textClassName = "text-xs font-bold tracking-wide text-zinc-200",
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border ${sizeClassName} ${borderClassName}`}
    >
      {showImage && src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className={textClassName}>{getInitials(name)}</span>
      )}
    </div>
  );
}
