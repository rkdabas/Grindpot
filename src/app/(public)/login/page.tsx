import { Suspense } from "react";
import { AuthFormPlaceholder, LoginForm } from "@/components/AuthForms";
import { Notice } from "@/components/ui";
import { showGoogleButton } from "@/server/google";
import { getUserWithHash } from "@/server/repo";

export const metadata = { title: "Log in" };

export default async function LoginPage() {
  // Development only (never runs in a production build, so the page stays static).
  const demo = process.env.NODE_ENV === "development" && !!(await getUserWithHash("aarav@demo.test"));

  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
      <p className="mt-1 text-muted">Log in to post today&apos;s proof.</p>
      <Suspense fallback={<AuthFormPlaceholder />}>
        <LoginForm google={showGoogleButton()} />
      </Suspense>
      {demo && (
        <div className="mt-4">
          <Notice tone="neutral">
            Demo data is loaded. Log in as <b>aarav@demo.test</b>, <b>meera@demo.test</b>, <b>kabir@demo.test</b> or{" "}
            <b>zoya@demo.test</b> with password <b>demo1234</b>.
          </Notice>
        </div>
      )}
    </div>
  );
}
