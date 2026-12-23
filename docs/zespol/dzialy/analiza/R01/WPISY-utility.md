# WPISY: utility v4 → `src/lib/findings/detect.ts`

Zdania karty z nowych pól momentu (`outcomes`, `enemySec`, `calmLasted`, `calmBefore`). Nałożyć: `git apply <ten plik>`. Bez tego karty działają ze starym tekstem.

```diff
diff --git a/src/lib/findings/detect.ts b/src/lib/findings/detect.ts
index 5d12199..1036e25 100644
--- a/src/lib/findings/detect.ts
+++ b/src/lib/findings/detect.ts
@@ -12,7 +12,7 @@
  */
 import type { MovementMoment } from "@/lib/analysis/movement";
 import type { AimMoment } from "@/lib/analysis/aim";
-import { fmtClock, type GrenadeKind, type Point3, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
+import { fmtClock, type GrenadeKind, type MateOutcome, type Point3, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
 import { lineupName, setposCommand, suggestLineup, type Lineup } from "@/lib/analysis/lineups";
 import type { TacticsMoment } from "@/lib/analysis/tactics";
 import { weaponLabel } from "@/lib/utils/weapons";
@@ -295,6 +295,21 @@ const GRENADE_NAME: Record<GrenadeKind, string> = {
 const plural = (n: number, one: string, few: string, many: string) =>
   n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;
 
+const pl = (n: number) => String(n).replace(".", ",");
+
+/** "kolega ślepy 4,3 s, zginął po 1,2 s": the worst thing the player's own grenade led to (utility v4 moments). */
+function mateFate(m: UtilityMoment, thrower: string): string | null {
+  const rank = (o: MateOutcome) => (o.fate === "died" ? 2 : o.fate === "hit" ? 1 : 0) * (o.whileBlind === false ? 0 : 100) + o.amount;
+  const o = [...(m.outcomes ?? [])].sort((a, b) => rank(b) - rank(a))[0];
+  if (!o) return null;
+  const self = o.steamId === thrower;
+  const hurt = m.type === "team_flash" ? `${self ? "byłeś ślepy" : "kolega ślepy"} ${pl(o.amount)} s` : `kolega stracił ${o.amount} HP`;
+  if (!o.fate || o.whileBlind === false) return hurt;
+  if (o.by === thrower) return `${hurt} i zginął od twojego granatu`;
+  const verb = o.fate === "died" ? (self ? "zginąłeś" : "zginął") : self ? "dostałeś" : "dostał";
+  return `${hurt}, ${verb} ${o.after ? `po ${pl(o.after)} s` : "od razu"}`;
+}
+
 export function fromUtility(rows: UtilityInput[], ctx: UtilityContext = {}): FindingDraft[] {
   const out: FindingDraft[] = [];
   const where = (p?: Point3) => {
@@ -371,7 +386,7 @@ export function fromUtility(rows: UtilityInput[], ctx: UtilityContext = {}): Fin
               ...base,
               severity: m.costly ? "high" : m.value >= 2.5 || others >= 2 ? "medium" : "low",
               values: [{ label: "Oślepienie swoich", value: m.value, unit: "s", ref: 1 }],
-              detail: `Flash${where(m.land)}${when(m)}: oślepiłeś ${who || "swoich"} na łącznie ${m.value} s${m.costly ? ", oślepiony kolega dostał od wroga" : ""}`,
+              detail: `Flash${where(m.land)}${when(m)}: ${mateFate(m, row.steamId) ?? `oślepiłeś ${who || "swoich"} na łącznie ${m.value} s`}${m.enemySec != null ? `. ${m.enemySec > 0 ? `Wrogowie ślepi ${pl(m.enemySec)} s` : "Żadnego wroga nie oślepił"}` : ""}`,
               advice: self && others === 0
                 ? "Oślepiłeś sam siebie: odwróć się od flasha albo rzucaj go odbiciem od ściany, tak by wybuchł poza twoim polem widzenia."
                 : undefined,
@@ -416,7 +431,7 @@ export function fromUtility(rows: UtilityInput[], ctx: UtilityContext = {}): Fin
               severity: m.value >= 50 ? "high" : "medium",
               targetSteamId: null,
               values: [{ label: "Obrażenia w swoich", value: m.value, unit: "HP" }],
-              detail: `${GRENADE_NAME[m.grenade ?? "HE"]}${where(m.land)}${when(m)}: ${m.value} HP obrażeń w ${(m.mates?.length ?? 1) > 1 ? "kolegów" : "kolegę"}`,
+              detail: `${GRENADE_NAME[m.grenade ?? "HE"]}${where(m.land)}${when(m)}: ${mateFate(m, row.steamId) ?? `${m.value} HP obrażeń w swoich`}`,
             })
           );
           break;
@@ -432,7 +447,13 @@ export function fromUtility(rows: UtilityInput[], ctx: UtilityContext = {}): Fin
               ...base,
               severity: held.length >= 3 ? "high" : "medium",
               values: [{ label: "Niewykorzystane utility", value: m.value, unit: "$" }],
-              detail: `Śmierć${when(m)} z niewykorzystanymi granatami: ${list} (${m.value} $)`,
+              detail:
+                `Śmierć${when(m)}, w kieszeni: ${list} (${m.value} $)` +
+                (m.calmLasted == null || m.calmBefore == null || m.calmLasted < 10
+                  ? ""
+                  : m.calmBefore >= 3
+                    ? `. Ostatnia spokojna chwila na rzut: ${m.calmBefore} s wcześniej`
+                    : `. Wcześniej ${m.calmLasted} s spokoju na rzut`),
             })
           );
           break;
```
