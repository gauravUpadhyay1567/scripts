// filename: exportServiceRequestsExcel.js
import { MongoClient } from "mongodb";
import ExcelJS from "exceljs";

const MONGO_URI =
  "mongodb+srv://moon:p30cKMOMHm9eUFiC@inspacco-cl1.rcbqd.mongodb.net/inspaccoParseProd";
const DB_NAME = "inspaccoParseProd";

// --- Helper to parse requirement JSON ---
function parseRequirement(reqStr) {
  if (!reqStr) return {};
  try {
    const reqGroups = JSON.parse(reqStr);
    const data = {};
    for (const group of reqGroups || []) {
      if (!group) continue;
      for (const field of group.fields || []) {
        switch (field.name) {
          case "scopeOfWork":
            data.Scope = field.value || "";
            break;
          case "societyAddress":
            data.Address = field.value || "";
            break;
          case "pincode":
            data.Pincode = field.value || "";
            break;
          case "city":
            data.City = field.value || "";
            break;
          case "state":
            data.State = field.value || "";
            break;
          case "facilityName":
            data["Facility Name"] = field.value || "";
            break;
          case "pocName":
            data["POC Name"] = field.value || "";
            break;
          case "mobileNumber":
            data["POC Mobile"] = field.value || "";
            break;
        }
      }
    }
    return data;
  } catch (e) {
    return {};
  }
}

async function exportServiceRequests() {
  const client = new MongoClient(MONGO_URI);

  try {
    await client.connect();
    console.log("✅ Connected to MongoDB");

    function parsePointer(pointer) {
      if (!pointer) return null;
      if (pointer.includes("$")) return pointer.split("$")[1];
      return pointer;
    }

    const db = client.db(DB_NAME);
    const srCollection = db.collection("ServiceRequest");
    const quotationCollection = db.collection("ServiceQuotation");
    const itemCollection = db.collection("ServiceQuotationItem");

    // Join collections
    const quotationJoinCollection = db.collection(
      "_Join:quotations:ServiceRequest",
    );
    const itemsJoinCollection = db.collection("_Join:items:ServiceQuotation");
    const TARGET_SOCIETY_IDS = ["6sFUYCALON", "jBdZJQoKEQ"]; // PUMA and PMJ

    // Convert to Parse pointer format
    const TARGET_SOCIETY_POINTERS = TARGET_SOCIETY_IDS.map(
      (id) => `Society$${id}`,
    );

    const serviceRequests = await srCollection
      .find({
        _p_society: { $in: TARGET_SOCIETY_POINTERS },
      })
      .sort({ createdAt: 1 })
      .toArray();

    // --- Excel setup ---
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Service Requests");

    const columns = [
      { header: "Society Name", key: "Society Name", width: 25 },
      { header: "SR No", key: "SR No", width: 15 },
      { header: "Substatus", key: "Substatus", width: 20 },
      { header: "SR Date Time", key: "SR Date Time", width: 25 },
      { header: "Address", key: "Address", width: 40 },
      { header: "Pincode", key: "Pincode", width: 10 },
      { header: "City", key: "City", width: 15 },
      { header: "State", key: "State", width: 15 },
      { header: "Scope", key: "Scope", width: 40 },
      { header: "Facility Name", key: "Facility Name", width: 20 },
      { header: "POC Name", key: "POC Name", width: 20 },
      { header: "POC Mobile", key: "POC Mobile", width: 15 },
      { header: "Service", key: "Service", width: 25 },
      { header: "Subservice", key: "Subservice", width: 25 },
      { header: "Priority", key: "Priority", width: 15 },
      { header: "Work Description", key: "Work Description", width: 40 },
      { header: "Quotation Status", key: "Quotation Status", width: 15 },
      { header: "Type", key: "Type", width: 15 },
      { header: "Is Contractual", key: "Is Contractual", width: 15 },
      { header: "Qty", key: "Qty", width: 10 },
      { header: "Unit", key: "Unit", width: 10 },
      { header: "Rate", key: "Rate", width: 15 },
      { header: "Amount", key: "Amount", width: 15 },
      { header: "Assigned Partner", key: "Assigned Partner", width: 25 },
      {
        header: "Assigned Partner Mobile",
        key: "Assigned Partner Mobile",
        width: 15,
      },
      { header: "Quotation Value", key: "Quotation Value", width: 15 },
      { header: "Partner Amount", key: "Partner Amount", width: 15 },
      {},
    ];

    worksheet.columns = columns;

    for (const sr of serviceRequests) {
      const societyId = parsePointer(sr._p_society);
      const serviceId = parsePointer(sr._p_service);
      const partnerId = parsePointer(sr._p_partner);

      const society = societyId
        ? await db.collection("Society").findOne({ _id: societyId })
        : null;

      const service = serviceId
        ? await db.collection("Service").findOne({ _id: serviceId })
        : null;

      const partner = partnerId
        ? await db.collection("Partner").findOne({ _id: partnerId })
        : null;

      const reqData = parseRequirement(sr.requirement);

      // --- get quotations via join table ---
      const quotationJoins = await quotationJoinCollection
        .find({
          owningId: sr._id,
        })
        .toArray();

      const quotationIds = quotationJoins.map((j) => parsePointer(j.relatedId));

      const latestQuotation = quotationIds.length
        ? await quotationCollection
            .find({ _id: { $in: quotationIds }, status: { $ne: "DELETED" } })
            .sort({ updatedAt: -1 })
            .limit(1)
            .next()
        : null;

      if (!latestQuotation) {
        worksheet.addRow({
          "Society Name": society?.name || "",
          "SR No": sr.displayId || "",
          Substatus: sr.status || "",
          "SR Date Time": sr._created_at || sr.createdAt || "",
          Address: reqData.Address || "",
          Pincode: reqData.Pincode || "",
          City: reqData.City || "",
          State: reqData.State || "",
          Scope: reqData.Scope || "",
          "Facility Name": reqData["Facility Name"] || "",
          "POC Name": reqData["POC Name"] || "",
          "POC Mobile": reqData["POC Mobile"] || "",
          Service: service?.name || "",
          Subservice: sr.subService || "",
          Priority: sr.priority || "",
          "Work Description": "",
          "Quotation Status": "",
          Type: "",
          "Is Contractual": "",
          Qty: "",
          Unit: "",
          Rate: "",
          Amount: "",
          "Assigned Partner": partner?.name || "",
          "Assigned Partner Mobile": partner?.mobileNumber || "",
          "Quotation Value": "",
          "Partner Amount": "",
        });
        continue;
      }

      // --- get items via join table ---
      const itemJoins = await itemsJoinCollection
        .find({
          owningId: latestQuotation._id,
        })
        .toArray();

      const itemIds = itemJoins.map((j) => parsePointer(j.relatedId));
      const items = itemIds.length
        ? await itemCollection.find({ _id: { $in: itemIds } }).toArray()
        : [];

      if (items.length === 0) {
        worksheet.addRow({
          "Society Name": society?.name || "",
          "SR No": sr.displayId || "",
          Substatus: sr.status || "",
          "SR Date Time": sr.createdAt || "",
          Address: reqData.Address || "",
          Pincode: reqData.Pincode || "",
          City: reqData.City || "",
          State: reqData.State || "",
          Scope: reqData.Scope || "",
          "Facility Name": reqData["Facility Name"] || "",
          "POC Name": reqData["POC Name"] || "",
          "POC Mobile": reqData["POC Mobile"] || "",
          Service: service?.name || "",
          Subservice: sr.subService || "",
          Priority: sr.priority || "",
          "Work Description": "",
          "Quotation Status": latestQuotation.status || "",
          Type: "",
          "Is Contractual": "",
          Qty: "",
          Unit: "",
          Rate: "",
          Amount: "",
          "Assigned Partner": partner?.name || "",
          "Assigned Partner Mobile": partner?.mobileNumber || "",
          "Quotation Value": latestQuotation.totalAmount || "",
          "Partner Amount": "",
        });
      } else {
        for (const item of items) {
          worksheet.addRow({
            "Society Name": society?.name || "",
            "SR No": sr.displayId || "",
            Substatus: sr.status || "",
            "SR Date Time": sr.createdAt || "",
            Address: reqData.Address || "",
            Pincode: reqData.Pincode || "",
            City: reqData.City || "",
            State: reqData.State || "",
            Scope: reqData.Scope || "",
            "Facility Name": reqData["Facility Name"] || "",
            "POC Name": reqData["POC Name"] || "",
            "POC Mobile": reqData["POC Mobile"] || "",
            Service: service?.name || "",
            Subservice: sr.subService || "",
            Priority: sr.priority || "",
            "Work Description": item.serviceDescription || "",
            "Quotation Status": latestQuotation.status || "",
            Type: item.itemType || "",
            "Is Contractual": item.isContractual ? "Yes" : "No",
            Qty: item.quantity || "",
            Unit: item.unit || "",
            Rate: item.rate || "",
            Amount: item.amount || "",
            "Assigned Partner": partner?.name || "",
            "Assigned Partner Mobile": partner?.mobileNumber || "",
            "Quotation Value": latestQuotation.totalAmount || "",
            "Partner Amount": (item.partnerRate || 0) * (item.quantity || 0),
          });
        }
      }
    }

    await workbook.xlsx.writeFile("puma-pmj.xlsx");
    console.log("✅ Export completed: puma-pmj.xlsx");
  } catch (err) {
    console.error("❌ Error:", err);
  } finally {
    await client.close();
  }
}

// Run the export
exportServiceRequests();
