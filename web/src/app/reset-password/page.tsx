import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/password-reset-forms";

// The link carries a one-time token: never indexed, never sent on as a referrer.
export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
  referrer: "no-referrer",
};

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const sp = await searchParams;
  const uid = typeof sp.uid === "string" ? sp.uid : "";
  const token = typeof sp.token === "string" ? sp.token : "";
  return <ResetPasswordForm uid={uid} token={token} />;
}
