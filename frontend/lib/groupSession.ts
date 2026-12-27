const GROUP_KEY = "twiggy_group_code";

export function setActiveGroup(code: string) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(GROUP_KEY, code.toUpperCase());
  window.dispatchEvent(new Event("twiggy-group-changed"));
}

export function getActiveGroup() {
  if (typeof window === "undefined") return "";
  return sessionStorage.getItem(GROUP_KEY) || "";
}

export function clearActiveGroup() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(GROUP_KEY);
  window.dispatchEvent(new Event("twiggy-group-changed"));
}
