"use client";

import { useActionState, useRef, useState } from "react";
import type { FormState } from "@/lib/forms";
import { FormMessage, SubmitButton } from "./forms";
import { Avatar, btn } from "./ui";

const SIZE = 320;

/** Pick a picture, crop it to a centred square in the browser, then upload it. */
export function AvatarUpload({
  action,
  removeAction,
  user,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  removeAction: () => Promise<void>;
  user: { id: string; name: string; src: string | null; uploaded: boolean };
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const bmp = await createImageBitmap(file);
      const side = Math.min(bmp.width, bmp.height);
      const c = document.createElement("canvas");
      c.width = c.height = SIZE;
      c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
      if (!blob) throw new Error();
      const dt = new DataTransfer();
      dt.items.add(new File([blob], "avatar.jpg", { type: "image/jpeg" }));
      e.target.files = dt.files;
      setPreview(URL.createObjectURL(blob));
    } catch {
      e.target.value = "";
      setError("Couldn't read that picture. Try a JPG or PNG.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <Avatar id={user.id} name={user.name} size={88} src={preview ?? user.src} />
      <form action={formAction} className="min-w-0 flex-1 space-y-2">
        <input ref={fileInput} type="file" name="avatar" accept="image/*" className="sr-only" onChange={onPick} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn("secondary", "sm")} onClick={() => fileInput.current?.click()}>
            {user.src ? "Choose a new photo" : "Choose a photo"}
          </button>
          {preview && <SubmitButton size="sm" pendingText="Uploading…">Save photo</SubmitButton>}
          {!preview && user.uploaded && (
            <button type="submit" formAction={removeAction} className={btn("ghost", "sm")}>
              Remove
            </button>
          )}
        </div>
        <p className="hint">Shown on leaderboards, the streak race and your check-ins. Square crop, max 2 MB.</p>
        {error && <p className="text-sm text-bad">{error}</p>}
        <FormMessage state={state} />
      </form>
    </div>
  );
}
