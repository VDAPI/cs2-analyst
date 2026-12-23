# WPISY: Dziś i Porady v3

`src/lib/coach/facts.ts`, lista `drills` w faktach dla Trenera AI:

```diff
-          const tx = drillText(d, locale, input.mapName);
+          const tx = drillText(d, locale, input.mapName, f.type);
```

Po co: bez typu błędu AI dostaje ogólną zasadę deathmatchu, a Dziś i Porady pokazują zasadę dla danego błędu. Reszta tekstów ćwiczeń jest już wspólna.
Po zmianie: `npm run test:coach`.
