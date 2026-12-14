export type DocumentTypeKey =
  | "user_to_cist"
  | "user_to_user"
  | "movement_to_cist"
  | "bast_pengiriman";

export type DocumentField = {
  key: string;
  label: string;
  placeholder?: string;
  required?: boolean;
};

export type DataColumnMap = {
  no?: string;
  requester?: string;
  assetNumber?: string;
  serial?: string;
  tagId?: string;
  description?: string;
  user?: string;
  category?: string;
  completeness?: string;
};

export type TemplateDefinition = {
  key: DocumentTypeKey;
  label: string;
  shortLabel: string;
  description: string;
  dataStartRow: number;
  dataEndRow: number;
  columns: DataColumnMap;
  fields: DocumentField[];
  cellMap: Record<string, string>;
  repeatTicketColumn?: string;
  repeatRequesterColumn?: string;
};

export const TEMPLATES: Record<DocumentTypeKey, TemplateDefinition> = {
  user_to_cist: {
    key: "user_to_cist",
    label: "BAST User to CIST",
    shortLabel: "User to CIST",
    description: "Berita Acara Serah Terima perangkat dari user ke CIST.",
    dataStartRow: 10,
    dataEndRow: 29,
    columns: {
      no: "A",
      requester: "B",
      assetNumber: "C",
      serial: "D",
      tagId: "E",
      description: "F",
      user: "G",
      completeness: "H",
    },
    fields: [
      { key: "requester", label: "Requester", required: true, placeholder: "contoh: sbokarom0316" },
      { key: "from_code", label: "From Code", placeholder: "contoh: I350" },
      { key: "from_name", label: "From Location", placeholder: "contoh: ISO-MAJAPAHIT" },
      { key: "to_code", label: "To Code", placeholder: "contoh: A000" },
      { key: "to_name", label: "To Location", placeholder: "contoh: AIHO - Menara Astra" },
    ],
    cellMap: {
      C6: "document_date",
      C7: "ticket_number",
      C8: "from_code",
      D8: "from_name",
      G8: "to_code",
      H8: "to_name",
    },
  },
  user_to_user: {
    key: "user_to_user",
    label: "BAST User to User",
    shortLabel: "User to User",
    description: "Berita Acara Serah Terima perangkat antar pengguna.",
    dataStartRow: 10,
    dataEndRow: 23,
    columns: {
      no: "A",
      requester: "B",
      assetNumber: "C",
      serial: "D",
      tagId: "E",
      description: "F",
      user: "G",
      completeness: "H",
    },
    fields: [
      { key: "requester", label: "Requester", required: true, placeholder: "contoh: sbokarom0316" },
      { key: "from_code", label: "From Code", placeholder: "contoh: N350" },
      { key: "from_name", label: "From Location", placeholder: "contoh: NDSO - Maja" },
      { key: "to_code", label: "To Code", placeholder: "contoh: N350" },
      { key: "to_name", label: "To Location", placeholder: "contoh: NDSO - Maja" },
    ],
    cellMap: {
      C6: "document_date",
      C7: "ticket_number",
      C8: "from_code",
      D8: "from_name",
      G8: "to_code",
      H8: "to_name",
    },
  },
  movement_to_cist: {
    key: "movement_to_cist",
    label: "Movement To CIST",
    shortLabel: "Movement",
    description: "Dokumen perpindahan perangkat menuju CIST.",
    dataStartRow: 9,
    dataEndRow: 27,
    columns: {
      no: undefined,
      requester: "C",
      assetNumber: "D",
      serial: "E",
      tagId: "F",
      description: "G",
      user: "H",
      category: "I",
      completeness: "J",
    },
    fields: [
      { key: "requester", label: "Requester", required: true, placeholder: "contoh: Karo Mintarta" },
      { key: "from_name", label: "From", placeholder: "contoh: ISO - Majapahit" },
    ],
    cellMap: {
      B6: "document_date",
      E7: "from_name",
    },
    repeatTicketColumn: "B",
    repeatRequesterColumn: "C",
  },
  bast_pengiriman: {
    key: "bast_pengiriman",
    label: "BAST Pengiriman",
    shortLabel: "Pengiriman",
    description: "Berita Acara Serah Terima pengiriman perangkat.",
    dataStartRow: 9,
    dataEndRow: 28,
    columns: {
      no: "A",
      requester: "C",
      assetNumber: "D",
      serial: "E",
      tagId: "F",
      description: "G",
      user: "H",
    },
    fields: [
      { key: "requester", label: "Requester", required: true, placeholder: "contoh: listiyana" },
      { key: "from_code", label: "Origin Code", placeholder: "contoh: H352" },
      { key: "from_name", label: "Origin / Location", placeholder: "contoh: HSO - Majapahit Semarang" },
    ],
    cellMap: {
      B6: "document_date",
      C7: "from_code",
      D7: "from_name",
    },
    repeatTicketColumn: "B",
    repeatRequesterColumn: "C",
  },
};

export const DOCUMENT_TYPES = Object.values(TEMPLATES);

export function templateByKey(key: string): TemplateDefinition | null {
  return (TEMPLATES as Record<string, TemplateDefinition>)[key] ?? null;
}

export const DEVICE_MAPPINGS: Record<
  "movement_to_cist" | "bast_pengiriman",
  Record<string, string>
> = {
  movement_to_cist: {
    TC: "Adapter, Kabel Power",
    Monitor: "Kabel VGA, Kabel Power",
    "Printer dot matrik": "Kabel Power, Kabel LPT/USB",
    "Printer Laser": "Kabel Power, Kabel LPT/USB",
    CPU: "Kabel Power, Memory, HDD",
    Switch: "Kabel Power",
    "Access Point": "Kabel Power",
    Modem: "Kabel Power/Adapter",
    "NB STD": "Adapter, Kabel Power, Batery",
    "NB Highend": "Adapter, Kabel Power, Batery, DVD External, USB DVD, Tas",
    "Scanner A4": "Kabel USB",
    "Scanner Barcode": "Tergantung Type",
    UPS: "Kabel Power",
    Router: "Kabel Power",
    "Server cabang": "Kabel Power, Memory, HDD,",
    Tablet: "Charger, Batery, Handsfree",
  },
  bast_pengiriman: {
    TC: "Adapter, Kabel Power",
    Monitor: "Kabel VGA, Kabel Power",
    "Printer dot matrik": "Kabel Power, Kabel LPT/USB",
    "Printer Laser": "Kabel Power, Kabel LPT/USB",
    CPU: "Kabel Power, Memory, HDD",
    Switch: "Kabel Power",
    "Access Point": "Kabel Power, Power Injector",
    Modem: "Kabel Power/Adapter",
    "NB STD": "Adapter, Kabel Power, Batery",
    "NB Highend": "Adapter, Kabel Power, Batery, DVD External, USB DVD, Tas",
    "Scanner A4": "Kabel USB",
    "Scanner Barcode": "Tergantung Type",
    UPS: "Kabel Power",
    Router: "Kabel Power",
    "Server cabang": "Kabel Power, Memory, HDD,",
    Tablet: "Unit Only",
  },
};

export const DEVICE_CATEGORIES = Object.keys(DEVICE_MAPPINGS.bast_pengiriman);

export function completenessFor(templateKey: string, category: string | null | undefined): string {
  if (!category) return "";
  const map = DEVICE_MAPPINGS[templateKey as "movement_to_cist" | "bast_pengiriman"];
  return map?.[category] ?? "";
}

export function guessCategory(description: string | null | undefined): string {
  const d = (description || "").toUpperCase();
  if (!d) return "TC";
  if (d.includes("MONITOR")) return "Monitor";
  if (d.includes("PRINTER") || d.includes("PRNTR")) {
    if (d.includes("DOT") || d.includes("MATRI") || d.includes("IMPACT") || d.includes("LX")) return "Printer dot matrik";
    return "Printer Laser";
  }
  if (d.includes("SCANNER")) {
    if (d.includes("BARCODE") || d.includes("BAR CODE")) return "Scanner Barcode";
    return "Scanner A4";
  }
  if (d.includes("LAPTOP") || d.includes("NOTEBOOK") || d.includes("THINKPAD") || d.includes("MACBOOK")) {
    if (d.includes("HIGHEND") || d.includes("HIGhend".toUpperCase()) || d.includes("ELITE") || d.includes("X1") || d.includes("PRECISION") || d.includes("ZBOOK")) return "NB Highend";
    return "NB STD";
  }
  if (d.includes("ACCESS POINT") || d.includes("WIFI") || d.includes("WLAN") || d.includes("WIRELESS")) return "Access Point";
  if (d.includes("SWITCH")) return "Switch";
  if (d.includes("MODEM")) return "Modem";
  if (d.includes("UPS")) return "UPS";
  if (d.includes("ROUTER")) return "Router";
  if (d.includes("SERVER")) return "Server cabang";
  if (d.includes("TABLET") || d.includes("IPAD")) return "Tablet";
  if (d.includes("CPU") || d.includes("DESKTOP") || d.includes("THINKCENTRE") || d.includes("OPTIPLEX")) return "CPU";
  return "TC";
}
