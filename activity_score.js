import { MongoClient } from "mongodb";

// const MONGO_URI =
//   "mongodb+srv://mars:C4th4OsrDKjZm33z@apiserverstagingcluster.0lngg.mongodb.net/inspacco_api_staging";
// const DB_NAME = "inspacco_api_staging";

const MONGO_URI =
  "mongodb+srv://moon:p30cKMOMHm9eUFiC@inspacco-cl1.rcbqd.mongodb.net/inspaccoParseProd";
const DB_NAME = "inspaccoParseProd";

// ---------------------------
// SCORING TABLES
// ---------------------------
const SCORE_TABLE = {
  lifetimeSR: [
    [500, Infinity, 10],
    [250, 500, 9],
    [100, 250, 8],
    [65, 100, 7],
    [40, 65, 6],
    [20, 40, 5],
    [10, 20, 4],
    [5, 10, 3],
    [2, 5, 2],
    [0, 2, 1],
  ],
  last3MonthsSR: [
    [50, Infinity, 10],
    [30, 50, 9],
    [20, 30, 8],
    [15, 20, 7],
    [10, 15, 6],
    [7, 10, 5],
    [4, 7, 4],
    [2, 4, 3],
    [1, 2, 2],
    [0, 1, 1],
  ],
  lifetimeSpend: [
    [500000, Infinity, 10],
    [250000, 500000, 9],
    [100000, 250000, 8],
    [65000, 100000, 7],
    [40000, 65000, 6],
    [20000, 40000, 5],
    [10000, 20000, 4],
    [5000, 10000, 3],
    [2000, 5000, 2],
    [0, 2000, 1],
  ],
  last3MonthsSpend: [
    [250000, Infinity, 10],
    [100000, 250000, 9],
    [70000, 100000, 8],
    [40000, 70000, 7],
    [20000, 40000, 6],
    [10000, 20000, 5],
    [5000, 10000, 4],
    [2500, 5000, 3],
    [1000, 2500, 2],
    [0, 1000, 1],
  ],
};

const WEIGHTS = {
  lifetimeSR: 0.25,
  last3MonthsSR: 0.35,
  lifetimeSpend: 0.15,
  last3MonthsSpend: 0.25,
};

// ---------------------------
// HELPERS
// ---------------------------
function getScoreFromTable(value, table) {
  if (value === 0) return 0;

  for (const [from, to, score] of table) {
    if (value >= from && value < to) return score;
  }
  return 0;
}

function calculateActivityScore(m) {
  return (
    getScoreFromTable(m.lifetimeSR, SCORE_TABLE.lifetimeSR) *
      WEIGHTS.lifetimeSR +
    getScoreFromTable(m.last3MonthsSR, SCORE_TABLE.last3MonthsSR) *
      WEIGHTS.last3MonthsSR +
    getScoreFromTable(m.lifetimeSpend, SCORE_TABLE.lifetimeSpend) *
      WEIGHTS.lifetimeSpend +
    getScoreFromTable(m.last3MonthsSpend, SCORE_TABLE.last3MonthsSpend) *
      WEIGHTS.last3MonthsSpend
  );
}

async function getLatestQuotationSpend(serviceReqId, joinCol, quotationCol) {
  const joins = await joinCol.find({ owningId: serviceReqId }).toArray();
  if (!joins.length) return 0;

  const quotationIds = joins.map((j) => j.relatedId);

  const latestQuotation = await quotationCol
    .find({ _id: { $in: quotationIds }, status: { $ne: "DELETED" } })
    .sort({ _updated_at: -1 })
    .limit(1)
    .toArray();

  return latestQuotation.length ? latestQuotation[0].totalAmount || 0 : 0;
}

// ---------------------------
// MAIN PROCESS
// ---------------------------
async function run() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);

  const partnerCol = db.collection("Partner");
  const srCol = db.collection("ServiceRequest");
  const joinCol = db.collection("_Join:quotations:ServiceRequest");
  const quotationCol = db.collection("ServiceQuotation");

  const partners = await partnerCol
    .find({
      status: { $ne: "Inactive" },
    })
    .toArray();
  console.log("Partner length: ", partners.length);
  const threeMonthsAgo = new Date();
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
  let updated = 0;

  for (const p of partners) {
    const partnerId = p._id;

    const lifetimeSRCount = await srCol.countDocuments({
      _p_partner: `Partner$${partnerId}`,
    });

    const last3MonthsSRCount = await srCol.countDocuments({
      _p_partner: `Partner$${partnerId}`,
      _created_at: { $gte: threeMonthsAgo },
    });

    const serviceRequests = await srCol
      .find({ _p_partner: `Partner$${partnerId}` })
      .project({ _id: 1, _created_at: 1 })
      .toArray();

    let lifetimeSpend = 0;
    let last3MonthsSpend = 0;

    for (const sr of serviceRequests) {
      const spend = await getLatestQuotationSpend(
        sr._id,
        joinCol,
        quotationCol,
      );
      lifetimeSpend += spend;

      if (sr._created_at >= threeMonthsAgo) {
        last3MonthsSpend += spend;
      }
    }

    const metrics = {
      lifetimeSR: lifetimeSRCount,
      last3MonthsSR: last3MonthsSRCount,
      lifetimeSpend,
      last3MonthsSpend,
    };

    const activityScore = calculateActivityScore(metrics);

    const updateFields = { activityScore };
    if (activityScore === 0) {
      updateFields.status = "Inactive";
    }

    await partnerCol.updateOne({ _id: partnerId }, { $set: updateFields });
    updated += 1;
    console.log(
      `✅ Updated activity score for Partner ${partnerId}. Total updated: ${updated}, Score: ${activityScore.toFixed(2)}`,
    );
  }

  console.log("🎉 All partner activity scores updated.");
  await client.close();
}

run().catch(console.error);
