import Link from "next/link";
import { CONTACT_EMAIL, LegalPage } from "@/components/LegalPage";

export const metadata = { title: "Terms of Service", description: "The rules for using Grindpot." };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p>By using Grindpot you agree to these terms. If you don&apos;t agree, please don&apos;t use it.</p>

      <h2>What Grindpot is</h2>
      <p>
        A tool for friends to keep each other accountable to daily goals. Pool amounts are play money: Grindpot does not take, hold or transfer
        money, and it isn&apos;t a gambling service. Any settling up between friends happens outside the app and is up to you.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>Give accurate details and keep your login to yourself. You&apos;re responsible for what happens under your account.</li>
        <li>You can stop using Grindpot at any time and ask us to delete your account.</li>
      </ul>

      <h2>Your content</h2>
      <ul>
        <li>You own the photos and notes you post. You let us store and show them to the members of your bets so the app can work.</li>
        <li>Only post photos you have the right to share. No nudity, harassment, hateful or illegal content, and no photos of other people without their consent.</li>
        <li>We may remove content or accounts that break these rules.</li>
      </ul>

      <h2>Bets</h2>
      <p>
        A bet&apos;s creator sets its rules, can pause it and can delete it, which removes it for every member. Members decide together whether
        each check-in is approved. We don&apos;t referee disputes between friends.
      </p>

      <h2>The service</h2>
      <p>
        Grindpot is provided “as is”, without warranties. It may change, have downtime, or lose data; please don&apos;t rely on it for anything
        critical. To the extent the law allows, we aren&apos;t liable for indirect losses arising from its use.
      </p>

      <h2>Changes and contact</h2>
      <p>
        We may update these terms and will change the date above when we do. Also see our <Link href="/privacy">Privacy Policy</Link>. Contact:{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
