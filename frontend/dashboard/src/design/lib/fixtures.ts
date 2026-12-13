const DAY = 864e5;
export const manilaMidnight = (now: number, offsetDays = 0) => {
  const date = new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  return new Date(`${date}T00:00:00+08:00`).getTime() + offsetDays * DAY;
};
export const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

