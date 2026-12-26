import {
  Award, Baby, Building, Building2, CalendarClock, CalendarDays, CalendarOff, ChartColumn, Circle, ClockAlert, CreditCard, Download, Dumbbell, FileText, Gift, House, Inbox,
  Layers, LayoutDashboard, LayoutGrid, Lightbulb, LifeBuoy, MapPin, Megaphone, Receipt, ScrollText, Settings, ShieldCheck, Ticket, Type, Upload, UserCheck, Users, Wallet,
  type LucideIcon,
} from "lucide-react";

// Só os ícones do catálogo entram no pacote (nada de `icons` inteiro); nome desconhecido cai no círculo.
const ICONS: Record<string, LucideIcon> = {
  Award, Baby, Building, Building2, CalendarClock, CalendarDays, CalendarOff, ChartColumn, ClockAlert, CreditCard, Download, Dumbbell, FileText, Gift, House, Inbox,
  Layers, LayoutDashboard, LayoutGrid, Lightbulb, LifeBuoy, MapPin, Megaphone, Receipt, ScrollText, Settings, ShieldCheck, Ticket, Type, Upload, UserCheck, Users, Wallet,
};
export const iconFor = (name?: string): LucideIcon => (name && ICONS[name]) || Circle;
