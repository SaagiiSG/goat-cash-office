/** A glass label over a room (spec §9): its name, and for a team wing how many bots the team has. Bottom centre on the anchor. */
export function RoomLabel({ name, count }: { name: string; count?: number }) {
  return (
    <div className="dark glass pointer-events-none absolute bottom-0 left-0 flex max-w-60 -translate-x-1/2 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] max-md:max-w-32 max-md:px-1.5 max-md:text-[10px] leading-4 font-semibold tracking-[0.08em] whitespace-nowrap uppercase">
      <span className="truncate">{name}</span>
      {count !== undefined && (
        <>
          <span className="text-muted-foreground" aria-hidden>·</span>
          <span className="text-muted-foreground tabular-nums">{count}</span>
        </>
      )}
    </div>
  )
}
