"use client";

import { signIn } from "next-auth/react";
import { safeCallbackUrl } from "@/components/auth/credentials-form";

export function SteamLoginButton() {
  return (
    <button
      type="button"
      onClick={() => signIn("steam", { callbackUrl: safeCallbackUrl() })}
      className="min-h-11 transition-opacity hover:opacity-80"
    >
      {/* Official Valve "Sign in through Steam" button */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="https://community.fastly.steamstatic.com/public/images/signinthroughsteam/sits_01.png"
        alt="Sign in through Steam"
        width={180}
        height={35}
      />
    </button>
  );
}
