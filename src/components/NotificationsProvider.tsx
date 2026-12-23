"use client";
import { useNotifications } from "@/hooks/useNotifications";
import { useAuth } from "@/context/AuthContext";
import { usePathname } from "next/navigation";
import CampusEmergencyFeed from "./CampusEmergencyFeed";
import { useEffect } from "react";
import { restoreSoundAfterInteraction } from "@/lib/campus-alert-sound";

export default function NotificationsProvider({ children }: { children: React.ReactNode }) {
  useNotifications();
  const { user, isAdmin } = useAuth();
  const pathname = usePathname();
  useEffect(() => {
    if (user?.emailVerified) return restoreSoundAfterInteraction();
  }, [user]);
  // These pages render their own live feed so the floating banner never covers the controls.
  const inline = pathname === "/notifications" || (isAdmin && pathname === "/admin");
  return <>{children}{user?.emailVerified && !inline && <CampusEmergencyFeed key={user.uid} />}</>;
}
