const express = require("express");
const cors = require("cors");
const db = require("./config/database");
require("dotenv").config();


const healthRoutes = require("./routes/health.routes");
const requirementRoutes = require("./routes/requirement.routes");

const app = express();

app.use(cors());
app.use(express.json());

// Register routes
app.use("/api/health", healthRoutes);
app.use("/api/requirements", requirementRoutes);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`TestPilot AI server running on port ${PORT}`);
});