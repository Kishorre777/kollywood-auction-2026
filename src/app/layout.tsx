
import type { Metadata } from "next";
import "./globals.css";
import MusicPlayer from "@/Components/MusicPlayer";

export const metadata: Metadata = {
  title: "Kollywood Auction 2026",
  description: "The Battle of Producers",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <MusicPlayer />
      </body>
    </html>
  );
}
