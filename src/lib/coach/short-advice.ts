/**
 * One line of advice per finding type, at most ADVICE_MAX_WORDS words, for the
 * top of a card, and one line of why, at most WHY_MAX_WORDS, for its (i). A
 * catalog text that is short enough is used as it is. Pure, covered by
 * `npm run test:coach` (every catalog type has both lines in PL and EN).
 */
import type { Locale } from "@/lib/i18n/config";
import { findingCopy } from "./copy";
import { ADVICE_MAX_WORDS, WHY_MAX_WORDS, wordCount } from "./words";

export const SHORT_ADVICE: Record<string, Record<Locale, string>> = {
  // Shooting
  moving_shot: { pl: "Najpierw się zatrzymaj (counter-strafe), dopiero potem strzelaj.", en: "Stop first (counter-strafe), only then shoot." },
  late_strafe: { pl: "Hamuj przy krawędzi ściany, zanim zobaczysz wroga.", en: "Brake at the wall's edge, before you see the enemy." },
  first_bullet: { pl: "Pierwszą kulę strzelaj z miejsca, na wysokości głowy.", en: "Fire the first bullet standing still, at head height." },
  spray: { pl: "Na dystansie strzelaj seriami po 3–5 kul.", en: "At range, fire bursts of 3–5 bullets." },
  air_shot: { pl: "Wyląduj, zatrzymaj się i dopiero strzelaj.", en: "Land, stop, and only then shoot." },
  // Aim
  crosshair: { pl: "Celuj przy krawędzi, zza której wyjdzie wróg.", en: "Aim at the edge the enemy will come from." },
  reaction: { pl: "Pilnuj jednego kąta, z którego spodziewasz się wroga.", en: "Hold one angle you expect the enemy from." },
  ttd: { pl: "Ustaw celownik na głowę, zanim wyjdziesz zza rogu.", en: "Set your crosshair at head height before you peek." },
  overflick: { pl: "Celuj bliżej wroga przed peekiem, żeby skrócić flick.", en: "Aim closer to the enemy before peeking, flick less." },
  headshots: { pl: "Prowadź celownik na wysokości głowy, także w biegu.", en: "Keep your crosshair at head height, also while running." },
  preaim: { pl: "Peekuj z celownikiem już na typowej pozycji wroga.", en: "Peek with your crosshair already on a common spot." },
  // Duels
  dry_peek: { pl: "Peekuj z flashem albo z kolegą.", en: "Peek with a flash or with a teammate." },
  reload: { pl: "Najpierw schowaj się za ścianą, potem przeładuj.", en: "Get behind a wall first, then reload." },
  // Movement and sound
  noise: { pl: "Blisko wroga idź na Shifcie.", en: "Shift-walk when an enemy is close." },
  jump: { pl: "Przy wrogu nie skacz przed walką.", en: "Don't jump near an enemy before a fight." },
  // Utility
  smoke_early: { pl: "Rzucaj smoke'a na kontakt albo z wejściem, nie na zapas.", en: "Smoke on contact or with the entry, not in advance." },
  smoke_void: { pl: "Smoke ma zasłaniać wrogowi widok na twoją drużynę.", en: "A smoke must block the enemy's view of your team." },
  flash_blind: { pl: "Rzucaj flasha tak, żeby wybuchł wrogowi przed oczami.", en: "Make your flash pop right in the enemy's view." },
  team_flash: { pl: "Zapowiedz flasha i rzuć go nad kolegą.", en: "Call your flash and throw it over your teammate." },
  flash_no_peek: { pl: "Po flashu od razu wychodźcie na oślepionego wroga.", en: "After a flash, swing on the blinded enemy at once." },
  he_no_effect: { pl: "Rzucaj HE tam, gdzie wróg jest teraz.", en: "Throw HEs where the enemy is right now." },
  molotov_no_effect: { pl: "Rzucaj molotova na znaną pozycję albo na rush.", en: "Throw molotovs at a known position or a rush." },
  nade_team_damage: { pl: "Przed rzutem sprawdź na radarze, gdzie są koledzy.", en: "Check the radar for teammates before you throw." },
  death_with_utility: { pl: "Zanim zaczniesz walkę, rzuć choć jeden granat.", en: "Use at least one grenade before you fight." },
  lineup_miss: { pl: "Powtarzaj ten lineup na własnym serwerze, aż trafisz.", en: "Repeat this lineup on your own server until it lands." },
  // Teamplay
  untraded_death: { pl: "Walcz tylko, gdy kolega dobiegnie w 3 sekundy.", en: "Fight only when a teammate is within 3 seconds." },
  missed_trade: { pl: "Kolega padł? Od razu wyjdź na jego zabójcę.", en: "Teammate down? Swing on the killer right away." },
  entry_death: { pl: "Wchodź z flashem i z kolegą tuż za plecami.", en: "Enter with a flash and a teammate right behind you." },
  lurk_death: { pl: "Na lurku zbieraj info, walcz razem z wejściem drużyny.", en: "Lurk for info, fight when your team hits." },
  early_rotation: { pl: "Rotuj po pewnym info, nie na sam dźwięk.", en: "Rotate on confirmed info, not on sound alone." },
  postplant_death: { pl: "Po plancie pilnuj bomby i czekaj, aż przyjdą CT.", en: "After the plant, watch the bomb and let CTs come." },
  retake_solo: { pl: "Zaczekaj na kolegów i wejdźcie na retake razem.", en: "Wait for your teammates and retake together." },
  // Economy
  bad_force: { pl: "Nie forsuj, jeśli po save macie full buy.", en: "Don't force if a save gives you a full buy." },
  no_drop: { pl: "Masz kasę na drugą broń? Dropnij ją koledze.", en: "Money for a second gun? Drop it to a teammate." },
  death_with_money: { pl: "Nadmiar kasy wydaj na granaty albo drop dla kolegi.", en: "Spend extra money on grenades or a teammate's drop." },
  // Positioning
  predictable_position: { pl: "Jako CT zmieniaj pozycję co 2–3 rundy.", en: "As CT, change your position every 2–3 rounds." },
  isolated_aggression: { pl: "Sam na bombsicie graj na czas, nie na fragi.", en: "Alone on a bombsite, play for time, not frags." },
  clutch_decision: { pl: "Nie zdążysz rozbroić? Zachowaj broń na następną rundę.", en: "No time to defuse? Save your gun for next round." },
};

/** The advice shown on top: the catalog's own when it is short, else the short line. */
export function shortAdvice(type: string, locale: Locale): string {
  const full = findingCopy(type, locale).advice;
  if (full && wordCount(full) <= ADVICE_MAX_WORDS) return full;
  return SHORT_ADVICE[type]?.[locale] ?? full;
}

/** Why the mistake costs rounds, for the types whose catalog text is longer than WHY_MAX_WORDS. */
export const SHORT_WHY: Record<string, Record<Locale, string>> = {
  moving_shot: { pl: "Biegniesz szybciej niż 34% prędkości broni? Pierwsza kula leci obok głowy.", en: "Moving above 34% of weapon speed, your first bullet misses the head." },
  late_strafe: { pl: "Podczas hamowania broń nadal ma rozrzut, choć wydaje się, że już stoisz.", en: "While you brake, the gun is still inaccurate, even if you feel still." },
  first_bullet: { pl: "Pierwsze trafienie zwykle wygrywa pojedynek, a seria po pudle trafia rzadziej.", en: "The first hit usually wins the duel; a spray after a miss lands less." },
  spray: { pl: "Od czwartej kuli broń skacze według wzoru; bez kontroli reszta serii pudłuje.", en: "From the fourth bullet recoil takes over; without control the rest misses." },
  air_shot: { pl: "W powietrzu prawie każda broń ma ogromny rozrzut.", en: "In the air almost every weapon is wildly inaccurate." },
  crosshair: { pl: "Daleki celownik to długi ruch myszą i przegrany czas.", en: "A far crosshair means a long mouse movement and lost time." },
  reaction: { pl: "Reakcja dłuższa niż 300–400 ms zwykle oznacza, że wróg strzela pierwszy.", en: "A reaction above 300–400 ms usually means the enemy shoots first." },
  overflick: { pl: "Flick za głowę wymaga poprawki, a wróg ma czas na strzał.", en: "A flick past the head needs a correction and gives the enemy time." },
  preaim: { pl: "Najszybciej trafiasz, gdy celownik już stoi tam, gdzie wyjdzie wróg.", en: "You hit fastest when the crosshair already waits where the enemy appears." },
  dry_peek: { pl: "Bez flasha i kolegi wróg ma czysty strzał, a twoja śmierć nic nie daje.", en: "Without a flash or a mate, the enemy gets a free shot at you." },
  reload: { pl: "Przez ok. 2,5 s nie strzelasz, a wróg może właśnie wyjść.", en: "For about 2.5 s you can't shoot, and the enemy may swing." },
  noise: { pl: "Kroki słychać z ok. 1100 jednostek; wróg czeka już z celownikiem.", en: "Footsteps carry about 1100 units; the enemy is already waiting for you." },
  smoke_early: { pl: "Smoke trwa ok. 18 s; rzucony za wcześnie gaśnie przed wejściem wroga.", en: "A smoke lasts about 18 s; thrown too early, it fades before they come." },
  smoke_void: { pl: "Smoke, który nic nie zasłania, to stracone 300 $.", en: "A smoke that blocks nothing is $300 wasted." },
  flash_blind: { pl: "Oślepienie krótsze niż sekunda nie daje czasu na wejście ani strzał.", en: "A blind under a second leaves no time to enter or shoot." },
  team_flash: { pl: "Oślepiony kolega nie wygra pojedynku, a wróg wie, że wchodzicie.", en: "A blinded teammate loses the duel, and the enemy knows you're coming." },
  flash_no_peek: { pl: "Oślepiony wróg to ok. 2 s przewagi, które właśnie przepadają.", en: "A blinded enemy is about 2 s of advantage, gone if nobody peeks." },
  molotov_no_effect: { pl: "Bez obrażeń i bez wypłoszenia wroga tracisz 400–500 $.", en: "With no damage and nobody flushed out, you lose $400–500." },
  nade_team_damage: { pl: "HP zabrane koledze to łatwiejsza walka dla wroga.", en: "HP you take from a teammate makes the enemy's fight easier." },
  death_with_utility: { pl: "Granaty zabitego gracza przepadają; rzucone wcześniej dałyby info albo przewagę.", en: "A dead player's grenades are gone; thrown earlier they'd have given an advantage." },
  lineup_miss: { pl: "Kilka metrów obok i zostaje szpara, przez którą widzi was wróg.", en: "A few metres off leaves a gap the enemy sees you through." },
  untraded_death: { pl: "Gdy nikt nie może zrobić refraga, twoja śmierć daje wrogowi przewagę za darmo.", en: "When nobody can trade you, your death is a free advantage for them." },
  missed_trade: { pl: "Zabójca stoi w znanym miejscu i często przeładowuje.", en: "The killer is in a known spot and often reloading." },
  entry_death: { pl: "Pierwsza śmierć bez refraga zostawia team w 4v5.", en: "An opening death without a trade leaves your team in a 4v5." },
  lurk_death: { pl: "Śmierć z dala od teamu przed plantem nic nie daje i osłabia wejście.", en: "Dying far from the team before the plant only weakens the entry." },
  early_rotation: { pl: "Rotacja na fejk oddaje twój bombsite bez walki.", en: "Rotating off a fake gives your bombsite away without a fight." },
  postplant_death: { pl: "Po plancie czas gra dla T; zbędna walka daje CT szansę na retake.", en: "After the plant time helps the Ts; a needless fight gives CTs hope." },
  retake_solo: { pl: "T czekają na przygotowanych pozycjach; sam rzadko wygrasz.", en: "The Ts wait in prepared spots; alone you rarely win." },
  bad_force: { pl: "Przegrany force zabiera pieniądze na pełny zakup w następnej rundzie.", en: "A lost force takes the money for next round's full buy." },
  no_drop: { pl: "Kolega bez broni to gracz mniej w pełnym zakupie.", en: "A teammate without a gun is one player short of a full buy." },
  death_with_money: { pl: "Niewydane pieniądze nie pomagają: brakuje granatów, armora albo lepszej broni.", en: "Unspent money doesn't help: you lack grenades, armor or a better gun." },
  predictable_position: { pl: "Po kilku rundach rywale wiedzą, gdzie stoisz, i rzucają tam granaty.", en: "After a few rounds they know your spot and throw grenades there." },
  isolated_aggression: { pl: "Sam na bombsicie zginiesz bez refraga i oddasz go za darmo.", en: "Alone on the site you die untraded and give it away." },
  clutch_decision: { pl: "Liczy się czas i bomba, nie fragi; błąd kosztuje rundę albo broń.", en: "Time and the bomb matter, not frags; a mistake costs the round." },
};

export function shortWhy(type: string, locale: Locale): string {
  const full = findingCopy(type, locale).why;
  if (wordCount(full) <= WHY_MAX_WORDS) return full;
  return SHORT_WHY[type]?.[locale] ?? full;
}
