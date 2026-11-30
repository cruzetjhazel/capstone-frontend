import { Navigate } from "react-router-dom";
import { useRole } from "@/contexts/RoleContext";
import Logo from "@/components/Logo";
import { ApplicationStatusCard, ApplicationStatusValue } from "@/components/photographer/ApplicationStatusCard";

export default function ApplicationStatus() {
  const { user, isLoading, logout } = useRole();

  if (isLoading) return <div className="flex h-screen items-center justify-center">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.accountType !== "photographer") return <Navigate to="/" replace />;

  const application = user.application;

  // Persistent, backend-sourced status — not navigation state — so this page
  // renders correctly even after logout/login or a fresh browser session.
  if (!application || application.status === "draft") {
    return <Navigate to="/register?continue=true" replace />;
  }
  if (application.status === "approved") {
    return <Navigate to="/studio" replace />;
  }

  return (
    <div className="relative isolate overflow-hidden min-h-screen bg-background bg-[linear-gradient(180deg,#FBF8F3_0%,#F6F0E7_100%)] dark:bg-none flex items-center justify-center px-4 sm:px-6 py-8 text-foreground">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 dark:opacity-20">
        <div className="absolute -top-40 -left-40 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle_at_center,rgba(214,190,160,0.35),transparent_70%)]" />
        <div className="absolute -bottom-48 -right-40 h-[600px] w-[600px] rounded-full bg-[radial-gradient(circle_at_center,rgba(160,120,90,0.18),transparent_70%)]" />
      </div>
      <div className="w-full max-w-md animate-fade-up">
        <div className="mb-5 flex justify-center">
          <Logo />
        </div>
        <div className="bg-card rounded-2xl shadow-sm border border-border p-6 sm:p-8 text-center">
          <ApplicationStatusCard
            status={application.status as ApplicationStatusValue}
            name={user.name}
            email={user.email}
            businessName={application.businessName || "your business"}
            submittedAt={application.submittedAt}
            revisionNotes={application.revisionNotes}
            rejectionReason={application.rejectionReason}
            onSwitchAccount={logout}
          />
        </div>
      </div>
    </div>
  );
}