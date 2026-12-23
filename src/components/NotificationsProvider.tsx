"use client";
import { useNotifications } from "@/hooks/useNotifications";
import { useAuth } from "@/context/AuthContext";
import { usePathname } from "next/navigation";
import CampusEmergencyFeed from "./CampusEmergencyFeed";
import { CampusAlertsProvider } from "./CampusAlertsProvider";

export default function NotificationsProvider({ children }: { children: React.ReactNode }) {
  useNotifications();
  const { user, isAdmin } = useAuth();
  const pathname = usePathname();
  const uid = user?.emailVerified ? user.uid : undefined;
  const inline = pathname === "/notifications" || (isAdmin && pathname === "/admin");
  return <CampusAlertsProvider uid={uid}>
    {children}
    {uid && !inline && <CampusEmergencyFeed />}
  </CampusAlertsProvider>;
}
