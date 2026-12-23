import type { AuthOptions } from "next-auth";
import type { Adapter, AdapterAccount } from "next-auth/adapters";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { normalizeEmail } from "@/lib/email";
import { findUserByEmail, sessionStillValid } from "@/lib/account/recovery";
import { accountRow } from "@/lib/steam/account-row";
import { followRequestAddress } from "@/lib/request-origin";
import { clientIp, hitRateLimit } from "@/lib/security/rate-limit";

// Again after instrumentation.ts: `next start` reads .env once more and puts
// NEXTAUTH_URL back, and signing out on a phone would lead to "localhost".
followRequestAddress();

const DEV_EMAIL = "dev@cs2analyst.local";

/** Steam login is optional (CLAUDE.md): only offered when STEAM_API_KEY is set. */
export const isSteamLoginEnabled = () => !!process.env.STEAM_API_KEY;
const DEV_PASSWORD = "dev";

const prismaAdapter = PrismaAdapter(prisma);

const adapter: Adapter = {
  ...prismaAdapter,
  linkAccount: (account: AdapterAccount) => prismaAdapter.linkAccount!(accountRow(account)),
};

export const authOptions: AuthOptions = {
  adapter,
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        // Taken before the password is read: a sign-in with the old password
        // that races a password reset must count as older than the reset.
        const signedInAt = Date.now();
        if (!credentials?.email || !credentials?.password) return null;
        const email = normalizeEmail(credentials.email);

        // Password guessing: per address and per client IP. The client maps
        // this message to "too many attempts" (credentials-form.tsx).
        const [byEmail, byIp] = await Promise.all([
          hitRateLimit("loginEmail", email),
          hitRateLimit("loginIp", clientIp(req?.headers ?? {})),
        ]);
        if (!byEmail.allowed || !byIp.allowed) throw new Error("RATE_LIMITED");
        // bcrypt only reads 72 bytes; anything far longer is not a password.
        if (credentials.password.length > 200) return null;

        // Dev bypass
        if (process.env.NODE_ENV === "development" && email === DEV_EMAIL) {
          let user = await prisma.user.findUnique({ where: { email: DEV_EMAIL } });
          if (!user) {
            const hash = await bcrypt.hash(DEV_PASSWORD, 12);
            user = await prisma.user.create({
              data: { email: DEV_EMAIL, name: "Dev User", password: hash },
            });
          }
          return { id: user.id, name: user.name, email: user.email };
        }

        const user = await findUserByEmail(prisma, email);
        if (!user?.password) return null;

        const valid = await bcrypt.compare(credentials.password, user.password);
        if (!valid) return null;

        // No `image`: NextAuth copies it into the JWT as `picture`, and a
        // data-URI avatar would blow the session cookie past header limits.
        const signedIn = { id: user.id, name: user.name, email: user.email, signedInAt };
        return signedIn;
      },
    }),
    // FACEIT is handled via manual OAuth flow in /api/auth/link-faceit
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, user, trigger, account }) {
      // "signUp" is the first sign-in of a user the adapter just created (Steam login).
      if ((trigger === "signIn" || trigger === "signUp") && user) {
        token.id = user.id;
        // Not `iat`: NextAuth renews that every time it writes the cookie.
        token.signedInAt = (user as { signedInAt?: number }).signedInAt ?? Date.now();
        // "Sign in with Steam" creates or finds the user through the adapter,
        // which never fills User.steamId; set it from the Steam account so
        // Premier history, replay and "my player" work for Steam logins.
        if (account?.provider === "steam" && account.providerAccountId) {
          await prisma.user
            .updateMany({
              where: { id: user.id, steamId: null },
              data: { steamId: account.providerAccountId },
            })
            // steamId is unique: another user already holds it (old link), keep theirs.
            .catch((err) => console.error("[auth] could not set steamId on Steam sign-in", err));
        }
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          select: { steamId: true, faceitId: true, faceitNickname: true, plan: true },
        });
        if (dbUser) {
          token.steamId = dbUser.steamId;
          token.faceitId = dbUser.faceitId;
          token.faceitNickname = dbUser.faceitNickname;
          token.plan = dbUser.plan;
        }
      }

      if (trigger === "update") {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { steamId: true, faceitId: true, faceitNickname: true, plan: true, name: true },
        });
        if (dbUser) {
          token.steamId = dbUser.steamId;
          token.faceitId = dbUser.faceitId;
          token.faceitNickname = dbUser.faceitNickname;
          token.plan = dbUser.plan;
          token.name = dbUser.name;
        }
      }

      // The avatar is read from the DB in session(); never carry it in the
      // cookie (also strips it from tokens issued before this fix).
      delete token.picture;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.steamId = (token.steamId as string) ?? null;
        session.user.faceitId = (token.faceitId as string) ?? null;
        session.user.faceitNickname = (token.faceitNickname as string) ?? null;
        session.user.plan = token.plan as "FREE" | "PRO" | "TEAM";
        // Resolve the avatar from the DB, not the JWT — base64 data-URI avatars
        // would bloat the session cookie past 4096 bytes (CHUNKING_SESSION_COOKIE).
        // Linked accounts and the plan come from the same row: a link made in
        // another browser or on another address (S20: localhost, the phone's
        // Wi-Fi IP, the https port each hold their own cookie) would otherwise
        // stay invisible to this session until the next sign-in.
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { image: true, steamId: true, faceitId: true, faceitNickname: true, plan: true, sessionsValidFrom: true },
        });
        // A JWT outlives a deleted account (S29: "delete my account") and a
        // password reset. The session then has no user, so every route answers 401.
        if (!dbUser || !sessionStillValid(token.signedInAt, dbUser.sessionsValidFrom)) return { expires: session.expires } as typeof session;
        session.user.image = dbUser.image ?? null;
        session.user.steamId = dbUser.steamId;
        session.user.faceitId = dbUser.faceitId;
        session.user.faceitNickname = dbUser.faceitNickname;
        session.user.plan = dbUser.plan;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    // First Steam sign-in (the adapter just created the user): pick a nickname.
    newUser: "/welcome",
  },
  cookies:
    process.env.NODE_ENV === "development"
      ? {
          sessionToken: {
            name: "next-auth.session-token",
            options: {
              httpOnly: true,
              sameSite: "lax" as const,
              path: "/",
              secure: false,
            },
          },
          callbackUrl: {
            name: "next-auth.callback-url",
            options: {
              sameSite: "lax" as const,
              path: "/",
              secure: false,
            },
          },
          csrfToken: {
            name: "next-auth.csrf-token",
            options: {
              httpOnly: true,
              sameSite: "lax" as const,
              path: "/",
              secure: false,
            },
          },
          pkceCodeVerifier: {
            name: "next-auth.pkce.code_verifier",
            options: {
              httpOnly: true,
              sameSite: "lax" as const,
              path: "/",
              secure: false,
              maxAge: 60 * 15,
            },
          },
          state: {
            name: "next-auth.state",
            options: {
              httpOnly: true,
              sameSite: "lax" as const,
              path: "/",
              secure: false,
              maxAge: 60 * 15,
            },
          },
        }
      : undefined,
};
