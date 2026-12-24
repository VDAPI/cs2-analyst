/** The "Śmierci" panel of the report (deaths-panel.tsx): patterns, map, list. */
export const smierci = {
  title: "Śmierci",
  none: "Bez śmierci w tym meczu.",
  open: "Otwórz klip śmierci: runda {round}, {time}, {name}",
  map: "Miejsca śmierci",
  side: "Tylko śmierci po stronie {side}: {n}",
  info: "Wzorzec pokazujemy tylko wtedy, gdy wyraźnie odstaje: od pozostałych rywali albo miejsc, albo od innych graczy tego meczu. Czerwony numer rundy to śmierć po błędzie.",
  patterns: "Co łączy te śmierci",
  /** Under the name on a tile; the number next to it says how many deaths. */
  pattern: {
    killerRest: "zabija cię, inni po {n}",
    killerOnly: "zabija cię",
    place: "miejsce: {name}",
    placeNext: "potem {n}× {name}",
    placeOnly: "najczęściej tutaj",
    first: "pierwsza w rundzie",
    firstRest: "inni średnio {n}",
    untraded: "bez odegrania",
    smoke: "przez smoke",
    wall: "przez ścianę",
    shareRest: "{own}%, inni gracze {others}%",
    mistake: "po błędzie",
    mistakeTop: "{n}× {name}",
  },
  /** Players alive after the death, "zostało 3v4". */
  left: "zostało {score}",
  /** Killed by no one: own grenade, a fall, the bomb. */
  alone: "bez rywala",
  weapon: { he: "HE", fire: "Molotov", knife: "nóż", taser: "Zeus", bomb: "bomba", world: "poza walką" },
  all: "Wszystkie",
  showAll: "Pokaż wszystkie",
  showLess: "Pokaż mniej",
  watch: "Obejrzyj",
} as const;
