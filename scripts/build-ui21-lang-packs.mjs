/**
 * Split the generated UI dictionary into one JSON file per language.
 * Also corrects known context-free mistranslations.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = process.cwd();
const src = fs.readFileSync(path.join(root, "havkar-ui-i18n21-generated.js"), "utf8");
const sandbox = { HAVKAR_UI_I18N21: { pack: () => ({}) } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox);

const generatedMatch = src.match(/var GENERATED = (\{[\s\S]*?\});\n  var api/);
if (!generatedMatch) {
  throw new Error("GENERATED object not found");
}
const generated = JSON.parse(generatedMatch[1]);

const FIXES = {
  de: {
    Remote: "Remote-Arbeit",
    Show: "Anzeigen",
    Tap: "Tippen",
    Port: "Anschluss",
    Off: "Aus",
    Plumbing: "Sanitär"
  },
  es: { Show: "Mostrar", Tap: "Tocar", Port: "Puerto de conexión", Off: "Apagado" },
  fr: { Show: "Afficher", Tap: "Appuyer", Port: "Port de connexion", Off: "Désactivé" },
  it: {
    "First name": "Nome",
    "Account type": "Tipo di account",
    Show: "Mostra",
    Tap: "Tocca",
    Off: "Spento",
    Port: "Porta"
  },
  hi: { Plumbing: "प्लंबिंग" },
  sv: { Show: "Visa", Off: "Av" },
  nl: { Show: "Tonen", Off: "Uit" },
  pt: { Show: "Mostrar", Off: "Desligado" }
};

const MISSING_OWNER = {
  pt: {
    "Owner finance": "Finanças do proprietário",
    "Owner Finance": "Finanças do proprietário"
  },
  nl: {
    "Owner finance": "Eigenaarsfinanciën",
    "Owner Finance": "Eigenaarsfinanciën"
  },
  pl: {
    "Owner finance": "Finanse właściciela",
    "Owner Finance": "Finanse właściciela"
  },
  id: {
    "Owner finance": "Keuangan pemilik",
    "Owner Finance": "Keuangan pemilik"
  },
  tr: {
    "Owner finance": "Sahip finansı",
    "Owner Finance": "Sahip finansı"
  },
  ur: {
    "Owner finance": "مالک کے مالیات",
    "Owner Finance": "مالک کے مالیات"
  },
  hi: {
    "Owner finance": "स्वामी वित्त",
    "Owner Finance": "स्वामी वित्त"
  },
  ru: {
    "Owner finance": "Финансы владельца",
    "Owner Finance": "Финансы владельца"
  },
  zh: {
    "Owner finance": "业主财务",
    "Owner Finance": "业主财务"
  },
  ja: {
    "Owner finance": "オーナー財務",
    "Owner Finance": "オーナー財務"
  },
  ko: {
    "Owner finance": "소유자 재무",
    "Owner Finance": "소유자 재무"
  }
};

const outDir = path.join(root, "i18n");
fs.mkdirSync(outDir, { recursive: true });

for (const [lang, row] of Object.entries(generated)) {
  const next = { ...row, ...(FIXES[lang] || {}), ...(MISSING_OWNER[lang] || {}) };
  if (lang === "it" && next["First name"] === "Nome di battesimo") next["First name"] = "Nome";
  if (lang === "de" && next.Remote === "Fernbedienung") next.Remote = "Remote-Arbeit";
  fs.writeFileSync(path.join(outDir, `ui21-${lang}.json`), JSON.stringify(next));
}

const langs = Object.keys(generated);
console.log(JSON.stringify({ languages: langs.length, files: langs.map((l) => `i18n/ui21-${l}.json`) }));
