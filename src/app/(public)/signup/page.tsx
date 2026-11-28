import { Suspense } from "react";
import { AuthFormPlaceholder, SignupForm } from "@/components/AuthForms";
import { showGoogleButton } from "@/server/google";

export const metadata = { title: "Sign up" };

export default function SignupPage() {
  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Create your account</h1>
      <Suspense fallback={<AuthFormPlaceholder />}>
        <SignupForm google={showGoogleButton()} />
      </Suspense>
    </div>
  );
}
