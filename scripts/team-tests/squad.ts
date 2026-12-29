/** Roster screen: lineup and bench, who plays with us, "who is this in demos", roles, small samples, SteamID input. */
import {
  anchorOf,
  countRoles,
  identityChoices,
  jobGaps,
  lineupJobs,
  shareText,
  squadFact,
  squadGroups,
  squadPeers,
  steamIdFrom,
  type PeerDemo,
  type SquadPlayer,
  type SquadStats,
} from "@/lib/team/squad";
import { teamSquadEn } from "@/lib/i18n/messages/team/squad.en";
import { teamSquadPl } from "@/lib/i18n/messages/team/squad.pl";

const stats = (matches: number, rounds = matches * 20): SquadStats => ({
  matches,
  rounds,
  rating: 1,
  adr: 80,
  kills: 10,
  deaths: 10,
  openings: { CT: { played: 1, won: 1 }, T: { played: 1, won: 0 } },
  clutchWins: 0,
  clutchAttempts: 0,
  tradedDeaths: 0,
  tradeDeaths: 0,
});
const player = (key: string, over: Partial<SquadPlayer> = {}, role?: "OWNER" | "COACH" | "PLAYER"): SquadPlayer => ({
  key,
  member: role ? { id: key, userId: `u_${key}`, role, isMe: false, linkedSteam: null } : null,
  name: key,
  image: null,
  steamId: key,
  inGameName: key,
  stats: null,
  form: [],
  roles: { CT: [], T: [] },
  missed: { trade: [], openT: [], openCT: [] },
  ...over,
});
const keys = (players: Array<{ key: string }>) => players.map((p) => p.key).join(",");

const side = (team: "CT" | "T", ids: string[]) => ids.map((steamId) => ({ steamId, name: `nick_${steamId}`, team }));
const demo = (ct: string[], t: string[], own = false): PeerDemo => ({ players: [...side("CT", ct), ...side("T", t)], own });

export function run(check: (label: string, ok: boolean) => void) {
  // ─── Lineup, bench, coaches, unknown ───
  const six = [player("p1", { stats: stats(4) }), ...["p2", "p3", "p4", "p5", "p6"].map((k) => player(k, { stats: stats(15) }, "PLAYER"))];
  const groups = squadGroups([...six, player("c", { steamId: null }, "COACH"), player("new", { steamId: null }, "PLAYER")]);
  check("the five who play most are the lineup, the sixth is the bench", keys(groups.lineup) === "p2,p3,p4,p5,p6" && keys(groups.bench) === "p1");
  check("a coach who does not play is no gap in the roster", keys(groups.coaches) === "c" && keys(groups.unknown) === "new");
  check("a coach who plays is a player", keys(squadGroups([player("c", { stats: stats(2) }, "COACH")]).lineup) === "c");
  check(
    "the same number of matches: more rounds first",
    keys(squadGroups([player("a", { stats: stats(3, 50) }), player("b", { stats: stats(3, 70) })]).lineup) === "b,a",
  );
  check("no match together yet: no bench", squadGroups(["1", "2", "3", "4", "5", "6"].map((k) => player(k))).bench.length === 0);

  // ─── Who plays with us ───
  const roster = ["a", "b", "c", "d"];
  const demos = [
    demo(["a", "b", "c", "x", "y"], ["e1", "e2"]),
    demo(["e3"], ["a", "b", "d", "x"]),
    demo(["a", "b", "q", "z"], []),
    demo(["a", "b", "q", "z"], []),
  ];
  const peers = squadPeers(demos, roster, 3);
  check("on our side twice = suggested, once or against us = not", peers.length === 1 && peers[0].steamId === "x" && peers[0].matches === 2);
  check("a teammate's demo with two of us stays private", !peers.some((p) => p.steamId === "q"));
  check(
    "in the viewer's own demos two of us are enough",
    squadPeers(
      demos.map((d) => ({ ...d, own: true })),
      roster,
      3,
    )
      .map((p) => p.steamId)
      .join() === "q,x,z",
  );
  check("a new team with one known player still gets suggestions", squadPeers([demo(["a", "x"], [], true), demo(["a", "x"], [], true)], ["a"], 2).length === 1);
  check("nobody known: nobody suggested", squadPeers([demo(["a", "x"], [], true), demo(["a", "x"], [], true)], [], 2).length === 0);

  // ─── Who is this in demos ───
  const s = (steamId: string, matches: number | null = 1) => ({ steamId, name: steamId, matches });
  check(
    "each player is offered once, members never, the first list first",
    identityChoices(
      [
        [s("x"), s("m")],
        [s("x", 9), s("y")],
      ],
      ["m"],
    )
      .map((c) => `${c.steamId}${c.matches}`)
      .join() === "x1,y1",
  );
  check("at most `max` choices", identityChoices([["1", "2", "3"].map((id) => s(id))], [], 2).length === 2);

  // ─── Roles ───
  const roles = countRoles([
    { role: "anchor", site: "A" },
    { role: "anchor", site: "B" },
    { role: "anchor", site: "A" },
    { role: "rotator", site: "A" },
  ]);
  check(
    "the most played role first, an anchor with the site held most",
    roles[0].role === "anchor" && roles[0].n === 3 && roles[0].site === "A" && roles[1].site === null,
  );
  check(
    "an anchor of both sites equally has no site",
    countRoles([
      { role: "anchor", site: "A" },
      { role: "anchor", site: "B" },
    ])[0].site === null,
  );

  // ─── What the lineup has and lacks ───
  type R = SquadPlayer["roles"]["CT"][number];
  const five = (ct: Array<[R["role"], R["site"]]>, tSide: Array<R["role"]>) =>
    ct.map(([role, site], i) => player(`p${i}`, { roles: { CT: [{ role, site, n: 3 }], T: tSide[i] ? [{ role: tSide[i], site: null, n: 3 }] : [] } }));
  const wolves = lineupJobs(five([["anchor", "A"], ["anchor", "A"], ["rotator", null], ["rotator", null], ["mid", null]], ["entry", "support", "support", "support", "support"]));
  check(
    "roles: counted per side, with what nobody does",
    wolves.map((s) => `${s.side} ${s.have.map((h) => h.n + h.job).join("+")} -${s.missing.join()}`).join(" | ") === "T 1entry+4support -awp | CT 2A+1mid+2rotator -awp,B",
  );
  check(
    "roles: an anchor of both sites is no hole, an unknown role says nothing about the side",
    lineupJobs(five([["anchor", "A"], ["anchor", null], ["rotator", null], ["rotator", null], ["mid", null]], ["entry"])).map((s) => `${s.side}${s.missing.length}`).join() === "CT1",
  );

  const at = (round: number) => ({ matchId: "m", round, tick: round });
  const gaps = jobGaps(
    [
      { side: "CT", job: "B", won: false, at: at(1) },
      { side: "CT", job: "B", won: true, at: at(2) },
      { side: "CT", job: "awp", won: false, at: at(3) },
      { side: "CT", job: "awp", won: false, at: { ...at(3), tick: 9 } },
      { side: "CT", job: "awp", won: false, at: at(4) },
    ],
    1,
  );
  check("gaps: tries counted per side and job, the lost ones to watch", gaps.CT.B?.won === 1 && gaps.CT.B.of === 2 && gaps.CT.B.moments.length === 1 && gaps.CT.B.moments[0].round === 1 && gaps.T.B === undefined);
  check("gaps: a round is played once and the list has an end", gaps.CT.awp?.of === 3 && gaps.CT.awp.moments.map((m) => m.tick).join() === "3");

  // ─── An anchor stands where a team says he does ───
  const stood = (a: number, out: number, ramp: number) => [...Array(a).fill("Bombsite A"), ...Array(out).fill("Outside"), ...Array(ramp).fill("Ramp")] as string[];
  check("anchor: at least half of the rounds in one part of the map", anchorOf("de_nuke", stood(10, 2, 0), "B").site === "A" && anchorOf("de_nuke", stood(0, 3, 9), "A").role === "anchor" && anchorOf("de_nuke", stood(0, 3, 9), "A").site === null);
  check("anchor: all over the map is no fixed role", anchorOf("de_nuke", stood(4, 5, 3), "A").role === "support");
  check("anchor: without names the detector's site stays", anchorOf("de_nuke", [], "B").site === "B");

  // ─── The one number that costs the lineup most ───
  const traded = (won: number, of: number) => ({ stats: { ...stats(3), tradedDeaths: won, tradeDeaths: of } });
  const fact = squadFact([player("a", traded(0, 54)), ...["b", "c", "d", "e"].map((k) => player(k, traded(12, 60)))]);
  check("fact: the player surely below the other four", fact?.player === "a" && fact.key === "trade" && fact.us.of === 54 && fact.rest.won === 48 && fact.rest.of === 240);
  check("fact: nobody stands out in one match", squadFact([player("a", traded(0, 18)), ...["b", "c", "d", "e"].map((k) => player(k, traded(3, 18)))]) === null);
  check("fact: no stats, no fact", squadFact([player("a"), player("b")]) === null);

  // ─── Small samples, SteamID input ───
  check("a percentage only from 8 tries", shareText(2, 5) === "2/5" && shareText(4, 8) === "50%" && shareText(0, 0) === null);
  const id = "76561198000000011";
  check("SteamID64 alone or in a profile link", steamIdFrom(` ${id} `) === id && steamIdFrom(`https://steamcommunity.com/profiles/${id}/`) === id);
  check("a vanity link or a longer number is no SteamID", steamIdFrom("https://steamcommunity.com/id/olo") === null && steamIdFrom(`${id}9`) === null);

  // ─── Copy ───
  const flat = (o: object, prefix = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : flat(v as object, `${prefix}${k}.`)));
  check("PL and EN have the same keys", flat(teamSquadPl).sort().join() === flat(teamSquadEn).sort().join());
}
