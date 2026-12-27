import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TONE_CLASS, type Tone } from "./status-tone";

const PALETTE: Tone[] = ["ok", "warn", "danger", "info", "neutral", "acc"];

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => Array.from(w)[0]).join("").toUpperCase();
}

// Cor estável: a mesma pessoa tem sempre o mesmo tom.
export function avatarTone(name: string): Tone {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return PALETTE[h % PALETTE.length];
}

type AvatarProps = { name: string; className?: string; decorative?: boolean; size?: "sm" | "md" | "lg"; photoUrl?: string | null; onPhotoError?: () => void; /** Tom fixo (ex.: "neutral" no formulário, onde o nome muda a cada tecla); sem ele, a cor estável por nome. */ tone?: Tone };

const SIZE = { sm: "size-8 text-[11px]", md: "size-9 text-xs", lg: "size-16 text-lg" };

export function Avatar({ name, className, decorative = false, size = "md", photoUrl, onPhotoError, tone }: AvatarProps) {
  const shown = tone ?? avatarTone(name);
  // Guarda a URL que falhou: volta às iniciais, e uma URL nova (assinada de novo) é tentada outra vez.
  const [broken, setBroken] = useState<string>();
  if (photoUrl && photoUrl !== broken) {
    return (
      <img
        src={photoUrl}
        alt={decorative ? "" : name}
        aria-hidden={decorative || undefined}
        onError={() => {
          setBroken(photoUrl);
          onPhotoError?.();
        }}
        className={cn("shrink-0 rounded-full object-cover", SIZE[size], className)}
      />
    );
  }
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
      data-tone={shown}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", SIZE[size], TONE_CLASS[shown], className)}
    >
      {initials(name)}
    </span>
  );
}

export function Person({ name, secondary, className, size }: { name: string; secondary?: ReactNode; className?: string; size?: "sm" | "md" }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <Avatar name={name} decorative size={size} />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{name}</p>
        {secondary && <p className="truncate text-xs text-muted-foreground">{secondary}</p>}
      </div>
    </div>
  );
}
