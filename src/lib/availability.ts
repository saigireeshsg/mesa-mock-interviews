export const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] as const;
export const PARTS = [["morning", "Morning", "9–12"], ["afternoon", "Afternoon", "12–5"], ["evening", "Evening", "5–9"]] as const;
export const list = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
