export const ORDER_STEPS = [
  { status: "PLACED", label: "PLACED" },
  { status: "ACCEPTED", label: "ACCEPTED" },
  { status: "PREPARING", label: "PREPARING" },
  { status: "OUT_FOR_DELIVERY", label: "OUT_FOR_DELIVERY" },
  { status: "DELIVERED", label: "DELIVERED" },
] as const;

export function orderStatusLabel(status: string): string {
  if (status === "CANCELLED") return "CANCELLED";
  return ORDER_STEPS.find((step) => step.status === status)?.label ?? status;
}
