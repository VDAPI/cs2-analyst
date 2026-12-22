# Role, normy pro i ekonomia

„Gorzej niż pro” dostaje sam pro w 8,9 z 22 metryk, zwykły gracz w 8,8: tabela nie odróżnia.

## Normy: wzorzec vs 3 mecze pro

Średnia liczba metryk z oceną „gorzej niż pro” na gracza na mecz (z ok. 22; publiczne = FACEIT + ESEA, bez meczu 13:0). „Zostaje prawdziwych” = metryki, w których pro wypada lepiej (AUC ≥ 0,55), z 25 zmierzonych; po wyborze bez ocenianego meczu stabilne są tylko 2 (trafienia w głowę, mołotow).

AUC > 0,5 = pro lepsi. „Po” = po podzieleniu prędkości klatek przez 4.

| metryka | wzorzec p50 | n pro | pro dziś | odch. % | pro po | n pub | pub po | AUC dziś | AUC po | p po |
|---|---|---|---|---|---|---|---|---|---|---|
| moving_first | 12 | 30 | 41 | 242 | 41 | 20 | 35.5 | 0.42 | 0.42 | 0.349 |
| strafe | 55 | 30 | 13 | -76 | 49 | 20 | 53 | 0.63 | 0.5 | 0.986 |
| first_bullet | 48 | 30 | 33 | -31 | 33 | 20 | 36 | 0.5 | 0.5 | 0.981 |
| hs | 24 | 30 | 23.5 | -2 | 23.5 | 20 | 18.5 | 0.6 | 0.6 | 0.261 |
| crosshair | 7 | 30 | 2.3 | -67 | 2.3 | 20 | 2.5 | 0.57 | 0.57 | 0.408 |
| reaction | 160 | 19 | 188 | 18 | 188 | 17 | 188 | 0.52 | 0.52 | 0.815 |
| ttd | 550 | 29 | 203 | -63 | 203 | 20 | 246 | 0.63 | 0.63 | 0.138 |
| spray | 30 | 30 | 23.5 | -22 | 23.5 | 20 | 23.5 | 0.45 | 0.45 | 0.584 |
| preaim | 42 | 29 | 77 | 83 | 77 | 20 | 72.5 | 0.54 | 0.54 | 0.651 |
| overflick | 25 | 0 | – | – | – | 0 | – | – | – | – |
| dry_peek | 42 | 30 | 36 | -14 | 33 | 19 | 36 | 0.46 | 0.51 | 0.885 |
| noise | 7 | 30 | 65 | 829 | 28.5 | 20 | 33.85 | 0.27 | 0.6 | 0.233 |
| jump | 3 | 30 | 12 | 300 | 3.8 | 20 | 3.15 | 0.21 | 0.38 | 0.17 |
| reload | 3 | 10 | 0 | -100 | 0 | 20 | 0.8 | 0.57 | 0.57 | 0.511 |
| traded_deaths | 20 | 30 | 13 | -35 | 13 | 20 | 13 | 0.51 | 0.51 | 0.873 |
| trades | 38 | 25 | 10 | -74 | 10 | 18 | 18.5 | 0.31 | 0.31 | 0.032 |
| opening | 50 | 16 | 57 | 14 | 57 | 11 | 50 | 0.53 | 0.53 | 0.796 |
| same_spot | 60 | 30 | 42 | -30 | 42 | 21 | 30 | 0.32 | 0.32 | 0.036 |
| bad_force | 0 | 30 | 1 | – | 1 | 21 | 0 | 0.43 | 0.43 | 0.363 |
| flash_blind | 1.5 | 27 | 2.2 | 47 | 2.2 | 19 | 1.8 | 0.52 | 0.52 | 0.841 |
| team_flash | 0.3 | 27 | 1.4 | 367 | 1.4 | 19 | 1.3 | 0.44 | 0.44 | 0.488 |
| flash_follow | 70 | 16 | 31.5 | -55 | 31.5 | 10 | 26.5 | 0.49 | 0.49 | 0.97 |
| smoke_wasted | 10 | 30 | 0 | -100 | 0 | 20 | 7 | 0.58 | 0.58 | 0.302 |
| he_damage | 13 | 23 | 7 | -46 | 7 | 17 | 6 | 0.5 | 0.5 | 0.986 |
| molotov_damage | 7 | 27 | 1 | -86 | 1 | 19 | 1 | 0.63 | 0.63 | 0.116 |
| unused_utility | 210 | 30 | 218.5 | 4 | 218.5 | 20 | 244 | 0.57 | 0.57 | 0.423 |

Oceny „gorzej niż pro” na gracza na mecz (z ok. 22 metryk):

| wariant | publiczne | pro |
|---|---|---|
| dziś | 8.8 | 8.9 |
| A: prędkość /4, wzorce bez zmian | 8.5 | 8.6 |
| B: prędkość /4, normy zmierzone (pro oceniany bez własnego meczu) | 5.4 | 5.5 |
| B + tylko 8 metryk z AUC ≥ 0,55, wybrane na tych samych danych | 2.7 | 1.8 |
| to samo, metryki wybrane bez ocenianego meczu | 1.9 | 2.7 |
| C: bez oceny do czasu min. 8 + 8 meczów | 0 | 0 |

Wiersz przedostatni pokazuje, że wybór „dobrych” metryk na 3 meczach nie działa na nowym meczu, dlatego nie jest wariantem.
C ukrywa ocenę „lepiej/gorzej”, nie tabelę; to decyzja właściciela.

## Role

Zgodność z danymi: {"pro": "49/60", "pro_T": "26/30", "pro_CT": "23/30", "publiczne": "31/40"}. „Support” jest rolą domyślną i nie był osobno sprawdzany, więc to górna granica.
Znane role: 4/8 (ZywOo, Jame, s1zzi, mezii dobrze; meyern ×2, ropz, flameZ źle). Reszta: nie wiem.

| mecz | strona | gracz | rola dziś | zgodna | rola po regule próbnej | AWP w ręku | otwarcia | odl. (× mediana reszty) | jedna strefa |
|---|---|---|---|---|---|---|---|---|---|
| esea dust2 | T | 1umar | awp | tak | awp | 5/12 | 4 | 307 (×0.7) | 8% |
| esea dust2 | T | -jason | support | tak | support | 1/12 | 1 | 480 (×1.4) | 27% |
| esea dust2 | T | sacrificeee | support | tak | support | 0/12 | 0 | 506 (×1.5) | 42% |
| esea dust2 | T | intrraa | entry | tak | entry | 1/12 | 5 | 277 (×0.7) | 9% |
| esea dust2 | T | learsi | support | tak | support | 2/12 | 2 | 357 (×0.9) | 17% |
| esea dust2 | T | jared | support | NIE | lurk | 0/7 | 0 | 713 (×3.4) | 17% |
| esea dust2 | T | Crisp | support | tak | support | 1/7 | 2 | 608 (×2.9) | 0% |
| esea dust2 | T | mdsz | support | tak | entry | 0/7 | 3 | 159 (×0.4) | 71% |
| esea dust2 | T | REKMEISTERxD | support | tak | support | 0/7 | 0 | 187 (×0.4) | 50% |
| esea dust2 | T | Dropcs | entry | NIE | support | 0/7 | 2 | 231 (×0.6) | 80% |
| esea dust2 | CT | 1umar | awp | tak | awp | 5/7 | 2 | 782 (×1.4) | 29% |
| esea dust2 | CT | -jason | anchor | NIE | rotator | 0/7 | 2 | 591 (×1.0) | 57% |
| esea dust2 | CT | sacrificeee | anchor | tak | anchor | 1/7 | 0 | 507 (×0.8) | 86% |
| esea dust2 | CT | intrraa | anchor | NIE | rotator | 0/7 | 2 | 441 (×0.7) | 50% |
| esea dust2 | CT | learsi | anchor | tak | anchor | 0/7 | 1 | 736 (×1.3) | 71% |
| esea dust2 | CT | jared | anchor | tak | anchor | 0/12 | 0 | 849 (×2.3) | 82% |
| esea dust2 | CT | Crisp | awp | tak | awp | 6/12 | 3 | 309 (×0.7) | 67% |
| esea dust2 | CT | mdsz | support | tak | support | 0/12 | 7 | 295 (×0.6) | 45% |
| esea dust2 | CT | REKMEISTERxD | rotator | tak | rotator | 0/12 | 1 | 418 (×1.0) | 50% |
| esea dust2 | CT | Dropcs | mid | tak | anchor | 0/12 | 1 | 502 (×1.4) | 75% |
| faceit mirage | T | Aposthrophe- | support | tak | support | 3/15 | 2 | 200 (×1.1) | 33% |
| faceit mirage | T | daMAGE_RYU | support | tak | support | 1/15 | 1 | 169 (×0.9) | 54% |
| faceit mirage | T | Zoob1119 | support | tak | support | 4/15 | 4 | 181 (×0.9) | 45% |
| faceit mirage | T | babaya0310 | support | tak | support | 0/15 | 3 | 191 (×1.0) | 58% |
| faceit mirage | T | laiq__ | entry | tak | entry | 0/15 | 5 | 230 (×1.2) | 45% |
| faceit mirage | T | siroitora777 | support | tak | support | 0/15 | 3 | 421 (×1.1) | 38% |
| faceit mirage | T | entozs | support | NIE | awp | 7/15 | 3 | 322 (×0.8) | 43% |
| faceit mirage | T | cntoz | support | tak | support | 0/15 | 0 | 402 (×1.0) | 46% |
| faceit mirage | T | kzri | entry | NIE | support | 3/15 | 4 | 385 (×0.9) | 25% |
| faceit mirage | T | oh-_- | awp | tak | entry | 6/15 | 5 | 464 (×1.2) | 33% |
| faceit mirage | CT | Aposthrophe- | rotator | tak | rotator | 4/15 | 7 | 398 (×0.7) | 38% |
| faceit mirage | CT | daMAGE_RYU | anchor | NIE | rotator | 0/15 | 1 | 409 (×0.7) | 67% |
| faceit mirage | CT | Zoob1119 | anchor | tak | anchor | 5/15 | 0 | 629 (×1.3) | 73% |
| faceit mirage | CT | babaya0310 | rotator | tak | rotator | 4/15 | 4 | 595 (×1.1) | 36% |
| faceit mirage | CT | laiq__ | rotator | tak | rotator | 0/15 | 3 | 626 (×1.2) | 53% |
| faceit mirage | CT | siroitora777 | anchor | tak | anchor | 4/15 | 3 | 429 (×1.3) | 75% |
| faceit mirage | CT | entozs | awp | tak | awp | 9/15 | 3 | 428 (×1.3) | 80% |
| faceit mirage | CT | cntoz | anchor | NIE | rotator | 0/15 | 0 | 532 (×1.6) | 57% |
| faceit mirage | CT | kzri | anchor | NIE | rotator | 1/15 | 3 | 247 (×0.6) | 50% |
| faceit mirage | CT | oh-_- | anchor | tak | anchor | 4/15 | 6 | 231 (×0.5) | 100% |
| pro inferno | T | luchov | entry | tak | entry | 0/12 | 3 | 152 (×0.7) | 9% |
| pro inferno | T | dgt | support | tak | support | 2/12 | 0 | 234 (×1.4) | 50% |
| pro inferno | T | max | support | tak | support | 0/12 | 3 | 172 (×0.9) | 18% |
| pro inferno | T | meyern | support | tak | support | 2/12 | 3 | 317 (×1.9) | 0% |
| pro inferno | T | HUASOPEEK | support | tak | support | 1/12 | 3 | 167 (×0.8) | 25% |
| pro inferno | T | xiELO | support | tak | entry | 0/11 | 5 | 208 (×0.7) | 20% |
| pro inferno | T | HObbit | entry | NIE | support | 0/11 | 2 | 227 (×0.8) | 27% |
| pro inferno | T | slaxejezzz | support | tak | support | 0/11 | 1 | 341 (×1.4) | 36% |
| pro inferno | T | Jame | support | tak | support | 3/11 | 0 | 252 (×0.9) | 9% |
| pro inferno | T | zweih | support | NIE | lurk | 1/11 | 3 | 641 (×2.7) | 27% |
| pro inferno | CT | luchov | anchor | tak | anchor | 0/11 | 2 | 389 (×0.9) | 100% |
| pro inferno | CT | dgt | anchor | NIE | rotator | 0/11 | 4 | 601 (×1.6) | 55% |
| pro inferno | CT | max | anchor | tak | anchor | 0/11 | 2 | 383 (×0.9) | 100% |
| pro inferno | CT | meyern | anchor | NIE | awp | 8/11 | 0 | 355 (×0.8) | 82% |
| pro inferno | CT | HUASOPEEK | anchor | tak | anchor | 0/11 | 3 | 493 (×1.3) | 91% |
| pro inferno | CT | xiELO | anchor | tak | anchor | 1/12 | 2 | 461 (×0.9) | 92% |
| pro inferno | CT | HObbit | anchor | tak | anchor | 0/12 | 3 | 496 (×1.0) | 100% |
| pro inferno | CT | slaxejezzz | anchor | NIE | rotator | 0/12 | 2 | 420 (×0.8) | 50% |
| pro inferno | CT | Jame | awp | tak | awp | 5/12 | 2 | 564 (×1.2) | 83% |
| pro inferno | CT | zweih | anchor | tak | anchor | 0/12 | 3 | 534 (×1.1) | 100% |
| pro mirage | T | alex666 | support | tak | entry | 0/12 | 3 | 330 (×1.5) | 18% |
| pro mirage | T | esenthial | entry | NIE | support | 0/12 | 1 | 204 (×0.8) | 45% |
| pro mirage | T | kensizor | support | tak | support | 0/12 | 3 | 211 (×0.9) | 42% |
| pro mirage | T | s1zzi | awp | tak | awp | 5/12 | 5 | 244 (×1.1) | 50% |
| pro mirage | T | npl | support | tak | support | 0/12 | 0 | 243 (×1.1) | 50% |
| pro mirage | T | flameZ | support | tak | entry | 1/6 | 2 | 173 (×0.7) | 17% |
| pro mirage | T | ZywOo | entry | tak | support | 0/6 | 2 | 273 (×1.3) | 20% |
| pro mirage | T | mezii | support | tak | support | 0/6 | 1 | 159 (×0.6) | 0% |
| pro mirage | T | apEX | support | tak | support | 0/6 | 1 | 247 (×1.1) | 50% |
| pro mirage | T | ropz | support | NIE | lurk | 0/6 | 0 | 835 (×4.0) | 50% |
| pro mirage | CT | alex666 | anchor | tak | anchor | 0/6 | 2 | 795 (×1.9) | 100% |
| pro mirage | CT | esenthial | anchor | tak | anchor | 0/6 | 0 | 217 (×0.5) | 83% |
| pro mirage | CT | kensizor | rotator | tak | rotator | 0/6 | 2 | 441 (×1.1) | 67% |
| pro mirage | CT | s1zzi | awp | tak | awp | 2/6 | 1 | 416 (×1.0) | 67% |
| pro mirage | CT | npl | support | tak | support | 0/6 | 1 | 416 (×1.0) | 33% |
| pro mirage | CT | flameZ | anchor | tak | anchor | 0/12 | 3 | 647 (×1.2) | 100% |
| pro mirage | CT | ZywOo | awp | tak | awp | 10/12 | 4 | 534 (×0.9) | 75% |
| pro mirage | CT | mezii | anchor | tak | anchor | 0/12 | 2 | 946 (×1.8) | 100% |
| pro mirage | CT | apEX | rotator | tak | anchor | 0/12 | 0 | 536 (×0.9) | 75% |
| pro mirage | CT | ropz | anchor | tak | anchor | 1/12 | 3 | 515 (×0.9) | 91% |
| pro nuke | T | drop | support | tak | support | 1/12 | 0 | 244 (×0.9) | 0% |
| pro nuke | T | history | support | tak | support | 3/12 | 2 | 208 (×0.8) | 0% |
| pro nuke | T | chayJESUS | support | tak | support | 0/12 | 2 | 245 (×0.9) | 0% |
| pro nuke | T | kauez | entry | tak | entry | 0/12 | 4 | 286 (×1.2) | 8% |
| pro nuke | T | dav1deuS | support | tak | support | 0/12 | 4 | 347 (×1.4) | 0% |
| pro nuke | T | dgtgod | support | tak | support | 0/13 | 1 | 237 (×0.7) | 0% |
| pro nuke | T | HUASOPEEK | entry | tak | entry | 0/13 | 6 | 290 (×1.0) | 0% |
| pro nuke | T | max | support | tak | support | 0/13 | 2 | 358 (×1.3) | 0% |
| pro nuke | T | luchov | support | tak | support | 0/13 | 2 | 359 (×1.3) | 0% |
| pro nuke | T | meyern | support | tak | support | 1/13 | 1 | 252 (×0.8) | 0% |
| pro nuke | CT | drop | rotator | tak | rotator | 0/13 | 3 | 507 (×1.1) | 0% |
| pro nuke | CT | history | awp | tak | awp | 7/13 | 3 | 501 (×1.1) | 0% |
| pro nuke | CT | chayJESUS | anchor | NIE | rotator | 0/13 | 5 | 440 (×0.9) | 0% |
| pro nuke | CT | kauez | anchor | tak | anchor | 0/13 | 0 | 354 (×0.7) | 77% |
| pro nuke | CT | dav1deuS | anchor | tak | rotator | 0/13 | 1 | 491 (×1.0) | 46% |
| pro nuke | CT | dgtgod | anchor | tak | anchor | 0/12 | 0 | 434 (×0.8) | 83% |
| pro nuke | CT | HUASOPEEK | anchor | tak | rotator | 0/12 | 3 | 464 (×0.8) | 33% |
| pro nuke | CT | max | anchor | NIE | rotator | 0/12 | 4 | 609 (×1.3) | 0% |
| pro nuke | CT | luchov | anchor | NIE | rotator | 1/12 | 5 | 492 (×0.9) | 0% |
| pro nuke | CT | meyern | anchor | NIE | awp | 8/12 | 0 | 622 (×1.3) | 8% |

dav1deuS i HUASOPEEK na Nuke uznani ręcznie za anchorów A (Rafters, Crane, Heaven to okolice A; strefy A/B się tam nakładają).
Mecz 13:0 (Premier) pominięty: gracze AFK, rundy po ok. 20 s.

## Ekonomia: wszystkie zgłoszenia

„Po regule” = zostaje w symulacji z role.json.

| findingId | typ | mecz | r | gracz | werdykt | powód | po regule |
|---|---|---|---|---|---|---|---|
| cmxz2zo33031c7dvnjzode2rf | death_with_money | esea dust2 | 2 | Crisp | falszywy | AWPer odkłada na AWP po wygranej pistoletówce (AWP w następnej rundzie) | nie |
| cmxz2zo3903987dvnyf02ht2i | no_drop | esea dust2 | 9 | Dropcs | falszywy | „kolega bez broni” to trener drużyny w slocie obserwatora | nie |
| cmxz2zo3c03da7dvna2e7c0n3 | death_with_money | esea dust2 | 12 | -jason | falszywy | karabin, pancerz, komplet granatów: nie było co kupić | nie |
| cmxz2zo3d03do7dvn2bntof3f | death_with_money | esea dust2 | 12 | sacrificeee | falszywy | karabin, pancerz, komplet granatów | nie |
| cmxz2zo3e03fo7dvnk22w53a8 | bad_force | esea dust2 | 14 | mdsz | falszywy | zwykły zakup po wygranej pistoletówce; średnią zaniża trener (0 $) liczony jako gracz | nie |
| cmxz2zo3e03fp7dvnluvuvuyv | bad_force | esea dust2 | 14 | jared | falszywy | zwykły zakup po wygranej pistoletówce; średnią zaniża trener (0 $) liczony jako gracz | nie |
| cmxz2zo3e03fq7dvnqbmp00or | bad_force | esea dust2 | 14 | REKMEISTERxD | falszywy | zwykły zakup po wygranej pistoletówce; średnią zaniża trener (0 $) liczony jako gracz | nie |
| cmxz2zo3e03fr7dvn560higaa | bad_force | esea dust2 | 14 | Crisp | falszywy | zwykły zakup po wygranej pistoletówce; średnią zaniża trener (0 $) liczony jako gracz | nie |
| cmxz2zo3e03fs7dvn1nso435h | bad_force | esea dust2 | 14 | Dropcs | falszywy | zwykły zakup po wygranej pistoletówce; średnią zaniża trener (0 $) liczony jako gracz | nie |
| cmxz2z70105da7dtc1fgs0wp3 | death_with_money | faceit mirage | 3 | Zoob1119 | watpliwy | SSG 08 z kompletem granatów przy 3700 $: mógł wziąć M4, ale odkładał | nie |
| cmxz2z70205e37dtcssfwntqf | death_with_money | faceit mirage | 3 | laiq__ | falszywy | AK, pancerz, 4 granaty | nie |
| cmxz2z70305ep7dtckerk49ua | death_with_money | faceit mirage | 3 | daMAGE_RYU | falszywy | AK, pancerz, 4+ granaty | tak |
| cmxz2z70605it7dtcjdjwo421 | death_with_money | faceit mirage | 6 | Aposthrophe- | watpliwy | MP9 z kompletem przy 4550 $; w następnej rundzie AWP | nie |
| cmxz2z70605je7dtcfc69mirp | death_with_money | faceit mirage | 7 | daMAGE_RYU | falszywy | kupił M4A1-S po zakończeniu freeze; pomiar złapał 400 $ | nie |
| cmxz2z70705k47dtcvtz60ws8 | death_with_money | faceit mirage | 7 | babaya0310 | falszywy | karabin, pancerz, 4 granaty | nie |
| cmxz2z70805lo7dtcv1bw2l5v | death_with_money | faceit mirage | 8 | daMAGE_RYU | falszywy | kupił M4A1-S po zakończeniu freeze; pomiar złapał 200 $ | nie |
| cmxz2z70905mv7dtcf28mthe8 | death_with_money | faceit mirage | 9 | oh-_- | falszywy | drużyna na eco, AWPer odkłada (AWP w następnej) | nie |
| cmxz2z70b05pb7dtco0xdjiim | death_with_money | faceit mirage | 10 | babaya0310 | falszywy | M4, pancerz, komplet granatów | nie |
| cmxz2z70d05sh7dtcnk7iequz | death_with_money | faceit mirage | 12 | daMAGE_RYU | falszywy | sprzęt 6300 $, komplet | nie |
| cmxz2z70e05ub7dtcmromy4gg | bad_force | faceit mirage | 14 | Aposthrophe- | falszywy | lekkie eco po pistoletówce; w następnej rundzie 3900 $ na gracza i wygrana | nie |
| cmxz2z70e05uc7dtcvr2i40vu | bad_force | faceit mirage | 14 | babaya0310 | falszywy | lekkie eco po pistoletówce; w następnej rundzie 3900 $ na gracza i wygrana | nie |
| cmxz2z70e05ud7dtcu4jrt8ui | bad_force | faceit mirage | 14 | Zoob1119 | falszywy | lekkie eco po pistoletówce; w następnej rundzie 3900 $ na gracza i wygrana | nie |
| cmxz2z70h05y17dtc2d7kc0im | bad_force | faceit mirage | 17 | Aposthrophe- | falszywy | 4 z 5 miało karabiny (4200–5100 $): to pełny zakup T, nie force | nie |
| cmxz2z70h05y27dtciy06j0i2 | bad_force | faceit mirage | 17 | babaya0310 | falszywy | 4 z 5 miało karabiny (4200–5100 $): to pełny zakup T, nie force | nie |
| cmxz2z70h05y37dtcuhqkqqp1 | bad_force | faceit mirage | 17 | Zoob1119 | falszywy | 4 z 5 miało karabiny (4200–5100 $): to pełny zakup T, nie force | nie |
| cmxz2z70h05y47dtczf51wqt9 | bad_force | faceit mirage | 17 | laiq__ | falszywy | 4 z 5 miało karabiny (4200–5100 $): to pełny zakup T, nie force | nie |
| cmxz2z70n065y7dtc5rf9lnig | death_with_money | faceit mirage | 24 | cntoz | falszywy | AK, pancerz, 4 granaty | nie |
| cmxz2z70o06757dtcvd2kri3r | death_with_money | faceit mirage | 25 | daMAGE_RYU | falszywy | dogrywka, AK, pancerz, 4 granaty | nie |
| cmxz2z70o067x7dtc6r6073do | death_with_money | faceit mirage | 27 | kzri | falszywy | dogrywka, komplet sprzętu | nie |
| cmxz2z70p06877dtch1ytbio8 | death_with_money | faceit mirage | 27 | siroitora777 | falszywy | dogrywka, komplet sprzętu | nie |
| cmxz2z70p068c7dtczu2xysn8 | death_with_money | faceit mirage | 27 | oh-_- | falszywy | dogrywka, AWP i komplet | nie |
| cmxz2z70p068g7dtcsg2o3xlr | death_with_money | faceit mirage | 27 | entozs | falszywy | dogrywka, AWP i komplet | nie |
| cmxz2z70p068k7dtc76kmpl47 | death_with_money | faceit mirage | 27 | cntoz | falszywy | dogrywka, komplet sprzętu | nie |
| cmxz2z70p06957dtc3axm0tka | death_with_money | faceit mirage | 28 | daMAGE_RYU | falszywy | M4, pancerz, 3 granaty: brakowało HE za 300 $ | nie |
| cmxz2z70q069x7dtcehint1c4 | death_with_money | faceit mirage | 29 | kzri | falszywy | AK, pancerz 100, 4 granaty | tak |
| cmxz2z70r06b47dtcpr45acsp | death_with_money | faceit mirage | 30 | daMAGE_RYU | falszywy | komplet sprzętu | nie |
| cmxz2z70r06b97dtcl9r6cz3y | death_with_money | faceit mirage | 30 | Aposthrophe- | falszywy | komplet sprzętu | nie |
| cmxz305wt04p97dx8bddhbgy2 | death_with_money | pro inferno | 6 | xiELO | falszywy | cała drużyna na eco | nie |
| cmxz305x304xn7dx8wt93rcor | death_with_money | pro inferno | 12 | HUASOPEEK | falszywy | komplet sprzętu | nie |
| cmxz305x404yc7dx8nsq8lb93 | death_with_money | pro inferno | 12 | HObbit | falszywy | komplet sprzętu, 6400 $ nie dało się wydać | nie |
| cmxz305x404yf7dx8qenm7xdt | death_with_money | pro inferno | 12 | luchov | falszywy | komplet sprzętu | nie |
| cmxz305x404yk7dx86q0skd70 | death_with_money | pro inferno | 12 | dgt | falszywy | komplet sprzętu | nie |
| cmxz305x6050g7dx8i9t0n2fr | bad_force | pro inferno | 14 | luchov | watpliwy | force po przegranej pistoletówce: standardowa decyzja drużyny | nie |
| cmxz305x6050h7dx8thxls0ji | bad_force | pro inferno | 14 | meyern | watpliwy | force po przegranej pistoletówce: standardowa decyzja drużyny | nie |
| cmxz305x6050i7dx80pslzgog | bad_force | pro inferno | 14 | dgt | watpliwy | force po przegranej pistoletówce: standardowa decyzja drużyny | nie |
| cmxz305x6050j7dx8pz42picq | bad_force | pro inferno | 14 | max | watpliwy | force po przegranej pistoletówce: standardowa decyzja drużyny | nie |
| cmxz305x6050k7dx8fphk51gj | bad_force | pro inferno | 14 | HUASOPEEK | watpliwy | force po przegranej pistoletówce: standardowa decyzja drużyny | nie |
| cmxz305xa05397dx8f5mptopp | death_with_money | pro inferno | 16 | HObbit | watpliwy | Galil z kompletem granatów przy 4050 $: mógł mieć AK | nie |
| cmxz32pqo02mo7damv1pznuss | bad_force | pro mirage | 4 | alex666 | watpliwy | 3 karabiny + 2 słabe zakupy przy 0:3 i wysokim bonusie za porażki: decyzja do dyskusji | nie |
| cmxz32pqo02mp7damo3cnp559 | bad_force | pro mirage | 4 | npl | watpliwy | 3 karabiny + 2 słabe zakupy przy 0:3 i wysokim bonusie za porażki: decyzja do dyskusji | nie |
| cmxz32pqo02mq7damvlc2jabt | bad_force | pro mirage | 4 | kensizor | watpliwy | 3 karabiny + 2 słabe zakupy przy 0:3 i wysokim bonusie za porażki: decyzja do dyskusji | nie |
| cmxz32pqo02mr7damx86js4z2 | bad_force | pro mirage | 4 | s1zzi | watpliwy | 3 karabiny + 2 słabe zakupy przy 0:3 i wysokim bonusie za porażki: decyzja do dyskusji | nie |
| cmxz32pqo02ms7damw4smk461 | bad_force | pro mirage | 4 | esenthial | watpliwy | 3 karabiny + 2 słabe zakupy przy 0:3 i wysokim bonusie za porażki: decyzja do dyskusji | nie |
| cmxz32pqv02sn7damdvxajfh4 | death_with_money | pro mirage | 8 | s1zzi | falszywy | cała drużyna na eco, AWPer odkłada | nie |
| cmxz32pr202zc7dam8353fi4i | death_with_money | pro mirage | 12 | mezii | falszywy | komplet sprzętu | nie |
| cmxz32pr302zt7damqj88l3oe | death_with_money | pro mirage | 12 | apEX | falszywy | komplet sprzętu | nie |
| cmxz32pr9034z7dambn19l08z | bad_force | pro mirage | 17 | alex666 | prawdziwy | drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala | tak |
| cmxz32pr903507damb6pmzdna | bad_force | pro mirage | 17 | npl | prawdziwy | drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala | tak |
| cmxz32pr903517damx0htacyj | bad_force | pro mirage | 17 | kensizor | prawdziwy | drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala | tak |
| cmxz32pr903527damyieuf9vy | bad_force | pro mirage | 17 | s1zzi | prawdziwy | drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala | tak |
| cmxz32pr903537damogt0g6f8 | bad_force | pro mirage | 17 | esenthial | prawdziwy | drugi połowiczny zakup z rzędu; save dawał pełny zakup na meczbola rywala | tak |
| cmxz336lu04dg7dc73zi729pl | death_with_money | pro nuke | 3 | history | falszywy | cała drużyna na eco | nie |
| cmxz336lv04ee7dc72h6o8s99 | death_with_money | pro nuke | 4 | max | watpliwy | FAMAS z kompletem granatów przy 4850 $: mógł mieć M4 | nie |
| cmxz336lx04fk7dc701q2vjx6 | bad_force | pro nuke | 5 | dav1deuS | falszywy | zakup karabinów po wygranej rundzie, nie force | nie |
| cmxz336lx04fl7dc736j6bkq6 | bad_force | pro nuke | 5 | chayJESUS | falszywy | zakup karabinów po wygranej rundzie, nie force | nie |
| cmxz336lx04fm7dc7qu4bsg69 | bad_force | pro nuke | 5 | kauez | falszywy | zakup karabinów po wygranej rundzie, nie force | nie |
| cmxz336lx04fn7dc79mm59nhb | bad_force | pro nuke | 5 | drop | falszywy | zakup karabinów po wygranej rundzie, nie force | nie |
| cmxz336lx04fo7dc75rd4h4j5 | bad_force | pro nuke | 5 | history | falszywy | zakup karabinów po wygranej rundzie, nie force | nie |
| cmxz336md04ud7dc72garqbhc | bad_force | pro nuke | 14 | luchov | watpliwy | force po pistoletówce z plantem: standardowa decyzja drużyny | nie |
| cmxz336md04ue7dc78esw1zgy | bad_force | pro nuke | 14 | meyern | watpliwy | force po pistoletówce z plantem: standardowa decyzja drużyny | nie |
| cmxz336md04uf7dc7l5jzuprm | bad_force | pro nuke | 14 | dgtgod | watpliwy | force po pistoletówce z plantem: standardowa decyzja drużyny | nie |
| cmxz336md04ug7dc7uv903srr | bad_force | pro nuke | 14 | max | watpliwy | force po pistoletówce z plantem: standardowa decyzja drużyny | nie |
| cmxz336md04uh7dc7k70kih2s | bad_force | pro nuke | 14 | HUASOPEEK | watpliwy | force po pistoletówce z plantem: standardowa decyzja drużyny | nie |
| cmxz336mg04x37dc7qqla9kbc | death_with_money | pro nuke | 16 | dav1deuS | falszywy | runda-widmo: przerwana i cofnięta, zginął przy restarcie | nie |
| cmxz336mn053a7dc7c6l56fve | death_with_money | pro nuke | 24 | max | falszywy | to nie ostatnia runda połowy (numery +1 po rundzie-widmie) | nie |
| cmxz336mn053c7dc7pyt5ihzx | death_with_money | pro nuke | 24 | dgtgod | falszywy | to nie ostatnia runda połowy (numery +1) | nie |
| cmxz336mn053d7dc715tmrmcb | death_with_money | pro nuke | 24 | meyern | falszywy | to nie ostatnia runda połowy (numery +1) | nie |
| cmxz32evg00ri7d93dbenx8n7 | death_with_money | valve mirage | 3 | Dren | prawdziwy | 4550 $ i sam pistolet | nie |
| cmxz32evg00rs7d934sarux8h | death_with_money | valve mirage | 3 | 21happyend | watpliwy | prawie się nie ruszał (AFK) | nie |
| cmxz32evg00rv7d93lwjkubre | death_with_money | valve mirage | 3 | 𝙟𝙆. | watpliwy | AFK | nie |
| cmxz32evg00rz7d93q0e4mvpn | bad_force | valve mirage | 4 | Dren | falszywy | kupił jako jedyny; reszta drużyny miała 3700–7450 $ i nie kupiła | nie |
| cmxz32evg00sb7d93mefa0a3g | death_with_money | valve mirage | 4 | ♨GlouGlouV2♨ | prawdziwy | 7400 $, brak HE i mołotowa | nie |
| cmxz32evg00sc7d93lcjto24b | death_with_money | valve mirage | 4 | 21happyend | prawdziwy | ponad 5 tys. $ i Deagle | tak |
| cmxz32evg00sf7d93uw4pvxz4 | death_with_money | valve mirage | 4 | 𝙟𝙆. | watpliwy | AFK | nie |
| cmxz32evh00sh7d93mjn9j25d | death_with_money | valve mirage | 4 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evh00sj7d937xp2efe3 | death_with_money | valve mirage | 4 | bargota22 | prawdziwy | 3700 $ i sam pistolet | tak |
| cmxz32evh00sm7d93s3xxluo7 | death_with_money | valve mirage | 5 | 21happyend | prawdziwy | 7800 $ i Deagle | tak |
| cmxz32evh00sq7d93rq0jt2y4 | death_with_money | valve mirage | 5 | Dren | prawdziwy | 3850 $ i sam pistolet | tak |
| cmxz32evh00sv7d934njf2vog | death_with_money | valve mirage | 5 | bargota22 | falszywy | kupił M4A4 i komplet po zakończeniu freeze | nie |
| cmxz32evh00sx7d93cy7n55ys | death_with_money | valve mirage | 5 | 𝙟𝙆. | watpliwy | AFK | nie |
| cmxz32evh00sz7d93iufailop | death_with_money | valve mirage | 5 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evh00t17d93p5gwd07c | death_with_money | valve mirage | 6 | 21happyend | prawdziwy | 11200 $ i Deagle | tak |
| cmxz32evh00t67d93mnth4kxa | death_with_money | valve mirage | 6 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evh00t77d93x9w6xp95 | death_with_money | valve mirage | 6 | bargota22 | falszywy | kupił AWP po zakończeniu freeze | nie |
| cmxz32evh00ta7d93mdbombpr | death_with_money | valve mirage | 6 | 𝙟𝙆. | falszywy | kupił AWP po zakończeniu freeze | nie |
| cmxz32evh00tc7d93v266si43 | death_with_money | valve mirage | 6 | Dren | prawdziwy | 7250 $ i sam pistolet | tak |
| cmxz32evh00th7d932wno6uq8 | death_with_money | valve mirage | 7 | 21happyend | prawdziwy | 11250 $ i Deagle | tak |
| cmxz32evh00to7d93vftxfein | death_with_money | valve mirage | 7 | 𝙟𝙆. | prawdziwy | AWP bez pancerza przy 7650 $ | nie |
| cmxz32evi00tv7d939c9147ge | death_with_money | valve mirage | 7 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evi00tw7d93z17bjwj0 | death_with_money | valve mirage | 7 | Dren | watpliwy | stał w miejscu całą rundę (AFK) | nie |
| cmxz32evi00u07d93yg8d4mac | death_with_money | valve mirage | 7 | bargota22 | prawdziwy | 4050 $ i sam pistolet | tak |
| cmxz32evi00u57d93ltyx4kgt | death_with_money | valve mirage | 8 | Dren | prawdziwy | 10700 $, granaty i Deagle zamiast karabinu | tak |
| cmxz32evi00uf7d93cjk9uv1g | death_with_money | valve mirage | 8 | 21happyend | prawdziwy | 12950 $ i Deagle | tak |
| cmxz32evi00uo7d93ejvvl5gu | death_with_money | valve mirage | 8 | ♨GlouGlouV2♨ | prawdziwy | 16000 $, jeden granat | tak |
| cmxz32evi00uu7d9303z600gk | death_with_money | valve mirage | 8 | bargota22 | falszywy | kupił AWP po zakończeniu freeze | nie |
| cmxz32evi00ux7d932eftlmkr | death_with_money | valve mirage | 8 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evi00v07d93umh1g7k4 | death_with_money | valve mirage | 8 | 𝙟𝙆. | watpliwy | AFK | nie |
| cmxz32evj00v97d93sh0cnnyl | bad_force | valve mirage | 9 | 21happyend | falszywy | drużyna ma średnio ok. 11 tys. $: brak zakupu, nie force | nie |
| cmxz32evj00va7d93nvj905s3 | bad_force | valve mirage | 9 | 21airo | falszywy | drużyna ma średnio ok. 11 tys. $: brak zakupu, nie force | nie |
| cmxz32evj00vb7d9321k37z1h | bad_force | valve mirage | 9 | bargota22 | falszywy | drużyna ma średnio ok. 11 tys. $: brak zakupu, nie force | nie |
| cmxz32evj00vm7d930jdmw0w8 | death_with_money | valve mirage | 9 | Dren | prawdziwy | 13400 $ i sam pistolet z granatami | tak |
| cmxz32evj00w77d93ylu5eyu0 | death_with_money | valve mirage | 9 | 𝙟𝙆. | falszywy | kupił AWP po zakończeniu freeze | nie |
| cmxz32evj00w87d93wnqxcwpi | bad_force | valve mirage | 10 | 21happyend | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evk00w97d93tf094oc5 | bad_force | valve mirage | 10 | Dren | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evk00wa7d93d481aoey | bad_force | valve mirage | 10 | bargota22 | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evk00wb7d933zw8dwez | bad_force | valve mirage | 10 | 𝙟𝙆. | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evk00wk7d931ez3tdxl | death_with_money | valve mirage | 10 | 𝙟𝙆. | prawdziwy | AWP bez pancerza przy 8500 $ | nie |
| cmxz32evk00ws7d93yri9yahp | death_with_money | valve mirage | 10 | ♨GlouGlouV2♨ | prawdziwy | 14500 $, brak HE i mołotowa | nie |
| cmxz32evk00wu7d935lbzdnhh | death_with_money | valve mirage | 10 | 21happyend | prawdziwy | 9650 $, brak smoke i flasha | nie |
| cmxz32evk00x67d93qtu04orj | death_with_money | valve mirage | 10 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evk00xi7d93kv63l1h4 | bad_force | valve mirage | 11 | 21happyend | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evk00xj7d93ypwrzzs4 | bad_force | valve mirage | 11 | Dren | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evl00xk7d93f6uc7ooj | bad_force | valve mirage | 11 | bargota22 | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evl00xl7d93832lujq9 | bad_force | valve mirage | 11 | 𝙟𝙆. | falszywy | drużyna ma tysiące $ w zapasie: brak zakupu, nie force | nie |
| cmxz32evl00xw7d93yfqnes5b | death_with_money | valve mirage | 11 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evl00xz7d93z0f9pge2 | death_with_money | valve mirage | 11 | 𝙟𝙆. | watpliwy | AFK | nie |
| cmxz32evl00y87d93f5vg5qr3 | death_with_money | valve mirage | 12 | Dren | falszywy | komplet sprzętu 5900 $ | nie |
| cmxz32evl00yd7d93c88ytaes | death_with_money | valve mirage | 12 | 21happyend | prawdziwy | 7400 $ w ostatniej rundzie połowy, brak smoke i flasha | nie |
| cmxz32evl00yi7d93ujehe94w | death_with_money | valve mirage | 12 | bargota22 | falszywy | miał AWP, pancerz i flash: pomiar pokazał 200 $ | nie |
| cmxz32evl00yl7d934htsuu52 | death_with_money | valve mirage | 12 | 21airo | watpliwy | gracz AFK: zero ruchu i strzałów | nie |
| cmxz32evl00yo7d93u1hs8qhk | death_with_money | valve mirage | 12 | 𝙟𝙆. | watpliwy | AFK | nie |

## Błędy w kodzie

- Prędkość w RoundTicks jest 4 razy za duża (mediana 3,97–3,98 w 6 demach); parser dzieli przesunięcie między co 4. tickiem jak między sąsiednimi. Psuje hałas, skoki, suche peeki i czas counter-strafe (pro 13 ms zamiast 49 ms). ShotEvent jest poprawny. (`src/lib/parsers/replay-data.ts:123`)
- Cofnięta runda (backup) liczy się jako prawdziwa: Nuke pro ma 25 rund i wynik 14:11, r16 to przerwana próba, a restart dodał 10 śmierci „world” do r17. Dalsze numery rund są przesunięte o 1. (`src/lib/parsers/demo-parser.ts:126`)
- Ekonomia jest czytana na końcu freeze, a kupować można dalej: 8 z 81 przypadków death_with_money ma sprzęt 200–400 $ mimo karabinu lub AWP. (`src/lib/parsers/demo-parser.ts:211`)
- Trener w slocie gracza (0 $) zaniża średnią drużyny, wywołał fałszywy bad_force (5 zgłoszeń) i no_drop, i dostaje rolę „support”. (`src/lib/analysis/tactics.ts:824`)
- Jedna decyzja drużyny daje do 5 zgłoszeń bad_force (49 zgłoszeń = 12 decyzji). (`src/lib/analysis/tactics.ts:852`)
- Metryka overflick nigdy nie ma 5 próbek (0 z 50 występów), więc zawsze jest pusta. (`src/lib/analysis/aim.ts:1034`)

## Ograniczenia

3 mecze pro i 2 publiczne w normach (mecz 13:0 z graczami AFK pominięty), różne mapy; gracze jednego meczu są zależni. Różnice poniżej AUC 0,63 są tu niewykrywalne.
