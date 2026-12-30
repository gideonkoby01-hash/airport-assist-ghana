// Search for a pick-list: every word typed must appear in the person's name or phone number, in any order, ignoring capitals,
// accents and spacing in the number (so "0244", "024 4" and "+233 24 4" all find 0244...). An empty search keeps everyone.
const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const digits = (s) => String(s ?? "").replace(/\D/g, "");
const localDigits = (s) => digits(s).replace(/^233/, "0");

export function matchesSearch(person, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const name = plain(person.full_name);
  const phone = localDigits(person.phone_number);
  const phoneAll = digits(person.phone_number);
  return words.every((w) => {
    if (name.includes(w)) return true;
    const d = digits(w);
    return d.length > 0 && d === w.replace(/[^\d]/g, "") && (phone.includes(localDigits(d)) || phoneAll.includes(d));
  });
}

export const filterPeople = (people, query) => people.filter((p) => matchesSearch(p, query));
