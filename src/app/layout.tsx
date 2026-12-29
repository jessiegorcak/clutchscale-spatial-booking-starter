import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClutchScale 3D Spatial Booking Starter",
  description: "Interactive 3D floor-plan reservations for restaurants, venues, gyms, offices, and real estate.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
