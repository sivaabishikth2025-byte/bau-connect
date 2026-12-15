"use client";
import { useNotifications } from "@/hooks/useNotifications";
import { useAuth } from "@/context/AuthContext";
import { usePathname } from "next/navigation";
import CampusEmergencyFeed from "./CampusEmergencyFeed";
import { useEffect } from "react";
import { restoreSoundAfterInteraction } from "@/lib/campus-alert-sound";

export default function NotificationsProvider({ children }: { children: React.ReactNode }) {
  useNotifications();
  const { user } = useAuth();
  const pathname = usePathname();
  useEffect(() => {
    if (user?.emailVerified) return restoreSoundAfterInteraction();
  }, [user]);
  return <>{children}{user?.emailVerified && pathname !== "/notifications" && <CampusEmergencyFeed key={user.uid} />}</>;
}
