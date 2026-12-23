# WPISY: konto.ustawienia v1

## `src/lib/i18n/messages/pl.ts` i `en.ts`
1. `discordSettings.botOff`: bez nazwy zmiennej serwera (gracz widzi ją po rozwinięciu Discorda):
   - PL: „Wiadomości prywatne: niedostępne na tym serwerze. Kanał działa.”
   - EN: “Direct messages: not available on this server. The channel works.”
2. Klucze, których nikt już nie używa (do usunięcia w obu plikach):
   - `pwa`: description, install, installed
   - `push`: title, description, enable, enabling, disable, enabled, disabled, test, inApp
   - `publicProfile`: on, off, enable, disable, addressHint, copy, open
   - `shares`: description, created
   - `language`: description

## `src/lib/i18n/messages/{pl,en}/settings.ts`
`usageMonth`, `usageKept`, `usageBatch`, `usageFiles` czyta już tylko `/billing`. Gdy `konto.cennik` przestanie ich używać, usunąć.

## Kod zapasowy (po scaleniu `konto.wejscie`)
W `src/app/(dashboard)/settings/page.tsx`: `recoveryCodeHash: true` w `select`, importy `KeyRound` (lucide-react) i `RecoveryCodeDialog`, a pod wierszem Premier:

```tsx
{user.password && (
  <SettingsRow
    icon={<KeyRound className="h-[18px] w-[18px]" />}
    title={t("auth.codeLabel")}
    action={<RecoveryCodeDialog hasCode={Boolean(user.recoveryCodeHash)} />}
  />
)}
```

## `CLAUDE.md`
W punkcie „Security and privacy (S29)”: zamiast „Settings → "Prywatność i dane"” → „Settings: „Moje dane” (eksport) i „Usuń konto” w stopce”.

## `src/components/ui/` (propozycja)
`Switch` z `settings-row.tsx` może przejść do zestawu UI, gdy użyje go drugi ekran.

## `docs/TESTOWANIE.md`
Punkt 9: bez kluczy FACEIT/Steam wiersz pokazuje „Niedostępne na tym serwerze”, nie ma przycisku „Połącz”.
