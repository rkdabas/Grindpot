"use client";

// Daily check-in with live proof:
//  - photos are taken with the in-app camera (no gallery picker), unless the bet also allows screenshots;
//  - the bet name, date and time are stamped onto the image, using the server's clock (not the phone's);
//  - a fingerprint of the picture is sent along so the server can refuse a photo that was posted before.

import { useActionState, useEffect, useRef, useState } from "react";
import { differenceHash } from "@/domain/fingerprint";
import type { FormState } from "@/lib/forms";
import { FormMessage, SubmitButton } from "./forms";
import { btn, cx } from "./ui";

const MAX_EDGE = 1280;
type Source = "camera" | "screenshot";
interface Shot {
  blob: Blob;
  url: string;
  hash: string;
  source: Source;
}

/** 256-bit difference hash of the picture, taken before the stamp is drawn. */
function fingerprint(img: CanvasImageSource): string {
  const c = document.createElement("canvas");
  c.width = 17;
  c.height = 16;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, 17, 16);
  const px = ctx.getImageData(0, 0, 17, 16).data;
  const gray = new Array<number>(17 * 16);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  return differenceHash(gray);
}

function stamp(ctx: CanvasRenderingContext2D, w: number, h: number, lines: [string, string]) {
  const pad = Math.round(Math.max(w, h) * 0.022);
  const big = Math.max(15, Math.round(Math.max(w, h) * 0.03));
  const small = Math.round(big * 0.78);
  const band = pad * 2 + big + small + Math.round(pad * 0.4);
  const grad = ctx.createLinearGradient(0, h - band * 1.5, 0, h);
  grad.addColorStop(0, "rgba(20, 14, 50, 0)");
  grad.addColorStop(1, "rgba(20, 14, 50, 0.72)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - band * 1.5, w, band * 1.5);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 4;
  ctx.font = `800 ${big}px ui-rounded, system-ui, sans-serif`;
  ctx.fillText(lines[0], pad, h - pad - small - Math.round(pad * 0.4));
  ctx.font = `600 ${small}px ui-rounded, system-ui, sans-serif`;
  ctx.fillText(lines[1], pad, h - pad);
  ctx.shadowBlur = 0;
}

export function CheckInForm({
  action,
  requireProof,
  allowScreenshots,
  betName,
  timeZone,
  serverNow,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  requireProof: boolean;
  allowScreenshots: boolean;
  betName: string;
  timeZone: string;
  /** Server time when the page was rendered, so the stamp can't be faked by changing the phone's clock. */
  serverNow: number;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [shot, setShot] = useState<Shot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const proofInput = useRef<HTMLInputElement>(null);
  const screenshotInput = useRef<HTMLInputElement>(null);
  const mountedAt = useRef<number | null>(null);

  useEffect(() => {
    mountedAt.current = performance.now();
  }, []);
  // Stop the camera when leaving the page.
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream]);

  const trustedNow = () => new Date(serverNow + (performance.now() - (mountedAt.current ?? performance.now())));
  const when = () =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(trustedNow());

  async function openCamera(mode = facing) {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser can't open the camera here. The app needs https (or localhost) for camera access.");
      return;
    }
    try {
      stream?.getTracks().forEach((t) => t.stop());
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      setStream(s);
    } catch (err) {
      const name = (err as DOMException).name;
      setError(
        name === "NotAllowedError"
          ? "Camera access was blocked. Allow the camera for this site in your browser settings, then try again."
          : name === "NotFoundError"
            ? "No camera found on this device."
            : "Couldn't start the camera. Close other apps using it and try again.",
      );
    }
  }

  function closeCamera() {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
  }

  async function finish(source: CanvasImageSource, w: number, h: number, kind: Source) {
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const hash = fingerprint(canvas);
    stamp(ctx, canvas.width, canvas.height, [betName, `${kind === "camera" ? "Live photo" : "Screenshot uploaded"} · ${when()}`]);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("Couldn't save the photo.");
    if (shot) URL.revokeObjectURL(shot.url);
    const file = new File([blob], `proof-${Date.now()}.jpg`, { type: "image/jpeg" });
    const dt = new DataTransfer();
    dt.items.add(file);
    if (proofInput.current) proofInput.current.files = dt.files;
    setShot({ blob, url: URL.createObjectURL(blob), hash, source: kind });
  }

  async function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    setBusy(true);
    try {
      await finish(v, v.videoWidth, v.videoHeight, "camera");
      closeCamera();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onScreenshot(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const bitmap = await createImageBitmap(file);
      await finish(bitmap, bitmap.width, bitmap.height, "screenshot");
    } catch {
      setError("Couldn't read that image. Try a PNG or JPG screenshot.");
    } finally {
      setBusy(false);
    }
  }

  function retake() {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(null);
    if (proofInput.current) proofInput.current.value = "";
    if (shot?.source === "camera") void openCamera();
  }

  return (
    <form action={formAction} className="space-y-3">
      <input ref={proofInput} type="file" name="proof" className="sr-only" tabIndex={-1} aria-hidden />
      <input type="hidden" name="proof_hash" value={shot?.hash ?? ""} />
      <input type="hidden" name="proof_source" value={shot?.source ?? ""} />

      <div className="clay-inset relative overflow-hidden rounded-[24px]">
        {shot ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shot.url} alt="Your proof photo" className="max-h-96 w-full object-contain" />
        ) : stream ? (
          <div className="relative">
            <video
              ref={video}
              autoPlay
              playsInline
              muted
              className={cx("aspect-[4/3] w-full bg-black object-cover", facing === "user" && "-scale-x-100")}
            />
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-6 bg-gradient-to-t from-black/50 to-transparent p-4">
              <button type="button" onClick={closeCamera} className={btn("secondary", "sm")}>
                Cancel
              </button>
              <button
                type="button"
                onClick={capture}
                disabled={busy}
                aria-label="Take photo"
                className="candy h-16 w-16 rounded-full border-4 border-white bg-gradient-to-br from-[#9787ff] to-[#6c5ce7] transition active:scale-95"
              />
              <button
                type="button"
                onClick={() => {
                  const next = facing === "user" ? "environment" : "user";
                  setFacing(next);
                  void openCamera(next);
                }}
                className={btn("secondary", "sm")}
                aria-label="Switch camera"
              >
                ⇄ Flip
              </button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-4 py-8 text-center">
            <span className="text-4xl" aria-hidden>📸</span>
            <div>
              <p className="font-bold">Take today&apos;s proof live</p>
              <p className="text-sm text-muted">
                {allowScreenshots ? "Use the camera, or upload a screenshot (like a step counter)." : "Photos are taken in the app, so old gallery pictures can't be used."}
                {!requireProof && " A photo is optional for this bet."}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => openCamera()} className={btn("primary")}>
                Open camera
              </button>
              {allowScreenshots && (
                <>
                  <button type="button" onClick={() => screenshotInput.current?.click()} className={btn("secondary")} disabled={busy}>
                    {busy ? "Preparing…" : "Upload screenshot"}
                  </button>
                  <input ref={screenshotInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={onScreenshot} />
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {error && <p className="rounded-2xl bg-bad-soft px-3.5 py-2.5 text-sm text-bad">{error}</p>}
      {shot && (
        <button type="button" className={btn("ghost", "sm")} onClick={retake}>
          ↺ {shot.source === "camera" ? "Retake photo" : "Choose another screenshot"}
        </button>
      )}

      <textarea name="note" rows={2} maxLength={280} placeholder="Add a note (optional): what did you do today?" className="input resize-none" />
      <FormMessage state={state} />
      <SubmitButton size="lg" className="w-full" pendingText="Posting…">
        Check in for today
      </SubmitButton>
    </form>
  );
}
