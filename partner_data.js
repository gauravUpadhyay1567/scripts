import { MongoClient } from "mongodb";
import fs from "fs";
import XLSX from "xlsx";

const MONGO_URI =
  "mongodb+srv://moon:p30cKMOMHm9eUFiC@inspacco-cl1.rcbqd.mongodb.net/inspaccoParseProd";
const DB_NAME = "inspaccoParseProd";
const OUTPUT_FILE = "partners_report.xlsx";

const COMPLETED_STATUSES = [
  "WORK_DONE_INVOICE_PENDING",
  "INVOICE_ATTACHED_PAYMENT_PENDING",
  "PAYMENT_RECEIVED",
];

function extractId(pointer) {
  if (!pointer) return null;
  return pointer.split("$")[1];
}

function formatDate(dateField) {
  if (!dateField) return "";

  try {
    let dateValue;

    if (dateField.$date) {
      dateValue = dateField.$date;
    } else {
      dateValue = dateField;
    }

    const d = new Date(dateValue);

    if (isNaN(d.getTime())) return "";

    return d.toISOString();
  } catch (e) {
    return "";
  }
}

async function generateReport() {
  const client = new MongoClient(MONGO_URI);

  try {
    await client.connect();
    const db = client.db(DB_NAME);

    const partnerCol = db.collection("Partner");
    const srCol = db.collection("ServiceRequest");
    const quotationCol = db.collection("ServiceQuotation");

    console.log("⏳ Fetching data...");

    const [partners, serviceRequests, quotations] = await Promise.all([
      partnerCol.find({}).toArray(),
      srCol.find({}).toArray(),
      quotationCol.find({}).toArray(),
    ]);

    console.log(`Partners: ${partners.length}`);
    console.log(`Service Requests: ${serviceRequests.length}`);
    console.log(`Quotations: ${quotations.length}`);

    // --- Create quotation map ---
    const quotationMap = {};
    for (const q of quotations) {
      quotationMap[q._id] = q;
    }

    // --- Group SRs by partner ---
    const srMap = {};

    for (const sr of serviceRequests) {
      const partnerId = extractId(sr._p_partner);
      if (!partnerId) continue;

      if (!srMap[partnerId]) {
        srMap[partnerId] = [];
      }

      srMap[partnerId].push(sr);
    }

    const rows = [];

    for (const partner of partners) {
      const partnerId = partner._id;
      const partnerSRs = srMap[partnerId] || [];

      let assignedCount = 0;
      let assignedAmount = 0;

      let completedCount = 0;
      let completedAmount = 0;

      for (const sr of partnerSRs) {
        assignedCount++;

        const quotationId = extractId(sr._p_selectedQuotation);
        const quotation = quotationMap[quotationId];

        const amount = quotation?.totalAmount || 0;
        assignedAmount += amount;

        if (COMPLETED_STATUSES.includes(sr.status)) {
          completedCount++;
          completedAmount += amount;
        }
      }

      rows.push({
        "Partner Id": partner._id,
        "Partner Name": partner.name || "",
        "Company Name": partner.companyName || "",
        "Company Type": partner.companyType || "",
        "Created At": formatDate(partner._created_at),
        "Partner Type": partner.type || "",
        "Trust Level": partner.trustLevel || "",
        "Activity Score": partner.rankingScore || 0,
        BlackListed: partner.blacklisted || false,
        "Mobile Number": partner.mobileNumber || "",
        "Base Pincode": partner.address?.pincode || "",
        Services: partner.serviceNames || "",

        "Work Assigned #SR": assignedCount,
        "Work Assigned Amount": assignedAmount,

        "Work Completed #SR": completedCount,
        "Work Completed Amount": completedAmount,
      });
      console.log(
        `Processed partner: ${partner.name || partner._id} - Assigned: ${assignedCount} SRs, Completed: ${completedCount} SRs`,
      );
    }

    // --- Convert to Excel ---
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(workbook, worksheet, "Partners");

    XLSX.writeFile(workbook, OUTPUT_FILE);

    console.log(`✅ Excel generated: ${OUTPUT_FILE}`);
  } catch (err) {
    console.error("❌ Error:", err);
  } finally {
    await client.close();
    console.log("🔒 Connection closed");
  }
}

generateReport();
