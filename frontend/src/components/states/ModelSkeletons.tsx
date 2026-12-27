import { Skeleton } from "@/components/ui/skeleton";

// Esqueletos no formato de cada modelo de tela (RNF-44): só enfeite, o texto de carregamento é de quem usa.
export function ListSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4" data-skeleton="list">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-10 w-full" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function RecordSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4" data-skeleton="record">
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-10 w-full" />
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-6" data-skeleton="form">
      {Array.from({ length: 2 }, (_, b) => (
        <div key={b} className="flex flex-col gap-3">
          <Skeleton className="h-5 w-1/4" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
      <div className="flex justify-end gap-2">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-24" />
      </div>
    </div>
  );
}
