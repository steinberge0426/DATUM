/* Create (or promote) an admin account: npx tsx --conditions=react-server scripts/make-admin.ts <email> <password> [name] */
import { loadEnv } from "./env";
loadEnv();
const [email, password, name = "Admin"] = process.argv.slice(2);
if (!email || !password) {
  console.error("usage: make-admin.ts <email> <password> [name]");
  process.exit(1);
}
async function main() {
  const { db } = await import("@/server/db");
  const { users, profiles } = await import("@/server/db/schema");
  const { eq } = await import("drizzle-orm");
  const { registerUser, normalizeEmail } = await import("@/server/services/auth-service");
  const { hashPassword } = await import("@/server/auth/password");

  const norm = normalizeEmail(email);
  let id = (await db.select({ id: users.id }).from(users).where(eq(users.email, norm)).limit(1))[0]?.id;
  if (!id) {
    id = (await registerUser({ email: norm, password, name, timezone: "America/New_York" })).id;
  } else {
    await db.update(users).set({ passwordHash: await hashPassword(password), updatedAt: new Date() }).where(eq(users.id, id));
  }
  await db.update(users).set({ role: "admin", emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, id));
  // Skip onboarding so the home screen works straight away.
  await db.update(profiles).set({ onboardedAt: new Date() }).where(eq(profiles.userId, id));
  console.log(`admin ready: ${norm} (${id})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
