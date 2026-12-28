/**
 * Abbreviations accepted in the North American veterinary technician examination, sorted by use.
 * Every entry is in the source list; the caution on SID is from the FDA (Center for Veterinary
 * Medicine). Add an entry only with a source that carries it.
 */
export const ABBREVIATION_SOURCES = [
  {
    label: "AAVSB accepted abbreviations (2023)",
    url: "https://nvvetboard.nv.gov/uploadedFiles/nvvetboardnvgov/content/Applicants/VTNE%20Abbreviations%20List.pdf",
  },
  {
    label: "FDA on medication errors in animals",
    url: "https://www.fda.gov/animal-veterinary/resources-you/microgram-prevention-worth-milligram-cure-preventing-medication-errors-animals",
  },
];

export interface AbbreviationGroup {
  title: string;
  items: [short: string, meaning: string][];
}

export const ABBREVIATIONS: AbbreviationGroup[] = [
  {
    title: "Prescriptions",
    items: [
      ["ad lib", "As much as desired"],
      ["BID", "Twice a day"],
      ["NPO", "Nothing by mouth"],
      ["PRN", "As needed"],
      ["QD", "Once a day"],
      ["QID", "Four times a day"],
      ["SID", "Once a day. Can be misread as BID or QID, so write it out in full"],
      ["TID", "Three times a day"],
    ],
  },
  {
    title: "Routes",
    items: [
      ["ID", "Intradermal"],
      ["IM", "Intramuscular"],
      ["IO", "Intraosseous"],
      ["IP", "Intraperitoneal"],
      ["IV", "Intravenous"],
      ["PO", "By mouth"],
      ["SC, SQ", "Subcutaneous"],
      ["AD", "Right ear"],
      ["AS", "Left ear"],
      ["AU", "Both ears"],
      ["OD", "Right eye"],
      ["OS", "Left eye"],
      ["OU", "Both eyes"],
    ],
  },
  {
    title: "Examination and patient",
    items: [
      ["BAR", "Bright, alert, responsive"],
      ["BS", "Body score"],
      ["CRT", "Capillary refill time"],
      ["FS", "Female, spayed"],
      ["MN", "Male, neutered"],
      ["TPR", "Temperature, pulse, respiration"],
      ["VCPR", "Veterinarian-client-patient relationship"],
    ],
  },
  {
    title: "Laboratory",
    items: [
      ["ALT", "Alanine aminotransferase"],
      ["AST", "Aspartate aminotransferase"],
      ["BAL", "Bronchoalveolar lavage"],
      ["BMBT", "Buccal mucosal bleeding time"],
      ["BUN", "Blood urea nitrogen"],
      ["Ca", "Calcium"],
      ["CBC", "Complete blood count"],
      ["CK", "Creatine kinase"],
      ["DTM", "Dermatophyte test medium"],
      ["EDTA", "Ethylenediaminetetraacetic acid"],
      ["ELISA", "Enzyme-linked immunosorbent assay"],
      ["FNA", "Fine needle aspirate"],
      ["HCT", "Hematocrit"],
      ["Hgb", "Hemoglobin"],
      ["K", "Potassium"],
      ["MCH", "Mean corpuscular hemoglobin"],
      ["MCHC", "Mean corpuscular hemoglobin concentration"],
      ["MCV", "Mean corpuscular volume"],
      ["NRBC", "Nucleated red blood cell"],
      ["PCV", "Packed cell volume"],
      ["PT", "Prothrombin time"],
      ["PTT", "Partial thromboplastin time"],
      ["RBC", "Red blood cell"],
      ["T3", "Triiodothyronine"],
      ["T4", "Thyroxine"],
      ["TP", "Total protein"],
      ["TSH", "Thyroid stimulating hormone"],
      ["UA", "Urinalysis"],
      ["WBC", "White blood cell"],
    ],
  },
  {
    title: "Conditions and surgery",
    items: [
      ["FeLV", "Feline leukemia virus"],
      ["FIP", "Feline infectious peritonitis"],
      ["FIV", "Feline immunodeficiency virus"],
      ["GDV", "Gastric dilatation-volvulus"],
      ["LDA", "Left displaced abomasum"],
      ["RDA", "Right displaced abomasum"],
      ["OHE, OVH", "Ovariohysterectomy"],
    ],
  },
  {
    title: "Anesthesia, fluids and critical care",
    items: [
      ["BSA", "Body surface area"],
      ["CPCR", "Cardiopulmonary cerebral resuscitation"],
      ["CPR", "Cardiopulmonary resuscitation"],
      ["CRI", "Constant rate infusion"],
      ["CVP", "Central venous pressure"],
      ["ECG, EKG", "Electrocardiogram"],
      ["ETCO2", "End-tidal carbon dioxide"],
      ["IPPV", "Intermittent positive pressure ventilation"],
      ["LRS", "Lactated Ringer's solution"],
      ["MAP", "Mean arterial pressure"],
      ["NSAID", "Non-steroidal anti-inflammatory drug"],
      ["SpO2", "Oxygen saturation by pulse oximeter"],
      ["TIVA", "Total intravenous anesthesia"],
      ["VT", "Tidal volume"],
    ],
  },
  {
    title: "Body systems and imaging",
    items: [
      ["AP", "Anterior-posterior"],
      ["VD", "Ventrodorsal"],
      ["AV", "Atrioventricular"],
      ["SA", "Sinoatrial"],
      ["CNS", "Central nervous system"],
      ["GI", "Gastrointestinal"],
      ["kVp", "Kilovolt peak"],
      ["mAs", "Milliampere seconds"],
    ],
  },
  {
    title: "Units",
    items: [
      ["mcg, µg", "Microgram"],
      ["mEq", "Milliequivalent"],
      ["cc", "Cubic centimeter"],
      ["gr", "Grain, not gram"],
      ["gtt", "Drops"],
      ["ppm", "Parts per million"],
      ["psi", "Pounds per square inch"],
      ["mm Hg", "Millimeters of mercury"],
      ["cm H2O", "Centimeters of water"],
      ["kPa", "Kilopascal"],
    ],
  },
];

const plain = (s: string) => s.toLowerCase().replace(/[.\s/]/g, "");

/** Groups with only the matching entries: "b.i.d.", "bid" and "twice" all find BID. */
export function findAbbreviations(query: string): AbbreviationGroup[] {
  const q = plain(query);
  if (!q) return ABBREVIATIONS;
  return ABBREVIATIONS.map((g) => ({
    ...g,
    items: g.items.filter(
      ([short, meaning]) => plain(short).includes(q) || plain(meaning).includes(q),
    ),
  })).filter((g) => g.items.length > 0);
}
