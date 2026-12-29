import type { Metadata } from "next";
import { RestaurantFloorExperience } from "@/components/restaurant/RestaurantFloorExperience";

export const metadata: Metadata = {
  title: "Restaurant Overhead Table Booking | ClutchScale 3D Spatial Booking Starter",
  description: "Top-down and 2.5D floor plan where diners tap a table to reserve it, with floor-plan editor and Import your space.",
};

export default function RestaurantPage() {
  return <RestaurantFloorExperience />;
}
