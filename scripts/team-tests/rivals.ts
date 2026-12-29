/** Rival list and demo drop: lineup from demos, names from files, duplicates, list numbers, old folders. */
import { readFileSync } from "node:fs";
import type { DemoHead } from "@/lib/team/rival-demos";
import { findSameRival, guessRival, lineupName, pickRival, rivalNameFromFiles, rosterOfTeam } from "@/lib/team/rival-demos";
import { rivalRows } from "@/lib/team/rival-list";
import { planFolder } from "@/lib/team/rival-import";
import { folderHeight, type FolderRow } from "@/lib/team/folders";
import { detectTeams } from "@/lib/team/detect";

let tick = 1000;
const five = (team: string, swap: Record<number, string> = {}) => [1, 2, 3, 4, 5].map((i) => swap[i] ?? `${team}${i}`);
/** A demo: `ct` and `t` finished on those sides. */
const demo = (id: string, ct: string[], t: string[], score: [number, number] = [13, 7], map = "de_mirage", day = 1): DemoHead => ({
  id,
  map,
  date: new Date(Date.UTC(2026, 11, day)),
  totalTicks: tick++,
  scoreCT: score[0],
  scoreT: score[1],
  players: [...ct.map((n) => ({ steamId: n, name: `nick_${n}`, team: "CT" as const })), ...t.map((n) => ({ steamId: n, name: `nick_${n}`, team: "T" as const }))],
});

export function run(check: (label: string, ok: boolean) => void) {
  const us = five("us");
  const orka = five("orka");

  // ─── Who is the rival ───
  const twoDemos = guessRival([demo("a", orka, five("x")), demo("b", five("y"), five("orka", { 5: "sub" }))], us);
  check("two demos: the team in both is the rival", twoDemos.kind === "roster" && orka.slice(0, 4).every((id) => twoDemos.team.steamIds.includes(id)));
  check("both players who shared the fifth seat are kept", twoDemos.kind === "roster" && ["orka5", "sub"].every((id) => twoDemos.team.steamIds.includes(id)) && twoDemos.team.steamIds.length === 6);
  const five5 = guessRival([1, 2, 3, 4].map((i) => demo(`m${i}`, orka, five(`e${i}`))).concat(demo("m5", five("orka", { 5: "sub" }), five("e5"))), us);
  check("a stand-in seen once in five demos is left out", five5.kind === "roster" && !five5.team.steamIds.includes("sub") && five5.team.steamIds.length === 5);
  const vsUs = guessRival([demo("a", us, orka)], us);
  check("one demo against us: the other side", vsUs.kind === "roster" && vsUs.team.steamIds.join() === orka.join() && vsUs.team.score.join(":") === "7:13");
  const strangers = guessRival([demo("a", orka, five("x"), [13, 9])], us);
  check("one demo of two strangers: ask, with both lineups and their own score first", strangers.kind === "ask" && strangers.options.length === 2 && strangers.options.every((o) => (o.side === "CT" ? o.score[0] === 13 : o.score[0] === 9)));
  const series = [demo("a", orka, five("x"), [13, 9], "de_mirage", 1), demo("b", five("x"), orka, [13, 9], "de_nuke", 2)];
  check("both demos of one series: ask", guessRival(series, us).kind === "ask");
  check("a third demo settles it", guessRival([...series, demo("c", orka, five("z"))], us).kind === "roster");
  const twice = demo("a", orka, five("x"));
  check("the same demo from two people is not a team seen twice", guessRival([twice, { ...twice, id: "copy" }], us).kind === "ask");
  check("no analysed demo yet: wait", guessRival([], us).kind === "wait");
  check("two different opponents of ours: ask", guessRival([demo("a", us, orka), demo("b", us, five("x"))], us).kind === "ask");
  const picked = pickRival(series, us, "b", "CT");
  check("the answer picks the team across its demos", picked?.steamIds.slice().sort().join() === five("x").join() && picked.demos === 2);
  check("an answer about a foreign demo is refused", pickRival(series, us, "nope", "CT") === null);
  const pool = detectTeams(
    [1, 2, 3, 4, 5, 6].map((i) => ({ matchId: `p${i}`, map: "de_nuke", date: "", side: "CT" as const, players: ["a", "b", "c", `s${Math.ceil(i / 2)}`, `r${Math.ceil(i / 2)}`, `q${Math.ceil(i / 2)}`, `w${Math.ceil(i / 2)}`].map((s) => ({ steamId: s, name: s })) }))
  )[0];
  check("never more players than a rival may have", rosterOfTeam(pool).length === 10);

  // ─── The same rival twice ───
  const rivals = [{ id: "1", steamIds: orka }, { id: "2", steamIds: five("x") }, { id: "3", steamIds: ["solo1", "solo2"] }];
  check("four shared players: the same rival", findSameRival(five("orka", { 5: "new" }), rivals)?.id === "1");
  check("three shared players: another rival", findSameRival(five("orka", { 4: "n1", 5: "n2" }), rivals) === null);
  check("a short list matches only itself", findSameRival(["solo2", "solo1"], rivals)?.id === "3" && findSameRival(["solo1"], rivals) === null);
  check("no players match nobody", findSameRival([], [{ id: "0", steamIds: [] }]) === null);

  // ─── Name from the files ───
  const name = (...files: string[]) => rivalNameFromFiles(files, ["Wilki", "WLK"]);
  check("name: the team in both 'vs' files", name("vitality-vs-mouz-m1-mirage.dem", "navi-vs-vitality-nuke.dem") === "Vitality");
  check("name: the other side of our match", name("Wilki_vs_Orka.dem") === "Orka" && name("team-orka-vs-wlk-mirage.dem") === "Orka");
  check("name: two strangers give none", name("mouz-vs-spirit-mirage.dem") === null);
  check("name: team and map", name("orka_mirage_3.dem", "orka_inferno.dem") === "Orka" && name("Nocna Zmiana de_nuke.dem") === "Nocna Zmiana");
  check("name: ids, dates and noise give none", [
    "1-6de46e85-b7b5-4c1e-9f0a-0123456789ab-1-1.dem", "faceit-de_mirage-6de46e85.dem", "hltv-de_mirage-2394170.dem", "auto0-20261215-201500-de_nuke.dem", "match730_003.dem", "demo.dem",
  ].every((f) => name(f) === null));
  check("name: nick and how many more", lineupName(["kosa", "b", "c", "d", "e", "f"]) === "kosa +4");

  // ─── The list ───
  const rows = rivalRows(
    [
      { id: "none", name: "Szum", steamIds: [], folderId: null, busy: 0 },
      { id: "x", name: "X", steamIds: five("x"), folderId: null, busy: 1 },
      { id: "orka", name: "Orka", steamIds: orka, folderId: "g", busy: 0, plan: [["1", "de_mirage"], ["2", "de_mirage"], ["3", "de_dust2"]].map(([id, map]) => ({ id, map, side: "T", text: "x" })) },
    ],
    [demo("n", orka, five("x"), [13, 4], "de_nuke", 9), demo("o", orka, us, [5, 13], "de_mirage", 8), demo("p", us, orka, [13, 11], "de_mirage", 3)],
    us
  );
  const row = rows.find((r) => r.id === "orka")!;
  check("list: demos per map, most first", row.demos === 3 && row.maps.map((m) => `${m.map}${m.demos}`).join() === "de_mirage2,de_nuke1");
  check("list: plan lines per map", row.maps.map((m) => m.plan).join() === "2,0" && rows.find((r) => r.id === "x")!.maps.every((m) => m.plan === 0));
  check("list: newest demo and our last match, our score first", row.lastDemo!.startsWith("2026-12-09") && row.lastMeeting?.us === 13 && row.lastMeeting.them === 5);
  check("list: our record against them", JSON.stringify(row.record) === '{"won":2,"lost":0,"drawn":0}' && JSON.stringify(rows.find((r) => r.id === "x")!.record) === '{"won":0,"lost":0,"drawn":0}');
  check("list: one demo counts for both rivals in it; analysis on its way comes first, no demos last", rows.map((r) => r.id).join() === "x,orka,none" && rows[0].demos === 1);

  const route = readFileSync("src/app/api/teams/[teamId]/rivals/[rivalId]/route.ts", "utf8");
  check("only owner and coach choose who to get ready for", /prepare !== undefined && !canManageRivals/.test(route));

  // ─── Old private folders ───
  const folder = (id: string, parentId: string | null, steamIds: string[] = []): FolderRow => ({ id, parentId, name: `F-${id}`, steamIds });
  const tree = [folder("liga", null), folder("orka", "liga", orka), folder("maps", "orka")];
  const plan = planFolder(tree, "liga", [demo("1", orka, five("x")), demo("2", five("y"), orka), demo("3", five("q"), five("w")), demo("4", us, five("z"))], us, []);
  check("folder without a team: the repeated team and our opponent are rivals, the rest waits for an answer", plan.group === "F-liga" && plan.rivals.map((r) => `${r.matchIds}:${r.steamIds.length}`).join(" ") === "1,2:5 4:5 3:0");
  const series2 = [demo("1", orka, five("x")), demo("2", five("x"), orka)];
  check("folder with one series: the team we scout, or a question", planFolder(tree, "liga", series2, us, [{ steamIds: orka }]).rivals[0].steamIds.slice().sort().join() === orka.join() && planFolder(tree, "liga", series2, us, []).rivals.every((r) => r.steamIds.length === 0));
  const saved = planFolder(tree, "maps", [demo("1", orka, five("x"))], us, []);
  check("folder of a saved team: that rival, in the parent's group", saved.group === "F-liga" && saved.rivals.length === 1 && saved.rivals[0].name === "F-orka");
  const again = planFolder(tree, "liga", [demo("5", orka, five("k"))], us, [{ steamIds: orka }]);
  check("a rival we already scout is recognised from one demo", again.rivals.length === 1 && again.rivals[0].steamIds.length === 5);
  check("a folder's height counts its subfolders", folderHeight(tree, "liga") === 3 && folderHeight(tree, "maps") === 1);
}
