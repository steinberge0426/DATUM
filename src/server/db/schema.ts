/**
 * DATUM database schema (SQLite / libSQL via Drizzle).
 *
 * Conventions
 * - IDs are text UUIDs. Workout, workout-exercise and set IDs are generated on the
 *   client so that offline writes can be replayed idempotently (upsert by ID).
 * - Timestamps are stored as integer milliseconds since epoch.
 * - Weight is stored canonically in kilograms, distance in metres, length in cm.
 *   Conversion to the user's preferred units happens at the display edge.
 * - Soft deletion (`deletedAt`) is used for user-owned history and authored content.
 */
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);
const deletedAt = () => integer("deleted_at", { mode: "timestamp_ms" });
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();

/* ------------------------------------------------------------------ */
/* Identity & auth                                                     */
/* ------------------------------------------------------------------ */

export const users = sqliteTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    passwordHash: text("password_hash"), // null when the account only uses OAuth
    name: text("name").notNull(),
    role: text("role", { enum: ["user", "coach", "admin"] }).notNull().default("user"),
    avatarUrl: text("avatar_url"),
    emailVerifiedAt: integer("email_verified_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("users_email_uq").on(t.email)],
);

/** Linked identity providers. Email/password lives on `users`; OAuth rows go here later. */
export const authAccounts = sqliteTable(
  "auth_accounts",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("auth_accounts_provider_uq").on(t.provider, t.providerAccountId)],
);

/** Server-side sessions. `id` is the SHA-256 of the opaque cookie token. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Single-use tokens for email verification and password reset (hashed). */
export const authTokens = sqliteTable(
  "auth_tokens",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["verify_email", "reset_password"] }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId, t.kind)],
);

/** Fixed-window rate limiting buckets (auth endpoints, uploads). */
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: integer("window_start", { mode: "timestamp_ms" }).notNull(),
});

/** Development / fallback mail transport. */
export const mailOutbox = sqliteTable("mail_outbox", {
  id: id(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  text: text("text").notNull(),
  html: text("html"),
  createdAt: createdAt(),
});

/* ------------------------------------------------------------------ */
/* Profile & settings                                                  */
/* ------------------------------------------------------------------ */

export type Goal = "build_muscle" | "get_stronger" | "lose_fat" | "general_fitness" | "athletic";
export type Experience = "beginner" | "intermediate" | "advanced";
export type Equipment =
  | "barbell"
  | "dumbbell"
  | "cable"
  | "machine"
  | "smith_machine"
  | "kettlebell"
  | "bands"
  | "pullup_bar"
  | "bench"
  | "bodyweight"
  | "strongman"; // log, yoke, stones, sandbag, sled

export const profiles = sqliteTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  goal: text("goal").$type<Goal>(),
  experience: text("experience").$type<Experience>(),
  daysPerWeek: integer("days_per_week"),
  equipment: json<Equipment[]>("equipment"),
  location: text("location", { enum: ["commercial_gym", "home_gym", "minimal"] }),
  heightCm: real("height_cm"),
  birthYear: integer("birth_year"),
  sex: text("sex", { enum: ["male", "female", "unspecified"] }),
  onboardedAt: integer("onboarded_at", { mode: "timestamp_ms" }),
  updatedAt: updatedAt(),
});

export type NotificationPrefs = {
  workoutReminders: boolean;
  reminderTime: string; // "HH:MM" local
  programMilestones: boolean;
  personalRecords: boolean;
  streakReminders: boolean;
  programUpdates: boolean;
};

export type ProgressionPrefs = {
  /** Smallest load jump for upper-body barbell lifts, in the user's units. */
  upperIncrement: number;
  /** Smallest load jump for lower-body barbell lifts, in the user's units. */
  lowerIncrement: number;
  /** Dumbbell / machine increment, in the user's units. */
  accessoryIncrement: number;
  /** "conservative" waits for the top of the rep range at target RIR, "standard" progresses sooner. */
  style: "conservative" | "standard" | "aggressive";
};

export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  units: text("units", { enum: ["metric", "imperial"] }).notNull().default("metric"),
  restTimerDefaultSec: integer("rest_timer_default_sec").notNull().default(120),
  restTimerAutoStart: integer("rest_timer_auto_start", { mode: "boolean" }).notNull().default(true),
  restTimerSound: integer("rest_timer_sound", { mode: "boolean" }).notNull().default(true),
  effortScale: text("effort_scale", { enum: ["rir", "rpe"] }).notNull().default("rir"),
  oneRmFormula: text("one_rm_formula", { enum: ["epley", "brzycki", "lombardi", "oconner"] })
    .notNull()
    .default("epley"),
  theme: text("theme", { enum: ["dark", "light", "system"] }).notNull().default("dark"),
  weekStartsOn: integer("week_starts_on").notNull().default(1), // 0 = Sunday, 1 = Monday
  timezone: text("timezone").notNull().default("UTC"),
  notificationPrefs: json<NotificationPrefs>("notification_prefs"),
  progressionPrefs: json<ProgressionPrefs>("progression_prefs"),
  profileVisibility: text("profile_visibility", { enum: ["private", "followers", "public"] })
    .notNull()
    .default("private"),
  updatedAt: updatedAt(),
});

/* ------------------------------------------------------------------ */
/* Exercise library                                                    */
/* ------------------------------------------------------------------ */

export type TrackingType =
  | "weight_reps" // load + reps (barbell bench)
  | "bodyweight_reps" // reps, optional added load (pull-up)
  | "reps" // reps only
  | "duration" // seconds (plank)
  | "distance" // metres (+ optional duration)
  | "calories"; // machine calories

export type MuscleGroup =
  | "chest"
  | "back"
  | "lats"
  | "traps"
  | "shoulders"
  | "front_delts"
  | "side_delts"
  | "rear_delts"
  | "biceps"
  | "triceps"
  | "forearms"
  | "abs"
  | "obliques"
  | "lower_back"
  | "glutes"
  | "quads"
  | "hamstrings"
  | "adductors"
  | "calves"
  | "full_body"
  | "cardio";

export const exercises = sqliteTable(
  "exercises",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    instructions: json<string[]>("instructions"),
    formCues: json<string[]>("form_cues"),
    commonMistakes: json<string[]>("common_mistakes"),
    primaryMuscles: json<MuscleGroup[]>("primary_muscles").notNull(),
    secondaryMuscles: json<MuscleGroup[]>("secondary_muscles"),
    equipment: text("equipment").$type<Equipment>().notNull(),
    movementPattern: text("movement_pattern", {
      enum: [
        "horizontal_push",
        "vertical_push",
        "horizontal_pull",
        "vertical_pull",
        "squat",
        "hinge",
        "lunge",
        "isolation_upper",
        "isolation_lower",
        "core",
        "carry",
        "conditioning",
      ],
    }),
    bodyRegion: text("body_region", { enum: ["upper", "lower", "core", "full"] }).notNull().default("upper"),
    difficulty: text("difficulty").$type<Experience>().notNull().default("beginner"),
    trackingType: text("tracking_type").$type<TrackingType>().notNull().default("weight_reps"),
    /** null = global library exercise; otherwise a user's custom exercise. */
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "cascade" }),
    notes: text("notes"),
    isPublished: integer("is_published", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex("exercises_slug_owner_uq").on(t.slug, t.ownerUserId),
    index("exercises_owner_idx").on(t.ownerUserId),
  ],
);

export const exerciseMedia = sqliteTable(
  "exercise_media",
  {
    id: id(),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["video", "gif", "image"] }).notNull(),
    url: text("url").notNull(),
    posterUrl: text("poster_url"),
    alt: text("alt"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("exercise_media_ex_idx").on(t.exerciseId)],
);

/** Curated swaps that keep the movement intent (bench -> DB bench / machine press). */
export const exerciseSubstitutions = sqliteTable(
  "exercise_substitutions",
  {
    id: id(),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    substituteId: text("substitute_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    note: text("note"),
    rank: integer("rank").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("exercise_sub_uq").on(t.exerciseId, t.substituteId)],
);

/* ------------------------------------------------------------------ */
/* Programs                                                            */
/* ------------------------------------------------------------------ */

export const coaches = sqliteTable("coaches", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  createdAt: createdAt(),
});

export const programs = sqliteTable(
  "programs",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    tagline: text("tagline"),
    description: text("description"),
    goal: text("goal").$type<Goal>().notNull(),
    difficulty: text("difficulty").$type<Experience>().notNull(),
    durationWeeks: integer("duration_weeks").notNull(),
    daysPerWeek: integer("days_per_week").notNull(),
    /** ISO weekdays (1 = Mon ... 7 = Sun) a training day lands on by default. */
    defaultWeekdays: json<number[]>("default_weekdays").notNull(),
    equipment: json<Equipment[]>("equipment").notNull(),
    location: text("location", { enum: ["commercial_gym", "home_gym", "minimal"] })
      .notNull()
      .default("commercial_gym"),
    coachId: text("coach_id").references(() => coaches.id, { onDelete: "set null" }),
    /** Who the method comes from, shown as "Based on …" with a not-affiliated note. */
    basedOn: text("based_on"),
    imageUrl: text("image_url"),
    accent: text("accent"), // optional cover tint (hex)
    status: text("status", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [uniqueIndex("programs_slug_uq").on(t.slug)],
);

export const programWeeks = sqliteTable(
  "program_weeks",
  {
    id: id(),
    programId: text("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "cascade" }),
    weekNumber: integer("week_number").notNull(),
    name: text("name"),
    notes: text("notes"),
    isDeload: integer("is_deload", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("program_weeks_uq").on(t.programId, t.weekNumber)],
);

/** A training day inside a week. Rest days are implicit (weekdays without a training day). */
export const programDays = sqliteTable(
  "program_days",
  {
    id: id(),
    programId: text("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "cascade" }),
    weekId: text("week_id")
      .notNull()
      .references(() => programWeeks.id, { onDelete: "cascade" }),
    dayNumber: integer("day_number").notNull(), // 1..daysPerWeek order inside the week
    name: text("name").notNull(),
    focus: text("focus"),
    notes: text("notes"),
    estimatedMinutes: integer("estimated_minutes"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("program_days_uq").on(t.weekId, t.dayNumber), index("program_days_prog_idx").on(t.programId)],
);

export type Technique =
  | "none"
  | "drop_set"
  | "rest_pause"
  | "myo_reps"
  | "amrap"
  | "failure"
  | "tempo"
  | "isometric"
  | "cluster"
  | "partials";

export type TechniqueConfig = {
  drops?: number; // drop sets: number of drops
  dropPercent?: number; // drop sets: % load reduction per drop
  miniSets?: number; // myo-reps / rest-pause: mini-sets after activation
  miniReps?: number;
  intraRestSec?: number;
  holdSec?: number; // isometric holds
};

export type GroupType = "straight" | "superset" | "giant_set" | "circuit";

export const programDayExercises = sqliteTable(
  "program_day_exercises",
  {
    id: id(),
    dayId: text("day_id")
      .notNull()
      .references(() => programDays.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id),
    position: integer("position").notNull(),
    /** Exercises sharing a groupKey inside a day are performed as one block (A1, A2 ...). */
    groupKey: text("group_key"),
    groupType: text("group_type").$type<GroupType>().notNull().default("straight"),
    restSec: integer("rest_sec"),
    tempo: text("tempo"), // e.g. "3-1-1-0"
    technique: text("technique").$type<Technique>().notNull().default("none"),
    techniqueConfig: json<TechniqueConfig>("technique_config"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("pde_day_idx").on(t.dayId)],
);

export type SetType = "warmup" | "working" | "top" | "backoff" | "drop" | "amrap" | "failure" | "myo" | "rest_pause";

export const programDaySets = sqliteTable(
  "program_day_sets",
  {
    id: id(),
    dayExerciseId: text("day_exercise_id")
      .notNull()
      .references(() => programDayExercises.id, { onDelete: "cascade" }),
    setNumber: integer("set_number").notNull(),
    setType: text("set_type").$type<SetType>().notNull().default("working"),
    targetRepsMin: integer("target_reps_min"),
    targetRepsMax: integer("target_reps_max"),
    targetRir: real("target_rir"),
    targetRpe: real("target_rpe"),
    targetPercent1rm: real("target_percent_1rm"),
    targetDurationSec: integer("target_duration_sec"),
    targetDistanceM: real("target_distance_m"),
    restSec: integer("rest_sec"),
  },
  (t) => [index("pds_ex_idx").on(t.dayExerciseId)],
);

export const programEnrollments = sqliteTable(
  "program_enrollments",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    programId: text("program_id")
      .notNull()
      .references(() => programs.id),
    /** Date (YYYY-MM-DD, user's local calendar) the program was started. */
    startDate: text("start_date").notNull(),
    /** Monday (or week-start) of program week 1, YYYY-MM-DD. */
    weekOneStart: text("week_one_start").notNull(),
    /** ISO weekdays the user trains on, one per training day. */
    trainingWeekdays: json<number[]>("training_weekdays").notNull(),
    status: text("status", { enum: ["active", "completed", "paused", "abandoned"] })
      .notNull()
      .default("active"),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("enroll_user_idx").on(t.userId, t.status)],
);

/* ------------------------------------------------------------------ */
/* Workouts (logged sessions)                                          */
/* ------------------------------------------------------------------ */

export const workouts = sqliteTable(
  "workouts",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enrollmentId: text("enrollment_id").references(() => programEnrollments.id, { onDelete: "set null" }),
    programDayId: text("program_day_id").references(() => programDays.id, { onDelete: "set null" }),
    weekNumber: integer("week_number"),
    dayNumber: integer("day_number"),
    /** Calendar date (YYYY-MM-DD) the session was scheduled for, if program-based. */
    scheduledDate: text("scheduled_date"),
    name: text("name").notNull(),
    status: text("status", { enum: ["in_progress", "completed", "discarded"] })
      .notNull()
      .default("in_progress"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    durationSec: integer("duration_sec"),
    notes: text("notes"),
    // Denormalised summary written on completion (fast history / analytics)
    totalVolumeKg: real("total_volume_kg"),
    totalSets: integer("total_sets"),
    totalReps: integer("total_reps"),
    prCount: integer("pr_count"),
    muscleGroups: json<MuscleGroup[]>("muscle_groups"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("workouts_user_idx").on(t.userId, t.status, t.startedAt),
    index("workouts_enroll_idx").on(t.enrollmentId),
  ],
);

export const workoutExercises = sqliteTable(
  "workout_exercises",
  {
    id: id(),
    workoutId: text("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id),
    /** When substituted: the exercise the program prescribed. The program itself is never changed. */
    originalExerciseId: text("original_exercise_id").references(() => exercises.id),
    substitutionReason: text("substitution_reason"),
    programDayExerciseId: text("program_day_exercise_id").references(() => programDayExercises.id, {
      onDelete: "set null",
    }),
    position: integer("position").notNull(),
    groupKey: text("group_key"),
    groupType: text("group_type").$type<GroupType>().notNull().default("straight"),
    restSec: integer("rest_sec"),
    tempo: text("tempo"),
    technique: text("technique").$type<Technique>().notNull().default("none"),
    techniqueConfig: json<TechniqueConfig>("technique_config"),
    notes: text("notes"),
    status: text("status", { enum: ["pending", "active", "done", "skipped"] }).notNull().default("pending"),
    clientUpdatedAt: integer("client_updated_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("we_workout_idx").on(t.workoutId), index("we_user_ex_idx").on(t.userId, t.exerciseId)],
);

export const workoutSets = sqliteTable(
  "workout_sets",
  {
    id: id(),
    workoutId: text("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    workoutExerciseId: text("workout_exercise_id")
      .notNull()
      .references(() => workoutExercises.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id),
    position: integer("position").notNull(),
    setType: text("set_type").$type<SetType>().notNull().default("working"),
    /** Split / drop / myo mini-sets point at the set they belong to. */
    parentSetId: text("parent_set_id"),
    weightKg: real("weight_kg"),
    reps: integer("reps"),
    rir: real("rir"),
    rpe: real("rpe"),
    durationSec: integer("duration_sec"),
    distanceM: real("distance_m"),
    calories: real("calories"),
    targetRepsMin: integer("target_reps_min"),
    targetRepsMax: integer("target_reps_max"),
    targetWeightKg: real("target_weight_kg"),
    targetRir: real("target_rir"),
    note: text("note"),
    isCompleted: integer("is_completed", { mode: "boolean" }).notNull().default(false),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    estOneRmKg: real("est_one_rm_kg"),
    volumeKg: real("volume_kg"),
    /** Last-write-wins ordering for offline replays. */
    clientUpdatedAt: integer("client_updated_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("ws_workout_idx").on(t.workoutId),
    index("ws_we_idx").on(t.workoutExerciseId),
    index("ws_user_ex_idx").on(t.userId, t.exerciseId, t.completedAt),
  ],
);

export const personalRecords = sqliteTable(
  "personal_records",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id),
    kind: text("kind", { enum: ["max_weight", "max_reps", "est_1rm", "best_set_volume", "session_volume"] }).notNull(),
    value: real("value").notNull(),
    weightKg: real("weight_kg"),
    reps: integer("reps"),
    previousValue: real("previous_value"),
    workoutId: text("workout_id").references(() => workouts.id, { onDelete: "cascade" }),
    setId: text("set_id"),
    achievedAt: integer("achieved_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("pr_user_ex_idx").on(t.userId, t.exerciseId, t.kind), index("pr_workout_idx").on(t.workoutId)],
);

/* ------------------------------------------------------------------ */
/* Body                                                                */
/* ------------------------------------------------------------------ */

export const bodyMetrics = sqliteTable(
  "body_metrics",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(), // YYYY-MM-DD
    weightKg: real("weight_kg"),
    bodyFatPct: real("body_fat_pct"),
    waistCm: real("waist_cm"),
    chestCm: real("chest_cm"),
    hipsCm: real("hips_cm"),
    armCm: real("arm_cm"),
    thighCm: real("thigh_cm"),
    neckCm: real("neck_cm"),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("bm_user_date_idx").on(t.userId, t.date)],
);

export const progressPhotos = sqliteTable(
  "progress_photos",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    uploadId: text("upload_id").references(() => uploads.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    pose: text("pose", { enum: ["front", "side", "back", "other"] }).notNull().default("front"),
    note: text("note"),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("pp_user_idx").on(t.userId, t.date)],
);

/* ------------------------------------------------------------------ */
/* Nutrition                                                           */
/* ------------------------------------------------------------------ */

export const nutritionTargets = sqliteTable("nutrition_targets", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  calories: integer("calories").notNull(),
  proteinG: integer("protein_g").notNull(),
  carbsG: integer("carbs_g").notNull(),
  fatG: integer("fat_g").notNull(),
  updatedAt: updatedAt(),
});

/** A user's reusable food item (typed in or scanned). Built-in common foods are not rows; see `food-sources.ts`. */
export const foods = sqliteTable(
  "foods",
  {
    id: id(),
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    brand: text("brand"),
    servingLabel: text("serving_label").notNull().default("1 serving"),
    calories: real("calories").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    barcode: text("barcode"),
    source: text("source", { enum: ["manual", "database", "barcode", "ai"] }).notNull().default("manual"),
    externalRef: text("external_ref"),
    /** The maker's serving for a scanned product ("1 pot (170 g)", 170); the row's macros stay per `servingLabel`. */
    productServingLabel: text("product_serving_label"),
    productServingGrams: real("product_serving_grams"),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("foods_owner_idx").on(t.ownerUserId), index("foods_barcode_idx").on(t.barcode)],
);

/**
 * A user's recipe. Two kinds:
 * - "dish": a batch-cooked dish split into `portions` (and, when `cookedGrams` is set, loggable by
 *   cooked weight). It logs as one entry.
 * - "meal": a saved meal. Logging it copies each item into its own entry, grouped by `group_id`;
 *   editing those entries never changes the saved meal.
 */
export const recipes = sqliteTable(
  "recipes",
  {
    id: id(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["dish", "meal"] }).notNull(),
    name: text("name").notNull(),
    portions: real("portions"),
    cookedGrams: real("cooked_grams"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("recipes_owner_idx").on(t.ownerUserId)],
);

/**
 * One food in a recipe, with its amount and a snapshot of its totals for that amount, worked out on
 * the server when the recipe was saved. The references say where it came from, for refreshing.
 */
export const recipeItems = sqliteTable(
  "recipe_items",
  {
    id: id(),
    recipeId: text("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    name: text("name").notNull(),
    servings: real("servings").notNull().default(1),
    servingLabel: text("serving_label"),
    calories: real("calories").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    source: text("source", { enum: ["manual", "food", "barcode", "common", "recipe"] }).notNull(),
    foodId: text("food_id").references(() => foods.id, { onDelete: "set null" }),
    foodKey: text("food_key"),
    dishId: text("dish_id").references(() => recipes.id, { onDelete: "set null" }),
  },
  (t) => [index("recipe_items_recipe_idx").on(t.recipeId)],
);

export const meals = sqliteTable(
  "meals",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    name: text("name").notNull(), // Breakfast / Lunch / Dinner / Snacks / custom
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("meals_user_date_idx").on(t.userId, t.date)],
);

export const nutritionEntries = sqliteTable(
  "nutrition_entries",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    mealId: text("meal_id").references(() => meals.id, { onDelete: "cascade" }),
    foodId: text("food_id").references(() => foods.id, { onDelete: "set null" }),
    /** A built-in common food's key (`src/server/data/common-foods.json`); the food is not a row. */
    foodKey: text("food_key"),
    /** A dish logged by portion or weight. */
    recipeId: text("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    /** Entries logged together from a saved meal share a group id and the meal's name at the time. */
    groupId: text("group_id"),
    groupName: text("group_name"),
    groupRecipeId: text("group_recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    date: text("date").notNull(),
    name: text("name").notNull(),
    servings: real("servings").notNull().default(1),
    /** What one serving of this entry was ("1 pot (170 g)", "100 g"); null means the food's own serving. */
    servingLabel: text("serving_label"),
    calories: real("calories").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    source: text("source", { enum: ["manual", "food", "barcode", "common", "recipe", "ai", "photo", "voice"] })
      .notNull()
      .default("manual"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("ne_user_date_idx").on(t.userId, t.date), index("ne_user_food_key_idx").on(t.userId, t.foodKey)],
);

/* ------------------------------------------------------------------ */
/* Files, notifications, activity, milestones                          */
/* ------------------------------------------------------------------ */

export const uploads = sqliteTable(
  "uploads",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    visibility: text("visibility", { enum: ["private", "public"] }).notNull().default("private"),
    purpose: text("purpose", { enum: ["exercise_media", "program_image", "progress_photo", "avatar", "exercise_custom"] }).notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("uploads_user_idx").on(t.userId)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: ["workout_reminder", "program_milestone", "personal_record", "streak", "program_update", "system"],
    }).notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("notif_user_idx").on(t.userId, t.readAt)],
);

/** Append-only activity feed (dashboard "recent activity"; future community feed source). */
export const activityEvents = sqliteTable(
  "activity_events",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: ["workout_completed", "personal_record", "bodyweight_logged", "week_completed", "program_started", "program_completed", "milestone"],
    }).notNull(),
    title: text("title").notNull(),
    detail: text("detail"),
    href: text("href"),
    refId: text("ref_id"),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("activity_user_idx").on(t.userId, t.occurredAt)],
);

export const milestones = sqliteTable(
  "milestones",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(), // e.g. "workouts_50", "streak_8_weeks"
    title: text("title").notNull(),
    achievedAt: integer("achieved_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("milestone_user_key_uq").on(t.userId, t.key)],
);

/* ------------------------------------------------------------------ */
/* Community (schema + DAL only in the MVP)                            */
/* ------------------------------------------------------------------ */

export const follows = sqliteTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "accepted"] }).notNull().default("accepted"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] })],
);

export type ShareSummary = {
  title: string;
  muscleGroups: string[];
  durationMin: number;
  sets: number;
  volume: number;
  volumeUnit: "kg" | "lb";
  prs: { exercise: string; label: string }[];
  date: string;
};

/** A snapshot of a finished workout that can be rendered as a card / image and shared. */
export const workoutShares = sqliteTable(
  "workout_shares",
  {
    id: id(),
    workoutId: text("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    visibility: text("visibility", { enum: ["private", "link", "followers", "public"] }).notNull().default("link"),
    caption: text("caption"),
    summary: json<ShareSummary>("summary").notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("share_user_idx").on(t.userId), uniqueIndex("share_workout_uq").on(t.workoutId)],
);

export const shareReactions = sqliteTable(
  "share_reactions",
  {
    shareId: text("share_id")
      .notNull()
      .references(() => workoutShares.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.shareId, t.userId] })],
);

export const shareComments = sqliteTable(
  "share_comments",
  {
    id: id(),
    shareId: text("share_id")
      .notNull()
      .references(() => workoutShares.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("share_comments_idx").on(t.shareId)],
);

export type User = typeof users.$inferSelect;
export type Exercise = typeof exercises.$inferSelect;
export type Program = typeof programs.$inferSelect;
export type Workout = typeof workouts.$inferSelect;
export type WorkoutSetRow = typeof workoutSets.$inferSelect;
export type UserSettings = typeof userSettings.$inferSelect;
