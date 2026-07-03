import { MongoClient } from "mongodb";
import fs from "fs";

// const MONGO_URI =
//   "mongodb+srv://mars:C4th4OsrDKjZm33z@apiserverstagingcluster.0lngg.mongodb.net/inspacco_api_staging";
// const DB_NAME = "inspacco_api_staging";
// const OUTPUT_FILE = "partners_stage.json";

const MONGO_URI =
  "mongodb+srv://moon:p30cKMOMHm9eUFiC@inspacco-cl1.rcbqd.mongodb.net/inspaccoParseProd";
const DB_NAME = "inspaccoParseProd";
const OUTPUT_FILE = "partners_prod.json";

async function exportAllPartners() {
  const client = new MongoClient(MONGO_URI);
  try {
    await client.connect();
    const db = client.db(DB_NAME);
    const partnersCollection = db.collection("Partner");

    console.log("⏳ Fetching all partners...");
    const partnersCursor = partnersCollection.find({});

    const partners = await partnersCursor.toArray();
    console.log(`📦 Found ${partners.length} partners`);

    // --- Write all partners to a JSON file ---
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(partners, null, 2));
    console.log(`💾 Exported all partners to ${OUTPUT_FILE}`);
  } catch (err) {
    console.error("❌ Error exporting partners:", err);
  } finally {
    await client.close();
    console.log("🔒 Connection closed");
  }
}

exportAllPartners();
