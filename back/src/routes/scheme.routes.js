const express = require("express");
const router = express.Router();
const protect = require("../middlewares/auth.middleware");
const {
  getAllSchemes,
  getSchemeById,
  getSchemeQualitySummary,
} = require("../controllers/scheme.controller");

router.get("/", getAllSchemes);
router.get("/quality-summary", protect, getSchemeQualitySummary);
router.get("/:id", getSchemeById);

module.exports = router;
