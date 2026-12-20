export type PoNotesMeta = {
  po_date?: string | null;
  delivery_date?: string | null;
  po_expire_date?: string | null;
  purchase_type?: string | null;
  payment_method?: string | null;
};

/** Split user-visible notes from embedded PO metadata stored in purchase_orders.notes. */
export function parsePoNotes(notes: string | null | undefined): {
  userNotes: string;
  meta: PoNotesMeta;
} {
  if (!notes || !String(notes).trim()) {
    return { userNotes: "", meta: {} };
  }
  const lines = String(notes).split("\n");
  let userNotes = "";
  let meta: PoNotesMeta = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("__po_meta__:")) {
      try {
        meta = JSON.parse(trimmed.slice("__po_meta__:".length)) as PoNotesMeta;
      } catch {
        /* ignore malformed meta */
      }
    } else if (trimmed) {
      userNotes = userNotes ? `${userNotes}\n${line}` : line;
    }
  }
  return { userNotes, meta };
}

function sliceDate(value: string | null | undefined): string {
  if (!value) return "";
  return String(value).split("T")[0].split(" ")[0];
}

export function dateFromPoRecord(
  metaValue: string | null | undefined,
  fallback: string | null | undefined
): string {
  const fromMeta = sliceDate(metaValue);
  if (fromMeta) return fromMeta;
  return sliceDate(fallback);
}
