import type { Location } from "../types";
import { LOCATIONS } from "./catalogue";

export type SiteSettings = {
  locations: Location[];
  airportPickupFee?: number;
  phone: string;
  whatsapp: string;
  email: string;
  revision: number;
};

export const DEFAULT_SETTINGS: SiteSettings = {
  locations: LOCATIONS, phone: "", whatsapp: "", email: "", revision: 0,
};
