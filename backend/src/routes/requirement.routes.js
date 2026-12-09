
const express = require("express");

const router = express.Router();

const {
    createRequirement,
    getAllRequirements
} = require("../controllers/requirement.controller");

router.post("/", createRequirement);

router.get("/", getAllRequirements);

module.exports = router;
