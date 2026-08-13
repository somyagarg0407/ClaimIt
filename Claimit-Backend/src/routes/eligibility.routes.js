const express = require("express");

const router = express.Router();

const protect = require("../middlewares/auth.middleware");

const {
  getMyEligibleSchemes,
} = require("../controllers/eligibility.controller");

router.get("/", protect, getMyEligibleSchemes);

module.exports = router;