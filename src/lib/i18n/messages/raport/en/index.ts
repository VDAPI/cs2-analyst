/** Report department's copy, one file per screen so screens can change in parallel. */
import { ekonomia } from "./ekonomia";
import { gora } from "./gora";
import { gracz } from "./gracz";
import { gracze } from "./gracze";
import { mechanika } from "./mechanika";
import { mecz } from "./mecz";
import { porownanie } from "./porownanie";
import { przyczyny } from "./przyczyny";
import { smierci } from "./smierci";
import { wspolne } from "./wspolne";

export const raport = { gora, mecz, mechanika, gracz, gracze, ekonomia, porownanie, przyczyny, smierci, wspolne } as const;
