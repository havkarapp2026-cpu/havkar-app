/* Public Delivery labels that were still English on non-English pages. */
(function (root) {
  "use strict";
  var pack = root.HAVKAR_DELIVERY_TAXI_I18N21;
  if (!pack) return;
  var extra = {
    it: {
      "Add stop / warehouse / border": "Aggiungi fermata / magazzino / confine",
      "Extra waypoints": "Tappe aggiuntive",
      "Clear all": "Cancella tutto"
    },
    de: {
      "Add stop / warehouse / border": "Halt / Lager / Grenze hinzufügen",
      "Extra waypoints": "Zusätzliche Wegpunkte",
      "Clear all": "Alles löschen"
    },
    fr: {
      "Add stop / warehouse / border": "Ajouter un arrêt / entrepôt / frontière",
      "Extra waypoints": "Points de passage supplémentaires",
      "Clear all": "Tout effacer"
    },
    es: {
      "Add stop / warehouse / border": "Añadir parada / almacén / frontera",
      "Extra waypoints": "Puntos adicionales",
      "Clear all": "Borrar todo"
    },
    pt: {
      "Add stop / warehouse / border": "Adicionar paragem / armazém / fronteira",
      "Extra waypoints": "Pontos extra",
      "Clear all": "Limpar tudo"
    },
    nl: {
      "Add stop / warehouse / border": "Stop / magazijn / grens toevoegen",
      "Extra waypoints": "Extra routepunten",
      "Clear all": "Alles wissen"
    },
    sv: {
      "Add stop / warehouse / border": "Lägg till stopp / lager / gräns",
      "Extra waypoints": "Extra vägpunkter",
      "Clear all": "Rensa alla"
    },
    pl: {
      "Add stop / warehouse / border": "Dodaj przystanek / magazyn / granicę",
      "Extra waypoints": "Dodatkowe punkty",
      "Clear all": "Wyczyść wszystko"
    },
    id: {
      "Add stop / warehouse / border": "Tambah perhentian / gudang / perbatasan",
      "Extra waypoints": "Titik tambahan",
      "Clear all": "Hapus semua"
    },
    zh: {
      "Add stop / warehouse / border": "添加停靠点 / 仓库 / 边境",
      "Extra waypoints": "额外途经点",
      "Clear all": "清除全部"
    },
    ja: {
      "Add stop / warehouse / border": "停車地 / 倉庫 / 国境を追加",
      "Extra waypoints": "追加の経由地",
      "Clear all": "すべてクリア"
    },
    ko: {
      "Add stop / warehouse / border": "경유지 / 창고 / 국경 추가",
      "Extra waypoints": "추가 경유지",
      "Clear all": "모두 지우기"
    },
    hi: {
      "Add stop / warehouse / border": "पड़ाव / गोदाम / सीमा जोड़ें",
      "Extra waypoints": "अतिरिक्त मार्ग बिंदु",
      "Clear all": "सभी साफ़ करें"
    },
    ru: {
      "Add stop / warehouse / border": "Добавить остановку / склад / границу",
      "Extra waypoints": "Дополнительные точки",
      "Clear all": "Очистить всё"
    },
    tr: {
      "Add stop / warehouse / border": "Durak / depo / sınır ekle",
      "Extra waypoints": "Ek uğraklar",
      "Clear all": "Tümünü temizle"
    },
    ar: {
      "Add stop / warehouse / border": "إضافة توقف / مستودع / حدود",
      "Extra waypoints": "نقاط إضافية",
      "Clear all": "مسح الكل"
    },
    fa: {
      "Add stop / warehouse / border": "افزودن توقف / انبار / مرز",
      "Extra waypoints": "نقاط اضافه",
      "Clear all": "پاک کردن همه"
    },
    ur: {
      "Add stop / warehouse / border": "اسٹاپ / گودام / سرحد شامل کریں",
      "Extra waypoints": "اضافی راستہ نقاط",
      "Clear all": "سب صاف کریں"
    },
    ckb: {
      "Add stop / warehouse / border": "وەستان / کۆگا / سنوور زیاد بکە",
      "Extra waypoints": "خاڵی زیادە",
      "Clear all": "هەمووی پاک بکەرەوە"
    },
    kmr: {
      "Add stop / warehouse / border": "Rawestgeh / embar / sînor lê zêde bike",
      "Extra waypoints": "Xalên zêde",
      "Clear all": "Hemûyan paqij bike"
    }
  };
  Object.keys(extra).forEach(function (lang) {
    pack[lang] = Object.assign({}, pack[lang] || {}, extra[lang]);
  });
})(typeof window !== "undefined" ? window : this);
