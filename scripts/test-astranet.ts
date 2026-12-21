import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { AstranetTicketDetail } from "../src/lib/services/astranet";

async function main() {
  const tmpDir = path.join("/tmp/opencode", `astranet-tests-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

  const { getDb } = await import("../src/lib/db");
  const {
    buildExtractedFromDetail,
    findTagCandidatesFromProblem,
    ingestAstranetMessages,
    extractAndStoreMessage,
    listAstranetMessages,
    normalizeTagId,
  } = await import("../src/lib/services/astranet");
  const { buildDraftFromMessage } = await import("../src/lib/services/monitoring");

  const db = getDb();
  db.prepare("INSERT INTO assets (uid, tag_id, full_serial_number, serial_number, asset_description) VALUES (?, ?, ?, ?, ?)")
    .run("fixture-1", "IT000141866", "5CG40418Q3", "5CG40418Q3", "Printer 240 G8");
  db.prepare("INSERT INTO assets (uid, tag_id, full_serial_number, serial_number, asset_description) VALUES (?, ?, ?, ?, ?)")
    .run("fixture-2", "IT000148085", "ABC123XYZ", "ABC123XYZ", "Laptop 840 G7");

  const baseDetail = (problem: string, extra: Record<string, any> = {}): AstranetTicketDetail => ({
    title: "Complete Problem Information",
    ticketNumber: "0107260099695",
    problemDescription: problem,
    tagCandidates: [],
    missing: [],
    extractionStatus: "completed",
    sections: {
      generalInformation: {
        "Ticket Date": "16.12.2026",
        "Ticket Number": "0107260099695",
        "Ticket Reference": "REF-1",
        "Ticket Source": "Email",
        "Applicant Name": "MUHAMAD RIZKY",
        "Windows ID": "MUHAMAD",
        Organization: "IT",
        "Department Head": "Pak A",
        "Div. Head": "Pak B",
      },
      contactInformation: {
        "Contact Name": "MUHAMAD RIZKY",
        Email: "user@astra.co.id",
      },
      assetInformation: {
        "Tag ID": "IT999999999",
        "Serial Number": "DO_NOT_USE",
        "Asset Number": "A-1",
        "Host Name": "HOST-1",
      },
      problemInformation: {
        "Problem Area Group": "Hardware",
        "Problem Area": "Printer",
        "Problem Area Detail": "Paper feed",
        "Problem Description": problem,
        "Attachment Document": "none",
      },
      additionalInformation: {
        Note: "Catatan tambahan dari tiket",
      },
    },
    ...extra,
  });

  const hashDetail = buildExtractedFromDetail(baseDetail("Dear it, printer saya sering merobek kertas. nomor printer saya #IT000141866 cabang N350"));
  assert.equal(hashDetail.tagId, "IT000141866");
  assert.equal(hashDetail.serial, "5CG40418Q3");
  assert.equal(hashDetail.referenceTicket, "0107260099695");
  assert.equal(hashDetail.assetMatchStatus, "exact_match");
  assert.equal(hashDetail.extractionStatus, "completed");
  assert.equal(hashDetail.deviceProblem, "Printer 240 G8");
  assert.equal(hashDetail.note, "Catatan tambahan dari tiket");
  assert.equal(hashDetail.requestType, "Email");

  const bareDetail = buildExtractedFromDetail(baseDetail("Printer IT000148085 cabang N350 tidak bisa cetak"));
  assert.equal(bareDetail.tagId, "IT000148085");
  assert.equal(bareDetail.serial, "ABC123XYZ");

  const noTagDetail = buildExtractedFromDetail(baseDetail("Ticket 0107260099695 tanggal 16.12.2026 cabang N350. Tidak ada tag pada deskripsi."));
  assert.equal(noTagDetail.tagId, null);
  assert.equal(noTagDetail.serial, null);
  assert.equal(noTagDetail.extractionStatus, "needs_review");
  assert.deepEqual(noTagDetail.tagCandidates, []);

  const multiDetail = buildExtractedFromDetail(baseDetail("Printer #IT000141866 dan IT000148085 bermasalah"));
  assert.deepEqual(multiDetail.tagCandidates, ["IT000141866", "IT000148085"]);
  assert.equal(multiDetail.tagId, null);
  assert.equal(multiDetail.extractionStatus, "needs_review");

  assert.deepEqual(findTagCandidatesFromProblem("N350 16.12.2026 0107260099695 IT000141866"), ["IT000141866"]);
  assert.equal(normalizeTagId("#IT000141866").normalized, "IT000141866");
  assert.equal(normalizeTagId("IT000141866").normalized, "IT000141866");

  const inboxMeta = {
    ticketNumber: "0107260099695",
    requestType: "Submit Problem",
    requester: "MUHAMA...",
    ticketDate: "16.12.2026",
    stepStatus: "PIC Action - Assigned",
  };
  const rawMessage = "Ticket Number: 0107260099695\nProblem Description: printer robek\nTag ID: IT000141866";

  const first = ingestAstranetMessages([{ externalMessageId: "astranet-ticket-0107260099695", rawMessage, detail: baseDetail("Printer #IT000141866 robek"), inboxMeta }]);
  assert.equal(first.inserted, 1);
  assert.equal(first.items[0].ticketNumber, "0107260099695");
  assert.equal(first.items[0].extractedData?.serial, "5CG40418Q3");

  const second = ingestAstranetMessages([{ externalMessageId: "astranet-ticket-0107260099695", rawMessage: rawMessage + "\nupdate", detail: baseDetail("Printer #IT000148085 robek"), inboxMeta }]);
  assert.equal(second.inserted, 0);
  assert.equal(second.updated, 1);
  assert.equal(listAstranetMessages({ limit: 10 }).filter((m) => m.ticketNumber === "0107260099695").length, 1);

  const updated = listAstranetMessages({ limit: 10 }).find((m) => m.ticketNumber === "0107260099695");
  assert.ok(updated);
  assert.equal(updated.externalMessageId, "astranet-ticket-0107260099695");
  assert.equal(updated.extractedData?.tagId, "IT000148085");
  assert.equal(updated.extractedData?.serial, "ABC123XYZ");
  assert.equal(updated.extractedData?.requestType, "Submit Problem");
  assert.equal(updated.extractedData?.stepStatus, "PIC Action - Assigned");

  const reextracted = extractAndStoreMessage(updated.id);
  assert.equal(reextracted.extractedData?.tagId, "IT000148085");
  assert.equal(reextracted.extractedData?.serial, "ABC123XYZ");

  const draft = buildDraftFromMessage(updated.id);
  assert.equal(draft.draft.referenceTicket, "0107260099695");
  assert.equal(draft.draft.tagId, "IT000148085");
  assert.equal(draft.draft.serialNumber, "ABC123XYZ");
  assert.equal(draft.draft.userName, "");
  assert.equal(draft.draft.fsUpdate, "");

  console.log("Astranet extraction/ingest tests passed");
  console.log(`Temporary DB: ${process.env.DATABASE_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
