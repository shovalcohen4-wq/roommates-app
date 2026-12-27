export interface TourRoom { id: string; name: string; kind: 'photo' | 'pano' | 'walk'; width: number; height: number }
/** חדר עם מקום על המפה ופתחים. yaw = כיוון הפתח בתמונת 360°, מ-0 עד 1 (סיבוב מלא) */
export interface TourStop extends TourRoom { pos: { x: number; y: number }; links: { to: string; yaw: number }[] }

/** מספר הפריימים שנשמרים מכל סרטון; גובה פריים = height / WALK_FRAMES */
export const WALK_FRAMES = 24;

const PER_ROW = 4;
const mod1 = (n: number) => ((n % 1) + 1) % 1;

/** כיוון על המפה מחדר לחדר: 0 = למעלה, עם כיוון השעון. המפה מימין לשמאל, ולכן ציר x הפוך */
export function bearing(from: TourStop['pos'], to: TourStop['pos']): number {
  return mod1(Math.atan2(from.x - to.x, from.y - to.y) / (2 * Math.PI));
}

/** חדרים שהועלו מחוברים לפי הסדר, ומסודרים על המפה בשורות הלוך ושוב כך ששכנים תמיד צמודים */
export function layoutTour(rooms: TourRoom[]): TourStop[] {
  const pos = rooms.map((_, i) => {
    const y = Math.floor(i / PER_ROW), k = i % PER_ROW;
    return { x: y % 2 ? PER_ROW - 1 - k : k, y };
  });
  return rooms.map((r, i) => ({
    ...r, pos: pos[i],
    links: [i - 1, i + 1].filter((j) => rooms[j]).map((j) => ({ to: rooms[j].id, yaw: bearing(pos[i], pos[j]) })),
  }));
}

/** ההפרש בין כיוונים בדרך הקצרה, מ-0.5- עד 0.5 */
export const turnTo = (from: number, to: number) => mod1(to - from + 0.5) - 0.5;

/** לאן להסתכל כשנכנסים: בגב לפתח שממנו הגענו, ובתחילת הסיור אל הפתח הראשון */
export function entryYaw(room: TourStop, from?: string): number {
  const back = room.links.find((l) => l.to === from);
  return back ? mod1(back.yaw + 0.5) : room.links[0]?.yaw ?? 0.5;
}
