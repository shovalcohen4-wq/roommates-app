import type { Listing } from './types';

// מודעות לדוגמה, להרצה והדגמה בלבד. מוצגות רק כשאין אף מודעה אמיתית,
// ולא נשמרות במסד. כדי לבטל: VITE_DEMO_LISTINGS=false
export const DEMO_ENABLED = import.meta.env.VITE_DEMO_LISTINGS !== 'false';

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const demo = (
  id: string, publisher_type: Listing['publisher_type'], city: string, rooms: number, price: number,
  days: number, description: string,
): Listing => ({
  id: `demo-${id}`, publisher_id: 'demo', publisher_type, city, rooms, price,
  entry_date: inDays(days), description, contact_name: '', contact_phone: '', created_at: inDays(0),
  smoking: false, pets: description.includes('חיות מחמד'), parking: false,
  closed_at: null, closed_name: null, closed_start: null, tour_rooms: id === '1' || id === '2' ? 4 : 0, // הסיורים עצמם ב-demoTour.ts
});

export const DEMO_LISTINGS: Listing[] = [
  demo('1', 'landlord', 'תל אביב', 3, 7800, 9, 'דירת 3 חדרים משופצת, קומה 2 עם מעלית. מרוהטת חלקית.'),
  demo('2', 'tenants', 'תל אביב', 4, 2900, 23, 'חדר פנוי בדירת 4 שותפים, עם מיטה וארון.'),
  demo('3', 'tenants', 'רמת גן', 3, 2500, 40, 'חדר עם מרפסת, קרוב לרכבת. מותר עם חיות מחמד.'),
  demo('4', 'landlord', 'גבעתיים', 2, 5200, 45, 'דירת 2 חדרים שקטה, ועד בית כלול במחיר.'),
  demo('5', 'landlord', 'ירושלים', 2.5, 4600, 30, 'דירה מוארת ליד הרכבת הקלה.'),
  demo('6', 'tenants', 'חיפה', 3, 1800, 14, 'מחפשים שותפה לדירה ליד הטכניון.'),
];
