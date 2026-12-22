# R01 — brief wspólny (faza 0: audyt + makiety, ZERO zmian w kodzie aplikacji)

Czytaj: `docs/ZESPOL.md` §5–§7, `docs/zespol/GUST.md`, `docs/zespol/mapy/KARTA.md`, `DESIGN.md` (skrótowo).
Odbiorca: drużyna i jej trener (subskrypcja), potem pojedynczy gracz. Właściciel nie chce „gadania” na ekranach.

## Co oddajesz
1. `docs/zespol/mapy/R01/audyt-<rzecz>.md` (max 45 linii): co jest, 3–6 najsłabszych miejsc z dowodem (plik:linia, liczba,
   zrzut), co wyciąć/schować, opis wariantów A/B/C (po 2–3 linie: co robi, koszt w kodzie S/M/L, które pliki), rekomendacja i dlaczego.
   Sprawdzaj w kodzie i na żywej aplikacji, nie zgaduj. Błędy funkcjonalne (nie wygląd) wypisz osobno.
2. Trzy makiety: `makiety/<rzecz>-a.html`, `-b.html`, `-c.html`. Warianty muszą różnić się POMYSŁEM (jakie pytanie
   drużyny odpowiadają i jak), nie kolorem. Każda na prawdziwych danych, na 1280×800 i 360×760.
3. Zrzuty: `cd docs/zespol/mapy/R01/makiety && node zrzut.js <rzecz>-a.html <rzecz>-a` → `img/<rzecz>-a-1280.png`, `-360.png`.
   OBEJRZYJ każdy zrzut (Read) i popraw, zanim oddasz: nakładające się etykiety, ucięty tekst, pusta przestrzeń, nieczytelne 360 px.

## Zestaw makiet (nie zmieniaj: kit.css, kit.js, dane.js, zrzut.js są wspólne)
- `kit.css` tokeny + klasy (`panel chip info mono muted ct t`), `kit.js`: `shell()` owija `<main>` w ramę aplikacji,
  `await radar(el,{map,crop,alpha,filter,image})` → `{ctx,W,H,k,P(x,y)}`, `label(ctx,tekst,x,y,{c,f,a})`.
- `dane.js` → `window.D`: prawdziwe demo Mirage, 10 rund, wynik CT 2 : 8 T.
  `players[]` nazwy; `rounds[]{n,winner,reason,buyCT,buyT,plant[]}`; `kills[]{r,t(s),a,v(indeksy),as,vs(strony),ax,ay,vx,vy,w,hs,fk,ap,vp(callout)}`;
  `nades[]{r,t,p,s,type,fx,fy,lx,ly,dmg,fl(oślepieni),from,to(callout)}`; `pos[]=[runda,sekunda,gracz,0=CT|1=T,x,y]` co ~2 s;
  `cells[]{x,y,place,raw,n}` pola calloutów (bok `cell`=128); `throws[]` rzuty z kątami/techniką.
- Szkielet: `<!doctype html><meta charset=utf8><meta name=viewport content="width=device-width"><link rel=stylesheet href=kit.css><style>…</style><main>…</main><script src=dane.js></script><script src=kit.js></script><script>shell();(async()=>{…;document.body.dataset.ready='1'})()</script>`
- Liczby na makiecie licz z `D`. Czego nie ma w danych (np. 12 meczów), oznacz na makiecie małym „przykład” i wypisz w audycie.

## v2 — zmiany po krytyku (obowiązują wszystkich)
- `dane.js` poprawione: `nades[].fx/fy/from` = prawdziwe miejsce RZUTU (wcześniej pozycja gracza w chwili wybuchu), doszły `tt` (s rzutu),
  `clock` (zegar rundy w sekundach do końca, 115 → 0, po odjęciu freeze; też w `kills[]`), `yaw pitch tech`, `rounds[].fe` (koniec freeze, s).
  Czasy pokazuj z `clock` jako 1:26. `kit.js`: kadr Mirage ciaśniejszy [103,155,945,875].
- Mała próba: poniżej progu sama liczba, bez koloru i bez werdyktu. Smoki neutralne (detektor zalicza 40/40, więc nic nie mówi) i poza sumą „działa”.
- Koszty w audycie licz uczciwie (S/M/L z plikami wspólnymi). Lime tylko na jednej rzeczy na ekranie.

## Zasady wyglądu
Mapa jest bohaterem (jak największa, przycięta do treści), jedna krótka linia na blok, reszta pod (i), liczby w `mono`,
kolory tylko z tokenów (CT niebieski, T żółty, błąd czerwony, dobrze zielony; lime = jedna najważniejsza rzecz).
Tekst na mapie min. 11 px na 360 px i bez nakładania. Cele dotyku ≥ 36 px. Nazwy calloutów z danych, bez wymyślania.
**Strefy i nazwy właściciela są nietykalne** (nie proponuj ich zmiany). Usunięcie istniejącej funkcji = tylko propozycja do decyzji właściciela.

## Aplikacja (już działa, nie restartuj, nie zmieniaj danych)
http://localhost:3000, sesja Playwright `storageState: '/tmp/audit/state.json'` (konto admin testowe), prawdziwy mecz
`cmxz35mlf00007dvv4iunir77`. Gotowe zrzuty: `docs/zespol/mapy/R01/img/teraz/`. Playwright: `const {chromium}=require('playwright')`,
`executablePath:'/opt/pw-browsers/chromium'`. Pliki robocze trzymaj w `/tmp/audit/<rzecz>/`.
Nie commituj i nie pushuj (robi to kierownik). Ruszasz tylko swoje pliki z listy wyżej.
