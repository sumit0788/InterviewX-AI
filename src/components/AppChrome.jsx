"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

function ChromeContent({ children }) {
  const pathname = usePathname();
  const interviewRoom = pathname === "/interview/room";

  return (
    <>
      {!interviewRoom && <Navbar />}
      <main className="flex-1">{children}</main>
      {pathname === "/" && <Footer />}
    </>
  );
}

export default function AppChrome({ children }) {
  return <Suspense fallback={<main className="flex-1">{children}</main>}><ChromeContent>{children}</ChromeContent></Suspense>;
}
