/** Original price struck through, discounted price beside it. */
export function StruckPrice({
  original,
  current,
  format,
}: {
  original: number;
  current: number;
  format: (amount: number) => string;
}) {
  const discounted = original > current + 0.004;
  if (!discounted) {
    return <span className="tabular-nums">{format(current)}</span>;
  }
  return (
    <span className="inline-flex items-baseline justify-end gap-1.5 tabular-nums whitespace-nowrap">
      <span className="line-through text-gray-400">{format(original)}</span>
      <span>{format(current)}</span>
    </span>
  );
}
