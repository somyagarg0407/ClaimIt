const express = require("express");
const router = express.Router();
const protect = require("../middlewares/auth.middleware");

const { getMyClaims, createClaim } = require("../controllers/claim.controller");

router.get("/", protect, getMyClaims);
router.post("/", protect, createClaim);

module.exports = router;