import { Suspense } from "react";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { InterviewProvider } from "@/context/InterviewContext";
import AppChrome from "@/components/AppChrome";
import RecordingUploads from "@/components/interview/RecordingUploads";
import { THEME_SCRIPT } from "@/lib/theme-script";

export const metadata = {
  title: "InterviewX AI - Advanced Adversarial Engineering Interview Simulator",
  description:
    "Next-generation AI interview preparation with live video rooms, P0 engineering crisis simulations, and forensic Resume Truth Map analysis.",
};

export default function RootLayout({
  children,
}) {
  return (
    <html lang="en" className="h-full" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 antialiased selection:bg-blue-100 selection:text-blue-900">
        <AuthProvider>
          <Suspense fallback={null}><RecordingUploads /></Suspense>
          <InterviewProvider>
            <div className="flex min-h-screen flex-col bg-slate-50">
              <AppChrome>{children}</AppChrome>
            </div>
          </InterviewProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
