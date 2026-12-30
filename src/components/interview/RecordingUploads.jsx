"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { syncAllRecordings } from "@/lib/recording/cloud-sync";

/** Finishes recording uploads in the background on every page except the interview itself, which needs the connection. */
export default function RecordingUploads() {
  const { user } = useAuth();
  const interviewing = usePathname().startsWith("/interview");
  const userId = user?.id;
  useEffect(() => {
    if (!userId || interviewing || !("indexedDB" in window)) return;
    const run = () => { void syncAllRecordings().catch((error) => console.warn("[recording] Upload will be tried again later", error)); };
    const timer = window.setTimeout(run, 1500);
    window.addEventListener("online", run);
    return () => { window.clearTimeout(timer); window.removeEventListener("online", run); };
  }, [userId, interviewing]);
  return null;
}
