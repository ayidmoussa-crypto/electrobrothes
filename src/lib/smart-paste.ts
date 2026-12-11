// Customer details pasted in one go (from WhatsApp, Instagram…) split into the new-order form's fields: name, phone,
// city, address, and whatever is left for the notes. Plain parsing, no AI and no network.
import { normalizeMoroccanPhone } from "./phone";

export type PasteCity = { id: string; names: string[] };
export type PastedCustomer = { name: string; phone: string; cityId: string; cityText: string; address: string; notes: string };

type Field = "name" | "phone" | "city" | "address";

// Labels in Arabic, Darija, French and English. "الحي" also opens many addresses ("الحي المحمدي"), so it counts as a
// label only when a ":" or "-" follows it.
const LABELS: { field: Field; words: string[]; needsSep?: boolean }[] = [
  { field: "name", words: ["الاسم الكامل", "الإسم الكامل", "الاسم", "الإسم", "السمية", "إسم", "اسم", "nom complet", "nom et prénom", "nom", "prénom", "full name", "name"] },
  { field: "phone", words: ["رقم الهاتف", "رقم التليفون", "رقم الواتساب", "الرقم", "الهاتف", "التليفون", "التلفون", "تليفون", "هاتف", "téléphone", "telephone", "numéro", "numero", "tél", "tel", "gsm", "phone"] },
  { field: "city", words: ["المدينة", "مدينة", "ville", "city"] },
  { field: "address", words: ["العنوان", "عنوان", "adresse", "address"] },
  { field: "address", words: ["الحي"], needsSep: true },
];

// Words that make a piece of text an address.
const ADDRESS_WORDS = /(^|[\s,،.])(حي|زنقة|درب|شارع|رقم|عمارة|إقامة|اقامة|الطابق|شقة|بلوك|تجزئة|دوار|قرب|rue|bd|boulevard|av|avenue|hay|bloc|imm|immeuble|résidence|residence|appt|apt|lot|lotissement|derb|douar|quartier|n°|nº|no\.?)(?=$|[\s\d,،.:°])/iu;

// Spellings people type for the big cities → the city's name in the shop's list (Arabic or Latin, as stored).
const CITY_ALIASES: Record<string, string> = {
  casa: "Casablanca", casablanca: "Casablanca", "dar el beida": "Casablanca", "dar lbida": "Casablanca", كازا: "Casablanca", كازابلانكا: "Casablanca", البيضاء: "Casablanca", "الدار البيضاء": "Casablanca", "دار البيضاء": "Casablanca",
  rabat: "Rabat", الرباط: "Rabat", رباط: "Rabat",
  tanger: "Tanger", tangier: "Tanger", tanja: "Tanger", طنجة: "Tanger",
  fes: "Fès", fez: "Fès", fas: "Fès", فاس: "Fès",
  marrakech: "Marrakech", marrakesh: "Marrakech", marrakch: "Marrakech", mrakech: "Marrakech", مراكش: "Marrakech", مراكيش: "Marrakech",
  kenitra: "Kenitra", qnitra: "Kenitra", knitra: "Kenitra", القنيطرة: "Kenitra", قنيطرة: "Kenitra",
  sale: "Salé", sala: "Salé", sla: "Salé", سلا: "Salé",
  meknes: "Meknès", meknas: "Meknès", مكناس: "Meknès",
  agadir: "Agadir", أكادير: "Agadir", اكادير: "Agadir",
  oujda: "Oujda", wejda: "Oujda", وجدة: "Oujda",
  tetouan: "Tetouan", tetuan: "Tetouan", tetwan: "Tetouan", تطوان: "Tetouan",
  temara: "Temara", tmara: "Temara", تمارة: "Temara",
  mohammedia: "Mohammedia", mohamedia: "Mohammedia", المحمدية: "Mohammedia",
  "el jadida": "El Jadida", eljadida: "El Jadida", jadida: "El Jadida", الجديدة: "El Jadida",
  nador: "Nador", الناظور: "Nador",
  "beni mellal": "Beni Mellal", "bni mellal": "Beni Mellal", "بني ملال": "Beni Mellal",
  khouribga: "Khouribga", خريبكة: "Khouribga",
  settat: "Settat", سطات: "Settat",
  berrechid: "Berrechid", برشيد: "Berrechid",
  safi: "Safi", asfi: "Safi", آسفي: "Safi", اسفي: "Safi",
  laayoune: "Laayoune", layoune: "Laayoune", العيون: "Laayoune",
  "al hoceima": "Al Hoceima", hoceima: "Al Hoceima", الحسيمة: "Al Hoceima",
  essaouira: "Essaouira", souira: "Essaouira", الصويرة: "Essaouira",
};

const AR_DIGITS = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** Folds a word for comparing: case, accents, Arabic letter forms and the article "ال" ignored. */
export function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w))
    .join(" ");
}

// A Moroccan number with any spaces, dots or dashes between its digits.
const PHONE = /(?:\+|00)?\s*212[\s.\-]*(?:\(0\)|0)?[\s.\-]*[5-7](?:[\s.\-]*\d){8}|0[\s.\-]*[5-7](?:[\s.\-]*\d){8}/;

/** 0XXXXXXXXX, or null when the text holds no Moroccan number. */
export function findPhone(text: string): { phone: string; match: string } | null {
  const m = PHONE.exec(AR_DIGITS(text));
  // "+212 (0)6…" and "212 06…": the 0 kept after the country code is dropped.
  const e164 = m ? normalizeMoroccanPhone(m[0].replace(/(212[\s.\-]*)(?:\(0\)|0)/, "$1")) : null;
  return m && e164 ? { phone: `0${e164.slice(4)}`, match: m[0] } : null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SEP = "\\s*[:：\\-–]";
const LABEL_RE = new RegExp(
  LABELS.flatMap(({ words, needsSep }) => words.map((w) => `(?:${escapeRe(w)})${needsSep ? SEP : `(?:${SEP})?`}`))
    .sort((a, b) => b.length - a.length)
    .map((w) => `(?<=^|[\\s,،.;:])${w}(?=[\\s:：\\-–]|$)`)
    .join("|"),
  "giu",
);
const labelField = (raw: string): Field => {
  const word = raw.replace(new RegExp(`${SEP}\\s*$`, "u"), "").trim().toLowerCase();
  return LABELS.find((l) => l.words.some((w) => w.toLowerCase() === word))!.field;
};

/** Trims spaces and the dots, commas and dashes left at either end. */
export function tidy(s: string): string {
  return s.replace(/\s+/g, " ").replace(/^[\s.,،;:：\-–]+|[\s.,،;:：\-–]+$/g, "").trim();
}

type CityKey = { id: string; key: string };
function cityKeys(cities: PasteCity[]): CityKey[] {
  const keys: CityKey[] = [];
  for (const c of cities) for (const n of c.names) if (n) keys.push({ id: c.id, key: foldText(n) });
  // Aliases point at a city by its stored name; the first city in the list with that name wins (the list is in the
  // shop's order).
  for (const [alias, target] of Object.entries(CITY_ALIASES)) {
    const t = foldText(target);
    const hit = keys.find((k) => k.key === t);
    if (hit) keys.push({ id: hit.id, key: foldText(alias) });
  }
  return keys.filter((k) => k.key).sort((a, b) => b.key.length - a.key.length);
}

/** The city a piece of text is (exact), or names somewhere as a whole word (loose). */
function cityIn(text: string, keys: CityKey[], exact: boolean): CityKey | null {
  const t = foldText(text);
  if (!t) return null;
  if (exact) return keys.find((k) => k.key === t) ?? null;
  const padded = ` ${t} `;
  return keys.find((k) => k.key.length >= 3 && padded.includes(` ${k.key} `)) ?? null;
}

/** Does this pasted text carry more than a name? A phone, a label or several lines. */
export function looksLikeDetails(text: string): boolean {
  if (/\n/.test(text.trim())) return true;
  if (findPhone(text)) return true;
  if (/[,،;]/.test(text) && ADDRESS_WORDS.test(text)) return true;
  LABEL_RE.lastIndex = 0;
  return LABEL_RE.test(text);
}

export function parsePastedCustomer(text: string, cities: PasteCity[]): PastedCustomer {
  const keys = cityKeys(cities);
  const out = { name: "", phone: "", cityId: "", cityText: "", address: "" };
  const notes: string[] = [];
  const src = AR_DIGITS(text.replace(/\r/g, ""));

  // 1. Labelled values: from the label to the next label or the end of the line.
  const loose: string[] = [];
  LABEL_RE.lastIndex = 0;
  const marks = [...src.matchAll(LABEL_RE)];
  if (marks.length) {
    const head = src.slice(0, marks[0].index);
    if (head.trim()) loose.push(head);
    marks.forEach((m, i) => {
      const from = m.index + m[0].length;
      const to = i + 1 < marks.length ? marks[i + 1].index : src.length;
      const chunk = src.slice(from, to);
      const nl = chunk.indexOf("\n");
      const value = tidy(nl === -1 ? chunk : chunk.slice(0, nl));
      if (nl !== -1 && chunk.slice(nl).trim()) loose.push(chunk.slice(nl));
      const field = labelField(m[0]);
      if (!value) return;
      if (field === "phone") {
        const p = findPhone(value);
        if (p && !out.phone) out.phone = p.phone;
        else notes.push(value);
      } else if (field === "city") {
        const c = cityIn(value, keys, true) ?? cityIn(value, keys, false);
        if (!out.cityText) {
          out.cityText = value;
          out.cityId = c?.id ?? "";
        } else notes.push(value);
      } else if (!out[field]) out[field] = value;
      else notes.push(value);
    });
  } else loose.push(src);

  // 2. The rest, line by line and comma by comma.
  let rest = loose.join("\n");
  if (!out.phone) {
    const p = findPhone(rest);
    if (p) {
      out.phone = p.phone;
      rest = rest.replace(p.match, "\n");
    }
  }
  const addressParts: string[] = [];
  for (const line of rest.split("\n")) {
    const parts = line.split(/[,،;]/).map(tidy).filter(Boolean);
    const cityOnLine = parts.some((p) => cityIn(p, keys, true));
    for (const part of parts) {
      const asCity = cityIn(part, keys, true);
      if (asCity && !out.cityText) {
        out.cityId = asCity.id;
        out.cityText = part;
        continue;
      }
      if (asCity && out.cityId === asCity.id) continue;
      if (findPhone(part)) {
        notes.push(part);
        continue;
      }
      if (ADDRESS_WORDS.test(part) || (cityOnLine && !/^\d+$/.test(part) && out.name)) {
        addressParts.push(part);
        continue;
      }
      if (!out.name && !/\d/.test(part) && part.split(" ").length <= 5) {
        out.name = part;
        continue;
      }
      notes.push(part);
    }
  }
  if (addressParts.length) {
    if (out.address) notes.push(...addressParts);
    else out.address = addressParts.join("، ");
  }

  // 3. No city on its own: one named inside the address ("حي السلام القنيطرة") still picks it.
  if (!out.cityId) {
    const c = cityIn(out.address, keys, false) ?? cityIn(notes.join(" "), keys, false);
    if (c) out.cityId = c.id;
  }
  return { ...out, notes: notes.map(tidy).filter(Boolean).join("\n") };
}
