import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DiaryVariantView } from "@/components/diaryVariants/DiaryVariantView";
import {
  DIARY_VARIANT_IDS,
  DIARY_VARIANT_META,
  SAMPLE_JOB,
  parseDiaryVariant,
  type DiaryVariantId,
} from "@/components/diaryVariants/sampleDiary";

/**
 * Dev preview of five diary layouts.
 * Open /dev/diary-preview?variant=1 through 5.
 * The live job diary is unchanged.
 */
export default function DiaryPreview() {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState(() => window.location.search);
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const variant: DiaryVariantId = parseDiaryVariant(params.get("variant")) ?? 1;
  const dark = params.get("theme") === "dark";
  const meta = DIARY_VARIANT_META[variant];

  const choose = (next: DiaryVariantId) => {
    const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    query.set("variant", String(next));
    const nextSearch = `?${query.toString()}`;
    setSearch(nextSearch);
    navigate(`/dev/diary-preview${nextSearch}`);
  };

  return (
    <div className={cn("fixed inset-0 flex flex-col bg-background text-foreground", dark && "dark")}>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">Job {SAMPLE_JOB.number}</p>
          <p className="truncate text-xs text-muted-foreground">{meta.name}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {DIARY_VARIANT_IDS.map((id) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={id === variant ? "default" : "outline"}
              className="h-8 w-8 px-0"
              aria-pressed={id === variant}
              aria-label={`${id}. ${DIARY_VARIANT_META[id].name}`}
              onClick={() => choose(id)}
            >
              {id}
            </Button>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1">
        <DiaryVariantView variant={variant} />
      </div>
    </div>
  );
}
