# Dział: Trener i rozwój (`trener`)

Wątek (kierownik): „Dział Trener: porady i trening” · start 2026-12-15 · stan: zbudowane (runda R01), czeka na oceny właściciela

## Cel
Gracz i trener drużyny w 5 sekund widzą: co poprawić w tym tygodniu, co zrobić dziś i czy to działa.

## Stan obecny (audyt 2026-12-22, konto testowe, 12 meczów)
| Ekran | Słowa | Wysokość 1280 px | Wysokość 360 px |
|---|---|---|---|
| /coach | 707 | 3,4 ekranu | 6,5 ekranu |
| /pro | 602 | 3,5 | 5,1 |
| /progress | 487 | 2,8 | 5,1 |
| /play-like-pro | 478 | 2,5 | 3,4 |
| /u/<slug> | 324 | 2,1 | 4,0 |
| /friends | 244 | 1,3 | 2,0 |
| /training | 240 | 1,2 | 2,0 |

## Rzeczy
| Id | Zakres | Pliki |
|---|---|---|
| `trener.plan` | jeden ekran „Trening” zamiast trzech | `(dashboard)/{coach,training,progress}/`, `src/lib/training/` |
| `trener.ai` | karta porady (w Treningu i w raporcie) | `src/lib/coach/` |
| `trener.postep` | trendy, cele, odznaki | `src/lib/progress/` |
| `trener.pro` | „Graj jak pro” i normy pro | `(dashboard)/{pro,play-like-pro}/` |
| `trener.znajomi` | ranking i wyzwania | `src/lib/friends/`, `(dashboard)/friends/` |
| `trener.profil` | profil publiczny | `src/app/u/[slug]/` |
| krytyk | rubryka `ZESPOL.md` §5, średnia ≥ 4 i nic < 3 | tylko czyta |

Brief rundy, kit makiet i zrzuty: `R00/`.
