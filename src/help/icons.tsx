/**
 * The help centre's icons: Lucide, as the comps draw them. A row's own icon
 * (a category's, a product's) is a name from its row, looked up here; a name
 * this list doesn't know draws the neutral help icon, never nothing.
 */
import {
  BellRing,
  BookOpen,
  CircleHelp,
  CircleUser,
  Cpu,
  File,
  FileText,
  House,
  type LucideIcon,
  MessageSquare,
  PlugZap,
  Radar,
  Thermometer,
  Truck,
  Wifi,
  Wrench,
} from "lucide-react";

const BY_NAME: Record<string, LucideIcon> = {
  wrench: Wrench,
  wifi: Wifi,
  cpu: Cpu,
  radar: Radar,
  truck: Truck,
  "circle-user": CircleUser,
  thermometer: Thermometer,
  "bell-ring": BellRing,
  "plug-zap": PlugZap,
  "book-open": BookOpen,
  file: File,
  "file-text": FileText,
  house: House,
  "message-square": MessageSquare,
};

export const iconOf = (name: string | null | undefined): LucideIcon => (name == null ? CircleHelp : (BY_NAME[name] ?? CircleHelp));

export function RowIcon({ name, size = 18 }: { name: string | null | undefined; size?: number }) {
  const I = iconOf(name);
  return <I size={size} aria-hidden="true" />;
}
