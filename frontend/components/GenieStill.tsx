export const GENIE_ICON = "/brand/genie-call-icon.png";

const STILLS = {
  wave: GENIE_ICON,
  cheer: GENIE_ICON,
  plate: GENIE_ICON,
  thumbs: GENIE_ICON,
} as const;

export function GenieStill({
  pose = "wave",
  alt = "Twiggy Genie",
  className = "h-24 w-auto",
}: {
  pose?: keyof typeof STILLS;
  alt?: string;
  className?: string;
}) {
  return <img src={STILLS[pose]} alt={alt} className={`object-contain ${className}`} />;
}

export function orderGeniePose(status: string): keyof typeof STILLS {
  if (status === "PLACED") return "cheer";
  if (status === "ACCEPTED") return "wave";
  if (status === "PREPARING") return "plate";
  if (status === "OUT_FOR_DELIVERY") return "plate";
  if (status === "DELIVERED") return "thumbs";
  return "wave";
}

export function orderGenieMotion(status: string): string {
  if (status === "PLACED") return "genie-placed";
  if (status === "ACCEPTED") return "genie-accepted";
  if (status === "PREPARING") return "genie-preparing";
  if (status === "OUT_FOR_DELIVERY") return "genie-delivery";
  if (status === "DELIVERED") return "genie-delivered";
  return "genie-placed";
}
