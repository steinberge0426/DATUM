import { z } from "zod";
import { route } from "@/server/http";
import { isUuid } from "@/server/services/admin-common";
import { searchLibrary } from "@/server/services/admin-exercises";

/** Admin-only picker search over published global exercises. GET ?q=&exclude=id,id */
export const GET = route(
  async ({ req }) => {
    const url = new URL(req.url);
    const q = z.string().max(80).catch("").parse(url.searchParams.get("q") ?? "");
    const exclude = (url.searchParams.get("exclude") ?? "").split(",").filter(isUuid).slice(0, 100);
    return { items: await searchLibrary(q, { limit: 25, excludeIds: exclude }) };
  },
  { admin: true },
);
