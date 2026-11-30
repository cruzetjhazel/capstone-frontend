import { DashboardLayout } from "@/components/DashboardLayout";
import { Shield, CalendarDays, Clock, UserCheck, Lock } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Rule = { label: string; value: string };

// Read-only rules. These are enforced by the system and follow the activity diagrams.
const SECTIONS: { title: string; note: string; icon: LucideIcon; rules: Rule[] }[] = [
  {
    title: "Security & Access",
    note: "Applies to every account.",
    icon: Shield,
    rules: [
      { label: "Wrong passwords before a lockout", value: "5 for the same email" },
      { label: "Lockout time", value: "1 minute after the 5th failure, 5 minutes from the 6th to the 10th, 15 minutes from the 11th" },
      { label: "Password", value: "At least 8 characters with a letter and a number" },
      { label: "Verification email link", value: "Expires after 24 hours and works once. Only the newest link works" },
      { label: "Suspension appeal", value: "One appeal for each suspension" },
      { label: "Deactivating an account", value: "Blocked while a booking, request or action is pending or ongoing. After reactivating, wait 7 days to deactivate again" },
    ],
  },
  {
    title: "Booking & Payment",
    note: "From the booking request to the payment.",
    icon: CalendarDays,
    rules: [
      { label: "Minimum notice for a booking", value: "At least 6 hours before the event starts" },
      { label: "Photographer response time", value: "24 hours, ending no later than 3 hours before the event" },
      { label: "Payment time after acceptance", value: "24 hours if the event is more than 24 hours away. 3 hours if it is within 24 hours or another client is waitlisted. Never after the event starts" },
      { label: "Payment", value: "Half (exactly 50%) or full through GCash with a 13-digit reference number. The balance of a half payment is paid onsite on the event day" },
      { label: "Rejected payment", value: "At least 1 more hour to pay again. After 3 rejected submissions the booking expires" },
      { label: "Waitlist slot offer", value: "The client has 12 hours to accept" },
      { label: "Change request for a Confirmed booking", value: "Until the event starts, one open request at a time. The photographer has 24 hours to respond. The price never changes" },
    ],
  },
  {
    title: "After the Event",
    note: "Delivery, completion and rating.",
    icon: Clock,
    rules: [
      { label: "Event Day status", value: "Set automatically when the first session starts (Philippine time)" },
      { label: "Delivery receipt", value: "48 hours after Delivered. No action counts as received" },
      { label: "Photo review", value: "Another 48 hours, then the booking is Completed automatically" },
      { label: "Report during these windows", value: "Stops the window until the problem is solved" },
      { label: "Rating", value: "Only after Completed. One rating for each booking" },
    ],
  },
  {
    title: "Photographer Verification & Uploads",
    note: "Required before a photographer can go live.",
    icon: UserCheck,
    rules: [
      { label: "Admin approval for every photographer", value: "Required" },
      { label: "Documents", value: "Government ID and Selfie with ID are required. Business Permit is optional (studios)" },
      { label: "Before approval", value: "Every document and the portfolio must be Reviewed, and none flagged" },
      { label: "Verified email", value: "Photographers verify with the emailed link before submitting. Clients need it to book, pay, review or report" },
      { label: "Uploaded documents and photos", value: "2 MB each" },
      { label: "Portfolio images", value: "6 to 12 active images" },
    ],
  },
];

export default function AdminSettings() {
  return (
    <DashboardLayout>
      <div className="max-w-7xl mx-auto space-y-6 animate-fade-up pb-10">
        <div>
          <h1 className="text-2xl font-heading font-bold">Platform Settings</h1>
          <p className="text-muted-foreground text-sm mt-0.5">The rules the system follows. They are fixed and cannot be changed here.</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {SECTIONS.map((section) => (
            <div key={section.title} className="bg-card rounded-xl border border-border/50 shadow-sm p-6 space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <section.icon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-heading font-semibold flex items-center gap-2">
                    {section.title} <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                  </h3>
                  <p className="text-xs text-muted-foreground">{section.note}</p>
                </div>
              </div>

              <div className="divide-y divide-border/50 text-sm">
                {section.rules.map((rule) => (
                  <div key={rule.label} className="flex items-start justify-between gap-4 py-2.5">
                    <span className="text-muted-foreground">{rule.label}</span>
                    <span className="font-medium text-right max-w-[60%]">{rule.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}