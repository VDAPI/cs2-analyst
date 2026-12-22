"""Buduje karty.json rundy R01 działu Analiza. python3 karty.py"""
import json
from pathlib import Path
D = "Silnik analizy"
def k(id, tytul, autor, opis, obrazy, sekcje, gdzie):
    return dict(id="analiza." + id, dzial=D, tytul=tytul, autor=autor, etap="Koncepcja", wersja="v1", opis=opis, gdzie=gdzie, obrazy=[f"img/{o}.jpg" for o in obrazy],
                sekcje=[dict(tytul=t, punkty=p) for t, p in sekcje])
SPR = "Reguły dobrano na tej samej próbie, na której je zmierzono, więc wynik jest zawyżony. Przed wdrożeniem sprawdzę je na nowych demach."
karty = [
 k("wiarygodnosc", "Które błędy ukryć od razu", "kierownik działu",
   "W sześciu typach błędów nie znalazłem ani jednego prawdziwego. Polecam A: ukryć je teraz, a resztę naprawić według następnych kart.",
   ["ranking-okladka", "ranking"], [
    ("Czym różnią się A, B i C", ["A: sześć typów znika z raportu, ale kod zostaje. Typ wraca z nową regułą, gdy na nowych demach trafi częściej, niż się pomyli.", "B: nic nie ukrywamy, tylko poprawiamy reguły. Do tego czasu gracz dalej widzi fałszywe alarmy.", "C: usuwamy te typy na stałe, razem z kodem."]),
    ("Co się zmieni po wszystkich kartach", ["Zwykły gracz dostaje dziś ok. 95 zgłoszeń na mecz (24 rundy), a pro 113. Po poleconych wariantach zostaje 11–12 u obu.", "Liczba błędów na mecz nadal nie powie, kto gra lepiej. Ma pokazywać momenty warte obejrzenia.", "Razem znika 15 z 33 typów: te sześć oraz bieg, skok, wolna reakcja, overflick, HE bez efektu, flash bez wejścia, smoke za wcześnie, śmierć z kasą i zły force.", "Przycisk „Ćwicz lineup” był tylko przy błędach smoke'a, molotova i lineupu, więc też zniknie. Trener lineupów zostaje w menu.", "Te same metryki znikną też z Postępów, wyzwań znajomych, Mechaniki i porównania z pro w Twojej roli. To pliki innych działów, więc uzgodnię to z nimi przed zmianą."]),
    ("Jak to sprawdziłem", ["6 dem: 3 mecze pro, FACEIT, ESEA i Premier. Z 5629 zgłoszeń 724 oceniono pojedynczo, po podobnej liczbie na typ. Zwykły gracz widzi więcej fałszywych, ok. 70%, bo najczęstszy jest bieg.", "Drugi agent ocenił 58 przypadków w ciemno: 38 tak samo, 2 odwrotnie, a 18 różniło się o „wątpliwy”.", "Oceniali agenci, nie trener. Z dema nie widać ścian ani rozmów na głosie.", "W meczu Premier (13:0) część graczy była AFK i padały nienormalne strzały. Z norm go wyjąłem, w pozostałych próbach został."])],
   "/report/<mecz>"),
 k("dzwiek", "Dźwięk: bieg i skok przy wrogu", "analiza.dzwiek",
   "Gracz dostaje 39 takich błędów na mecz, prawie same fałszywe. Polecam D: ukryć oba typy, aż ostrzejsza reguła C sprawdzi się na nowych demach. Dziś C trafia 6 razy, a myli się 7.",
   ["dzwiek-okladka", "dzwiek-warianty", "dzwiek-1", "dzwiek-2"], [
    ("Czym różnią się A, B, C i D", ["A: tylko poprawna prędkość.", "B: błąd, gdy drużyna wiedziała o wrogu, on nie widział gracza, nikt obok nie walczył i to nie był retake. Najwyżej jeden na rundę.", "C: jak B, ale tylko gdy gracz biegł z nożem, granatem lub bombą w ręku i trafił go wróg, który go słyszał.", "D: bieg i skok znikają z raportu, kod zostaje."]),
    ("Dlaczego tak jest", ["Prędkość z dema jest zapisana 4 razy za duża, więc chodzenie na Shift liczy się jako bieg, a schody jako skok. Poprawka jest na karcie działu Parser.", "Aplikacja karze każde trafienie do 4 s po biegu, także od granatu i od wroga, który niczego nie słyszał.", "Połowa biegów zaczyna się mniej niż 3 s po poprzednim, więc jedna sytuacja daje kilka błędów."]),
    ("Ograniczenia", ["W C zostaje 15 zgłoszeń w 6 meczach: 6 prawdziwych, 2 wątpliwe i 7 fałszywych. Wszystkie prawdziwe są z jednego meczu, dlatego nie polecam C od razu.", "Na 20 losowych biegach z B: 2 prawdziwe, 6 wątpliwych i 12 fałszywych."])],
   "/report/<mecz>, /mechanics/<mecz>"),
 k("strzelanie", "Strzelanie: ruch, hamowanie, skok, spray", "analiza.strzelanie",
   "Trafienia z M4A1-S i USP-S prawie się nie liczą, a schody udają skok. Polecam B dla nowych meczów i C dla starych: błąd tylko wtedy, gdy ruch naprawdę zepsuł celność i pierwsza kula spudłowała.",
   ["strzelanie-okladka", "strzelanie-warianty", "strzelanie-1", "strzelanie-2"], [
    ("Dlaczego tak jest", ["Gra zapisuje trafienia z M4A1-S jako „m4a1”. Aplikacja widzi 1,3% trafionych kul zamiast 18,1%, a w USP-S 4,7% zamiast 20,6%. To błąd do naprawy w każdym wariancie.", "31 z 52 zgłoszonych sprayów to kule lecące już po śmierci wroga.", "Każda kula w skoku to osobny błąd, a „skokiem” bywają schody."]),
    ("Czym różnią się A, B i C", ["Każdy wariant: jeden błąd na serię, a spray liczy się tylko do śmierci wroga.", "A: poza tym tylko poprawne dane.", "B: bierze niecelność każdej kuli prosto z dema. Parser musi ją zapisywać, więc działa na nowych meczach.", "C: progi na broń i dystans zamiast danych z gry. Działa na wszystkich meczach, ale gubi 5 z 16 prawdziwych błędów, a B gubi 2.", "Koszt B: na starych meczach i tak trzeba użyć C, więc będą dwie reguły. Samo C jest prostsze i ma 0 fałszywych zamiast 2."]),
    ("Ograniczenia", [SPR, "Przy ocenie próby patrzono na tę samą niecelność, której używa B.", "8 z 63 fałszywych pochodzi z nienormalnego meczu Premier."])],
   "/report/<mecz>, /mechanics/<mecz>"),
 k("aim", "Celowanie i pojedynki", "analiza.aim",
   "„Suchy peek” dostaje też gracz, który stał i trzymał kąt. Polecam C: błąd tylko wtedy, gdy to on wyszedł na trzymającego i nikt go nie odegrał. „Wolna reakcja” i „overflick” znikają z raportu, kod zostaje.",
   ["aim-okladka", "aim-warianty", "aim-1", "aim-2"], [
    ("Dlaczego tak jest", ["W 106 z 217 suchych peeków więcej drogi przeszedł wróg.", "Każdy suchy peek ma najwyższą wagę.", "Demo odświeża widoczność co 0,5 s, a próg wolnej reakcji to 0,45 s. Czasu reakcji nie da się więc rzetelnie zmierzyć.", "Overflick był fałszywy w 14 z 18 przypadków, a jego metryka w raporcie jest zawsze pusta."]),
    ("Czym różnią się A, B i C", ["A: tylko poprawne dane.", "B: do tego ostrzejsze reguły. Zły celownik: tylko przegrany pojedynek ze znanym wrogiem albo po własnym wyjściu, bez innej walki w 2 s i bez innego wroga pod celownikiem. Przeładowanie: trafiony lub zabity w 2,5 s, a w magazynku było co najmniej 30%.", "W B i C suchy peek ma średnią wagę, a wysoką tylko przy przewadze liczebnej.", "C: jak B, ale bez „wolnej reakcji” i „overflicku”. W B dały razem 5 zgłoszeń w 6 meczach: 4 prawdziwe i 1 fałszywe. Przeładowanie zostaje: 3 zgłoszenia w 6 meczach, żadnego fałszywego, jedno drugi agent uznał za wątpliwe.", "W C metryka „Przegrane suche peeki” liczy się tą samą nową regułą, żeby fałszywy alarm nie wrócił jako procent."]),
    ("Ograniczenia", ["Reguły dobrano na tej samej próbie, więc wynik 15 / 1 jest zawyżony. Na 22 nowych momentach (prawdziwe / wątpliwe / fałszywe): suchy peek 6/6/0, zły celownik 5/4/1.", "„Czas do obrażeń” liczy się od tej samej niepewnej widoczności co reakcja, więc w C pokażemy go bez oceny. Błąd celownika jest z tego samego powodu zaniżony.", "Tylko w 1 z 3 meczów pro demo ma zdarzenia przeładowania.", "Przeładowania nie sprawdzono na nowych momentach."])],
   "/report/<mecz>, /mechanics/<mecz>"),
 k("utility", "Granaty", "analiza.utility",
   "Molotov, przed którym cofnęło się trzech wrogów, dostaje „bez efektu”. Polecam C: błędem zostają flash w swoich, śmierć z granatami i granat raniący swoich. Obrażenia z HE i molotova zostają jako liczby.",
   ["utility-okladka", "utility-warianty", "utility-1", "utility-2"], [
    ("Dlaczego tak jest", ["„Bez efektu” znaczy zero obrażeń. Blokada przejścia się nie liczy.", "Flash w swoich liczy się od 1 s, bez sprawdzenia, ilu wrogów oślepił.", "Jeden granat potrafi dać dwa błędy."]),
    ("Czym różnią się A, B i C", ["A: znikają błędy o niskiej wadze i podwójne.", "B: jak C, a do tego flash bez wejścia, smoke, lineup i nawyk pustych HE i molotovów. Bez typów ukrytych na pierwszej karcie daje to w próbie 3 prawdziwe błędy więcej i 3 fałszywe więcej.", "C: zostają trzy typy. Flash w swoich liczy się od 2 s, gdy wrogowie byli ślepi krócej, albo od 1,5 s, gdy ktoś trafił oślepionego kolegę. Śmierć z granatami liczy się od 3 granatów w ekwipunku albo od 2, gdy gracz nic nie rzucił. Granat raniący swoich liczy się, dopóki żyje choć jeden wróg."]),
    ("Ograniczenia", ["Nowe przypadki (prawdziwe / wątpliwe / fałszywe): flash w swoich 7/3/0, śmierć z granatami 6/5/1.", "Flash bez wejścia z wariantu B na nowych przypadkach wypadł słabo: 3/7/2.", "Reguły dobrano na tej samej próbie, więc wynik 21 / 1 jest zawyżony. Granat raniący swoich to tylko 5 zgłoszeń w 6 meczach.", "C gubi 9 z 30 prawdziwych błędów z próby, głównie flashe bez wejścia i HE."])],
   "/report/<mecz>, /grenades/<mecz>"),
 k("taktyka", "Taktyka i trade'y", "analiza.taktyka",
   "„Brak trade'u” dostaje kolega zza ściany. Polecam B: liczy drogę po mapie i pomija tych, którzy nie mogli pomóc (ślepy, w walce, z resztką HP).",
   ["taktyka-okladka", "taktyka-warianty", "taktyka-1", "taktyka-2"], [
    ("Dlaczego tak jest", ["Odległość jest mierzona w linii prostej. W 148 z 279 braków trade'u droga do zabójcy miała ponad 1000 u.", "55 śmierci dało dwa sprzeczne błędy: ofiara „nikt nie mógł odegrać”, a kolega „nie odegrałeś”.", "Trener w slocie gracza liczy się jako żywy zawodnik."]),
    ("Czym różnią się A, B i C", ["A: pomija ślepych, trafianych, strzelających i z resztką HP, ale mierzy w linii prostej.", "B: jak A, tylko z drogą po mapie. W próbie zostają 3 fałszywe zamiast 6, a braków trade'u jest trzy razy mniej. Trzeba za to policzyć mapę dróg.", "C: same ostrzejsze progi. Zostaje 45 z 89 fałszywych."]),
    ("Clutche, rotacje i entry", ["Clutch: zostają 2 z 3 prawdziwych i 0 z 14 fałszywych. Rotacja, samotny retake i ta sama pozycja znikają według pierwszej karty, liczby na obrazku już to uwzględniają.", "Entry bez trade'u dalej jest błędem. Bierna gra na izolowanym bombsicie nie jest i B usuwa 15 takich pomyłek."]),
    ("Ograniczenia", ["Nowe przypadki w B (prawdziwe / wątpliwe / fałszywe): brak trade'u 4/8/4, śmierć bez trade'u 6/9/1. Innych typów nie sprawdzono na nowych.", "Brak trade'u jest na granicy: w obu próbach razem 7 prawdziwych, 10 wątpliwych i 4 fałszywe.", "Droga powstaje z ruchu graczy, więc nadal nie wiemy, czy kolega widział zabójcę."])],
   "/report/<mecz>, /matches/<mecz>/team"),
 k("normy", "Porównanie „Ty vs pro”", "analiza.role",
   "Gracz pro wypada w tej tabeli tak samo „słabo” jak zwykły gracz. Polecam C: pokazać zmierzoną medianę pro bez oceny, aż zbierze się co najmniej 8 meczów pro i 8 zwykłych.",
   ["normy-okladka", "normy"], [
    ("Czym różnią się A, B i C", ["A: tylko poprawna prędkość. Pro dalej ma 8,6 oceny „gorzej niż pro” na mecz.", "B: do tego wzorce zmierzone na 3 meczach pro zamiast szacunków. Pro ma 5,5, a gracz 5,4.", "C: tabela zostaje, znika tylko ocena „lepiej” albo „gorzej”. Przy medianie widać, z ilu meczów pochodzi. Biegi, skoki, reakcja, overflick, smoke, ta sama pozycja i zły force znikają z tabeli razem ze swoimi błędami."]),
    ("Dlaczego tak jest", ["Wzorce pro to szacunki. Zmierzona mediana mija się z nimi w 18 z 25 metryk, a po poprawce prędkości w 16.", "Dziś jedno demo pro wystarcza, by podmienić cały wzorzec."]),
    ("Ograniczenia", ["Tylko 3 mecze pro i 2 zwykłe, na różnych mapach. Mecz Premier pominięto, bo część graczy była AFK.", "Osiem meczów to minimum. Potem ocena wraca tylko przy metrykach, które naprawdę odróżniają pro od gracza. Dziś nie robi tego istotnie żadna.", "Brakuje 5 meczów pro i 6 zwykłych. Zwykłe dojdą z uploadów, a dema pro ktoś musi wgrać w panelu admina.", "Celność, spray i headshoty trzeba zmierzyć jeszcze raz po naprawie M4A1-S i USP-S."])],
   "/report/<mecz>, /pro"),
 k("role", "Role graczy", "analiza.role",
   "Aplikacja trafiła 4 z 8 znanych ról pro i ani razu nie wykryła lurka. Polecam B: nowe reguły dla AWP, entry, lurka i anchora.",
   ["role-okladka", "role-tabela", "role-1", "role-2"], [
    ("Czym różnią się A, B i C", ["A: bez zmian.", "B: AWP to gracz z AWP w ręku w co najmniej 40% rund strony albo z największą liczbą fragów z AWP, jak dziś. Entry ma najwięcej pojedynków otwierających, w co najmniej 25% rund T. Lurk gra co najmniej 1,8 raza dalej od drużyny niż reszta i od 450 u. Anchor trzyma jedną strefę w 70% rund.", "C: ukryć role, dopóki nie sprawdzimy ich na nowych meczach pro."]),
    ("Dlaczego tak jest", ["Próg lurka to 1200 u, a największa zmierzona wartość po stronie T to 835 u.", "58 ze 127 „pierwszych kontaktów” rundy to obrażenia od granatów, więc entry trafia do złej osoby."]),
    ("Ograniczenia", ["B trafia 8 z 8, ale reguły dobrano na tych samych graczach.", "Z samymi danymi meczu dzisiejsza rola zgadza się w 49 z 60 przypadków u pro i 31 z 40 u zwykłych graczy. To górna granica.", "Strefy A i B nie działają na Nuke.", "Znane role są z wiedzy agenta. Popraw mnie, jeśli któraś się nie zgadza."])],
   "/report/<mecz>"),
 k("ekonomia", "Ekonomia: force i kasa", "analiza.role",
   "Jeden zakup drużyny daje nawet pięciu graczom ten sam błąd, zwykle fałszywy. Polecam C: ukryć „zły force” i „śmierć z kasą”, aż nowe reguły sprawdzą się na kolejnych demach.",
   ["ekonomia-okladka", "ekonomia-tabela"], [
    ("Czym różnią się A, B i C", ["A: reguły bez zmian, tylko poprawne dane.", "B: ostrzejsze reguły od razu. Zły force zostawia 5 z 5 prawdziwych i 0 z 29 fałszywych, śmierć z kasą 12 z 19 i 2 z 42.", "C: oba typy znikają, a z nimi metryka złego force'a. Kod zostaje, ekran ekonomii się nie zmienia. Typ wróci, gdy reguła z B trafi w co najmniej 5 różnych decyzjach z co najmniej 3 meczów. Zły force wróci jako jeden błąd na drużynę."]),
    ("Dlaczego nie B od razu", ["Pięć prawdziwych force'ów to jedna decyzja jednej drużyny. U zwykłych graczy reguła nie znalazła nic.", "Wszystkie 19 prawdziwych śmierci z kasą jest z meczu z graczami AFK. W pięciu normalnych meczach było 0 prawdziwych, 4 wątpliwe i 35 fałszywych."]),
    ("Do naprawy w każdym wariancie", ["Zakup jest czytany na końcu freeze time, a kupować można dalej. Po naprawie progi trzeba zmierzyć od nowa.", "Trener w slocie gracza ma 0 $ i zaniża średnią drużyny. Przez to powstał też jedyny, fałszywy „brak dropu”.", "Runda cofnięta na Nuke liczy się jak prawdziwa i dała 4 fałszywe zgłoszenia. Naprawa jest na karcie działu Parser."])],
   "/report/<mecz>"),
]
ODPADA = {"analiza.role"}  # krytyk 3,2 po dwóch poprawkach: wraca w R02 z nowymi demami
r = dict(id="analiza-R01", tytul="Analiza: audyt", obszar="analiza", data="2026-12-22",
         opis="Wykrywane błędy sprawdzone na 6 prawdziwych demach. Zielone = prawdziwe, czerwone = fałszywe alarmy. Suwak ocenia polecany wariant; inną literę wpisz w notatce.", karty=[c for c in karty if c['id'] not in ODPADA])
Path(__file__).with_name("karty.json").write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(karty))
