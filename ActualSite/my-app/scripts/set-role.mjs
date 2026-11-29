// Gives or takes away the "dev" role. Developers can change ideas' statuses
// on /ideas, reward authors, and see /dev/prizes.
//
//   npm run role -- list
//   npm run role -- add someone@student.neumont.edu
//   npm run role -- remove someone@student.neumont.edu
//
// The person needs an account on the site first. Reads MONGODB_URI /
// MONGODB_DB from .env.local.

import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/coding-club";
const [action, rawEmail] = process.argv.slice(2);
const email = String(rawEmail || "").trim().toLowerCase();

if (!["list", "add", "remove"].includes(action) || (action !== "list" && !email)) {
  console.log("Usage: npm run role -- list | add <email> | remove <email>");
  process.exit(1);
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
try {
  await client.connect();
  const users = client.db(process.env.MONGODB_DB || "coding-club").collection("users");
  if (action === "list") {
    const devs = await users.find({ role: "dev" }, { projection: { name: 1, email: 1 } }).toArray();
    if (!devs.length) console.log("No developers yet. Add one with: npm run role -- add <email>");
    for (const dev of devs) console.log(`${dev.name} <${dev.email}>`);
  } else {
    const result = await users.updateOne(
      { email },
      action === "add" ? { $set: { role: "dev" } } : { $unset: { role: "" } }
    );
    if (!result.matchedCount) {
      console.log(`No account with the email ${email}. They need to sign up on the site first.`);
      process.exitCode = 1;
    } else {
      console.log(action === "add" ? `${email} is now a developer.` : `${email} is no longer a developer.`);
    }
  }
} catch (error) {
  console.error("Couldn't update roles:", error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
