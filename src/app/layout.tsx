import type { Metadata } from "next";
import { Hanken_Grotesk, Kalam, Shantell_Sans, IBM_Plex_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const hand = Shantell_Sans({ variable: "--font-hand", subsets: ["latin"], weight: ["500", "600", "700", "800"] });
const body = Hanken_Grotesk({ variable: "--font-body", subsets: ["latin"] });
const note = Kalam({ variable: "--font-note", subsets: ["latin", "devanagari"], weight: ["400", "700"] });
const mono = IBM_Plex_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Kaaran: find the cause behind production defects",
  description: "Kaaran joins raw-material, furnace, machining and inspection records, then traces each defect back to its most likely cause with evidence you can check.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${hand.variable} ${body.variable} ${note.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <TooltipProvider>
            {children}
            <Toaster position="bottom-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
