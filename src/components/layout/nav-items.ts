import {
  MapPin,
  BarChart3,
  Upload,
  Users,
  DollarSign,
  Crosshair,
  Play,
  GitCompare,
  Settings,
  Flame,
  Trophy,
  Shield,
  ListOrdered,
  Library,
  Binoculars,
  ClipboardCheck,
  Target,
  ShieldCheck,
  TrendingUp,
  GraduationCap,
  Dumbbell,
  Swords,
  Clapperboard,
  UserRound,
  CreditCard,
  Film,
  FolderOpen,
  Sparkles,
  Map as MapIcon,
  type LucideIcon,
} from "lucide-react";
import type { MessageKey } from "@/lib/i18n/translate";

export interface NavItem {
  href: string;
  /** Translation key of the label (src/lib/i18n/messages). */
  labelKey: MessageKey;
  icon: LucideIcon;
}

export interface NavGroup {
  /** Stable id, used to remember whether the group is open. */
  id: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /**
   * Where the group shows. `daily`: always on top, without a heading.
   * `account`: the account menu.
   * Left out: a category that opens and shuts.
   */
  place?: "daily" | "account";
  items: NavItem[];
}

/** The whole menu. Every screen lives in exactly one group; the order is the order on screen. */
export const navGroups: NavGroup[] = [
  {
    id: "daily",
    labelKey: "nav.groupDaily",
    icon: BarChart3,
    place: "daily",
    items: [
      { href: "/matches", labelKey: "nav.matches", icon: BarChart3 },
      { href: "/team", labelKey: "nav.team", icon: Shield },
      { href: "/replay", labelKey: "nav.replay", icon: Play },
      { href: "/report", labelKey: "nav.report", icon: ClipboardCheck },
      { href: "/upload", labelKey: "nav.upload", icon: Upload },
    ],
  },
  {
    id: "map",
    labelKey: "nav.groupMap",
    icon: MapIcon,
    items: [
      { href: "/scouting", labelKey: "nav.scouting", icon: Binoculars },
      { href: "/team-analysis", labelKey: "nav.teamAnalysis", icon: FolderOpen },
      { href: "/callouts", labelKey: "nav.callouts", icon: MapPin },
      { href: "/lineups", labelKey: "nav.lineups", icon: Target },
      { href: "/grenades", labelKey: "nav.grenades", icon: Crosshair },
      { href: "/heatmaps", labelKey: "nav.heatmaps", icon: Flame },
      { href: "/economy", labelKey: "nav.economy", icon: DollarSign },
    ],
  },
  {
    id: "improve",
    labelKey: "nav.groupImprove",
    icon: Sparkles,
    items: [
      { href: "/progress", labelKey: "nav.progress", icon: TrendingUp },
      { href: "/coach", labelKey: "nav.coach", icon: GraduationCap },
      { href: "/training", labelKey: "nav.training", icon: Dumbbell },
      { href: "/clips", labelKey: "nav.clips", icon: Clapperboard },
      { href: "/play-like-pro", labelKey: "nav.playLikePro", icon: Swords },
      { href: "/pro", labelKey: "nav.pro", icon: Trophy },
    ],
  },
  {
    id: "players",
    labelKey: "nav.groupPlayers",
    icon: Users,
    items: [
      { href: "/players", labelKey: "nav.players", icon: ListOrdered },
      { href: "/compare", labelKey: "nav.compare", icon: GitCompare },
      { href: "/friends", labelKey: "nav.friends", icon: UserRound },
    ],
  },
  {
    id: "demos",
    labelKey: "nav.groupDemos",
    icon: Film,
    items: [
      { href: "/library", labelKey: "nav.library", icon: Library },
      { href: "/queue", labelKey: "nav.queue", icon: ListOrdered },
    ],
  },
  {
    id: "account",
    labelKey: "nav.groupAccount",
    icon: Settings,
    place: "account",
    items: [
      { href: "/settings", labelKey: "nav.settings", icon: Settings },
      { href: "/billing", labelKey: "nav.billing", icon: CreditCard },
    ],
  },
];

/** Shown in the account group for admins only (S27). */
const adminItem: NavItem = { href: "/admin", labelKey: "nav.admin", icon: ShieldCheck };

const itemsAt = (place: NavGroup["place"]) => navGroups.filter((g) => g.place === place).flatMap((g) => g.items);

export const dailyItems = itemsAt("daily");
export const menuGroups = navGroups.filter((g) => !g.place);
export const accountItems = (isAdmin: boolean) => [...itemsAt("account"), ...(isAdmin ? [adminItem] : [])];

/** The four destinations pinned to the mobile bottom bar; the other screens live under "Więcej", account ones under the avatar. */
export const mobilePrimaryHrefs = ["/matches", "/team", "/replay", "/report"];

/** Screens opened from another one: which menu item stays marked. */
const PARENT: Record<string, string> = { "/mechanics": "/matches" };

export function isActivePath(pathname: string, href: string) {
  const parent = Object.keys(PARENT).find((p) => pathname.startsWith(`${p}/`));
  return pathname === href || pathname.startsWith(`${href}/`) || (parent !== undefined && PARENT[parent] === href);
}

/** The group holding the current screen, if any. */
export function activeGroupId(pathname: string): string | undefined {
  return navGroups.find((g) => g.items.some((i) => isActivePath(pathname, i.href)))?.id;
}
