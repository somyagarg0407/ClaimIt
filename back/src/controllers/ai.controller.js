const mongoose = require("mongoose");
const aiProvider = require("../services/ai/ai.provider");
const {
  discoverSchemesWithAi,
} = require("../services/ai/ai.schemeDiscovery.service");
const {
  explainEligibilityWithAi,
} = require("../services/ai/ai.eligibilityExplanation.service");

const SUPPORTED_LANGUAGES = new Set(["English", "Hindi"]);

const getStatus = async (req, res) => {
  try {
    const status = await aiProvider.getAiStatus();
    return res.status(200).json({
      success: true,
      ...status,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Could not determine AI status.",
    });
  }
};

const discoverSchemes = async (req, res) => {
  try {
    const { query, language = "English" } = req.body || {};

    if (typeof query !== "string" || query.trim().length < 3) {
      return res.status(400).json({
        success: false,
        message: "Please enter at least 3 characters describing what you are looking for.",
      });
    }

    if (query.trim().length > 600) {
      return res.status(400).json({
        success: false,
        message: "Query must be 600 characters or fewer.",
      });
    }

    if (typeof language !== "string" || !SUPPORTED_LANGUAGES.has(language)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported language requested.",
      });
    }

    const result = await discoverSchemesWithAi({
      query: query.trim(),
      userId: req.user._id,
      language,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error(
      "[AI Controller] discoverSchemes error:",
      aiProvider.redactSecrets(error?.message || "Unknown error")
    );
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to process AI scheme discovery.",
    });
  }
};

const explainEligibility = async (req, res) => {
  try {
    const { schemeId, language = "English" } = req.body || {};

    if (!schemeId || !mongoose.isValidObjectId(schemeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid schemeId is required.",
      });
    }

    if (typeof language !== "string" || !SUPPORTED_LANGUAGES.has(language)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported language requested.",
      });
    }

    const result = await explainEligibilityWithAi({
      schemeId,
      userId: req.user._id,
      language,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error(
      "[AI Controller] explainEligibility error:",
      aiProvider.redactSecrets(error?.message || "Unknown error")
    );
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : "Failed to generate eligibility explanation.",
    });
  }
};

module.exports = {
  getStatus,
  discoverSchemes,
  explainEligibility,
};
