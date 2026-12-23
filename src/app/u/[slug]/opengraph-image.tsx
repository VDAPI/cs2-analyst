import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { ratingShare, strongRating } from "@/components/profile/result-tone";
import { createT, pluralForm, type MessageKey } from "@/lib/i18n/translate";
import { formatProgressValue } from "@/lib/progress/format";
import { capitalize, initials, loadPublicProfile, profileRoleList, type PublicProfile, type PublicResult } from "@/lib/progress/public-profile";
import { roleKey } from "@/lib/roles/view";
import { clientIp } from "@/lib/security/rate-limit";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { getMapConfig, mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { avatarPng, backdrop, cachedImage, geistFont, keepImage, ogText, publicPng } from "./og-assets";

export const alt = "CS2 Analyst";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
// The profile is read on every request and nobody may cache the answer: a switched-off profile or a withdrawn consent must take effect.
export const dynamic = "force-dynamic";

// Token values: CSS vars don't reach next/og (see src/app/opengraph-image.tsx).
const C = {
  bg: "#08070D",
  surface1: "#100E19",
  surface3: "#211C36",
  accent: "#9B6BFF",
  accentHover: "#B08CFF",
  accentMuted: "rgba(155,107,255,0.15)",
  lime: "#C6FF3D",
  limeMuted: "rgba(198,255,61,0.15)",
  ct: "#5AA9FF",
  ctMuted: "rgba(90,169,255,0.15)",
  t: "#FFC23D",
  tMuted: "rgba(255,194,61,0.15)",
  faceit: "#FF5500",
  text: "#F3F0FF",
  text2: "#B9B2D6",
  text3: "#8A83A8",
  off: "#4A4560",
  line: "rgba(190,160,255,0.18)",
  glass: "rgba(16,14,25,0.80)",
};

// A lost match is neutral, as on the page: red means a mistake.
const RESULT: Record<PublicResult, string> = { W: C.lime, L: C.off, D: C.text3 };
const SIDE = { T: [C.t, C.tMuted], CT: [C.ct, C.ctMuted], both: [C.accentHover, C.accentMuted] } as const;

/** Badges on an image without the maps, the hardest ones. */
const IMAGE_BADGES = 3;

const nameSize = (name: string, max: number) => Math.min(max, name.length <= 12 ? 84 : name.length <= 18 ? 64 : 46);

/** The profile card a link shows on Discord: the same loader as the page, so nothing without consent. In the owner's language. */
export default async function OpengraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const limited = await rateLimit("profileImage", clientIp(await headers()));
  if (limited) return limited;
  const { slug } = await params;
  const profile = await loadPublicProfile(slug);
  if (!profile) notFound();

  const key = JSON.stringify(profile);
  let png = cachedImage(key);
  if (!png) {
    const avatar = await avatarPng(profile.image);
    png = await (await draw(profile, avatar)).arrayBuffer();
    // An avatar that didn't load this time may load the next one.
    if (avatar || !profile.image) keepImage(key, png);
  }
  return new Response(png, { headers: { "content-type": contentType, "cache-control": "public, max-age=0, must-revalidate" } });
}

async function draw(p: PublicProfile, avatar: string | null): Promise<ImageResponse> {
  const t = createT(p.locale);
  const top = p.maps[0] ? getMapConfig(p.maps[0].map) : undefined;
  const [regular, bold, mono, background, thumbs] = await Promise.all([
    geistFont("geist-sans/Geist-Regular.ttf"),
    geistFont("geist-sans/Geist-Bold.ttf"),
    geistFont("geist-mono/GeistMono-Bold.ttf"),
    backdrop(top?.radarImage ?? null, { base: C.surface1, glow: C.accent }),
    Promise.all(p.maps.map((m) => publicPng(mapThumbUrl(m.map), 112))),
  ]);

  const name = ogText(p.name) || p.slug;
  const nick = p.faceitNickname ? ogText(p.faceitNickname) : "";
  const plural = pluralForm(p.locale, p.analyses);
  const analyses = t(plural === "one" ? "profile.analysedOne" : plural === "few" ? "profile.analysedFew" : "profile.analysedMany");
  const about = [p.analyses > 0 ? `${p.analyses} ${analyses}` : t("profile.eyebrow"), nick && `FACEIT ${nick}`].filter(Boolean).join(" · ");
  const last = (n: number) => (n === 1 ? t("profile.lastOne") : `${t("profile.lastMany")} ${n}`);
  const roles = profileRoleList(p.roles);
  const stats = [
    { label: "Rating", value: formatProgressValue({ unit: "", decimals: 2 }, p.stats.rating), color: strongRating(p.stats.rating) ? C.lime : C.text },
    { label: "ADR", value: formatProgressValue({ unit: "", decimals: 0 }, p.stats.adr), color: C.text },
    { label: "K/D", value: formatProgressValue({ unit: "", decimals: 2 }, p.stats.kd), color: C.text },
  ];

  // Without the maps row there is space for bigger numbers.
  const roomy = p.maps.length === 0;
  const badges = roomy ? p.badges.slice(0, IMAGE_BADGES).map((b) => t(`badges.${b.key}.title` as MessageKey)) : [];
  const big = badges.length > 0 ? 104 : 132;
  // One bar per match, oldest first. Beside the numbers it is as high as the rating, like the matches on the page; in a row of its own, a flat strip.
  const form = [...p.matches].reverse();
  const ratings = form.map((m) => m.rating);
  const barHeight = (rating: number | null) => (roomy ? 28 : Math.max(8, Math.round(ratingShare(rating, ratings) * 92)));

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          backgroundColor: C.surface1,
          fontFamily: "Geist",
          color: C.text,
        }}
      >
        {background && (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori, not a browser
          <img src={background} width={1200} height={630} style={{ position: "absolute", left: 0, top: 0 }} />
        )}
        <div style={{ position: "absolute", left: 0, top: 0, width: 12, height: 630, background: C.accent, display: "flex" }} />

        <div style={{ position: "absolute", right: 64, top: 52, display: "flex", gap: 8, fontSize: 28, fontWeight: 700 }}>
          <span>CS2</span>
          <span style={{ color: C.lime }}>Analyst</span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: p.stats.matches > 0 ? "space-between" : "center",
            width: "100%",
            padding: "52px 64px 48px 72px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
            <div style={{ display: "flex", position: "relative", width: 168, height: 168, flexShrink: 0 }}>
              {/* The sight from the page: around the avatar and left of it, never under the text. */}
              {!top && (
                <svg width="320" height="320" viewBox="-160 -160 320 320" fill="none" stroke={C.accent} style={{ position: "absolute", left: -76, top: -76 }}>
                  <circle r="100" strokeWidth="2" strokeDasharray="4 7" opacity="0.7" />
                  <path d="M0 -110v10M0 100v10M-110 0h10M100 0h10" strokeWidth="3" />
                  <path d="M0 -146A146 146 0 0 0 0 146" strokeWidth="2" opacity="0.3" />
                </svg>
              )}
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori, not a browser
                <img src={avatar} width={168} height={168} style={{ borderRadius: 84, border: `6px solid ${C.accent}` }} />
              ) : (
                <div
                  style={{
                    width: 168,
                    height: 168,
                    borderRadius: 84,
                    border: `6px solid ${C.accent}`,
                    background: C.surface3,
                    color: C.accentHover,
                    fontSize: 60,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {initials(name)}
                </div>
              )}
              {p.faceitLevel != null && (
                <div
                  style={{
                    position: "absolute",
                    right: -10,
                    bottom: -6,
                    width: 68,
                    height: 68,
                    borderRadius: 34,
                    background: C.faceit,
                    border: `6px solid ${C.surface1}`,
                    color: C.bg,
                    fontFamily: "Geist Mono",
                    fontSize: 34,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {p.faceitLevel}
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1, minWidth: 0, paddingRight: 210 }}>
              <div style={{ display: "flex", fontSize: nameSize(name, roomy ? 84 : 68), fontWeight: 700, lineHeight: 1.05, letterSpacing: -2, wordBreak: "break-word" }}>
                {name}
              </div>
              <div style={{ display: "flex", fontSize: 30, lineHeight: 1.1, color: C.text2 }}>{about}</div>
              {roles.length > 0 && (
                <div style={{ display: "flex", gap: 14 }}>
                  {roles.map(({ side, role }) => (
                    <div
                      key={side ?? "both"}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        height: 52,
                        padding: "0 20px",
                        borderRadius: 14,
                        fontSize: 30,
                        fontWeight: 700,
                        color: SIDE[side ?? "both"][0],
                        background: SIDE[side ?? "both"][1],
                      }}
                    >
                      {capitalize(t(roleKey(role)))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {p.stats.matches > 0 && (
            <div
              style={{
                display: "flex",
                flexDirection: roomy ? "column" : "row",
                alignItems: roomy ? "stretch" : "flex-end",
                justifyContent: "space-between",
                gap: roomy ? 56 : 0,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", gap: roomy && badges.length === 0 ? 96 : 52 }}>
                {stats.map((s) => (
                  <div key={s.label} style={{ display: "flex", flexDirection: "column" }}>
                    <div
                      style={{
                        display: "flex",
                        fontFamily: "Geist Mono",
                        fontSize: roomy ? big : 92,
                        fontWeight: 700,
                        lineHeight: 1,
                        letterSpacing: roomy ? -7 : -5,
                        color: s.color,
                      }}
                    >
                      {s.value}
                    </div>
                    <div style={{ display: "flex", marginTop: 10, fontSize: roomy ? 34 : 30, color: C.text2 }}>{s.label}</div>
                  </div>
                ))}
              </div>
              {badges.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {badges.map((title) => (
                    <div key={title} style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, fontWeight: 700 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 46, height: 46, borderRadius: 12, background: C.limeMuted }}>
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={C.lime} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="8" r="6" />
                          <path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1" />
                        </svg>
                      </div>
                      {title}
                    </div>
                  ))}
                </div>
              )}
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: roomy ? "row-reverse" : "column",
                  alignItems: roomy ? "center" : "flex-end",
                  justifyContent: "flex-end",
                  gap: roomy ? 28 : 16,
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-end", gap: roomy ? 10 : 6 }}>
                  {p.results.map((r, i) => (
                    <div key={i} style={{ width: roomy ? 72 : 20, height: barHeight(form[i]?.rating ?? null), borderRadius: 6, background: RESULT[r], display: "flex" }} />
                  ))}
                </div>
                <div style={{ display: "flex", fontSize: roomy ? 34 : 30, color: C.text2 }}>
                  {last(p.results.length)}
                </div>
              </div>
            </div>
          )}

          {p.maps.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", fontSize: 26, color: C.text2 }}>{`${t("profile.maps")} · ${last(p.mapMatches).toLowerCase()}`}</div>
              <div style={{ display: "flex", gap: 20 }}>
                {p.maps.map((m, i) => (
                  <div
                    key={m.map}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 18,
                      flex: 1,
                      height: 100,
                      padding: "0 20px",
                      borderRadius: 18,
                      border: `2px solid ${C.line}`,
                      background: C.glass,
                    }}
                  >
                    {thumbs[i] && (
                      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori, not a browser
                      <img src={thumbs[i]} width={76} height={76} />
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ display: "flex", fontSize: 30, fontWeight: 700, lineHeight: 1.1 }}>{ogText(mapDisplayName(m.map)).slice(0, 12)}</div>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 8, fontSize: 26, lineHeight: 1.1, color: C.text2 }}>
                        <span style={{ fontFamily: "Geist Mono", fontWeight: 700, color: C.text }}>{`${m.wins}/${m.played}`}</span>
                        <span>{t("profile.wonShort")}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: bold, weight: 700, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 700, style: "normal" },
      ],
    }
  );
}
