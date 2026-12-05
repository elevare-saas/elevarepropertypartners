/* WhatsApp is the website's first contact. The number comes from the database (dashboard → Website settings),
   loaded before the page renders, with a built-in fallback (concierge/data.ts → CONFIG) if that fails. */
import {CONFIG} from '@/concierge/data';

export const whatsappUrl = (text: string) => `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(text)}`;
