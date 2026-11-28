import { CONTACT_EMAIL, LegalPage } from "@/components/LegalPage";

export const metadata = { title: "Privacy Policy", description: "What Grindpot collects, why, who can see it, and how long it is kept." };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        Grindpot (grindpot.vercel.app) lets friends make daily accountability bets, post proof, and track a shared pool of play money. This page
        explains what we collect, why, who can see it, and how long we keep it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> your name and email address, and either a password (stored only as a salted hash) or, if you use “Continue with Google”, your Google account ID and profile picture.</li>
        <li><b>Profile photo</b> you choose to upload.</li>
        <li><b>Bets and activity:</b> bets you create or join, daily check-ins and notes, proof photos, approvals and disputes, scores, and pool records.</li>
        <li><b>Photo fingerprints:</b> a short numeric fingerprint of each proof photo, used only to stop the same picture being posted twice.</li>
        <li><b>Settings and notifications</b> inside the app, and whether you want reminder emails.</li>
        <li><b>Usage statistics:</b> page views counted by Vercel Web Analytics, which is cookieless and doesn&apos;t identify you.</li>
      </ul>

      <h2>Google sign-in</h2>
      <p>
        If you sign in with Google, we request only the basic <code>openid</code>, <code>email</code> and <code>profile</code> permissions, and receive your
        name, email address, Google account ID and profile picture. We use them only to create your account and sign you in. We don&apos;t access
        anything else in your Google account, and we never sell this data or use it for advertising. Our use of information received from Google
        APIs adheres to the Google API Services User Data Policy, including its Limited Use requirements.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>To run your bets: scoring each week, the pool, the leaderboard and the streak race.</li>
        <li>To show your check-ins to the other members of the same bet so they can approve them.</li>
        <li>To send in-app notifications and, unless you turn it off, one reminder email on days you haven&apos;t checked in.</li>
      </ul>

      <h2>Who can see it</h2>
      <p>
        Your check-ins, proof photos and scores are visible only to members of the bets you are in; proof photos are served only to signed-in
        members of that bet. Your name and profile photo are shown to the people in your bets. We don&apos;t sell or share your data with
        advertisers.
      </p>

      <h2>Where it is stored</h2>
      <p>
        We use these providers to run the service: Vercel (hosting and page-view statistics), Turso (database), Cloudinary (photos), Google
        (sign-in and sending email). The app and database run in Mumbai, India.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Proof photos are deleted automatically 3 days after the check-in day. Their fingerprints are kept to detect reuse.</li>
        <li>Check-ins, scores and pool records are kept while the bet exists. When a bet&apos;s creator deletes it, everything in it is deleted.</li>
        <li>You can ask us to delete your account and data at any time by emailing <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</li>
      </ul>

      <h2>Cookies</h2>
      <p>
        We use one cookie to keep you signed in, and a short-lived one during Google sign-in. There are no advertising or tracking cookies.
      </p>

      <h2>Money</h2>
      <p>Pool amounts are play money. Grindpot doesn&apos;t process payments or hold money, and collects no payment details.</p>

      <h2>Changes and contact</h2>
      <p>
        If this policy changes, we&apos;ll update the date above. Questions or requests: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
