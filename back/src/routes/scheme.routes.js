const express = require("express");
const router = express.Router();
const {
  getAllSchemes,
  getSchemeById,
  getSchemeQualitySummary,
} = require("../controllers/scheme.controller");

router.get("/", getAllSchemes);
router.get("/quality-summary", getSchemeQualitySummary);
router.get("/:id", getSchemeById);

module.exports = router;
