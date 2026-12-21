const {
  getEligibleSchemes,
} = require("../services/eligibility.service");

const getMyEligibleSchemes = async (req, res) => {
  try {
    const result = await getEligibleSchemes(req.user._id);

    let message = "Eligible schemes fetched successfully.";

    if (result.status === "incomplete_profile") {
      message = "Complete your profile to check eligibility.";
    }

    if (result.status === "not_eligible") {
      message = "No eligible schemes found for your profile.";
    }

    return res.status(200).json({
      success: true,
      message,
      status: result.status,
      profileComplete: result.profileComplete,
      missingProfileFields: result.missingProfileFields,
      userState: result.userState || null,
      data: result.schemes,
    });
  } catch (error) {
    console.error("Eligibility controller error:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Internal Server Error.",
    });
  }
};

module.exports = {
  getMyEligibleSchemes,
};