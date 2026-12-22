Faza 0, audyt bez zmian w kodzie. Rzecz do oceny = karta decyzyjna dla właściciela (nie ekran aplikacji): co jest złe, dowód, warianty A/B/C, rekomendacja.
Dane: specjalisci/<rzecz>.json i .md (próby z werdyktami, symulacje). Karty: karty.json, obrazy img/, podgląd strony podglad/.
Pola `rekomendacja_specjalisty` w JSON to zdanie specjalisty; `rekomendacja` to decyzja kierownika po uwagach krytyka. Druga ślepa ocena: specjalisci/druga-ocena.json. Karta Parsera (prędkość 4×) jest w innym wątku.
Karta ról odpadła po ocenie krytyka (3,2) i wraca w R02 z większą liczbą dem pro.
