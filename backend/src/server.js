import dotenv from "dotenv";
import app from "./app.js";
import { pool } from "./config/database.js";
import { expirePendingContributions } from "./modules/church/finance.service.js";

dotenv.config();

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";

async function startServer() {
  try {
    await pool.query("SELECT 1");

    console.log("PostgreSQL connected successfully.");

    app.listen(PORT, HOST, () => {
      console.log(`Server running at http://${HOST}:${PORT}`);
    });

    // Pending contributions expire after 2 hours (all pending).
    // Sweep once at startup (clears old pending rows), then every
    // 15 minutes. unref() so the timer never keeps the process
    // alive on its own; finance reads also sweep lazily.
    const runExpirySweep = async () => {
      try {
        const expired = await expirePendingContributions();
        if (expired > 0) {
          console.log(`Expired ${expired} pending contribution(s).`);
        }
      } catch (error) {
        console.error("Pending contribution expiry sweep failed:", error.message);
      }
    };

    runExpirySweep();
    setInterval(runExpirySweep, 15 * 60 * 1000).unref();
  } catch (error) {
  console.error("Server startup failed:");
  console.error(error);
  console.error("Error details:", {
    message: error?.message,
    code: error?.code,
    stack: error?.stack,
  });

  process.exit(1);
}
}

startServer();
