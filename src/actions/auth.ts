"use server";

import { redirect } from "next/navigation";
import { safeNext, str, type FormState } from "@/lib/forms";
import { createSession, destroySession } from "@/server/auth";
import { hashPassword, verifyPassword } from "@/server/password";
import { createUser, getUserWithHash } from "@/server/repo";

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const name = str(fd, "name");
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (name.length < 1 || name.length > 40) return { error: "Name should be 1 to 40 characters." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 6) return { error: "Password needs at least 6 characters." };
  if (await getUserWithHash(email)) return { error: "An account with that email already exists. Log in instead." };

  const id = await createUser(name, email, hashPassword(password));
  await createSession(id);
  redirect(safeNext(fd.get("next")));
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email").toLowerCase();
  const user = await getUserWithHash(email);
  if (user && user.password_hash === "") return { error: "This account signs in with Google. Use “Continue with Google”." };
  if (!user || !verifyPassword(String(fd.get("password") ?? ""), user.password_hash)) {
    return { error: "Wrong email or password." };
  }
  await createSession(user.id);
  redirect(safeNext(fd.get("next")));
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/");
}
