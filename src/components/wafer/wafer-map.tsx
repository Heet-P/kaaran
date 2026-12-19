"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { unpackMap } from "@/lib/fab/pool";
import { cn } from "@/lib/utils";

let binPromise: Promise<Uint8Array> | null = null;
/** wafers.bin: 1024 bytes per wafer, fetched once and shared. */
export function loadWaferBin() {
  binPromise ??= fetch("/data/wafers.bin").then(async (r) => {
    if (!r.ok) throw new Error(`wafers.bin ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  });
  return binPromise;
}

export function useWaferBin() {
  const [bin, setBin] = useState<Uint8Array | null>(null);
  useEffect(() => {
    let live = true;
    loadWaferBin().then((b) => live && setBin(b), () => {});
    return () => {
      live = false;
    };
  }, []);
  return bin;
}

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";

/** Draw a 64x64 die map (0 off-wafer, 1 pass, 2 fail) onto a canvas in the current theme's ink. */
export function paintMap(cv: HTMLCanvasElement, px: Uint8Array) {
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const img = ctx.createImageData(64, 64);
  const hex = (h: string) => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = h;
    const v = c.fillStyle as string;
    return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
  };
  const pass = hex(token("--rule"));
  const fail = hex(token("--mag"));
  for (let i = 0; i < 4096; i++) {
    const v = px[i];
    if (v === 0) continue;
    const c = v === 2 ? fail : pass;
    img.data.set([c[0], c[1], c[2], 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
}

export function WaferMap({ index, px, className, label }: { index?: number; px?: Uint8Array; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const bin = useWaferBin();
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (!ref.current) return;
    const map = px ?? (bin && index != null ? unpackMap(bin, index) : null);
    if (map) paintMap(ref.current, map);
  }, [bin, index, px, resolvedTheme]);
  return <canvas ref={ref} width={64} height={64} role="img" aria-label={label ?? "wafer map"} className={cn("aspect-square w-full [image-rendering:pixelated]", className)} />;
}
