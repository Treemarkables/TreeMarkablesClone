import { useState, type ReactNode } from "react";
import {
  Camera,
  FileText,
  Flag,
  Mail,
  MessageSquare,
  Phone,
  Receipt,
  StickyNote,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SAMPLE_DIARY,
  directionWord,
  groupByDay,
  kindLabel,
  kindShort,
  lineText,
  type DiaryItem,
  type DiaryVariantId,
  type InvoiceStage,
} from "@/components/diaryVariants/sampleDiary";

/**
 * Five diary layouts for comparison.
 * The live job diary does not use this unless a variant is chosen.
 */
export function DiaryVariantView({
  variant,
  items = SAMPLE_DIARY,
}: {
  variant: DiaryVariantId;
  items?: DiaryItem[];
}) {
  return (
    <div
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
      data-testid={`diary-variant-${variant}`}
    >
      {variant === 1 && <ChatThread items={items} />}
      {variant === 2 && <DayLines items={items} />}
      {variant === 3 && <InboxList items={items} />}
      {variant === 4 && <JobStacks items={items} />}
      {variant === 5 && <ColourLedger items={items} />}
    </div>
  );
}

function scrollPane(children: ReactNode) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {children}
    </div>
  );
}

function ChatThread({ items }: { items: DiaryItem[] }) {
  const groups = groupByDay(items);
  return scrollPane(
    <div className="mx-auto flex w-full max-w-lg flex-col gap-1.5 px-3 py-3">
      {groups.map((group) => (
        <div key={group.dayKey} className="flex flex-col gap-1.5">
          <p className="py-0.5 text-center text-[11px] font-medium tracking-wide text-muted-foreground">
            {group.day}
          </p>
          {group.items.map((item) => (
            <ChatRow key={item.id} item={item} />
          ))}
        </div>
      ))}
    </div>,
  );
}

function ChatRow({ item }: { item: DiaryItem }) {
  if (item.kind === "email" || item.kind === "sms") {
    const incoming = item.direction === "in";
    return (
      <div className={cn("flex max-w-[88%] flex-col gap-1", incoming ? "items-start self-start" : "items-end self-end")}>
        <span className="px-1 text-[11px] text-muted-foreground">
          {item.person} · {item.time} · {kindLabel(item)}
        </span>
        <div
          className={cn(
            "rounded-2xl px-3 py-2 text-sm leading-snug",
            incoming
              ? "rounded-bl-sm border border-border bg-card text-card-foreground"
              : "rounded-br-sm bg-foreground text-background",
            item.needsReply && "border-amber-500 ring-1 ring-amber-400/70",
          )}
        >
          {item.detail}
        </div>
        {item.needsReply && (
          <span className="px-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            Needs reply
          </span>
        )}
      </div>
    );
  }

  if (item.kind === "quote") {
    return (
      <div className="flex max-w-[88%] flex-col items-end gap-1 self-end">
        <span className="px-1 text-[11px] text-muted-foreground">
          {item.time} · Quote sent
        </span>
        <div className="w-full rounded-2xl border border-violet-300 bg-card px-3 py-2 dark:border-violet-700">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold">{item.title}</p>
            <p className="text-sm font-semibold">{item.amount}</p>
          </div>
          <p className="text-xs text-muted-foreground">{item.detail}</p>
        </div>
      </div>
    );
  }

  if (item.kind === "invoice" && item.invoiceStage) {
    return <InvoiceStrip item={item} stage={item.invoiceStage} />;
  }

  if (item.kind === "note") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/40">
        <p className="text-[11px] font-medium text-amber-800 dark:text-amber-200">
          Note · {item.person} · {item.time}
        </p>
        <p className="mt-0.5 text-sm leading-snug">{item.detail}</p>
      </div>
    );
  }

  if (item.kind === "photo") {
    return (
      <div className="flex justify-center">
        <PhotoThumb caption={`${item.title} · ${item.time}`} />
      </div>
    );
  }

  if (item.kind === "call") {
    return (
      <p className="py-1 text-center text-xs text-muted-foreground">
        <Phone className="mr-1 inline h-3.5 w-3.5 align-text-bottom" />
        {kindLabel(item)} · {item.time} · {item.detail}
      </p>
    );
  }

  return (
    <p className="py-1 text-center text-xs text-muted-foreground">
      {kindLabel(item)} · {item.time} · {item.title}
    </p>
  );
}

function InvoiceStrip({ item, stage }: { item: DiaryItem; stage: InvoiceStage }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-1.5">
      <p className="min-w-0 truncate text-sm">
        <span className="font-semibold">{kindLabel(item)}</span>
        <span className="text-muted-foreground">
          {" "}
          · {item.title} · {item.amount}
        </span>
      </p>
      <MoneyPill stage={stage} />
    </div>
  );
}

function MoneyPill({ stage }: { stage: InvoiceStage }) {
  const label =
    stage === "created" ? "Created" : stage === "xero" ? "Sent to Xero" : "Paid";
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        stage === "created" && "border-border text-muted-foreground",
        stage === "xero" && "border-sky-300 text-sky-800 dark:border-sky-700 dark:text-sky-200",
        stage === "paid" && "border-green-300 text-green-800 dark:border-green-800 dark:text-green-300",
      )}
    >
      {label}
    </span>
  );
}

function DayLines({ items }: { items: DiaryItem[] }) {
  const groups = groupByDay(items);
  return scrollPane(
    <div className="px-3 pb-4">
      {groups.map((group) => (
        <section key={group.dayKey}>
          <h3 className="sticky top-0 z-10 bg-background py-2 text-xs font-semibold text-muted-foreground">
            {group.day}
          </h3>
          <ul>
            {group.items.map((item) => {
              const Icon = iconFor(item);
              return (
                <li
                  key={item.id}
                  className={cn(
                    "flex h-10 items-center gap-2 border-b border-border text-sm",
                    item.needsReply && "-mx-3 bg-amber-50 px-3 dark:bg-amber-950/40",
                  )}
                >
                  <Icon className={cn("h-3.5 w-3.5 shrink-0", iconTone(item))} />
                  <span className="w-[4.5rem] shrink-0 text-xs tabular-nums text-muted-foreground">
                    {item.time}
                  </span>
                  <span className="w-[4.6rem] shrink-0 text-xs font-semibold">
                    {kindShort(item)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{lineText(item)}</span>
                  {item.needsReply && (
                    <span className="shrink-0 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      Needs reply
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>,
  );
}

function iconFor(item: DiaryItem): LucideIcon {
  switch (item.kind) {
    case "email":
      return Mail;
    case "sms":
      return MessageSquare;
    case "note":
      return StickyNote;
    case "quote":
      return FileText;
    case "invoice":
      return Receipt;
    case "call":
      return Phone;
    case "photo":
      return Camera;
    case "status":
      return Flag;
    default: {
      const _never: never = item.kind;
      return _never;
    }
  }
}

function iconTone(item: DiaryItem): string {
  if (item.invoiceStage === "xero") return "text-sky-600 dark:text-sky-300";
  if (item.invoiceStage === "paid") return "text-green-600 dark:text-green-400";
  if (item.invoiceStage === "created") return "text-muted-foreground";
  switch (item.kind) {
    case "email":
      return "text-blue-600 dark:text-blue-300";
    case "sms":
      return "text-emerald-600 dark:text-emerald-400";
    case "quote":
      return "text-violet-600 dark:text-violet-300";
    case "note":
      return "text-amber-600 dark:text-amber-300";
    case "call":
      return "text-indigo-600 dark:text-indigo-300";
    case "photo":
      return "text-pink-600 dark:text-pink-300";
    default:
      return "text-muted-foreground";
  }
}

function InboxList({ items }: { items: DiaryItem[] }) {
  const newestFirst = [...items].reverse();
  const initial = newestFirst.find((item) => item.needsReply)?.id ?? null;
  const [openId, setOpenId] = useState<string | null>(initial);

  return scrollPane(
    <ul>
      {newestFirst.map((item) => {
        const open = openId === item.id;
        const word = directionWord(item);
        return (
          <li key={item.id} className="border-b border-border">
            <button
              type="button"
              className={cn(
                "flex w-full items-start gap-2 px-3 py-2.5 text-left",
                item.needsReply && "bg-amber-50 dark:bg-amber-950/40",
              )}
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : item.id)}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex h-6 w-10 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                  word === "In" && "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-100",
                  word === "Out" && "bg-foreground text-background",
                  word === "Job" && "bg-muted text-muted-foreground",
                )}
              >
                {word}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-medium">{kindLabel(item)}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    {item.stamp}
                  </span>
                </span>
                <span className={cn("mt-0.5 block text-sm text-muted-foreground", open ? "leading-snug" : "truncate")}>
                  {item.kind === "quote" || item.kind === "invoice"
                    ? `${item.title}${item.amount ? ` · ${item.amount}` : ""}${open ? ` · ${item.detail}` : ""}`
                    : open
                      ? item.detail
                      : lineText(item)}
                </span>
                {item.needsReply && (
                  <span className="mt-1 block text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    Needs reply
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>,
  );
}

function JobStacks({ items }: { items: DiaryItem[] }) {
  const messages = items.filter(
    (item) => item.kind === "email" || item.kind === "sms" || item.kind === "call",
  );
  const quote = items.find((item) => item.kind === "quote");
  const invoices = items.filter((item) => item.kind === "invoice");
  const notes = items.filter(
    (item) => item.kind === "note" || item.kind === "photo" || item.kind === "status",
  );

  return scrollPane(
    <div className="mx-auto flex w-full max-w-lg flex-col gap-3 px-3 py-3">
      <Stack title="Messages">
        <ul className="flex flex-col">
          {messages.map((item) => (
            <li
              key={item.id}
              className={cn(
                "border-b border-border py-2 last:border-b-0",
                item.needsReply && "-mx-3 bg-amber-50 px-3 dark:bg-amber-950/40",
              )}
            >
              <p className="text-[11px] text-muted-foreground">
                {kindLabel(item)} · {item.person} · {item.stamp}
              </p>
              <p className="text-sm leading-snug">{item.detail}</p>
              {item.needsReply && (
                <p className="mt-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Needs reply
                </p>
              )}
            </li>
          ))}
        </ul>
      </Stack>

      <Stack title="Money">
        {quote && (
          <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-violet-700 dark:text-violet-300">
                Quote sent · {quote.stamp}
              </p>
              <p className="truncate text-sm">
                {quote.title} · {quote.detail}
              </p>
            </div>
            <p className="shrink-0 text-sm font-semibold">{quote.amount}</p>
          </div>
        )}
        <p className="pt-2 text-sm font-semibold">
          INV-2091{invoices[0]?.amount ? ` · ${invoices[0].amount}` : ""}
        </p>
        <ol className="mt-2">
          {invoices.map((item, index) => (
            <li key={item.id} className="flex gap-3">
              <span className="flex w-3 flex-col items-center">
                <span
                  className={cn(
                    "mt-1 h-2.5 w-2.5 rounded-full",
                    item.invoiceStage === "created" && "border-2 border-muted-foreground bg-transparent",
                    item.invoiceStage === "xero" && "bg-sky-600",
                    item.invoiceStage === "paid" && "bg-green-600",
                  )}
                />
                {index < invoices.length - 1 && <span className="my-0.5 w-px flex-1 bg-border" />}
              </span>
              <span className="min-w-0 pb-3">
                <span className="flex items-center gap-2">
                  <span className="text-sm font-medium">{kindLabel(item)}</span>
                  {item.invoiceStage && <MoneyPill stage={item.invoiceStage} />}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {item.day} · {item.time} · {item.detail}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </Stack>

      <Stack title="Notes">
        <ul className="flex flex-col gap-3">
          {notes.map((item) => (
            <li key={item.id}>
              <p className="text-[11px] text-muted-foreground">
                {kindLabel(item)} · {item.person} · {item.stamp}
              </p>
              {item.kind === "photo" ? (
                <PhotoThumb caption={`${item.title}. ${item.detail}`} />
              ) : (
                <p className="text-sm leading-snug">
                  {item.kind === "status" ? item.title : item.detail}
                  {item.kind === "status" ? ` · ${item.detail}` : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Stack>
    </div>,
  );
}

function Stack({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card px-3 py-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function ColourLedger({ items }: { items: DiaryItem[] }) {
  return scrollPane(
    <ul className="pb-4">
      {items.map((item) => (
        <li
          key={item.id}
          className={cn(
            "flex items-center gap-3 border-b border-border border-l-4 py-2 pl-3 pr-3",
            railClass(item),
            item.needsReply && "bg-amber-50 dark:bg-amber-950/40",
          )}
        >
          <span className="w-[6.2rem] shrink-0 text-xs tabular-nums text-muted-foreground">
            {item.stamp}
          </span>
          <span className="w-[6.5rem] shrink-0 text-xs font-semibold">{kindShort(item)}</span>
          <span className="min-w-0 flex-1 truncate text-sm">{lineText(item)}</span>
          {item.needsReply && (
            <span className="shrink-0 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              Needs reply
            </span>
          )}
        </li>
      ))}
    </ul>,
  );
}

function railClass(item: DiaryItem): string {
  if (item.invoiceStage === "created") return "border-l-slate-400";
  if (item.invoiceStage === "xero") return "border-l-sky-600";
  if (item.invoiceStage === "paid") return "border-l-green-600";
  switch (item.kind) {
    case "email":
      return "border-l-blue-600";
    case "sms":
      return "border-l-emerald-600";
    case "note":
      return "border-l-amber-500";
    case "quote":
      return "border-l-violet-600";
    case "call":
      return "border-l-indigo-600";
    case "photo":
      return "border-l-pink-600";
    case "status":
      return "border-l-zinc-400";
    default:
      return "border-l-border";
  }
}

function PhotoThumb({ caption }: { caption: string }) {
  return (
    <figure className="mt-1 w-full max-w-[16rem] overflow-hidden rounded-lg border border-border bg-muted">
      <div className="flex h-12 items-end bg-gradient-to-b from-emerald-800 to-stone-600 px-2 py-1.5">
        <Camera className="h-4 w-4 text-white/90" />
      </div>
      <figcaption className="px-2 py-1 text-xs text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}
