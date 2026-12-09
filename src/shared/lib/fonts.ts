import { Inter, Sarabun } from "next/font/google";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const sarabun = Sarabun({
  variable: "--font-sarabun",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

/** Class names that define --font-inter and --font-sarabun: put them on <body> of every root layout. */
export const fontVariables = `${inter.variable} ${sarabun.variable}`;
