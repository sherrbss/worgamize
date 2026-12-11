export const PRINT_DRAG_TYPE = "application/x-worgamize-print";

let currentId: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function beginPrintDrag(id: string) {
  currentId = id;
  emit();
}

export function endPrintDrag() {
  if (!currentId) return;
  currentId = null;
  emit();
}

export function currentPrintDrag() {
  return currentId;
}

export function subscribePrintDrag(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isPrintDrag(transfer: DataTransfer | null) {
  if (!transfer) return false;
  return [...transfer.types].includes(PRINT_DRAG_TYPE);
}

export function printIdFromDrop(transfer: DataTransfer | null) {
  const fromEvent = transfer?.getData(PRINT_DRAG_TYPE);
  return fromEvent || currentId || "";
}
