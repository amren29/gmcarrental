import { OUTSIDE_DAILY_FEE, rentalDays, type Trip } from "./rental";

type Area = { destination?: string; outsideSandakan?: boolean };

function placeNames(value = "") {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Match stops anywhere in a multi-town route. Avoid substrings in addresses,
// and keep the explicit outside option for places we don't recognise.
const outsideTown = /(?:^| )(?:k ?k(?! (?:super ?mart|mart|supermarket)(?: |$))|kkia|bki|kota ?kinabalu|kota ?belud|kota ?marudu|tawau|twu|lahad ?datu|ldu|beluran|telupid|ranau|kinabatangan|sukau|bilit|semporna|kundasang|tuaran|beaufort|tongod|keningau|kunak|labuan|kudat|pitas|sipitang|tambunan|kuala ?penyu|papar|tenom|putatan|nabawan|membakut|penampang|paitan|inanam|menggatal|tanjung ?aru|tamparuli|tungku|(?:outside|luar)(?: kawasan)? sandakan)(?: |$)/u;

export function requiresOutside(destination?: string) {
  const route = placeNames(destination);
  return outsideTown.test(route) || /亚庇|亞庇|哥打京那巴鲁|哥打京那巴魯|斗湖|仙本那|拿笃|拿篤|昆达山|昆達山/u.test(route);
}

export function needsAreaReview({ destination, outsideSandakan }: Area) {
  return !!destination && !outsideSandakan &&
    !/^(?:sandakan(?: airport| town| city| sdk)?|sdk|sepilok|sibuga|bandar sandakan|山打根)$/u.test(placeNames(destination));
}

export const areaError = "This destination is outside Sandakan. Check the travel area and review the updated price.";

export function validAreaQuote({ destination, outsideSandakan, trip, quote }: Area & {
  trip: Trip; quote: { days: number; outsideFee?: number };
}) {
  if (!outsideSandakan) return !requiresOutside(destination) && !quote.outsideFee;
  const days = rentalDays(trip);
  return days >= 2 && days === quote.days && quote.outsideFee === days * OUTSIDE_DAILY_FEE;
}
