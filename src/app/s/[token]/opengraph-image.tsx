import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { CANVAS_COLORS as C } from "@/lib/canvas/palette";
import { clipDuration } from "@/lib/clips/clip";
import { posterDrawing } from "@/lib/clips/poster";
import { resolveLocale } from "@/lib/i18n/config";
import { createT } from "@/lib/i18n/translate";
import { clientIp } from "@/lib/security/rate-limit";
import { rateLimit } from "@/lib/security/rate-limit-http";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cachedImage, geistFont, keepImage } from "@/app/u/[slug]/og-assets";
import { drawnNick, drawnText } from "./og-nick";
import { LABEL, MAP_X, OG_SIZE, ogScene, type OgMoment } from "./og-scene";
import { clipText, loadShare, shareClock, type LoadedShare } from "./share-data";

export const alt = "CS2 Analyst";
export const size = OG_SIZE;
export const contentType = "image/png";
// The link is checked on every request and nobody may cache the answer: a link turned off must stop showing at once.
export const dynamic = "force-dynamic";

const PAD = 60;

interface Card {
  title: string;
  names: string;
  /** A note's sentence. */
  note: string | null;
  map: string;
  score: string;
  /** "R3"; empty when the title says it. */
  round: string;
  /** Length of the film. */
  seconds: number | null;
}

/** The words, in the language of whoever made the link. */
async function cardOf(share: LoadedShare): Promise<Card> {
  const locale = resolveLocale(share.user.locale, null);
  const t = createT(locale);
  const { match, clip } = share;
  const player = drawnNick(match.players.find((p) => p.steamId === share.steamId)?.name ?? "") ?? "";
  const base = { map: mapDisplayName(match.map), score: `${match.scoreCT}:${match.scoreT}`, note: null, seconds: null };
  if (clip) {
    const text = await clipText(t, locale, share, clip);
    return {
      ...base,
      title: text.title,
      names: text.people.map(drawnNick).filter(Boolean).join(", "),
      note: posterDrawing(clip)?.text ?? null,
      round: text.saysRound ? "" : `R${share.roundNumber ?? 1}`,
      seconds: Math.max(1, Math.round(clipDuration(clip.segments))),
    };
  }
  if (share.kind === "moment") {
    return { ...base, title: t("replay2d.clips.moment", { round: share.roundNumber ?? 1, clock: await shareClock(share, share.tick ?? 0) }), names: player, round: "" };
  }
  return { ...base, title: player || base.map, names: t("shared.reportEyebrow"), round: "" };
}

/** What a link shows on Discord: the clip's best moment on the map, whose it is and the score. A link that doesn't work has no picture. */
export default async function OpengraphImage({ params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit("profileImage", `share:${clientIp(await headers())}`);
  if (limited) return limited;
  const share = await loadShare((await params).token);
  if (!share || (share.kind === "clip" && !share.clip)) notFound();

  const card = await cardOf(share);
  const moment: OgMoment | { map: string } =
    share.kind !== "report" && share.roundNumber != null
      ? { matchId: share.matchId, map: share.match.map, round: share.roundNumber, tick: share.tick ?? 0, steamId: share.steamId, clip: share.clip }
      : { map: share.match.map };
  const key = JSON.stringify(["share", card, moment]);
  let png = cachedImage(key);
  if (!png) {
    png = await (await draw(card, moment, (tick) => shareClock(share, tick))).arrayBuffer();
    keepImage(key, png);
  }
  return new Response(png, { headers: { "content-type": contentType, "cache-control": "public, max-age=0, must-revalidate" } });
}

const titleSize = (s: string) => (s.length <= 9 ? 104 : s.length <= 14 ? 74 : s.length <= 24 ? 58 : 48);
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

async function draw(card: Card, moment: OgMoment | { map: string }, clockAt: (tick: number) => Promise<string>): Promise<ImageResponse> {
  const [regular, bold, mono, scene] = await Promise.all([
    geistFont("geist-sans/Geist-Regular.ttf"),
    geistFont("geist-sans/Geist-Bold.ttf"),
    geistFont("geist-mono/GeistMono-Bold.ttf"),
    ogScene(moment),
  ]);
  const killedAt = scene?.kill ? await clockAt(scene.kill.tick) : null;
  const title = cut(drawnText(card.title), 44) || card.map;
  const names = cut(card.names, 40);
  const note = card.note && cut(drawnText(card.note), 90);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", backgroundColor: C.surface1, fontFamily: "Geist", color: C.textPrimary }}>
        {scene && (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori, not a browser
          <img src={scene.image} width={OG_SIZE.width} height={OG_SIZE.height} style={{ position: "absolute", left: 0, top: 0 }} />
        )}
        {scene?.labels.map((l, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: l.x,
              top: l.y,
              width: l.w,
              height: LABEL.height,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 7,
              borderBottom: `4px solid ${l.dead && !l.hero ? "transparent" : l.color}`,
              background: l.hero ? C.accent : "rgba(8,7,13,0.85)",
              color: l.hero ? C.canvas : l.dead ? C.textSecondary : C.textPrimary,
              fontSize: LABEL.size,
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            {l.name}
          </div>
        ))}
        {scene?.numbers.map((p, i) => (
          <div
            key={i}
            style={{ position: "absolute", left: p.x - 20, top: p.y - 20, width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Geist Mono", fontSize: 24, lineHeight: 1, color: C.canvas }}
          >
            {p.text}
          </div>
        ))}
        <div style={{ position: "absolute", left: 0, top: 0, width: 12, height: OG_SIZE.height, background: C.accent2, display: "flex" }} />

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: scene ? MAP_X + 30 : OG_SIZE.width, padding: `52px 0 52px ${PAD}px` }}>
          <div style={{ display: "flex", gap: 8, fontSize: 28, fontWeight: 700 }}>
            <span>CS2</span>
            <span style={{ color: C.accent }}>Analyst</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", fontSize: titleSize(title), fontWeight: 700, lineHeight: 1.04, letterSpacing: -2, wordBreak: "break-word" }}>{title}</div>
            {names && <div style={{ display: "flex", fontSize: 34, lineHeight: 1.15, color: C.textSecondary, wordBreak: "break-word" }}>{names}</div>}
            {scene?.kill && (
              <div style={{ display: "flex", flexWrap: "wrap", columnGap: 12, fontSize: 34, fontWeight: 700, lineHeight: 1.2 }}>
                <span style={{ fontFamily: "Geist Mono", color: C.textSecondary }}>{killedAt}</span>
                {scene.kill.people.map((p, i) => (
                  <div key={i} style={{ display: "flex", gap: 12 }}>
                    {i > 0 && <span style={{ color: C.textSecondary }}>›</span>}
                    <span style={{ color: p.color }}>{cut(p.name, 24)}</span>
                  </div>
                ))}
              </div>
            )}
            {note && <div style={{ display: "flex", marginTop: 10, paddingLeft: 18, borderLeft: `5px solid ${C.accent2}`, fontSize: 32, lineHeight: 1.25 }}>{note}</div>}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            {card.seconds != null && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 76, height: 76, borderRadius: 38, background: C.accent }}>
                <svg width="34" height="34" viewBox="0 0 24 24" fill={C.canvas} stroke={C.canvas} strokeWidth="3" strokeLinejoin="round">
                  <path d="M7 4.5v15l12-7.5z" />
                </svg>
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14, fontSize: 36, fontWeight: 700, lineHeight: 1 }}>
                <span>{card.map}</span>
                <span style={{ fontFamily: "Geist Mono", letterSpacing: -1 }}>{card.score}</span>
              </div>
              {card.seconds != null && (
                <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 26, lineHeight: 1, color: C.textSecondary }}>{[card.round, `${card.seconds} s`].filter(Boolean).join(" · ")}</div>
              )}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: bold, weight: 700, style: "normal" },
        { name: "Geist Mono", data: mono, weight: 700, style: "normal" },
      ],
    }
  );
}
