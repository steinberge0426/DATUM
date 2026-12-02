"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { CameraOff } from "lucide-react";
import { PlasmaBlob } from "@/components/ui/plasma";
import { isValidEan } from "@/domain/barcode";
import { cn } from "@/lib/cn";

/*
 * The camera card. Reads EAN-13 / EAN-8 / UPC-A with the browser's own BarcodeDetector when it
 * has one, else with the barcode-detector ponyfill (ZXing-C++ in WebAssembly, served from this
 * origin under /vendor/zxing). Detection runs about six times a second and stops on the first
 * code with a valid check digit. The screen always offers a typed field beside it, so a laptop,
 * a refused camera or an unsupported browser still gets the same product card.
 */

const FORMATS = ["ean_13", "ean_8", "upc_a"] as const;

type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string; format: string }[]> };

export type ScannerState = "starting" | "ready" | "denied" | "unavailable";

export type ScannerHandle = {
  /** Toggles the torch; resolves to the new state, or null when the camera has none. */
  toggleTorch(): Promise<boolean | null>;
};

async function makeDetector(): Promise<Detector | null> {
  const native = (globalThis as unknown as { BarcodeDetector?: { getSupportedFormats(): Promise<string[]>; new (o: { formats: string[] }): Detector } }).BarcodeDetector;
  if (native) {
    try {
      const supported = await native.getSupportedFormats();
      if (supported.includes("ean_13")) return new native({ formats: [...FORMATS] });
    } catch {
      /* fall through to the ponyfill */
    }
  }
  try {
    const mod = await import("barcode-detector/ponyfill");
    mod.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? "/vendor/zxing/zxing_reader.wasm" : prefix + path) } });
    return new mod.BarcodeDetector({ formats: [...FORMATS] }) as unknown as Detector;
  } catch {
    return null;
  }
}

export function BarcodeScanner({
  active,
  onCode,
  onState,
  onTorch,
  handle,
  className,
}: {
  /** While false the camera stays on but nothing is read (a product card is showing). */
  active: boolean;
  onCode: (code: string) => void;
  onState?: (state: ScannerState) => void;
  /** Reports whether the camera can light a torch, once known. */
  onTorch?: (available: boolean) => void;
  handle?: Ref<ScannerHandle>;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const torchOn = useRef(false);
  const [state, setState] = useState<ScannerState>("starting");
  const activeRef = useRef(active);
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    activeRef.current = active;
    onCodeRef.current = onCode;
  }, [active, onCode]);

  useImperativeHandle(handle, () => ({
    async toggleTorch() {
      const track = trackRef.current;
      const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      if (!track || !caps?.torch) return null;
      torchOn.current = !torchOn.current;
      try {
        await track.applyConstraints({ advanced: [{ torch: torchOn.current } as MediaTrackConstraintSet] });
      } catch {
        torchOn.current = !torchOn.current;
      }
      return torchOn.current;
    },
  }));

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const video = videoRef.current;

    const report = (s: ScannerState) => {
      if (stopped) return;
      setState(s);
      onState?.(s);
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return report("unavailable");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        return report((e as DOMException)?.name === "NotAllowedError" ? "denied" : "unavailable");
      }
      if (stopped || !video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = stream;
      trackRef.current = stream.getVideoTracks()[0] ?? null;
      try {
        await video.play();
      } catch {
        /* autoplay refused: the poster stays */
      }
      const caps = trackRef.current?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      onTorch?.(!!caps?.torch);

      const detector = await makeDetector();
      if (!detector) return report("unavailable");
      if (process.env.NODE_ENV !== "production") console.debug("barcode detector ready", { native: !!(globalThis as { BarcodeDetector?: unknown }).BarcodeDetector, video: `${video.videoWidth}x${video.videoHeight}`, readyState: video.readyState });
      report("ready");

      let busy = false;
      timer = window.setInterval(async () => {
        if (busy || stopped || !activeRef.current || video.readyState < 2) return;
        busy = true;
        try {
          const codes = await detector.detect(video);
          const hit = codes.find((c) => isValidEan(c.rawValue.replace(/\D/g, "")));
          if (hit && activeRef.current) {
            navigator.vibrate?.(20);
            onCodeRef.current(hit.rawValue.replace(/\D/g, ""));
          }
        } catch (e) {
          // A frame that could not be read; surfaced in development only.
          if (process.env.NODE_ENV !== "production") console.debug("barcode detect:", e);
        } finally {
          busy = false;
        }
      }, 150);
    })();

    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
      if (video) video.srcObject = null;
    };
    // The camera is opened once per mount; `active` only gates reading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const off = state === "denied" || state === "unavailable";
  return (
    <div
      role="img"
      aria-label={off ? "Camera is off. Type the barcode number below." : active ? "Camera view with a scanning frame. Hold a barcode inside it." : "Camera view. A barcode has been read."}
      className={cn("relative h-[260px] overflow-hidden rounded-soft border border-line bg-[radial-gradient(ellipse_at_50%_40%,var(--color-iron-775)_0%,#121212_55%,#0c0c0c_100%)]", className)}
    >
      <video ref={videoRef} playsInline muted className={cn("absolute inset-0 size-full object-cover", off && "hidden")} />
      {off ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-8 text-center">
          <CameraOff className="size-6 text-ink-3" aria-hidden />
          <p className="text-meta text-ink-2">{state === "denied" ? "Camera access was refused. Type the barcode number below." : "No camera here. Type the barcode number below."}</p>
        </div>
      ) : null}
      {/* The frame and, while reading, the sweeping line and the breathing field. */}
      <div aria-hidden className="absolute inset-x-11 inset-y-[42px]">
        <span className="absolute left-0 top-0 size-[22px] rounded-[6px] border-l-2 border-t-2 border-chalk" />
        <span className="absolute right-0 top-0 size-[22px] rounded-[6px] border-r-2 border-t-2 border-chalk" />
        <span className="absolute bottom-0 left-0 size-[22px] rounded-[6px] border-b-2 border-l-2 border-chalk" />
        <span className="absolute bottom-0 right-0 size-[22px] rounded-[6px] border-b-2 border-r-2 border-chalk" />
      </div>
      {!off && active ? (
        <>
          <div aria-hidden className="absolute inset-x-11 top-[42px] h-[2px] rounded-bar bg-core shadow-[0_0_10px_2px_rgb(61_126_255/var(--glow-a))] animate-[var(--animate-scan)]" />
          <PlasmaBlob motion="breathe" blur={26} className="opacity-[var(--glow-halo)]" style={{ left: 95, top: 70, width: 200, height: 120 }} />
        </>
      ) : null}
    </div>
  );
}
