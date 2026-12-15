# Dział Konto: logowanie i subskrypcja — stan

Wątek otwarty 2026-12-15 18:53 PL, 7 minut przed twardym końcem 19:00. Zrobiona tylko inwentaryzacja, bez audytu i bez zmian w kodzie.

## Specjaliści (z PODZIAL.md, po jednej rzeczy) + krytyk
| Specjalista | Pliki | Linie |
|---|---|---|
| `konto.rejestracja` logowanie, rejestracja, Steam | `src/app/{login,register}/`, `src/components/auth/` | ~100 + komponenty |
| `konto.onboarding` pierwsze kroki, /demo | `src/lib/onboarding/`, `src/app/demo/` | 29 + 177 |
| `konto.upload` upload, biblioteka, kolejka, limity | `src/app/upload/`, `(dashboard)/{library,queue}/`, `src/lib/limits.ts` | 700 + 671 + 156 |
| `konto.cennik` cennik i plany Pro/Team | `src/app/pricing/`, `src/lib/billing/prices.ts` | 103 + |
| `konto.platnosci` Stripe (TYLKO tryb testowy) | `src/lib/billing/`, `(dashboard)/billing/` | 874 + 239 |
| `konto.ustawienia` ustawienia, prywatność, RODO | `(dashboard)/settings/`, `src/lib/account/` | 1502 + 288 |
| `konto.admin` panel admina | `(dashboard)/admin/`, `src/lib/admin/` | 717 + 499 |
| `konto.powiadomienia` powiadomienia i PWA | `src/lib/notifications/`, `public/sw.js` | — |
| `src/lib/security/` | tylko przez dyrektora tech (wspólne, test:security) | 377 |

## Pierwsze obserwacje (do sprawdzenia w audycie)
- Ustawienia mają 1502 linie w 6 plikach: największy kandydat do cięcia tekstu i uproszczenia.
- Upload (700 linii) to wejście dla drużyn: przy planie Team musi współgrać z folderami działu Drużyna (`druzyna.foldery`).
- /pricing ma 103 linie: cennik pod subskrypcję drużyn jest prawdopodobnie za ubogi.

## Następne kroki (gdy właściciel wznowi, nic nie startuje samo)
1. Zrzuty desktop + 360 px: /login, /register, /pricing, /billing, /settings, /upload, /library, /queue, /admin, /demo.
2. Audyt bez zmian w kodzie, karty A/B/C z rekomendacją → krytyk (średnia ≥ 4/5) → strona ocen (slug 89aabfcd-…, dopisywać karty).
3. Pierwsze pytanie do właściciela: co ma dawać plan Team (miejsca, foldery, wspólny replay) i czy jest darmowy limit dla drużyn.
