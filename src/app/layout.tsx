import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title:"Kollywood Auction 2026", description:"The Battle of Producers" };
export default function RootLayout({children}:{children:React.ReactNode}) {
 return <html lang="en"><body>{children}</body></html>;
}
