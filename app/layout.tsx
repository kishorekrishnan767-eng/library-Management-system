import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Department Library · SRM IST",
    template: "%s | Department Library",
  },
  description: "Library management for the department library at SRM Institute of Science and Technology.",
};

export const viewport: Viewport = { themeColor: "#f6f4f1", colorScheme: "light" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
