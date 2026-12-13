import { describe, expect, it } from "vitest";
import { parseStudentCsv, toCsv } from "../src/lib/csv";

describe("parseStudentCsv", () => {
  it("maps Superset-style headers and trims values", () => {
    const csv = "﻿Roll No,Student Name,Email ID,Superset ID,Section\nPGP001, Aarav Shah ,a@x.test,SS-1,A\n";
    const r = parseStudentCsv(csv);
    expect(r.missingHeaders).toEqual([]);
    expect(r.rows).toEqual([
      { roll_no: "PGP001", full_name: "Aarav Shah", email: "a@x.test", superset_id: "SS-1", group: "A" },
    ]);
  });

  it("reports missing required columns and unknown headers", () => {
    const r = parseStudentCsv("Name,Hostel\nA,H1\n");
    expect(r.missingHeaders).toEqual(["roll_no", "email"]);
    expect(r.unknownHeaders).toEqual(["Hostel"]);
  });

  it("drops empty cells and blank lines", () => {
    const r = parseStudentCsv("roll_no,full_name,email,phone\nT1,A,a@x.test,\n\n");
    expect(r.rows).toEqual([{ roll_no: "T1", full_name: "A", email: "a@x.test" }]);
  });
});

describe("toCsv", () => {
  it("quotes and blocks formula injection", () => {
    const out = toCsv([{ a: "=HYPERLINK(1)", b: 'x,"y"' }], ["a", "b"]);
    expect(out).toBe("a,b\r\n'=HYPERLINK(1),\"x,\"\"y\"\"\"\r\n");
  });
});
