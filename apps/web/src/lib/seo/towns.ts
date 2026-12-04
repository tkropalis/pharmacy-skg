import { cityById } from '@pharmacy-skg/core';
import type { Locale } from '@pharmacy-skg/core';

type Names = Readonly<Record<Locale, string>>;

/**
 * The towns people type when they search an area's duty list ("εφημερεύοντα φαρμακεία βόλος"),
 * where the area is named after something else: its largest one or two in data/<id>/. Areas
 * named after their town, and island groups with no main town, are not listed.
 */
export const MAIN_TOWNS: Readonly<Record<string, readonly Names[]>> = {
  achaia: [{ el: 'Πάτρα', en: 'Patras' }],
  argolida: [
    { el: 'Άργος', en: 'Argos' },
    { el: 'Ναύπλιο', en: 'Nafplio' },
  ],
  arkadia: [{ el: 'Τρίπολη', en: 'Tripoli' }],
  attiki: [{ el: 'Αθήνα', en: 'Athens' }],
  dodecanese: [
    { el: 'Ρόδος', en: 'Rhodes' },
    { el: 'Κως', en: 'Kos' },
  ],
  evia: [{ el: 'Χαλκίδα', en: 'Chalkida' }],
  evros: [
    { el: 'Αλεξανδρούπολη', en: 'Alexandroupoli' },
    { el: 'Ορεστιάδα', en: 'Orestiada' },
  ],
  fthiotida: [{ el: 'Λαμία', en: 'Lamia' }],
  ilia: [
    { el: 'Πύργος', en: 'Pyrgos' },
    { el: 'Αμαλιάδα', en: 'Amaliada' },
  ],
  imathia: [
    { el: 'Βέροια', en: 'Veria' },
    { el: 'Νάουσα', en: 'Naousa' },
  ],
  korinthia: [
    { el: 'Κόρινθος', en: 'Corinth' },
    { el: 'Λουτράκι', en: 'Loutraki' },
  ],
  kozani: [
    { el: 'Κοζάνη', en: 'Kozani' },
    { el: 'Πτολεμαΐδα', en: 'Ptolemaida' },
  ],
  lakonia: [{ el: 'Σπάρτη', en: 'Sparta' }],
  lasithi: [
    { el: 'Ιεράπετρα', en: 'Ierapetra' },
    { el: 'Άγιος Νικόλαος', en: 'Agios Nikolaos' },
  ],
  magnesia: [{ el: 'Βόλος', en: 'Volos' }],
  messinia: [{ el: 'Καλαμάτα', en: 'Kalamata' }],
  pella: [
    { el: 'Γιαννιτσά', en: 'Giannitsa' },
    { el: 'Έδεσσα', en: 'Edessa' },
  ],
  pieria: [{ el: 'Κατερίνη', en: 'Katerini' }],
  thesprotia: [{ el: 'Ηγουμενίτσα', en: 'Igoumenitsa' }],
};

/** Whether a locality is one of its area's main towns (its duty pages name it). */
export function isMainTown(cityId: string, locality: string): boolean {
  return (MAIN_TOWNS[cityId] ?? []).some((town) => town.el === locality);
}

/**
 * An area as people search for it, for the titles and headings of its duty pages: its main towns
 * and then the area ("Βόλος, Μαγνησία", "Ρόδος και Κως, Δωδεκάνησα"), the area alone when it is
 * named after its town, and the area too when its first town shares its name ("Κοζάνη και
 * Πτολεμαΐδα").
 */
export function searchPlace(cityId: string, locale: Locale): string {
  const area = cityById(cityId)?.name[locale] ?? cityId;
  const towns = (MAIN_TOWNS[cityId] ?? []).map((town) => town[locale]);
  if (towns.length === 0) return area;
  const joined = towns.join(locale === 'el' ? ' και ' : ' and ');
  return towns[0] === area ? joined : `${joined}, ${area}`;
}
