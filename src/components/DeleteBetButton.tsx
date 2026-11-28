"use client";

// "Delete bet" with a confirmation dialog. Nothing is deleted until "Yes, delete bet" is pressed.

import { useRef } from "react";
import { SubmitButton } from "./forms";
import { btn } from "./ui";

export function DeleteBetButton({ action, betName, members }: { action: () => Promise<void>; betName: string; members: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={btn("danger")} onClick={() => dialog.current?.showModal()}>
        Delete bet
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="delete-bet-title"
        className="clay m-auto w-[min(92vw,440px)] p-6 text-fg backdrop:bg-[#2b2840]/40 backdrop:backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close(); // click outside closes
        }}
      >
        <div className="text-3xl" aria-hidden>🗑️</div>
        <h2 id="delete-bet-title" className="mt-2 text-xl font-extrabold">Delete &ldquo;{betName}&rdquo;?</h2>
        <p className="mt-2 text-sm text-muted">
          This permanently deletes the bet for all {members} member{members === 1 ? "" : "s"}: every check-in and photo, the scores, the pool
          and its payment history, and the house rules. It can&apos;t be undone.
        </p>
        <form action={action} className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={btn("secondary")} onClick={() => dialog.current?.close()} autoFocus>
            Cancel
          </button>
          <SubmitButton variant="danger" pendingText="Deleting…">
            Yes, delete bet
          </SubmitButton>
        </form>
      </dialog>
    </>
  );
}
