const {
  getEligibleSchemes,
} = require("../services/eligibility.service");
const { forwardUnexpectedError } = require("../middlewares/errorHandler.middleware");

const getMyEligibleSchemes = async (req, res, next) => {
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
    if (error && error.statusCode && error.statusCode < 500) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return forwardUnexpectedError(error, req, res, next);
  }
};

module.exports = {
  getMyEligibleSchemes,
};