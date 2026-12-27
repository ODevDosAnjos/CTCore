import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type ListTab = { id: string; label: string; count?: number };

/** Barra de abas do modelo de Lista: só existe com duas ou mais abas (com uma só, o título já diz onde a pessoa está). */
export function ListTabs({ label, tabs, active, onSelect }: { label: string; tabs: ListTab[]; active: string; onSelect: (id: string) => void }) {
  if (tabs.length < 2) return null;
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap items-center gap-4 border-b border-divider">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          onClick={() => onSelect(tab.id)}
          className={cn(
            "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tab.id === active ? "border-brand" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
          {tab.count !== undefined && <Badge tone="neutral">{tab.count}</Badge>}
        </button>
      ))}
    </div>
  );
}
