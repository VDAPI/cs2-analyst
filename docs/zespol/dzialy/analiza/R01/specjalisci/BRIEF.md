# Brief wspólny: audyt detektorów (dział Analiza, faza 0)

Audyt BEZ zmian w kodzie aplikacji. Repo: /home/user/cs2-analyst (tylko czytaj). Swoje pliki zapisuj wyłącznie w
/home/user/audit/ (skrypty w /home/user/audit/skrypty/<rzecz>-*.ts). Nie commituj, nie pushuj, nie uruchamiaj podagentów.
Przeczytaj: docs/ZESPOL.md §5, docs/zespol/GUST.md, CLAUDE.md (sekcje o detektorach S8–S12, S31), swoje pliki z listy.

## Dane
Lokalna baza `postgresql://cs2analyst:cs2analyst@localhost:5432/cs2analyst` (eksportuj jako DATABASE_URL) ma 6 prawdziwych
dem przepuszczonych przez obecny pipeline: 3 mecze pro (HLTV) i 3 publiczne (FACEIT, ESEA, Premier 13-0).
Widok SQL `mm(id, map, src, pr, rounds, findings)`: src = 'pro' | 'faceit' | 'esea' | 'valve', pr = gracz-rundy.
Suma pr: pro 660, publiczne 639. Tabela `Finding` = wykryte błędy. Baza jest wspólna: tylko SELECT, żadnych zapisów.
/home/user/audit/rates.csv: ile razy na gracza na mecz (24 rundy) każdy typ, pro vs publiczne. pro_to_pub ≥ 1 znaczy, że
detektor częściej „karci” zawodowców niż zwykłych graczy. To sygnał, NIE dowód: tylko 3+3 mecze, różne mapy, pro grają
więcej utility i wolniej. Nie przeceniaj małych próbek (podawaj n).

Obrazek momentu (~1 s, uruchamiaj z katalogu repo):
`npx tsx --tsconfig tsconfig.json docs/zespol/dzialy/analiza/narzedzia/moment.ts <findingId> /home/user/audit/img/<rzecz>-1.png --zoom 2.2 --title "krótki tytuł PL"`
(jest też tryb --match/--round/--tick/--player). Obejrzyj każdy obrazek narzędziem Read. Obrazek nie zna ścian ani
wysokości; na Nuke uważaj na poziomy.

## Co zrobić
1. Policz, co detektor naprawdę zgłasza: rozkład wartości, duplikaty (ten sam gracz, runda, kilka sekund), udział severity high.
2. Oceń ręcznie próbkę losową (stały seed, min. 20 na duży typ, wszystkie gdy jest mniej; pół pro, pół publiczne): z surowych danych
   (RoundTicks, Kill, DamageEvent, GrenadeEvent, ShotEvent) i kilku obrazków. Werdykt: prawdziwy błąd / wątpliwy / fałszywy.
   Kryterium: czy trener drużyny powiedziałby to graczowi, wiedząc tylko to, co gracz mógł wiedzieć (dźwięk, widoczność, info).
   Ocena musi wynikać z przejrzenia przypadku, nie z reguły, którą potem proponujesz. Napisz, jak oceniałeś.
3. Znajdź przyczynę w kodzie (plik:linia, próg).
4. Zaproponuj warianty A/B/C i ZASYMULUJ je na tych danych skryptem (bez zmiany kodu aplikacji): ile zostaje na gracza na mecz
   u pro i publicznych oraz ile prawdziwych błędów z próbki przeżywa. Wariant, którego nie da się policzyć: null i powód.
5. Zarekomenduj jeden. Usunięcie typu to decyzja właściciela, więc może być wariantem, ale nazwij je wprost.

Skrypty mają się kończyć w około minutę. Nie wymyślaj liczb: każda musi pochodzić z uruchomionego skryptu lub SQL.
Jeśli coś okazało się w porządku, napisz to. Gdy znajdziesz zwykły błąd w kodzie, opisz go osobno w `bledy`.

## Oddaj: /home/user/audit/<rzecz>.json (poprawny JSON, teksty po polsku, krótkie, bez lania wody)
{
 "id": "analiza.<rzecz>", "tytul": "≤ 45 znaków", "teza": "≤ 100 znaków, jedno zdanie z najważniejszą liczbą",
 "typy": [{"typ":"noise","nazwa":"PL","pub":33.0,"pro":42.4,"n_proba":20,"prawdziwe":0,"watpliwe":0,"falszywe":0}],
 "przyczyny": [{"tekst":"≤ 100 znaków","gdzie":"plik:linia"}],            // max 3
 "warianty": [{"k":"A","nazwa":"≤ 30 znaków","opis":"≤ 110 znaków","pub":0.0,"pro":0.0,"zostaje_prawdziwych":"7/8"}],
 "rekomendacja": "B", "dlaczego": "≤ 120 znaków",
 "przyklady": [{"findingId":"…","werdykt":"falszywy|prawdziwy","podpis":"≤ 70 znaków","czemu":"≤ 110 znaków"}],   // 1 fałszywy + 1 prawdziwy, obrazki w img/<rzecz>-1.png i -2.png
 "bledy": [{"opis":"…","gdzie":"plik:linia"}],
 "metoda": "jak oceniano próbkę, 1–3 zdania", "ograniczenia": "1–2 zdania"
}
Obok /home/user/audit/<rzecz>.md: pełna próbka (findingId, werdykt, powód w jednej linii) i liczby z symulacji.
W odpowiedzi końcowej: 5 linii podsumowania + czego nie jesteś pewien.
