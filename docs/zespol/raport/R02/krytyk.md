# Raport R02: oceny krytyków (próg 4,5)

| Ekran | R01 | v2 | v4 | v5 (ostatnia) |
|---|---|---|---|---|
| Raport meczu | 4,0 | 4,3 | 4,42 | 4,46 |
| Strona meczu | 4,2 | 4,4 | 4,50 | przeszła przy v4 |
| Mechanika | 4,0 | 4,2 | 4,40 | 4,38 |
| Ekonomia | 4,2 | 4,3 | 4,42 | 4,44 |
| Profil gracza | 4,0 | 4,3 | 4,36 | 4,38 |
| Porównanie | 4,0 | 4,3 | 4,40 | 4,46 |

Próg 4,5 przeszła tylko strona meczu. Każdy ekran od v2 oceniał za każdym razem inny krytyk, bez wiedzy o poprzedniej ocenie. Oceny v3 nie zapisaliśmy. Błędy wskazane przy v5 są poprawione w v6, ale v6 nikt już nie ocenił.

## Czego brakuje do 4,5
Układ jest przyjęty na wszystkich ekranach. Punkty zabierały pojedyncze błędy i gęstość na telefonie. Bez zmian zostały:
- **Raport**: nazwy sektorów na mapie są raz po polsku, raz po angielsku (dział Mapy); na telefonie dwa kolory przycisku odtwarzania.
- **Mechanika**: przy dwóch pokazanych miarach wiersze „pokazane wyżej” zajmują na telefonie za dużo miejsca.
- **Ekonomia**: nie wiemy, co gracz kupił, znamy tylko kwoty (dział Parser).
- **Profil**: jeden mecz to za mało na wniosek, więc ekran jest wtedy skromny; na Nuke mapa zajmuje dużo miejsca przez dolny poziom.
- **Porównanie**: „2 wspólne mecze” stoi przy obu graczach; ikona raportu bez podpisu na telefonie.

## v5: błędy, które poprawia v6
- **Raport**: „w 5 przegranych rundach” liczyło rundy, teraz „5 z 6 w przegranych rundach”; „Giniesz sam” mówi, gdy kolega zginął chwilę wcześniej obok; „Najlepszy wynik” nie dla miejsca 3–4 z 10.
- **Mechanika**: broń z niepewną różnicą nie ma paska; limonka tylko przy wyniku wyraźnie lepszym; ułamki przy broniach.
- **Ekonomia**: nagłówek mówi o stronie, na której przegrano pełne zakupy („Full na full po T: 3 z 11”); znacznik ✓ przy każdej rundzie, w której słabszy zakup ograł full.
- **Profil**: wybór mapy pokazuje bilans pojedynków, z którego składa się lista; miejsca słabszej strony mają nazwy; na telefonie podpisy tylko słabszej strony; przy jednym meczu klip stoi wyżej.
- **Porównanie**: przy zerze pewnych różnic dwie liczby zamiast sześciu; naciśnięcie faktu na telefonie przewija do zaznaczonej rundy.

## v2: co zabrało punkty
- **Raport**: klip „Giniesz sam” nie pokazuje, że kolega jest daleko; liczba przy przyczynie bez porównania; „najsłabsze liczby” ze środka stawki; dwie różne rady na jedną sytuację; stan bez błędów prowadzi do upadku po rundzie.
- **Strona meczu**: zdanie pod wynikiem o przegranych; „Drużyna A / B” nic nie mówi; na telefonie wiersze osi bez podpisów; skala przewagi i numery na mapie bez wyjaśnienia.
- **Mechanika**: gdy nic nie odstaje, góra nie daje ani wniosku, ani klipu; wiersz tabeli nie steruje górą; surowe liczby na wierzchu.
- **Ekonomia**: „do poprawy” przy rundach bez błędu; werdykt i paski liczą odwrotnie; brak kwot przy błędach.
- **Profil**: jedna sytuacja jako „kosztuje najwięcej”; pełny czerwony pasek przy 0,04; miejsca z jednym pojedynkiem przed największą grupą.
- **Porównanie**: fakty bez skutku dla rundy; cecha, która jest szumem; główna liczba pokazuje najsłabszą różnicę.

## Poza ekranami tego działu
- Analiza: czy „Giniesz sam” liczy kolegę, który zginął chwilę wcześniej obok; próg 2,8 s; pula „wszyscy gracze” przy granatach na śmierć (43 $ przy środku meczu 340 $).
- UI: `--warning` i `--t-gold` są prawie takie same; `ReplayLink` zawsze podpisany „Replay 2D”.
