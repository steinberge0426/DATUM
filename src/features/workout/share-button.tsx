"use client";

import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Uses the Web Share sheet where available, otherwise copies the summary text. */
export function ShareButton({ text }: { text: string }) {
  const toast = useToast();
  return (
    <Button
      variant="quiet"
      size="lg"
      className="w-full tracking-[0.06em]"
      icon={<Share2 className="size-4" strokeWidth={1.8} />}
      onClick={async () => {
        try {
          if (navigator.share) {
            await navigator.share({ text });
            return;
          }
          await navigator.clipboard.writeText(text);
          toast.push({ tone: "ok", title: "Summary copied" });
        } catch (e) {
          if ((e as Error)?.name !== "AbortError") toast.push({ tone: "bad", title: "Could not share", body: "Copy is blocked in this browser." });
        }
      }}
    >
      Share summary
    </Button>
  );
}
