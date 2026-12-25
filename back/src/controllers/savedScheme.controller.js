const mongoose = require("mongoose");
const SavedScheme = require("../models/SavedScheme.model");
const Scheme = require("../models/Scheme.model");
const { forwardUnexpectedError } = require("../middlewares/errorHandler.middleware");

const saveScheme = async (req, res, next) => {
  const { schemeId } = req.body || {};
  const userId = req.user._id;

  try {
    // 1. Validate request
    if (!schemeId || !mongoose.isValidObjectId(schemeId)) {
      return res.status(400).json({
        success: false,
        message: "A valid Scheme ID is required.",
      });
    }

    // 2 & 3. Check scheme existence and duplicate save concurrently using lean ID checks
    const [schemeExists, alreadySaved] = await Promise.all([
      Scheme.exists({ _id: schemeId }),
      SavedScheme.findOne({ user: userId, scheme: schemeId }).select("_id").lean(),
    ]);

    if (!schemeExists) {
      return res.status(404).json({
        success: false,
        message: "Scheme not found.",
      });
    }

    if (alreadySaved) {
      return res.status(409).json({
        success: false,
        message: "Scheme is already saved.",
      });
    }

    // 4. Save scheme
    const savedScheme = await SavedScheme.create({
      user: userId,
      scheme: schemeId,
    });

    // 5. Success response
    return res.status(201).json({
      success: true,
      message: "Scheme saved successfully.",
      data: savedScheme,
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const getSavedSchemes = async (req, res, next) => {
  const userId = req.user._id;

  try {
    const hasPagination =
      req.query?.page !== undefined || req.query?.limit !== undefined;
    const pageNumber = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const limitNumber = hasPagination
      ? Math.min(100, Math.max(1, parseInt(req.query?.limit, 10) || 20))
      : 100;
    const skip = hasPagination ? (pageNumber - 1) * limitNumber : 0;

    const [totalItems, savedSchemes] = await Promise.all([
      hasPagination ? SavedScheme.countDocuments({ user: userId }) : Promise.resolve(null),
      SavedScheme.find({ user: userId })
        .populate("scheme", "name estimatedBenefit category application.status")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitNumber)
        .lean(),
    ]);

    const payload = {
      success: true,
      message: "Saved schemes fetched successfully.",
      data: savedSchemes,
    };

    if (hasPagination) {
      const totalPages = Math.max(1, Math.ceil(totalItems / limitNumber));
      payload.pagination = {
        currentPage: pageNumber,
        limit: limitNumber,
        totalItems,
        totalPages,
        hasNextPage: pageNumber < totalPages,
        hasPreviousPage: pageNumber > 1,
      };
    }

    return res.status(200).json(payload);
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

const deleteSavedScheme = async (req, res, next) => {
  const { schemeId } = req.params;
  const userId = req.user._id;

  if (!schemeId || !mongoose.isValidObjectId(schemeId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid Scheme ID.",
    });
  }

  try {
    const deletedScheme = await SavedScheme.findOneAndDelete({
      user: userId,
      scheme: schemeId,
    });

    if (!deletedScheme) {
      return res.status(404).json({
        success: false,
        message: "Saved scheme not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Scheme deleted from saved list.",
    });
  } catch (error) {
    return forwardUnexpectedError(error, req, res, next);
  }
};

module.exports = {
  saveScheme,
  getSavedSchemes,
  deleteSavedScheme,
};
