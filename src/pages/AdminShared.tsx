// Shared atoms for the Admin Panel (Phase 2).

export const aInput =
  "h-11 w-full border border-[#e8e2d8] bg-white px-3.5 text-sm outline-none placeholder:text-[#a89e8f] focus:border-[#c5a46d]";
export const aLabel =
  "mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-[#81796e]";
export const aBtn =
  "inline-flex items-center justify-center gap-2 bg-[#29251f] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#faf8f4] transition hover:bg-[#c5a46d] disabled:opacity-60";
export const aBtnGhost =
  "inline-flex items-center justify-center gap-2 border border-[#e8e2d8] bg-white px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#29251f] transition hover:border-[#c5a46d]";

export function AError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="border border-[#e5c4bb] bg-[#faf1ee] px-4 py-3 text-sm text-[#9c3d2e]">
      {message}
    </p>
  );
}

export const ORDER_STATUSES = [
  "placed",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
] as const;

export function orderStatusStyle(status: string): string {
  switch (status) {
    case "delivered":
    case "completed":
      return "bg-[#eef4ee] text-[#4c6b4f]";
    case "cancelled":
    case "returned":
      return "bg-[#faf1ee] text-[#9c3d2e]";
    case "shipped":
      return "bg-[#eef1f6] text-[#44597a]";
    default:
      return "bg-[#f7f1e3] text-[#a98850]";
  }
}
