/** Client-safe shapes shared by admin Server Actions and admin UI. */
export type ValidationIssue = { weekNumber?: number; dayNumber?: number; message: string };

export type ActionResult<T = null> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; issues?: ValidationIssue[] };

export type LibraryHit = { id: string; name: string; slug: string; equipment: string; trackingType: string; primaryMuscles: string[] };
