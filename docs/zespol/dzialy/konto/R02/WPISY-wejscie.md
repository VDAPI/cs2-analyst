# Wpisy do plików spoza briefu: konto.wejscie v1

## 1. `src/lib/auth-request.ts` (ważne, bezpieczeństwo)
`sessionUserId()` ma drugą ścieżkę przez `getToken()`, która nie zna `sessionsValidFrom`: sesja unieważniona zmianą hasła
nadal przechodzi w `/api/faceit/link/callback` (jedyne użycie: podpięcie FACEIT). Zamiast `if (typeof token?.id === "string") return token.id;`:

```ts
if (typeof token?.id !== "string") continue;
// The same rule as the session callback: not deleted, not signed in before a password reset.
const user = await prisma.user.findUnique({ where: { id: token.id }, select: { sessionsValidFrom: true } });
if (user && sessionStillValid(token.signedInAt, user.sessionsValidFrom)) return token.id;
```
Importy: `prisma` z `@/lib/db/prisma`, `sessionStillValid` z `@/lib/account/recovery`.

## 2. Ustawienia (`(dashboard)/settings/`)
```tsx
{user.password && <RecoveryCodeDialog hasCode={Boolean(user.recoveryCodeHash)} />}
```
Komponent (`@/components/auth/recovery-code-dialog`) to przycisk „Zrób kod” / „Nowy kod” z oknem. Hash nie może trafić do propsów
komponentu klienckiego, tylko `Boolean(...)`. Ekrany wejścia odsyłają do Ustawień po nowy kod, więc musi się tam znaleźć.

## 3. `CLAUDE.md`, sekcja „Security and privacy (S29)”
> **Entry and forgotten password**: `/register` (email + password) → `/welcome` (`FirstSteps`: nick, team or solo, backup code, squad link; Steam's first sign-in lands there too). `?callbackUrl=` travels login ↔ register ↔ recover ↔ Steam ↔ welcome through `callbackParam()` / `safeCallbackPath()` (`src/lib/safe-callback.ts`); never read it any other way. The app sends no e-mail: `/recover` sets a new password with a one-time backup code (`src/lib/account/recovery.ts`, only sha256 in `User.recoveryCodeHash`), made by `POST /api/user/recovery-code` (asks for the password). A reset stores a new code and `User.sessionsValidFrom`; `session()` refuses JWTs whose `signedInAt` is older. `/team/join/<code>` is public (one line in the middleware).

## 4. `src/lib/i18n/messages/{pl,en}.ts`, `team`
Nieużywane po przebudowie strony zaproszenia: `inviteTitle`, `inviteMembers`, `inviteBody`.

## 5. Wzorce zrzutów E2E
Do odświeżenia: `logowanie.png`, `rejestracja.png` (nowy układ).

## 6. `src/lib/legal/content.ts`
Dopisać do danych konta: „kod zapasowy (tylko jako skrót SHA-256)”.
