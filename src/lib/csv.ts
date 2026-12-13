import Papa from "papaparse";

export type StudentRow = {
  roll_no?: string;
  full_name?: string;
  email?: string;
  superset_id?: string;
  phone?: string;
  personal_email?: string;
  group?: string;
  current_term?: string;
};

const FIELDS: (keyof StudentRow)[] = [
  "roll_no", "full_name", "email", "superset_id", "phone", "personal_email", "group", "current_term",
];

// Header spellings seen in Superset / admissions exports, normalised to our field names.
const ALIASES: Record<string, keyof StudentRow> = {
  rollno: "roll_no", rollnumber: "roll_no", enrollmentno: "roll_no", studentid: "roll_no",
  name: "full_name", fullname: "full_name", studentname: "full_name",
  email: "email", emailid: "email", institutionalemail: "email", officialemail: "email",
  supersetid: "superset_id",
  phone: "phone", mobile: "phone", phonenumber: "phone", whatsapp: "phone",
  personalemail: "personal_email",
  group: "group", section: "group", squad: "group",
  term: "current_term", currentterm: "current_term", year: "current_term",
};

const key = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

export function normaliseHeader(header: string): keyof StudentRow | null {
  const k = key(header);
  return ALIASES[k] ?? (FIELDS as string[]).find((f) => key(f) === k) as keyof StudentRow ?? null;
}

export type ParseResult = { rows: StudentRow[]; unknownHeaders: string[]; missingHeaders: string[] };

/** Parses a student CSV. Row-level validation happens in the database (import_students), not here. */
export function parseStudentCsv(text: string): ParseResult {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const headers = parsed.meta.fields ?? [];
  const map = new Map<string, keyof StudentRow>();
  const unknownHeaders: string[] = [];
  for (const h of headers) {
    const f = normaliseHeader(h);
    if (f) map.set(h, f);
    else unknownHeaders.push(h);
  }
  const present = new Set(map.values());
  const missingHeaders = (["roll_no", "full_name", "email"] as const).filter((f) => !present.has(f));

  const rows = parsed.data.map((raw) => {
    const row: StudentRow = {};
    for (const [h, f] of map) {
      const v = raw[h]?.trim();
      if (v) row[f] = v;
    }
    return row;
  });
  return { rows, unknownHeaders, missingHeaders };
}

/** RFC 4180 CSV writer for exports. */
export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // neutralise spreadsheet formula injection
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [columns.join(","), ...rows.map((r) => columns.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}
