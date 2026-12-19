"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { RoughBox, Mark } from "@/components/sketch/rough";
import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 36 36" className="size-9" aria-hidden>
        <path d="M6 19c1-8 8-13 15-11s10 10 7 16-11 8-16 5-7-6-6-10" fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M24 26l7 7" stroke="var(--ink)" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="18" cy="17" r="4.5" fill="var(--mag)" />
      </svg>
      <span className="font-hand text-[22px] font-bold leading-none">Kaaran</span>
      <span className="hidden font-note text-[15px] text-magt sm:inline">कारण</span>
    </Link>
  );
}

const NAV = [
  { href: "/case", label: "Investigation" },
  { href: "/lab", label: "Wafer lab" },
  { href: "/sources", label: "Data" },
  { href: "/benchmark", label: "Benchmark" },
];

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";
  return (
    <RoughBox as="button" type="button" shape="ellipse" seed="theme" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} className="press grid size-11 place-items-center">
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </RoughBox>
  );
}

export function Header() {
  const path = usePathname();
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-[max(3vw,16px)] py-3">
      <Logo />
      <div className="sm:order-last">
        <ThemeToggle />
      </div>
      <nav className="-mx-1.5 flex w-full items-center justify-between sm:justify-start gap-0 sm:mx-0 sm:ml-auto sm:w-auto sm:gap-4">
        {NAV.map((n) => {
          const on = path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} className={cn("whitespace-nowrap rounded px-1.5 py-2 font-hand text-[15px] sm:px-2 sm:text-[16px]", on ? "text-ink" : "text-soft hover:text-ink")}>
              {on ? (
                <Mark type="underline" strokeWidth={2.5} padding={1}>
                  {n.label}
                </Mark>
              ) : (
                n.label
              )}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
