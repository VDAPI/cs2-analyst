"use client";
import { InsightList, InsightSummary, MatchScore, MomentMap, Panel, RoundAxis, RoundAxisLegend, RoundPreview, RoundSummary, Studio, StudioColumns, StudioHeader, useRoundSelection } from "@/components/studio";
import { InfoPopover, LinkTabs } from "@/components/ui";
import type { AxisRound, BuyType, Insight, Side } from "@/lib/studio/rounds";
import { radarCrop } from "@/lib/studio/radar-crop";
const R: AxisRound[] = "CT1P CT1S CT1F CT0F CT1F CT0F CT0S CT0E CT1F CT0F CT1F CT1F T0P T0E T1F T1F T0F T0F T0E T1F T1F T0F T1F T1F CT1F T0F".split(" ").map((x, k) => { const m = /(CT|T)(\d)(.)/.exec(x)!; return { nr: k + 1, side: m[1] as Side, won: m[2] === "1", buy: m[3] as BuyType }; });
const W: Insight[] = [
  { nr: 1, tone: "mistake", side: "T", title: "Śmierci w Palace bez wymiany", value: "4", compare: "pro 1", rounds: [14, 17, 18, 22], who: "kuba 3 · vex 1", advice: "Drugi gracz wchodzi do 2 s za pierwszym, max 10 m." },
  { nr: 2, tone: "warning", side: "CT", title: "Za wczesna rotacja z B", value: "3", compare: "pro 1", rounds: [4, 6, 10], who: "olo 2 · miki 1", advice: "Rotacja dopiero, gdy widać 3 rywali albo bombę." },
  { nr: 3, tone: "good", side: "CT", title: "Retake A", value: "4/5", compare: "pro 2/5", rounds: [3, 5, 6, 9, 12], who: "cała drużyna", advice: "Wspólne wejście z CT i Jungle po dwóch flashach." },
];
export function Demo() {
  const s = useRoundSelection(W, 17, "dev.preview");
  const ins = W.find((i) => i.nr === s.insight) ?? W.find((i) => i.rounds.includes(s.round));
  return (
    <>
    <Studio>
      <StudioHeader title="Mirage" center={<MatchScore us="Wilki" them="Kruki" usScore={13} themScore={11} />} meta={<><span>FACEIT</span><span className="font-mono">18.12.2026</span></>} />
      <StudioColumns
        left={{ panels: ["dev.insights", "dev.rounds"], content: <>
          <Panel id="dev.insights" title="Wnioski" className="grow-0" summary={<InsightSummary insights={W} />} stripSummary={<InsightSummary insights={W} stacked />}>
            <InsightList insights={W} rounds={R} openNr={s.insight} currentRound={s.round} onInsight={s.pickInsight} onRound={s.pickRound} />
          </Panel>
          <Panel id="dev.rounds" title="Rundy" actions={<RoundAxisLegend />} summary={<RoundSummary rounds={R} />} stripSummary={<RoundSummary rounds={R} stacked />}>
            <RoundAxis rounds={R} insights={W} openNr={s.insight} currentRound={s.round} onRound={s.pickRound} />
          </Panel></> }}
        right={{ panels: ["dev.preview"], content:
          <RoundPreview id="dev.preview" round={s.round} rounds={R.map((r) => r.nr)} time="0:43" us={{ name: "Wilki", side: "T", alive: 4 }} them={{ name: "Kruki", side: "CT", alive: 5 }} insight={ins} replay={{ matchId: "x", round: s.round }} onRound={s.stepRound}>
            <MomentMap label="kuba ginie w Palace, vex 23 m za nim" radarImage="/maps/de_mirage_radar.webp" crop={radarCrop("de_mirage")}
              callouts={[{ text: "A", x: 540, y: 780 }, { text: "B", x: 235, y: 290 }, { text: "Palace", x: 812, y: 803 }, { text: "Ramp", x: 715, y: 610 }, { text: "Mid", x: 620, y: 420 }]}
              players={[{ name: "vex", x: 848, y: 652, side: "T" }, { name: "olo", x: 620, y: 470, side: "T" }, { name: "miki", x: 710, y: 415, side: "T" }, { name: "zed", x: 590, y: 235, side: "T" }, { name: "nox", x: 530, y: 645, side: "CT", state: "killer", nameLeft: true }, { x: 440, y: 805, side: "CT" }, { x: 510, y: 565, side: "CT" }, { x: 445, y: 440, side: "CT", state: "unseen" }, { name: "kuba", x: 662, y: 800, side: "T", state: "dead" }]}
              marks={[{ kind: "zone", at: [662, 800], radius: 105, label: "10 m" }, { kind: "distance", from: [848, 652], to: [662, 800], label: "23 m" }, { kind: "shot", from: [530, 645], to: [662, 800] }, { kind: "route", points: [[215, 362], [179, 388], [179, 452], [312, 466], [325, 555]], tone: "warning" }]} />
          </RoundPreview> }}
      />
    </Studio>
    <div className="flex items-center justify-between py-4"><LinkTabs label="Zakładki" items={[{ href: "?tab=a", label: "Mecz", active: true }, { href: "?tab=b", label: "Gracze", active: false }]} /><InfoPopover label="Jak liczymy ADR">Obrażenia na rundę, bez ognia sojuszników. Liczymy tylko rundy, w których gracz żył na początku.</InfoPopover></div>
    </>
  );
}
