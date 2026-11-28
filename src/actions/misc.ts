"use server";

import { revalidatePath } from "next/cache";
import { str, type FormState } from "@/lib/forms";
import { requireUser } from "@/server/auth";
import { markAllRead } from "@/server/notify";
import { appUrl, emailHtml, sendEmail } from "@/server/email";
import { getUser, setAvatarPath, updateUser } from "@/server/repo";
import { deleteImage, MAX_AVATAR_BYTES, saveImage } from "@/server/storage";

export async function markAllReadAction(): Promise<void> {
  const user = await requireUser();
  await markAllRead(user.id);
  revalidatePath("/", "layout");
}

export async function updateProfile(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = str(fd, "name");
  const emailReminders = !!fd.get("email_reminders");
  if (!name || name.length > 40) return { error: "Name should be 1 to 40 characters." };
  await updateUser(user.id, name, emailReminders);
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile saved." };
}


export async function sendTestEmail(): Promise<FormState> {
  const user = await requireUser();
  await sendEmail({
    userId: user.id,
    to: user.email,
    subject: "Grindpot test email",
    text: `Hi ${user.name}, email reminders are working. ${appUrl()}`,
    html: emailHtml({
      heading: "Email reminders are working 🎉",
      paragraphs: [`Hi ${user.name}, this is a test from Grindpot. You'll get one email on days you haven't checked in by the reminder time.`],
      buttons: [{ label: "Open Grindpot", href: appUrl() }],
      footer: "You can turn reminders off in your profile.",
    }),
  });
  return { ok: true, message: `Test email sent to ${user.email}.` };
}

export async function updateAvatar(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const file = fd.get("avatar");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo first." };
  if (file.size > MAX_AVATAR_BYTES) return { error: "That photo is too big (max 2 MB)." };
  let saved: { path: string };
  try {
    saved = await saveImage("avatars", user.id, new Uint8Array(await file.arrayBuffer()));
  } catch (err) {
    return { error: (err as Error).message };
  }
  const old = (await getUser(user.id))?.avatar_path ?? null;
  await setAvatarPath(user.id, saved.path);
  await deleteImage(old).catch(() => {});
  revalidatePath("/", "layout");
  return { ok: true, message: "Photo saved." };
}

export async function removeAvatar(): Promise<void> {
  const user = await requireUser();
  const old = (await getUser(user.id))?.avatar_path ?? null;
  await setAvatarPath(user.id, null);
  await deleteImage(old).catch(() => {});
  revalidatePath("/", "layout");
}
