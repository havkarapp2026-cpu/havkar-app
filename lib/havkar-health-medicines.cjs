/**
 * Curated medicine and herbal encyclopedia.
 * Facts are taken only from openFDA drug labels (CC0) and NCCIH public-domain pages.
 * Informational only. Not a diagnosis, prescription, or dosing recommendation.
 */

"use strict";

const DISCLAIMER =
  "Informational only. Not a diagnosis, prescription or personalized dosing recommendation. HAVKAR does not sell medicines.";

function fdaSource(setId, label) {
  return {
    name: label,
    url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=" + setId,
    license: "openFDA / DailyMed label data, CC0"
  };
}

const MEDICINE_ENTRIES = Object.freeze([
  {
    id: "paracetamol",
    kind: "medicine",
    generic_name: "Paracetamol",
    latin_name: "",
    brand_examples: ["Panadol", "Tachipirina", "Tylenol"],
    active_ingredients: ["paracetamol", "acetaminophen"],
    approved_indications:
      "FDA label: temporarily relieves minor aches and pains and temporarily reduces fever.",
    contraindications:
      "FDA label: do not use if allergic to acetaminophen, and do not use with any other drug containing acetaminophen.",
    side_effects:
      "FDA label: severe liver damage may occur if more than 4,000 mg of acetaminophen is taken in 24 hours, or with 3 or more alcoholic drinks every day while using the product.",
    interactions:
      "FDA label: ask a doctor or pharmacist before use if taking the blood thinner warfarin.",
    pregnancy_pediatric:
      "FDA label: if pregnant or breast-feeding, ask a health professional before use. Children under 12 years: ask a doctor.",
    sources: [
      fdaSource("0005aafa-08f8-4990-a54d-cc097195708f", "DailyMed acetaminophen label"),
      {
        name: "openFDA drug label API",
        url: "https://open.fda.gov/apis/drug/label/",
        license: "CC0"
      }
    ],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "ibuprofen",
    kind: "medicine",
    generic_name: "Ibuprofen",
    latin_name: "",
    brand_examples: ["Nurofen", "Moment"],
    active_ingredients: ["ibuprofen"],
    approved_indications:
      "FDA label: temporarily relieves minor aches and pains and temporarily reduces fever.",
    contraindications:
      "FDA label: do not use if you have ever had an allergic reaction to any other pain reliever/fever reducer, or right before or after heart surgery.",
    side_effects:
      "FDA label: this product contains an NSAID, which may cause severe stomach bleeding. NSAIDs, except aspirin, increase the risk of heart attack, heart failure, and stroke.",
    interactions:
      "FDA label: ask a doctor before use if taking a blood thinner or steroid drug.",
    pregnancy_pediatric:
      "FDA label: do not use ibuprofen at 20 weeks or later in pregnancy unless directed by a doctor.",
    sources: [
      fdaSource("00653b7c-7099-487e-9a01-e89781c21323", "DailyMed ibuprofen label"),
      {
        name: "openFDA drug label API",
        url: "https://open.fda.gov/apis/drug/label/",
        license: "CC0"
      }
    ],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "aspirin",
    kind: "medicine",
    generic_name: "Aspirin",
    latin_name: "",
    brand_examples: ["Low Dose Aspirin"],
    active_ingredients: ["aspirin"],
    approved_indications:
      "FDA label: for the temporary relief of minor aches and pains or as recommended by a doctor. Because of its delayed action, this product will not provide fast relief of headaches or other symptoms needing immediate relief.",
    contraindications:
      "FDA label: do not use if allergic to aspirin or any other pain reliever/fever reducer.",
    side_effects:
      "FDA label: this product contains an NSAID, which may cause severe stomach bleeding. Children and teenagers who have or are recovering from chicken pox or flu-like symptoms should not use this product because of Reye's syndrome.",
    interactions:
      "FDA label: the chance of stomach bleeding is higher if taking a blood thinning (anticoagulant) or steroid drug, or other drugs containing NSAIDs.",
    pregnancy_pediatric:
      "FDA label: it is especially important not to use aspirin during the last 3 months of pregnancy unless directed by a doctor.",
    sources: [fdaSource("0058175f-3474-40c3-a046-6cfaec86d84b", "DailyMed aspirin label")],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "loratadine",
    kind: "medicine",
    generic_name: "Loratadine",
    latin_name: "",
    brand_examples: ["Clarityn", "Claritin"],
    active_ingredients: ["loratadine"],
    approved_indications:
      "FDA label: temporarily relieves hay fever or other upper respiratory allergy symptoms, including runny nose, itchy watery eyes, sneezing, and itching of the nose or throat.",
    contraindications:
      "FDA label: do not use if you have ever had an allergic reaction to this product or any of its ingredients.",
    side_effects: "FDA label: taking more than directed may cause drowsiness.",
    interactions: "FDA label: ask a doctor before use if you have liver or kidney disease.",
    pregnancy_pediatric: "FDA label: if pregnant or breast-feeding, ask a health professional before use.",
    sources: [fdaSource("0038bc38-c205-4d8d-ab78-1abbcd76829e", "DailyMed loratadine label")],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "cetirizine",
    kind: "medicine",
    generic_name: "Cetirizine",
    latin_name: "",
    brand_examples: ["Zyrtec"],
    active_ingredients: ["cetirizine hydrochloride"],
    approved_indications:
      "FDA label: temporarily relieves hay fever or other upper respiratory allergy symptoms, including runny nose, sneezing, itchy watery eyes, and itching of the nose or throat.",
    contraindications:
      "FDA label: do not use if allergic to this product, its ingredients, or an antihistamine containing hydroxyzine.",
    side_effects: "FDA label: drowsiness may occur. Avoid alcoholic drinks.",
    interactions: "FDA label: ask a doctor or pharmacist before use if taking tranquilizers or sedatives.",
    pregnancy_pediatric:
      "FDA label: if breast-feeding, not recommended. If pregnant, ask a health professional before use.",
    sources: [fdaSource("013ce40e-37c9-4b84-b530-ed895f60ce0e", "DailyMed cetirizine label")],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "omeprazole",
    kind: "medicine",
    generic_name: "Omeprazole",
    latin_name: "",
    brand_examples: ["Omeprazole"],
    active_ingredients: ["omeprazole"],
    approved_indications:
      "FDA label: treats frequent heartburn that occurs 2 or more days a week. Not intended for immediate relief. Full effect may take 1 to 4 days.",
    contraindications:
      "FDA label: do not use for trouble or pain swallowing food, vomiting with blood, bloody or black stools, or heartburn with lightheadedness, sweating, or dizziness.",
    side_effects: "FDA label: stop use and ask a doctor if you get diarrhea, a rash, or joint pain.",
    interactions: "FDA label: ask a doctor or pharmacist before use if taking a prescription drug. Acid reducers may interact with certain prescription drugs.",
    pregnancy_pediatric: "FDA label: if pregnant or breast-feeding, ask a health professional before use.",
    sources: [fdaSource("0057cb91-fc5e-8e9d-a926-299405c5c3a8", "DailyMed omeprazole label")],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "naproxen",
    kind: "medicine",
    generic_name: "Naproxen",
    latin_name: "",
    brand_examples: ["Naprosyn", "Momendol"],
    active_ingredients: ["naproxen"],
    approved_indications:
      "FDA prescribing information: relief of signs and symptoms of rheumatoid arthritis, osteoarthritis, ankylosing spondylitis, and polyarticular juvenile idiopathic arthritis, among labeled uses.",
    contraindications:
      "FDA label: contraindicated in the setting of coronary artery bypass graft surgery, and in patients with aspirin-sensitive asthma.",
    side_effects:
      "FDA label: NSAIDs cause an increased risk of serious cardiovascular thrombotic events and serious gastrointestinal bleeding, ulceration, and perforation.",
    interactions:
      "FDA label: see the local prescription label before combining with other medicines.",
    pregnancy_pediatric:
      "FDA label: limit use of NSAIDs, including naproxen, between about 20 to 30 weeks in pregnancy, and avoid use at about 30 weeks gestation and later because of fetal risks.",
    sources: [fdaSource("000155a8-709c-44e5-a75f-cd890f3a7caf", "DailyMed naproxen label")],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "diphenhydramine",
    kind: "medicine",
    generic_name: "Diphenhydramine",
    latin_name: "",
    brand_examples: ["Benadryl"],
    active_ingredients: ["diphenhydramine hydrochloride"],
    approved_indications:
      "FDA label: temporarily relieves hay fever or other respiratory allergy symptoms, and temporarily relieves sneezing and runny nose due to the common cold.",
    contraindications:
      "FDA label: do not use with any other product containing diphenhydramine, even one used on skin, and do not use to make a child sleepy.",
    side_effects: "FDA label: marked drowsiness may occur. Excitability may occur, especially in children.",
    interactions: "FDA label: sedatives and tranquilizers may increase drowsiness.",
    pregnancy_pediatric: "FDA label for this children's product: children under 4 years of age: do not use.",
    sources: [fdaSource("0035e6a4-b3ef-4e0b-aa7f-7453dd065f4d", "DailyMed diphenhydramine label")],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "ginger",
    kind: "herbal",
    generic_name: "Ginger",
    latin_name: "Zingiber officinale",
    brand_examples: [],
    active_ingredients: ["Zingiber officinale"],
    approved_indications:
      "NCCIH: ginger has been studied for several types of nausea and vomiting. Research shows it may be helpful for nausea and vomiting associated with pregnancy. Most studies of ginger for motion sickness have not shown it to be helpful.",
    contraindications:
      "NCCIH: if you take any medicine, talk with a health care provider before using ginger. This entry is not a treatment recommendation.",
    side_effects:
      "NCCIH: oral ginger can cause abdominal discomfort, heartburn, diarrhea, and mouth and throat irritation.",
    interactions:
      "NCCIH: some herbs and medicines interact in harmful ways. Ask a health care provider before use.",
    pregnancy_pediatric:
      "NCCIH: use of ginger dietary supplements during pregnancy may be safe, but consult a health care provider. Little is known about safety while breastfeeding.",
    sources: [
      {
        name: "NCCIH — Ginger: Usefulness and Safety, updated February 2025",
        url: "https://www.nccih.nih.gov/health/ginger",
        license: "NCCIH text is public domain; credit NCCIH and do not imply endorsement"
      }
    ],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "garlic",
    kind: "herbal",
    generic_name: "Garlic",
    latin_name: "Allium sativum",
    brand_examples: [],
    active_ingredients: ["Allium sativum"],
    approved_indications:
      "NCCIH: garlic supplements may reduce total and LDL cholesterol to a small extent in people with high blood cholesterol. Limited evidence suggests a small blood-pressure reduction in people with high blood pressure.",
    contraindications:
      "NCCIH: fresh raw garlic used on the skin can cause severe irritation and chemical burns.",
    side_effects:
      "NCCIH: oral garlic can cause breath and body odor, abdominal pain, flatulence, and nausea. Some people have allergic reactions.",
    interactions:
      "NCCIH: garlic supplements may increase bleeding risk, especially with anticoagulants or aspirin.",
    pregnancy_pediatric:
      "NCCIH: garlic may not be safe in pregnancy or breastfeeding when taken orally in amounts greater than those found in foods.",
    sources: [
      {
        name: "NCCIH — Garlic: Usefulness and Safety, updated February 2025",
        url: "https://www.nccih.nih.gov/health/garlic",
        license: "NCCIH text is public domain; credit NCCIH and do not imply endorsement"
      }
    ],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  },
  {
    id: "peppermint-oil",
    kind: "herbal",
    generic_name: "Peppermint oil",
    latin_name: "Mentha x piperita",
    brand_examples: [],
    active_ingredients: ["Mentha x piperita"],
    approved_indications:
      "NCCIH: a small amount of research suggests enteric-coated peppermint oil may improve IBS symptoms in adults. There is not enough evidence to determine whether peppermint leaf is useful for any health condition.",
    contraindications:
      "NCCIH: peppermint oil should not be applied to the face of infants or young children.",
    side_effects:
      "NCCIH: oral peppermint oil can cause heartburn, nausea, abdominal pain, and dry mouth. Skin use can cause rash and irritation.",
    interactions:
      "NCCIH: talk with a health care provider before using herbal products if you take medicine.",
    pregnancy_pediatric:
      "NCCIH: oral peppermint in food amounts is likely safe during pregnancy or breastfeeding; little is known about medicinal amounts.",
    sources: [
      {
        name: "NCCIH — Peppermint Oil: Usefulness and Safety, updated May 2025",
        url: "https://www.nccih.nih.gov/health/peppermint-oil",
        license: "NCCIH text is public domain; credit NCCIH and do not imply endorsement"
      }
    ],
    last_verified_update: "2026-12-20",
    disclaimer: DISCLAIMER
  }
]);

module.exports = { MEDICINE_ENTRIES };
