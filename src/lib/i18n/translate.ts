import type { Locale } from "./config";
import { pl } from "./messages/pl";
import { en } from "./messages/en";
import { fillVars, lookup, pluralForm, type Messages, type MessageKey, type TFunction, type TranslateVars } from "./format";

export { pluralForm };
export type { Messages, MessageKey, TFunction, TranslateVars };

export const MESSAGES: Record<Locale, Messages> = { pl, en };

/** `{name}` placeholders are replaced from vars. Missing keys fall back to Polish, then the key. */
export function translate(locale: Locale, key: MessageKey, vars?: TranslateVars): string {
  return fillVars(lookup(MESSAGES[locale], key) ?? lookup(MESSAGES.pl, key) ?? key, vars);
}

export function createT(locale: Locale): TFunction {
  return (key, vars) => translate(locale, key, vars);
}
