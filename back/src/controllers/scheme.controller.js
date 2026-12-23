const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Scheme = require("../models/Scheme.model");
const User = require("../models/User.model");
const { computeSchemeQualitySummary } = require("../services/schemeQuality.service");
const {
  _internal: { EDUCATION_HIERARCHY, educationRank, normalizeOccupation, OCCUPATION_ALIASES },
} = require("../services/eligibility.service");

const ALLOWED_APPLICATION_STATUSES = new Set(["Active", "Upcoming", "Closed"]);

function parseCsvEnvSet(raw, lowercase = false) {
  return new Set(
    String(raw || "")
      .split(",")
      .map((s) => (lowercase ? s.trim().toLowerCase() : s.trim()))
      .filter(Boolean)
  );
}

function timingSafeMatches(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), "utf8");
  const b = Buffer.from(String(expected), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Authorizes access to closed/archived schemes only when explicitly requested
 * by an authenticated admin (JWT admin claim, ADMIN_EMAILS/ADMIN_USER_IDS allowlist,
 * or configured x-admin-api-key).
 */
async function authorizeAdminIncludeClosed(req) {
  const adminKeyHeader = req.headers["x-admin-api-key"];
  const configuredAdminKey = process.env.ADMIN_API_KEY;
  if (adminKeyHeader) {
    if (configuredAdminKey && timingSafeMatches(adminKeyHeader, configuredAdminKey)) {
      return { authorized: true };
    }
    return {
      authorized: false,
      status: 403,
      message: "Admin authorization required to access closed or archived schemes.",
    };
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      authorized: false,
      status: 401,
      message: "Admin authorization required to access closed or archived schemes.",
    };
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return {
      authorized: false,
      status: 401,
      message: "Admin authorization required to access closed or archived schemes.",
    };
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return {
      authorized: false,
      status: 401,
      message: "Invalid or expired token.",
    };
  }

  const userId = String(decoded._id || decoded.id || "");
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return {
      authorized: false,
      status: 401,
      message: "Invalid authentication token.",
    };
  }

  if (
    decoded.tokenVersion !== undefined &&
    (typeof decoded.tokenVersion !== "number" ||
      !Number.isInteger(decoded.tokenVersion) ||
      decoded.tokenVersion < 0)
  ) {
    return {
      authorized: false,
      status: 401,
      message: "Invalid authentication token.",
    };
  }

  if (mongoose.connection.readyState !== 1) {
    return {
      authorized: false,
      status: 503,
      message: "Authentication service is temporarily unavailable.",
    };
  }

  let dbUser;
  try {
    dbUser = await User.findById(userId)
      .select("email tokenVersion passwordChangedAt")
      .lean();
  } catch {
    return {
      authorized: false,
      status: 503,
      message: "Authentication service is temporarily unavailable.",
    };
  }

  if (!dbUser) {
    return {
      authorized: false,
      status: 401,
      message: "Session is no longer valid. Please sign in again.",
    };
  }

  const currentVersion = Number.isInteger(dbUser.tokenVersion) ? dbUser.tokenVersion : 0;
  const tokenVersion = decoded.tokenVersion === undefined ? 0 : decoded.tokenVersion;
  if (currentVersion !== tokenVersion) {
    return {
      authorized: false,
      status: 401,
      message: "Your session has expired after a password change. Please log in again.",
    };
  }

  if (
    dbUser.passwordChangedAt &&
    (typeof decoded.iat !== "number" ||
      decoded.iat * 1000 < new Date(dbUser.passwordChangedAt).getTime() - 1000)
  ) {
    return {
      authorized: false,
      status: 401,
      message: "Your session has expired after a password change. Please log in again.",
    };
  }

  if (decoded.role === "admin" || decoded.isAdmin === true) {
    return { authorized: true };
  }

  const adminUserIds = parseCsvEnvSet(process.env.ADMIN_USER_IDS, false);
  if (adminUserIds.has(userId)) {
    return { authorized: true };
  }

  const adminEmails = parseCsvEnvSet(process.env.ADMIN_EMAILS, true);
  if (adminEmails.size > 0 && dbUser.email && adminEmails.has(String(dbUser.email).trim().toLowerCase())) {
    return { authorized: true };
  }

  return {
    authorized: false,
    status: 403,
    message: "Admin authorization required to access closed or archived schemes.",
  };
}

const getAllSchemes = async (req, res) => {
  try {
    const {
      search,
      category,
      gender,
      state,
      occupation,
      casteCategory,
      education,
      income,
      featured,
      age,
      benefitType,
      includeClosed,
      status,
      page = 1,
      limit = 10,
      sort = "newest",
    } = req.query;

    const pageNumber = Math.max(1, Number(page) || 1);
    const limitNumber = Math.min(
      50,
      Math.max(1, Number(limit) || 10)
    );

    const skip = (pageNumber - 1) * limitNumber;

    const wantsClosedAccess =
      String(includeClosed || "").toLowerCase() === "true" ||
      includeClosed === "1" ||
      (status !== undefined && status !== "Active");

    const query = {};
    if (wantsClosedAccess) {
      const authCheck = await authorizeAdminIncludeClosed(req);
      if (!authCheck.authorized) {
        return res.status(authCheck.status).json({
          success: false,
          message: authCheck.message,
        });
      }
      if (status && ALLOWED_APPLICATION_STATUSES.has(status)) {
        query["application.status"] = status;
      }
    } else {
      query["application.status"] = "Active";
    }

    let sortQuery = {};


    if (sort === "newest") {
      sortQuery = { createdAt: -1 };
    } else if (sort === "oldest") {
      sortQuery = { createdAt: 1 };
    } else if (sort === "name-asc") {
      sortQuery = { name: 1 };
    } else if (sort === "name-desc") {
      sortQuery = { name: -1 };
    } else {
      sortQuery = { createdAt: -1 };
    }


    if (typeof search === "string" && search.trim()) {
      const escapedSearch = search
        .trim()
        .slice(0, 120)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      query.$or = [
        {
          name: {
            $regex: escapedSearch, // Case-insensitive escaped search
            $options: "i",
          },
        },
        {
          "description.shortDescription": {
            $regex: escapedSearch,
            $options: "i",
          },
        },
        {
          "description.fullDescription": {
            $regex: escapedSearch,
            $options: "i",
          },
        },
        {
          tags: {
            $regex: escapedSearch,
            $options: "i",
          },
        },
      ];
    }

    if (category) {
      const categories = category
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (categories.length > 0) {
        query.category = {
          $in: categories,
        };
      }
    }


    if (gender) {
      query.$and = query.$and || [];

      query.$and.push({
        $or: [
          { "eligibility.gender": gender },
          { "eligibility.gender": { $size: 0 } },
          { "eligibility.gender": { $exists: false } },
        ],
      });
    }


    if (state) {
      const states = state
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (states.length > 0) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            { "eligibility.states": { $in: states } },
            { "eligibility.states": { $size: 0 } },
            { "eligibility.states": { $exists: false } },
          ],
        });
      }
    }

    if (occupation) {
      const occupations = occupation
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (occupations.length > 0) {
        /*
          Build an expanded set of occupation strings to search for.

          The eligibility service normalizes occupations via OCCUPATION_ALIASES so
          that e.g. "Self Employed" (seed data) matches "Self-employed" (profile).
          Discover must apply the same expansion so both systems agree on which
          schemes are relevant.

          We expand the user's query values to include all seeds-side aliases that
          map to the same canonical form, then pass all of them to $in.
        */
        const expandedOccupations = new Set(occupations);

        // For each incoming occupation, add any alias keys that normalize to the
        // same canonical value.
        for (const userOcc of occupations) {
          const normalizedUser = normalizeOccupation(userOcc);
          // Find all alias keys that point to the same canonical value and add
          // them to the expanded set.
          for (const [aliasKey, canonical] of Object.entries(OCCUPATION_ALIASES)) {
            if (canonical === normalizedUser) {
              expandedOccupations.add(aliasKey);
            }
          }
        }

        // Map the expanded string set to case-insensitive regexes so that
        // lowercase alias keys like "self employed" match seed data like "Self Employed".
        const occupationRegexes = [...expandedOccupations].map(occ => new RegExp(`^${occ}$`, 'i'));

        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            { "eligibility.occupations": { $in: occupationRegexes } },
            { "eligibility.occupations": { $size: 0 } },
            { "eligibility.occupations": { $exists: false } },
          ],
        });
      }
    }


    if (casteCategory) {
      const casteCategories = casteCategory
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (casteCategories.length > 0) {
        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            {
              "eligibility.casteCategories": {
                $in: casteCategories,
              },
            },
            {
              "eligibility.casteCategories": {
                $size: 0,
              },
            },
            {
              "eligibility.casteCategories": {
                $exists: false,
              },
            },
          ],
        });
      }
    }

    if (education) {
      const educationLevels = education
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      if (educationLevels.length > 0) {
        /*
          Education hierarchy consistency with eligibility.service.js:

          The eligibility engine treats education as a MINIMUM QUALIFICATION level.
          A user with "Postgraduate" satisfies a scheme that requires "10th Pass".

          To make Discover consistent, we expand the user's education to include
          ALL levels that the user qualifies for (i.e. their level and everything
          below it in the hierarchy).  This is used in the $in match for the scheme's
          required education array.

          Example: user has "Postgraduate" (rank 4)
            → expand to all levels with rank <= 4:
              ["Below 10th", "10th Pass", "12th Pass", "Undergraduate", "Postgraduate"]
            → a scheme listing ANY of those as its education requirement will be returned.

          Schemes with education = [] (unrestricted) are always included via $size: 0.
        */
        const qualifyingLevels = new Set();

        for (const level of educationLevels) {
          const userRank = educationRank(level);

          if (userRank === -1) {
            // Value not in hierarchy — add it directly for exact matching.
            qualifyingLevels.add(level);
          } else {
            // Add every education level at or below the user's rank.
            // These are all the minimum-requirement values the user satisfies.
            for (let r = 0; r <= userRank; r++) {
              qualifyingLevels.add(EDUCATION_HIERARCHY[r]);
            }
          }
        }

        query.$and = query.$and || [];

        query.$and.push({
          $or: [
            {
              "eligibility.education": {
                $in: [...qualifyingLevels],
              },
            },
            {
              "eligibility.education": {
                $size: 0,
              },
            },
            {
              "eligibility.education": {
                $exists: false,
              },
            },
          ],
        });
      }
    }

    if (age !== undefined) {
      let minUserAge, maxUserAge;

      if (typeof age === "string" && age.includes("-")) {
        [minUserAge, maxUserAge] = age.split("-").map(Number);
      } else if (typeof age === "string" && age.includes("+")) {
        minUserAge = Number(age.replace("+", ""));
        maxUserAge = 999;
      } else {
        minUserAge = Number(age);
        maxUserAge = Number(age);
      }

      if (!Number.isNaN(minUserAge) && !Number.isNaN(maxUserAge)) {
        query.$and = query.$and || [];

        // For overlap: scheme.minAge <= maxUserAge AND scheme.maxAge >= minUserAge
        query.$and.push(
          {
            $or: [
              { "eligibility.minAge": { $exists: false } },
              { "eligibility.minAge": { $lte: maxUserAge } },
            ],
          },
          {
            $or: [
              { "eligibility.maxAge": { $exists: false } },
              { "eligibility.maxAge": { $gte: minUserAge } },
            ],
          }
        );
      }
    }


    if (income !== undefined) {
      let minUserIncome;

      if (typeof income === "string" && income.includes("-")) {
        minUserIncome = Number(income.split("-")[0]);
      } else if (typeof income === "string" && income.includes("+")) {
        minUserIncome = Number(income.replace("+", ""));
      } else {
        minUserIncome = Number(income);
      }

      if (!Number.isNaN(minUserIncome)) {
        query.$and = query.$and || [];

        // For overlap: scheme.maxAnnualIncome >= minUserIncome
        query.$and.push({
          $or: [
            { "eligibility.maxAnnualIncome": { $exists: false } },
            { "eligibility.maxAnnualIncome": { $gte: minUserIncome } },
          ],
        });
      }
    }

    if (benefitType) {
      const bType = benefitType.toLowerCase();
      let mappedTags = [];
      if (bType.includes("cash")) mappedTags = ["cash assistance", "direct benefit transfer"];
      else if (bType.includes("subsidy")) mappedTags = ["subsidy", "home loan subsidy"];
      else if (bType.includes("insurance") || bType.includes("healthcare")) mappedTags = ["insurance", "health insurance", "healthcare", "medical coverage", "accidental insurance"];
      else if (bType.includes("pension")) mappedTags = ["pension", "retirement savings"];
      else if (bType.includes("scholarship")) mappedTags = ["scholarship", "financial aid"];
      else if (bType.includes("loan") || bType.includes("credit")) mappedTags = ["business loan", "mudra loan", "working capital loan", "home loan subsidy", "micro credit", "collateral free"];
      else if (bType.includes("housing")) mappedTags = ["housing", "rural housing", "affordable housing"];
      
      if (mappedTags.length > 0) {
        query.$and = query.$and || [];
        query.$and.push({ tags: { $in: mappedTags } });
      }
    }

    if (featured !== undefined) {
      query.featured = featured === "true";
    }

    const [totalSchemes, schemes] = await Promise.all([
      Scheme.countDocuments(query),

      Scheme.find(query)
        .select(
          "_id name category estimatedBenefit description.shortDescription application.processingTime featured"
        )
        .sort(sortQuery)
        .skip(skip)
        .limit(limitNumber)
        .lean(),
    ]);

    const totalPages = Math.ceil(totalSchemes / limitNumber);

    const hasPreviousPage = pageNumber > 1;
    const hasNextPage = pageNumber < totalPages;

    res.status(200).json({
      success: true,
      message: "Schemes fetched successfully",
      schemes,
      pagination: {
        currentPage: pageNumber,
        limit: limitNumber,
        totalSchemes,
        totalPages,
        hasPreviousPage,
        hasNextPage,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const getSchemeById = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid scheme ID.",
    });
  }

  try {
    const scheme = await Scheme.findById(id);

    if (!scheme) {
      return res.status(404).json({
        success: false,
        message: "Scheme not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Scheme fetched successfully",
      scheme,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

const getSchemeQualitySummary = async (req, res) => {
  try {
    const summary = await computeSchemeQualitySummary();
    return res.status(200).json({
      success: true,
      message: "Scheme data quality summary fetched successfully",
      data: summary,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Failed to compute scheme quality summary",
    });
  }
};

module.exports = {
  getAllSchemes,
  getSchemeById,
  getSchemeQualitySummary,
};