const express = require("express");
const router = express.Router();
const protect = require("../middlewares/auth.middleware");

const {
  getMyClaims,
  getClaimById,
  createClaim,
  updateClaimStatus,
  updateApplicationId,
  updateDocumentStatus,
  updateClaimNotes,
  getClaimTimeline,
  deleteClaim,
} = require("../controllers/claim.controller");

router.get("/", protect, getMyClaims);
router.post("/", protect, createClaim);
router.get("/:claimId", protect, getClaimById);
router.patch("/:claimId/status", protect, updateClaimStatus);
router.patch("/:claimId/application-id", protect, updateApplicationId);
router.patch("/:claimId/documents/:documentId", protect, updateDocumentStatus);
router.patch("/:claimId/notes", protect, updateClaimNotes);
router.get("/:claimId/timeline", protect, getClaimTimeline);
router.delete("/:claimId", protect, deleteClaim);

module.exports = router;
